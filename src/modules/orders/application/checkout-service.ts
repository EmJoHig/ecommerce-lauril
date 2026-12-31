import { z } from "zod";
import { pricePerMeasure, type MeasurePrice } from "@/modules/catalog/domain/net-content";
import { assertCartLineCanBeSet, currentCartUnitPrice } from "@/modules/cart/domain/cart";
import type { CustomerAddressInput } from "@/modules/customers/domain/customer";
import { calculateReservation, calculateReservationRelease } from "@/modules/inventory/domain/inventory";
import { assertLaurilShippingAddress, normalizePostalCode, quoteShippingMethod, type ShippingQuote } from "@/modules/shipping/domain/shipping";
import type { ShippingProvider } from "@/modules/shipping/application/shipping-provider";
import { ConflictError, NotFoundError, UnauthorizedError, ValidationError } from "@/shared/domain/errors";
import { assertOrderTransition, calculateOrderLine, calculateOrderTotals, normalizeBuyerSnapshot, normalizeOrderAddress, validateId } from "../domain/order";
import { purchaseTermsVersion } from "../domain/purchase-terms";
import { CheckoutReviewChangedError, hashCheckoutKey, hashCheckoutReview } from "../domain/checkout-key";
import type { CheckoutAddressRecord, CheckoutCartRecord, CheckoutOwner, OrderItemView, OrderRepository, OrderView } from "./order-repository";

export type CheckoutPreparation = Readonly<{
  buyer: Readonly<{ firstName: string; lastName: string; email: string; phone: string }>;
  addresses: ReadonlyArray<CheckoutAddressRecord>;
  items: ReadonlyArray<OrderItemView & { measurePrice: MeasurePrice | null }>;
  shippingQuotes: ReadonlyArray<ShippingQuote & Readonly<{ totalInCents: bigint; reviewKey: string }>>;
  postalCode: string | null;
  itemsSubtotalInCents: bigint;
}>;

export type ConfirmCheckoutInput = Readonly<{
  owner: CheckoutOwner;
  checkoutKey: string;
  shippingMethodId: string;
  reviewKey?: string;
  acceptedTermsVersion?: string;
  promotionalEmailConsent?: boolean;
  deliveryPostalCode?: string;
  savedAddressId?: string | null;
  newAddress?: CustomerAddressInput | null;
}>;

export type ConfirmCheckoutResult = Readonly<{ order: OrderView; reused: boolean }>;

export class CheckoutService {
  constructor(
    private readonly repository: OrderRepository,
    private readonly shippingProvider: ShippingProvider,
    private readonly reservationMinutes = 15,
  ) {}

  async prepare(owner: CheckoutOwner, now = new Date(), postalCode?: string): Promise<CheckoutPreparation> {
    const customerOwner = validateOwner(owner);
    const cart = await this.repository.findCheckoutCart(customerOwner, now);
    if (!cart || cart.items.length === 0) throw new ValidationError("El carrito está vacío.");
    const customer = await this.repository.findCustomer(customerOwner.customerId);
    if (!customer || customer.status !== "ACTIVE" || customer.userStatus !== "ACTIVE") {
      throw new NotFoundError("No se encontró la cuenta activa.");
    }
    const items = checkoutItems(cart);
    const itemsSubtotalInCents = items.reduce((sum, item) => sum + item.subtotalInCents, 0n);
    const addresses = await this.repository.listCustomerAddresses(customer.id);
    const defaultAddress = addresses.find((address) => address.isDefault) ?? addresses[0];
    const resolvedPostalCode = normalizePostalCode(postalCode ?? defaultAddress?.postalCode ?? "");
    const shippingQuotes = await this.shippingProvider.quoteAll(itemsSubtotalInCents, resolvedPostalCode ?? undefined);
    return {
      buyer: normalizeBuyerSnapshot(customer),
      addresses,
      postalCode: resolvedPostalCode,
      items: items.map((item) => ({
        ...toOrderItemView(item),
        ...("selectionKey" in item ? { selectionKey: item.selectionKey } : {}),
        measurePrice: pricePerMeasure(item.unitPriceInCents, item.netContent),
      })),
      shippingQuotes: shippingQuotes.map((quote) => ({
        ...quote,
        reviewKey: checkoutReviewKey(items, quote),
        totalInCents: calculateOrderTotals({
          lineSubtotalsInCents: items.map(({ subtotalInCents }) => subtotalInCents),
          shippingAmountInCents: quote.amountInCents,
        }).totalInCents,
      })),
      itemsSubtotalInCents,
    };
  }

  async confirm(input: ConfirmCheckoutInput, now = new Date()): Promise<ConfirmCheckoutResult> {
    const owner = validateOwner(input.owner);
    const checkoutKeyHash = hashCheckoutKey(input.checkoutKey);
    const shippingMethodId = validateId(input.shippingMethodId);
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        return await this.repository.run(async (transaction) => {
          const customer = await transaction.findCustomer(owner.customerId);
          if (!customer || customer.status !== "ACTIVE" || customer.userStatus !== "ACTIVE") {
            throw new NotFoundError("No se encontró la cuenta activa.");
          }
          const existing = await transaction.findOrderByCheckoutKey(checkoutKeyHash);
          if (existing) {
            assertOrderOwner(existing, owner);
            return { order: existing, reused: true };
          }

          const cart = await transaction.findCart(owner, now);
          if (!cart || cart.status !== "ACTIVE" || cart.expiresAt <= now || cart.items.length === 0) {
            throw new ValidationError("El carrito está vacío o ya fue convertido.");
          }
          const buyer = normalizeBuyerSnapshot(customer);

          const items = checkoutItems(cart);
          const itemsSubtotalInCents = calculateOrderTotals({
            lineSubtotalsInCents: items.map(({ subtotalInCents }) => subtotalInCents),
            shippingAmountInCents: 0n,
          }).itemsSubtotalInCents;
          const method = await transaction.findShippingMethod(shippingMethodId);
          const address = method?.requiresAddress ? await resolveAddress(transaction, owner, input) : null;
          const postalCode = normalizePostalCode(address?.postalCode ?? input.deliveryPostalCode ?? "");
          if (address && !postalCode) throw new ValidationError("Ingresá un código postal argentino válido.");
          const quote = method ? quoteShippingMethod(method, itemsSubtotalInCents, postalCode ?? undefined) : null;
          if (input.acceptedTermsVersion && input.acceptedTermsVersion !== purchaseTermsVersion) {
            throw new CheckoutReviewChangedError("Las condiciones de compra se actualizaron. Revisalas antes de confirmar.");
          }
          if (input.reviewKey && (!quote || input.reviewKey !== checkoutReviewKey(items, quote))) {
            throw new CheckoutReviewChangedError("Cambió el carrito o la entrega. Revisá el resumen actualizado antes de confirmar.");
          }
          if (!quote) throw new ValidationError("El método de entrega ya no está disponible.");
          if (quote.pricePending) throw new ValidationError("Este envío requiere acordar el importe antes de confirmar.");
          assertLaurilShippingAddress(quote.code, address);
          const totals = calculateOrderTotals({
            lineSubtotalsInCents: items.map(({ subtotalInCents }) => subtotalInCents),
            shippingAmountInCents: quote.amountInCents,
          });

          if (totals.totalInCents === 0n) throw new ValidationError("Los pedidos sin importe final no pueden confirmarse desde este checkout.");

          for (const item of inventoryRequirements(items)) {
            const stockReserved = calculateReservation(
              item.inventory.stockOnHand,
              item.inventory.stockReserved,
              item.quantity,
            );
            if (!(await transaction.reserveInventory({
              id: item.inventory.id,
              expectedVersion: item.inventory.version,
              stockReserved,
            }))) throw new ConflictError("El stock cambió durante la confirmación.");
          }

          const order = await transaction.createOrder({
            cartId: cart.id,
            customerId: owner.customerId,
            shippingMethodId: quote.methodId,
            checkoutKeyHash,
            ...(input.acceptedTermsVersion ? { termsVersion: purchaseTermsVersion, termsAcceptedAt: now } : {}),
            ...(input.promotionalEmailConsent ? { promotionalEmailConsent: { acceptedAt: now, version: "lauril-email-1" } } : {}),
            guestAccessTokenHash: null,
            buyer,
            shipping: {
              methodName: quote.name,
              methodType: quote.type,
              requiresAddress: quote.requiresAddress,
              recipientFirstName: address?.recipientFirstName ?? null,
              recipientLastName: address?.recipientLastName ?? null,
              phone: address?.phone ?? null,
              street: address?.street ?? null,
              streetNumber: address?.streetNumber ?? null,
              floorApartment: address?.floorApartment ?? null,
              city: address?.city ?? null,
              province: address?.province ?? null,
              postalCode: address?.postalCode ?? null,
              references: address?.references ?? null,
            },
            totals,
            paymentExpiresAt: new Date(now.getTime() + this.reservationMinutes * 60_000),
            items: items.map(toCreateOrderItem),
          });
          if (!(await transaction.convertCart(cart.id, now))) {
            throw new ConflictError("El carrito cambió durante la confirmación.");
          }
          return { order, reused: false };
        });
      } catch (error) {
        if (error instanceof ConflictError) {
          if (attempt < 2) continue;
        }
        throw error;
      }
    }
    throw new ConflictError("No se pudo confirmar el pedido después de varios intentos.");
  }

  async expirePendingOrders(now = new Date(), limit = 100): Promise<number> {
    const ids = await this.repository.listExpiredPendingOrderIds(now, limit);
    let expired = 0;
    for (const id of ids) {
      if (await this.expirePendingOrder(id, now)) expired += 1;
    }
    return expired;
  }

  async expirePendingOrder(orderId: string, now = new Date()): Promise<boolean> {
    const id = validateId(orderId);
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        return await this.repository.run(async (transaction) => {
          const order = await transaction.findPendingOrder(id);
          if (!order || order.status !== "PENDING_PAYMENT" || order.reservationReleasedAt) return false;
          if (order.paymentExpiresAt > now) return false;
          assertOrderTransition({ from: order.status, to: "CANCELLED", source: "SYSTEM" });
          for (const reservation of order.reservations) {
            if (!reservation.inventory) throw new ConflictError("No se encontró el inventario reservado.");
            const stockReserved = calculateReservationRelease(
              reservation.inventory.stockOnHand,
              reservation.inventory.stockReserved,
              reservation.quantity,
            );
            if (!(await transaction.releaseInventory({
              id: reservation.inventory.id,
              expectedVersion: reservation.inventory.version,
              stockReserved,
            }))) throw new ConflictError("El inventario cambió durante la liberación.");
          }
          return transaction.cancelExpiredOrder(id, now);
        });
      } catch (error) {
        if (!(error instanceof ConflictError) || attempt === 2) throw error;
      }
    }
    return false;
  }
}

function validateOwner(owner: CheckoutOwner): Extract<CheckoutOwner, { kind: "customer" }> {
  if (owner?.kind !== "customer") throw new UnauthorizedError("Ingresá a tu cuenta para comprar.");
  return { kind: "customer", customerId: z.uuid().parse(owner.customerId) };
}

function checkoutItems(cart: CheckoutCartRecord) {
  const items = cart.items.map(({ quantity, variant }) => {
    const components = variant.comboComponents ?? [];
    const stock = components.length ? {
      stockOnHand: Math.min(...components.map(({ inventory }) => inventory.stockOnHand - inventory.stockReserved)),
      stockReserved: 0,
    } : variant.inventory;
    if (!stock) throw new ValidationError(`La variante ${variant.sku} no posee inventario.`);
    const state = {
      productStatus: variant.product.status,
      variantActive: variant.isActive,
      priceInCents: variant.priceInCents,
      promotionalPriceInCents: variant.promotionalPriceInCents,
      stockOnHand: stock.stockOnHand,
      stockReserved: stock.stockReserved,
    } as const;
    assertCartLineCanBeSet(state, quantity);
    const unitPriceInCents = currentCartUnitPrice(state);
    return {
      productId: variant.product.id,
      productVariantId: variant.id,
      productName: variant.product.name,
      variantName: variant.name,
      sku: variant.sku,
      unitPriceInCents,
      originalUnitPriceInCents: unitPriceInCents < variant.priceInCents ? variant.priceInCents : null,
      discountBasisPoints: variant.discountPercent == null ? null : Math.round(variant.discountPercent * 100),
      quantity,
      subtotalInCents: calculateOrderLine(unitPriceInCents, quantity),
      inventories: components.length ? components.map(({ inventory }) => inventory) : variant.inventory ? [variant.inventory] : [],
      comboComponents: components.map(({ variantId, productName, fragrance }) => ({ variantId, productName, fragrance })),
      ...(variant.selectionKey ? { selectionKey: variant.selectionKey } : {}),
      netContent: variant.netContent,
    };
  });
  for (const { inventory, quantity } of inventoryRequirements(items)) {
    calculateReservation(inventory.stockOnHand, inventory.stockReserved, quantity);
  }
  return items;
}

function inventoryRequirements(items: ReturnType<typeof checkoutItems>) {
  const requirements = new Map<string, { inventory: (typeof items)[number]["inventories"][number]; quantity: number }>();
  for (const item of items) {
    for (const inventory of item.inventories) {
      const current = requirements.get(inventory.id);
      if (current) current.quantity += item.quantity;
      else requirements.set(inventory.id, { inventory, quantity: item.quantity });
    }
  }
  return [...requirements.values()].sort((left, right) => left.inventory.id.localeCompare(right.inventory.id));
}

function checkoutReviewKey(items: ReadonlyArray<OrderItemView>, quote: ShippingQuote): string {
  const lines = items.map((item) => JSON.stringify([
    item.selectionKey ?? item.sku, item.productName, item.variantName, item.quantity, item.unitPriceInCents.toString(), item.originalUnitPriceInCents?.toString(), item.discountBasisPoints,
  ])).sort();
  return hashCheckoutReview([
    purchaseTermsVersion, lines, quote.methodId, quote.name, quote.description, quote.requiresAddress, quote.amountInCents.toString(), quote.pricePending,
  ]);
}

function toOrderItemView(item: ReturnType<typeof checkoutItems>[number]) {
  return {
    productName: item.productName,
    variantName: item.variantName,
    sku: item.sku,
    unitPriceInCents: item.unitPriceInCents,
    originalUnitPriceInCents: item.originalUnitPriceInCents,
    discountBasisPoints: item.discountBasisPoints,
    quantity: item.quantity,
    subtotalInCents: item.subtotalInCents,
  };
}

function toCreateOrderItem(item: ReturnType<typeof checkoutItems>[number]) {
  return {
    productId: item.productId,
    productVariantId: item.productVariantId,
    ...(item.comboComponents.length ? { comboComponents: item.comboComponents } : {}),
    ...toOrderItemView(item),
  };
}

async function resolveAddress(
  transaction: Parameters<Parameters<OrderRepository["run"]>[0]>[0],
  owner: CheckoutOwner,
  input: ConfirmCheckoutInput,
) {
  if (input.savedAddressId) {
    if (owner.kind !== "customer") throw new ValidationError("La dirección guardada no es válida.");
    const address = await transaction.findAddress(owner.customerId, validateId(input.savedAddressId));
    if (!address) throw new NotFoundError("No se encontró la dirección seleccionada.");
    return address;
  }
  if (!input.newAddress) throw new ValidationError("Ingresá una dirección de entrega.");
  return normalizeOrderAddress(input.newAddress);
}

function assertOrderOwner(order: OrderView, owner: CheckoutOwner): void {
  const matches = owner.kind === "customer"
    ? order.customerId === owner.customerId
    : order.guestAccessTokenHash === owner.tokenHash;
  if (!matches) throw new NotFoundError("No se encontró el pedido.");
}
