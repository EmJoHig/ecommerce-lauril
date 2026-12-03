import { describe, expect, it, afterAll } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import { CartService } from "@/modules/cart/application/cart-service";
import { PrismaCartRepository } from "@/modules/cart/infrastructure/prisma-cart-repository";
import { CatalogPriceService, calculatePriceChange } from "@/modules/catalog/application/catalog-price-service";
import { comboSlug } from "@/modules/catalog/domain/perfumina-diffuser-combo";
import { PrismaCatalogAdminRepository } from "@/modules/catalog/infrastructure/prisma-catalog-admin-repository";
import { PrismaCatalogPriceRepository } from "@/modules/catalog/infrastructure/prisma-catalog-price-repository";
import { PrismaProductCatalogRepository } from "@/modules/catalog/infrastructure/prisma-product-catalog-repository";
import { RecordInventoryMovement } from "@/modules/inventory/application/record-inventory-movement";
import { PrismaInventoryAdminRepository } from "@/modules/inventory/infrastructure/prisma-inventory-admin-repository";
import { PrismaInventoryUnitOfWork } from "@/modules/inventory/infrastructure/prisma-inventory-unit-of-work";
import { CheckoutService } from "@/modules/orders/application/checkout-service";
import { createCheckoutKey } from "@/modules/orders/domain/checkout-key";
import { PrismaOrderAdminRepository } from "@/modules/orders/infrastructure/prisma-order-admin-repository";
import { PrismaOrderRepository } from "@/modules/orders/infrastructure/prisma-order-repository";
import { FinalizeMercadoPagoPayment } from "@/modules/payments/application/finalize-mercado-pago-payment";
import { mercadoPagoExternalReference } from "@/modules/payments/application/mercado-pago-reference";
import { PrismaPaymentConfirmationUnitOfWork } from "@/modules/payments/infrastructure/prisma-payment-confirmation-unit-of-work";
import { CustomShippingProvider } from "@/modules/shipping/application/custom-shipping-provider";
import { PrismaShippingRepository } from "@/modules/shipping/infrastructure/prisma-shipping-repository";

it("redondea aumentos porcentuales al centavo y conserva la precisión de importes fijos", () => {
  expect(calculatePriceChange(105n, "percent", 1000n)).toBe(116n);
  expect(calculatePriceChange(100049n, "fixed", 50000n)).toBe(150049n);
  expect(calculatePriceChange(150049n, "absolute", 119900n)).toBe(119900n);
  expect(() => calculatePriceChange(9223372036854775807n, "fixed", 1n)).toThrow("máximo");
});

const uri = process.env.LAURIL_MANAGEMENT_TEST_URI;
const isIsolated = uri !== undefined && /^mongodb:\/\/127\.0\.0\.1:\d+\/lauril_management_test(?:\?directConnection=true)?$/.test(uri);

describe.skipIf(!isIsolated)("gestión administrativa y combos con MongoDB local", () => {
  const db = new PrismaClient({ datasourceUrl: uri ?? "mongodb://127.0.0.1:1/lauril_management_test" });
  const cart = new CartService(new PrismaCartRepository(db));
  const checkout = new CheckoutService(new PrismaOrderRepository(db), new CustomShippingProvider(new PrismaShippingRepository(db)));
  const inventoryAdmin = new PrismaInventoryAdminRepository(db);
  const inv = new RecordInventoryMovement(new PrismaInventoryUnitOfWork(db));
  const pricingRepository = new PrismaCatalogPriceRepository(db);
  const prices = new CatalogPriceService(pricingRepository);

  afterAll(() => db.$disconnect());

  async function createCustomer() {
    return db.customer.create({ data: {
      phone: "2215550101",
      user: { create: { firstName: "Ana", lastName: "Prueba", email: `${crypto.randomUUID()}@example.test`, passwordHash: "fixture" } },
    } });
  }

  async function component(categoryId: string, fragrance: string, stock: number) {
    const slug = crypto.randomUUID();
    const product = await db.product.create({ data: {
      slug, name: fragrance, status: "ACTIVE", categories: { create: { categoryId } },
      variants: { create: { sku: slug, name: fragrance, priceInCents: 80000n, attributes: { fragancia: fragrance },
        isDefault: true, inventory: { create: { stockOnHand: stock } } } },
    }, include: { variants: { include: { inventory: true } } } });
    const variant = product.variants[0]!;
    return { ...variant, inventory: variant.inventory! };
  }

  async function comboFixture() {
    const [perfuminas, difusores] = await Promise.all(["perfuminas", "difusores"].map((slug) =>
      db.category.upsert({ where: { slug }, create: { slug, name: slug }, update: {} })));
    const [papaya, lavender, rose, empty] = await Promise.all([
      component(perfuminas!.id, "Papaya", 5), component(difusores!.id, "Lavanda", 3),
      component(difusores!.id, "Rosa", 2), component(difusores!.id, "Agotada", 0),
    ]);
    const product = await db.product.upsert({
      where: { slug: comboSlug }, update: {},
      create: { name: "Combo Perfumina + Difusor", slug: comboSlug, status: "ACTIVE", isPerfuminaDiffuserCombo: true,
        variants: { create: { sku: "COMBO-TEST", name: "Única", priceInCents: 1000000n, isDefault: true } } },
      include: { variants: true },
    });
    const combo = product.variants[0]!;
    const key = (first = papaya, second = lavender) => [combo.id, first.id, second.id].join(":");
    const shipping = await db.shippingMethod.upsert({
      where: { code: "LAB_PICKUP" }, update: {},
      create: { code: "LAB_PICKUP", type: "PICKUP", name: "Retiro de prueba", requiresAddress: false },
    });
    const confirm = (customerId: string) => checkout.confirm({ owner: { kind: "customer", customerId }, shippingMethodId: shipping.id, checkoutKey: createCheckoutKey() });
    return { papaya, lavender, rose, empty, combo, key, confirm };
  }

  it("actualiza stock individual y toda una categoría paginada de forma atómica", async () => {
    const slug = crypto.randomUUID();
    const category = await db.category.create({ data: { name: "Stock lote", slug } });
    const rows = await Promise.all(Array.from({ length: 4 }, (_, index) => component(category.id, `Variante ${index}`, 5)));
    const outsider = await component((await db.category.create({ data: { slug: crypto.randomUUID(), name: "Otra" } })).id, "Otra", 5);
    const actor = (await createCustomer()).userId;
    const page = await inventoryAdmin.listInventory({ categoryId: category.id, page: 1, pageSize: 2, sort: "updated-desc" });
    expect(page.items).toHaveLength(2);
    const ids = await inventoryAdmin.inventoryIdsInCategory(category.id);
    expect(ids).toHaveLength(4);
    await inv.setStock([rows[0]!.inventory.id], 0, actor);
    await inv.setStock(ids, 12, actor);
    const contested = [...ids].sort()[3]!;
    await db.inventory.update({ where: { id: contested }, data: { stockReserved: 2 } });
    await expect(inv.setStock(ids, 0, actor)).rejects.toThrow();
    const inventories = await db.inventory.findMany({ where: { id: { in: [...ids, outsider.inventory.id] } } });
    expect(inventories.filter(({ id }) => ids.includes(id)).every(({ stockOnHand }) => stockOnHand === 12)).toBe(true);
    expect(inventories.find(({ id }) => id === outsider.inventory.id)?.stockOnHand).toBe(5);
    expect(await db.inventoryMovement.count({ where: { inventoryId: { in: ids }, type: "ADJUSTMENT" } })).toBe(5);
  });

  it("previsualiza y guarda precios por categoría o variante y rechaza confirmaciones obsoletas", async () => {
    const category = await db.category.create({ data: { name: "Precios lote", slug: crypto.randomUUID() } });
    const a = await component(category.id, "A", 4);
    const b = await component(category.id, "B", 5);
    await db.productVariant.update({ where: { id: a.id }, data: { promotionalPriceInCents: 70000n } });
    const actor = (await createCustomer()).userId;
    const change = { mode: "percent", amount: "10" } as const;
    const preview = await prices.preview(await pricingRepository.categoryIds(category.id), change);
    expect(preview.map(({ priceInCents, nextPriceInCents }) => [priceInCents, nextPriceInCents])).toEqual([[80000n, 88000n], [80000n, 88000n]]);
    await expect(prices.save(preview, change, actor)).resolves.toBe(2);
    await expect(prices.save(preview, change, actor)).rejects.toThrow("vista previa");
    const absolute = { mode: "absolute", amount: "950,50" } as const;
    await prices.save(await prices.preview([b.id], absolute), absolute, actor);
    await expect(prices.preview([a.id], { mode: "absolute", amount: "600" })).rejects.toThrow("promocional");
    expect(await pricingRepository.findVariants([a.id, b.id])).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: a.id, priceInCents: 88000n, promotionalPriceInCents: 70000n }),
      expect.objectContaining({ id: b.id, priceInCents: 95050n }),
    ]));
  });

  it("exige ambas fragancias, mantiene combinaciones separadas y excluye stock independiente", async () => {
    const { combo, papaya, lavender, rose, empty, key } = await comboFixture();
    const user = await createCustomer();
    const add = (variantId: string, quantity = 1) => cart.addCustomerItem({ customerId: user.id, variantId, quantity });
    const listing = await new PrismaProductCatalogRepository(db).findBySlug(comboSlug);
    expect(listing?.comboOptions?.[1]?.map(({ variantId }) => variantId)).not.toContain(empty.id);
    await expect(add(combo.id)).rejects.toThrow();
    await expect(add(key(lavender, papaya))).rejects.toThrow();
    await expect(add(key(papaya, empty))).rejects.toThrow();
    await expect(add(key(), 4)).rejects.toThrow();
    await add(key(), 2);
    await add(key());
    await add(key(papaya, rose));
    await expect(add(papaya.id, 2)).rejects.toThrow();
    const reloaded = await new CartService(new PrismaCartRepository(db)).getCustomerCart(user.id);
    expect(reloaded.items).toEqual(expect.arrayContaining([
      expect.objectContaining({ variantId: key(), quantity: 3, unitPriceInCents: 1000000n, variantName: "Perfumina: Papaya · Difusor: Lavanda" }),
      expect.objectContaining({ variantId: key(papaya, rose), quantity: 1 }),
    ]));
    expect(reloaded.items).toHaveLength(2);
    expect(await db.inventory.findUnique({ where: { variantId: combo.id } })).toBeNull();
    expect((await new PrismaCatalogAdminRepository(db).findProduct(combo.productId))?.variants[0]?.stockAvailable).toBeGreaterThanOrEqual(3);
  });

  it("reserva, vende una sola vez y conserva los snapshots históricos con stock compartido", async () => {
    const { papaya, lavender, rose, key, confirm } = await comboFixture();
    const user = await createCustomer();
    for (const [variantId, quantity] of [[key(), 2], [key(papaya, rose), 1], [papaya.id, 1]] as const) {
      await cart.addCustomerItem({ customerId: user.id, variantId, quantity });
    }
    const prepared = await checkout.prepare({ kind: "customer", customerId: user.id });
    expect(prepared.itemsSubtotalInCents).toBe(3080000n);
    expect(prepared.items[0]?.variantName).toContain("Lavanda");
    const { order } = await confirm(user.id);
    const inventory = (id: string) => db.inventory.findUniqueOrThrow({ where: { id } });
    expect((await inventory(papaya.inventory.id)).stockReserved).toBe(4);
    expect((await inventory(lavender.inventory.id)).stockReserved).toBe(2);
    const attempt = await db.paymentAttempt.create({ data: {
      orderId: order.id, provider: "MERCADO_PAGO", attemptNumber: 1, currency: "ARS",
      idempotencyKey: crypto.randomUUID(), amountInCents: order.totalInCents, providerResourceId: order.id,
    } });
    const unavailable = async () => { throw new Error("No se permiten llamadas financieras en la prueba."); };
    const finalize = new FinalizeMercadoPagoPayment(
      { createCheckout: unavailable, getPaymentState: unavailable, refundOrder: unavailable },
      new PrismaPaymentConfirmationUnitOfWork(db),
    );
    const now = new Date();
    const state = {
      provider: "MERCADO_PAGO", providerResourceId: order.id, providerStatus: "processed", providerStatusDetail: "accredited",
      currency: "ARS", externalReference: mercadoPagoExternalReference(order.number, 1),
      totalAmountInCents: order.totalInCents, totalPaidAmountInCents: order.totalInCents, approvedAt: now,
      rejectedAt: null, refundedAmountInCents: 0n, paymentTransactionId: "simulado",
    } as const;
    expect((await finalize.execute(attempt.id, state, now)).kind).toBe("approved");
    expect((await finalize.execute(attempt.id, state, now)).kind).toBe("duplicate");
    expect(await inventory(papaya.inventory.id)).toMatchObject({ stockReserved: 0, stockOnHand: 1 });
    expect(await inventory(lavender.inventory.id)).toMatchObject({ stockReserved: 0, stockOnHand: 1 });
    expect(await inventory(rose.inventory.id)).toMatchObject({ stockReserved: 0, stockOnHand: 1 });
    expect(await db.inventoryMovement.count({ where: { referenceId: order.id, type: "SALE" } })).toBe(3);
    await db.product.update({ where: { id: papaya.productId }, data: { name: "Renombrada" } });
    const saved = await new PrismaOrderAdminRepository(db).find(order.id);
    expect(saved?.status).toBe("PAID");
    expect(saved?.items.find((item) => item.variantName.includes("Lavanda"))?.comboComponents).toEqual([
      { variantId: papaya.id, productName: "Papaya", fragrance: "Papaya" },
      { variantId: lavender.id, productName: "Lavanda", fragrance: "Lavanda" },
    ]);
  });

  it("evita sobreventa concurrente y libera ambos componentes al cancelar o vencer", async () => {
    const { papaya, lavender, key, confirm } = await comboFixture();
    const [first, second] = await Promise.all([createCustomer(), createCustomer()]);
    for (const user of [first, second]) await cart.addCustomerItem({ customerId: user.id, variantId: key(), quantity: 2 });
    const results = await Promise.allSettled([confirm(first.id), confirm(second.id)]);
    const successful = results.filter((item) => item.status === "fulfilled");
    expect(successful).toHaveLength(1);
    const order = successful[0]!.value.order;
    const admin = new PrismaOrderAdminRepository(db);
    const command = { orderId: order.id, actorUserId: first.userId, reason: "Cancelación de prueba", changedAt: new Date() };
    await expect(admin.cancelPending(command)).resolves.toMatchObject({ changed: true });
    await expect(admin.cancelPending(command)).resolves.toMatchObject({ changed: false });
    const remaining = results[0]?.status === "rejected" ? first : second;
    const next = (await confirm(remaining.id)).order;
    await expect(checkout.expirePendingOrder(next.id, new Date(next.paymentExpiresAt.getTime() + 1000))).resolves.toBe(true);
    const inventories = await db.inventory.findMany({ where: { variantId: { in: [papaya.id, lavender.id] } } });
    expect(inventories.map(({ stockReserved }) => stockReserved)).toEqual([0, 0]);
    expect(await db.inventoryMovement.count({ where: { referenceId: { in: [order.id, next.id] }, type: "SALE" } })).toBe(0);
  });
});
