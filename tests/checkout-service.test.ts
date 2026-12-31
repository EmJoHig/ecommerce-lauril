import { describe, expect, it, vi } from "vitest";
import { CheckoutService } from "@/modules/orders/application/checkout-service";
import type { CheckoutCartRecord, CheckoutCustomerRecord, CheckoutOwner, CheckoutTransaction, CreateOrderRecordInput, OrderRepository, OrderView, PendingOrderRecord } from "@/modules/orders/application/order-repository";
import { CustomShippingProvider } from "@/modules/shipping/application/custom-shipping-provider";
import type { ShippingMethodState } from "@/modules/shipping/domain/shipping";
import { NotFoundError, UnauthorizedError, ValidationError } from "@/shared/domain/errors";

const ids = {
  cart: "10000000-0000-4000-8000-000000000001", customer: "10000000-0000-4000-8000-000000000002",
  user: "10000000-0000-4000-8000-000000000003", product: "10000000-0000-4000-8000-000000000004",
  variant: "10000000-0000-4000-8000-000000000005", inventory: "10000000-0000-4000-8000-000000000006",
  shipping: "10000000-0000-4000-8000-000000000007", address: "10000000-0000-4000-8000-000000000008",
  order: "10000000-0000-4000-8000-000000000009",
};
const checkoutKey = "A".repeat(43);
const guestHash = "a".repeat(64);
const now = new Date("2026-09-01T12:00:00.000Z");

function shipping(overrides: Partial<ShippingMethodState> = {}): ShippingMethodState {
  return { id: ids.shipping, code: "ENVIO_LA_PLATA", name: "Entrega en La Plata", description: null, type: "LOCAL_DELIVERY", costInCents: 250000n, requiresAddress: true, minimumSubtotalInCents: null, freeShippingFromInCents: null, isActive: true, sortOrder: 1, postalCodes: "1900", ...overrides };
}

function cart(overrides: Partial<CheckoutCartRecord> = {}): CheckoutCartRecord {
  return { id: ids.cart, status: "ACTIVE", expiresAt: new Date("2026-09-02T12:00:00.000Z"), guestTokenHash: null, customerId: ids.customer, items: [{ quantity: 2, variant: { id: ids.variant, sku: "SKU-001", name: "Única", isActive: true, priceInCents: 410000n, promotionalPriceInCents: null, product: { id: ids.product, name: "Producto", status: "ACTIVE" }, inventory: { id: ids.inventory, stockOnHand: 10, stockReserved: 1, version: 0 } } }], ...overrides };
}

class MemoryRepository implements OrderRepository {
  cart = cart();
  method = shipping();
  saved: OrderView | null = null;
  reserved = 1;
  converted = false;
  released = false;
  pending: PendingOrderRecord | null = null;

  findCheckoutCart(owner: CheckoutOwner) { return Promise.resolve(matchesOwner(this.cart, owner) ? this.cart : null); }
  findCustomer(customerId: string): Promise<CheckoutCustomerRecord | null> { return Promise.resolve(customerId === ids.customer ? { id: ids.customer, userId: ids.user, firstName: "Cliente", lastName: "Prueba", email: "cliente@test.local", phone: "+54 11 5555-0000", status: "ACTIVE" as const, userStatus: "ACTIVE" as const } : null); }
  listCustomerAddresses(customerId: string) { return Promise.resolve(customerId === ids.customer ? [{ id: ids.address, customerId: ids.customer, label: "Casa", recipientFirstName: "Cliente", recipientLastName: "Prueba", phone: "+54 11 5555-0000", street: "Calle", streetNumber: "123", floorApartment: null, city: "La Plata", province: "Buenos Aires", postalCode: "1900", references: null, isDefault: true }] : []); }
  listCustomerOrders() { return Promise.resolve([]); }
  findPublicOrder(number: bigint, owner: { customerId: string | null; guestTokenHash: string | null }) { return Promise.resolve(this.saved?.number === number && (this.saved.customerId === owner.customerId || this.saved.guestAccessTokenHash === owner.guestTokenHash) ? this.saved : null); }
  listAdminOrders() { return Promise.resolve([]); }
  findAdminOrder(id: string) { return Promise.resolve(this.saved?.id === id ? this.saved : null); }
  findPaymentOrder() { return Promise.resolve(null); }
  listExpiredPendingOrderIds() { return Promise.resolve(this.pending ? [this.pending.id] : []); }
  run<T>(work: (transaction: CheckoutTransaction) => Promise<T>): Promise<T> { return work(this.transaction()); }

  private transaction(): CheckoutTransaction {
    return {
      findOrderByCheckoutKey: async () => this.saved,
      findCart: async (owner) => matchesOwner(this.cart, owner) ? this.cart : null,
      findCustomer: async (customerId) => this.findCustomer(customerId),
      findAddress: async (customerId, addressId) => (await this.listCustomerAddresses(customerId)).find((item) => item.id === addressId) ?? null,
      findShippingMethod: async (methodId) => methodId === this.method.id ? this.method : null,
      reserveInventory: async (input) => { this.reserved = input.stockReserved; return true; },
      createOrder: async (input) => { this.saved = makeOrder(input); return this.saved; },
      convertCart: async () => { this.converted = true; this.cart = { ...this.cart, status: "CONVERTED" }; return true; },
      findPendingOrder: async () => this.pending,
      releaseInventory: async (input) => { this.released = true; this.reserved = input.stockReserved; return true; },
      cancelExpiredOrder: async () => { if (!this.pending) return false; this.pending = { ...this.pending, status: "CANCELLED", reservationReleasedAt: now }; return true; },
    };
  }
}

function service(repository = new MemoryRepository()) {
  const provider = new CustomShippingProvider({ listActive: async () => [repository.method], findActiveById: async () => repository.method });
  return { repository, checkout: new CheckoutService(repository, provider, 15) };
}

describe("checkout", () => {
  it("prepara precios y totales actuales desde servidor", async () => {
    const { checkout } = service();
    const result = await checkout.prepare({ kind: "customer", customerId: ids.customer }, now);
    expect(result.items[0]).toMatchObject({ unitPriceInCents: 410000n, subtotalInCents: 820000n });
    expect(result.shippingQuotes[0]?.totalInCents).toBe(1070000n);
  });

  it("rechaza al invitado antes de preparar, reservar o crear un pedido", async () => {
    const { checkout, repository } = service();
    const owner = { kind: "guest" as const, tokenHash: guestHash };
    await expect(checkout.prepare(owner, now)).rejects.toThrow(UnauthorizedError);
    await expect(checkout.confirm({ ...customerInput(), owner }, now)).rejects.toThrow(UnauthorizedError);
    expect(repository.saved).toBeNull();
    expect(repository.reserved).toBe(1);
    expect(repository.converted).toBe(false);
  });

  it("crea checkout cliente usando perfil y dirección propia", async () => {
    const { checkout, repository } = service();
    repository.cart = { ...repository.cart, customerId: ids.customer, guestTokenHash: null };
    const result = await checkout.confirm({ owner: { kind: "customer", customerId: ids.customer }, checkoutKey, shippingMethodId: ids.shipping, savedAddressId: ids.address }, now);
    expect(result.order).toMatchObject({ customerId: ids.customer, guestAccessTokenHash: null, buyerEmail: "cliente@test.local", shippingStreet: "Calle", status: "PENDING_PAYMENT", totalInCents: 1070000n });
    expect(result.order.items[0]).toMatchObject({ sku: "SKU-001", unitPriceInCents: 410000n, quantity: 2, subtotalInCents: 820000n });
    expect(repository.reserved).toBe(3);
    expect(repository.converted).toBe(true);
  });

  it("rechaza carrito vacío, producto inactivo y variante inactiva", async () => {
    const first = service(); first.repository.cart = { ...first.repository.cart, items: [] };
    await expect(first.checkout.prepare({ kind: "customer", customerId: ids.customer }, now)).rejects.toThrow("vacío");
    const second = service(); second.repository.cart = withVariant(second.repository.cart, { product: { id: ids.product, name: "Producto", status: "INACTIVE" } });
    await expect(second.checkout.confirm(customerInput(), now)).rejects.toThrow(ValidationError);
    const third = service(); third.repository.cart = withVariant(third.repository.cart, { isActive: false });
    await expect(third.checkout.confirm(customerInput(), now)).rejects.toThrow(ValidationError);
  });

  it("exige volver a revisar los importes si cambia el carrito o el costo de entrega", async () => {
    const { checkout, repository } = service();
    const input = customerInput();
    const reviewed = await checkout.prepare(input.owner, now);
    const reviewKey = reviewed.shippingQuotes[0]!.reviewKey;
    const originalCart = repository.cart;
    repository.cart = withVariant(originalCart, { priceInCents: 500001n });
    await expect(checkout.confirm({ ...input, reviewKey }, now)).rejects.toThrow("Revisá el resumen actualizado");

    repository.cart = originalCart;
    repository.method = { ...repository.method, costInCents: 300000n };
    await expect(checkout.confirm({ ...input, reviewKey }, now)).rejects.toThrow("Revisá el resumen actualizado");
    expect(repository.reserved).toBe(1);
    expect(repository.saved).toBeNull();

    repository.method = shipping();
    expect((await checkout.confirm({ ...input, reviewKey }, now)).order.totalInCents).toBe(1070000n);
  });

  it("recalcula un precio modificado antes del snapshot", async () => {
    const { checkout, repository } = service();
    repository.cart = withVariant(repository.cart, { priceInCents: 500001n });
    expect((await checkout.confirm(customerInput(), now)).order.items[0]?.unitPriceInCents).toBe(500001n);
  });

  it("rechaza stock insuficiente", async () => {
    const { checkout, repository } = service();
    repository.cart = withVariant(repository.cart, { inventory: { id: ids.inventory, stockOnHand: 2, stockReserved: 1, version: 0 } });
    await expect(checkout.confirm(customerInput(), now)).rejects.toThrow(ValidationError);
  });

  it("exige dirección para envío y permite pickup sin dirección", async () => {
    const first = service();
    await expect(first.checkout.confirm({ ...customerInput(), newAddress: null }, now)).rejects.toThrow("dirección");
    const second = service(); second.repository.method = shipping({ type: "PICKUP", code: "RETIRO_LOCAL", name: "Retiro", costInCents: 0n, requiresAddress: false });
    const result = await second.checkout.confirm({ ...customerInput(), newAddress: null }, now);
    expect(result.order.shippingStreet).toBeNull();
    expect(result.order.totalInCents).toBe(820000n);
  });

  it("rechaza tarifa antigua y destino fuera de la cobertura antes de reservar", async () => {
    const old = service();
    old.repository.method = shipping({ code: "ENVIO_FIJO", type: "FLAT_RATE", costInCents: 450000n, postalCodes: null });
    await expect(old.checkout.confirm(customerInput(), now)).rejects.toThrow("ya no está disponible");
    expect(old.repository.reserved).toBe(1);

    const outside = service();
    const input = customerInput();
    await expect(outside.checkout.confirm({ ...input, newAddress: { ...input.newAddress, city: "CABA" } }, now)).rejects.toThrow("localidad");
    expect(outside.repository.reserved).toBe(1);
  });

  it("usa la tarifa local configurada y registra la aceptación con el pedido", async () => {
    const { checkout, repository } = service();
    repository.method = shipping({ costInCents: 300000n });
    const run = repository.run.bind(repository);
    const create = vi.fn();
    vi.spyOn(repository, "run").mockImplementation((work) => run((transaction) => work({
      ...transaction,
      createOrder: (input) => { create(input); return transaction.createOrder(input); },
    })));
    const result = await checkout.confirm({ ...customerInput(), acceptedTermsVersion: "lauril-3" }, now);
    expect(result.order.totalInCents).toBe(1120000n);
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ termsAcceptedAt: now, termsVersion: "lauril-3" }));
  });

  it("registra el consentimiento promocional solo cuando se autoriza", async () => {
    for (const consent of [false, true]) {
      const { checkout, repository } = service();
      const run = repository.run.bind(repository);
      const create = vi.fn();
      vi.spyOn(repository, "run").mockImplementation((work) => run((transaction) => work({
        ...transaction, createOrder: (input) => { create(input); return transaction.createOrder(input); },
      })));
      await checkout.confirm({ ...customerInput(), promotionalEmailConsent: consent }, now);
      if (consent) expect(create).toHaveBeenCalledWith(expect.objectContaining({ promotionalEmailConsent: { acceptedAt: now, version: "lauril-email-1" } }));
      else expect(create.mock.calls[0]?.[0]).not.toHaveProperty("promotionalEmailConsent");
    }
  });

  it("rechaza destinos incompatibles y fuera de cobertura sin pedidos ni reservas", async () => {
    for (const saved of [false, true]) {
      for (const city of ["La Plata", "CABA"]) {
        const { checkout, repository } = service();
        repository.method = shipping({ code: "ENVIO_BERISSO", costInCents: 350000n });
        const input = customerInput();
        const addresses = await repository.listCustomerAddresses(ids.customer);
        vi.spyOn(repository, "listCustomerAddresses").mockResolvedValue(addresses.map((address) => ({ ...address, city })));
        const run = vi.spyOn(repository, "run");
        await expect(checkout.confirm({
          ...input,
          ...(saved ? { savedAddressId: ids.address, newAddress: null } : { newAddress: { ...input.newAddress, city } }),
        }, now)).rejects.toThrow("no corresponde a la localidad");
        expect(run).toHaveBeenCalledOnce();
        expect(repository.saved).toBeNull();
        expect(repository.reserved).toBe(1);
        expect(repository.converted).toBe(false);
        expect(repository.cart.status).toBe("ACTIVE");
      }
    }
  });

  it("es idempotente para la misma clave", async () => {
    const { checkout, repository } = service();
    const first = await checkout.confirm(customerInput(), now);
    const second = await checkout.confirm(customerInput(), now);
    expect(second.reused).toBe(true);
    expect(second.order.id).toBe(first.order.id);
    expect(repository.reserved).toBe(3);
  });

  it("impide reutilizar la clave desde otro propietario", async () => {
    const { checkout, repository } = service();
    await checkout.confirm(customerInput(), now);
    const active = (await repository.findCustomer(ids.customer))!;
    vi.spyOn(repository, "findCustomer").mockImplementation(async (customerId) => ({ ...active, id: customerId }));
    repository.cart = { ...cart(), guestTokenHash: "b".repeat(64) };
    await expect(checkout.confirm({ ...customerInput(), owner: { kind: "customer", customerId: ids.user } }, now)).rejects.toThrow(NotFoundError);
  });

  it("exige Customer y User activos incluso al repetir una confirmación", async () => {
    for (const state of ["missing", "customer-disabled", "user-disabled"]) {
      const { checkout, repository } = service();
      const active = (await repository.findCustomer(ids.customer))!;
      await checkout.confirm(customerInput(), now);
      vi.spyOn(repository, "findCustomer").mockResolvedValue(state === "missing" ? null : {
        ...active,
        ...(state === "customer-disabled" ? { status: "DISABLED" } : { userStatus: "DISABLED" }),
      } as Awaited<ReturnType<typeof repository.findCustomer>>);
      await expect(checkout.confirm(customerInput(), now)).rejects.toThrow(NotFoundError);
      expect(repository.reserved).toBe(3);
    }
  });

  it("expira y libera la reserva una sola vez", async () => {
    const { checkout, repository } = service();
    repository.pending = { id: ids.order, status: "PENDING_PAYMENT", paymentExpiresAt: new Date(now.getTime() - 1), reservationReleasedAt: null, reservations: [{ quantity: 2, inventory: { id: ids.inventory, stockOnHand: 10, stockReserved: 3, version: 1 } }] };
    expect(await checkout.expirePendingOrder(ids.order, now)).toBe(true);
    expect(repository.released).toBe(true);
    expect(repository.reserved).toBe(1);
    expect(await checkout.expirePendingOrder(ids.order, now)).toBe(false);
  });

  it("no expira ni libera la reserva antes del vencimiento", async () => {
    const { checkout, repository } = service();
    repository.pending = { id: ids.order, status: "PENDING_PAYMENT", paymentExpiresAt: new Date(now.getTime() + 1), reservationReleasedAt: null, reservations: [{ quantity: 2, inventory: { id: ids.inventory, stockOnHand: 10, stockReserved: 3, version: 1 } }] };

    expect(await checkout.expirePendingOrder(ids.order, now)).toBe(false);
    expect(repository.released).toBe(false);
    expect(repository.reserved).toBe(1);
  });
});

function customerInput() {
  return { owner: { kind: "customer" as const, customerId: ids.customer }, checkoutKey, shippingMethodId: ids.shipping, newAddress: { label: "Checkout", recipientFirstName: "Guest", recipientLastName: "Prueba", phone: "+54 11 5555-0000", street: "Calle", streetNumber: "123", city: "La Plata", province: "Buenos Aires", postalCode: "1900", isDefault: false } };
}

function withVariant(value: CheckoutCartRecord, overrides: Partial<CheckoutCartRecord["items"][number]["variant"]>): CheckoutCartRecord {
  const item = value.items[0]!;
  return { ...value, items: [{ ...item, variant: { ...item.variant, ...overrides } }] };
}

function matchesOwner(value: CheckoutCartRecord, owner: CheckoutOwner) {
  return owner.kind === "guest" ? value.guestTokenHash === owner.tokenHash : value.customerId === owner.customerId;
}

function makeOrder(input: CreateOrderRecordInput): OrderView {
  return { id: ids.order, number: 10001n, cartId: input.cartId, customerId: input.customerId, guestAccessTokenHash: input.guestAccessTokenHash, status: "PENDING_PAYMENT", buyerFirstName: input.buyer.firstName, buyerLastName: input.buyer.lastName, buyerEmail: input.buyer.email, buyerPhone: input.buyer.phone, shippingMethodName: input.shipping.methodName, shippingMethodType: input.shipping.methodType, shippingRequiresAddress: input.shipping.requiresAddress, shippingRecipientFirstName: input.shipping.recipientFirstName, shippingRecipientLastName: input.shipping.recipientLastName, shippingPhone: input.shipping.phone, shippingStreet: input.shipping.street, shippingStreetNumber: input.shipping.streetNumber, shippingFloorApartment: input.shipping.floorApartment, shippingCity: input.shipping.city, shippingProvince: input.shipping.province, shippingPostalCode: input.shipping.postalCode, shippingReferences: input.shipping.references, ...input.totals, paymentExpiresAt: input.paymentExpiresAt, reservationReleasedAt: null, createdAt: now, items: input.items, history: [{ fromStatus: null, toStatus: "PENDING_PAYMENT", reason: "Creado", createdAt: now }] };
}
