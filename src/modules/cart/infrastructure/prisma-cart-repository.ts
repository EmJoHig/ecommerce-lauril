import { loadPromotionPricing } from "@/modules/promotions/infrastructure/prisma-promotion-pricing";
import { calculateAvailableStock } from "@/modules/inventory/domain/inventory";
import { readNetContent } from "@/modules/catalog/domain/net-content";
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { comboDescription } from "@/modules/catalog/domain/perfumina-diffuser-combo";
import { describeUnavailableCombo, resolveCombo } from "@/modules/catalog/infrastructure/perfumina-diffuser-combo";
import { ConflictError } from "@/shared/domain/errors";
import type {
  CartIdentity,
  CartItemRecord,
  CartRecord,
  CartRepository,
  CartTransaction,
  CartVariantRecord,
} from "../application/cart-repository";

const variantInclude = {
  product: {
    include: {
      categories: { select: { categoryId: true } },
      images: {
        orderBy: [{ sortOrder: "asc" as const }, { createdAt: "asc" as const }],
        take: 1,
      },
    },
  },
  inventory: true,
} satisfies Prisma.ProductVariantInclude;

const cartInclude = {
  items: {
    orderBy: [{ createdAt: "asc" as const }, { id: "asc" as const }],
    include: { variant: { include: variantInclude } },
  },
} satisfies Prisma.CartInclude;

type VariantRow = Prisma.ProductVariantGetPayload<{ include: typeof variantInclude }>;
type CartRow = Prisma.CartGetPayload<{ include: typeof cartInclude }>;
type Transaction = Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0];

export class PrismaCartRepository implements CartRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async findActiveByTokenHash(tokenHash: string, now: Date): Promise<CartRecord | null> {
    const cart = await this.prisma.cart.findFirst({
      where: { guestTokenHash: tokenHash, status: "ACTIVE", expiresAt: { gt: now } },
      include: cartInclude,
    });
    return cart ? mapCart(this.prisma, cart, await loadPromotionPricing(this.prisma, now)) : null;
  }

  async findActiveByCustomerId(customerId: string, now: Date): Promise<CartRecord | null> {
    const cart = await this.prisma.cart.findFirst({
      where: { customerId, status: "ACTIVE", expiresAt: { gt: now } },
      include: cartInclude,
    });
    return cart ? mapCart(this.prisma, cart, await loadPromotionPricing(this.prisma, now)) : null;
  }

  async run<T>(work: (transaction: CartTransaction) => Promise<T>): Promise<T> {
    try {
      return await this.prisma.$transaction(
        async (prismaTransaction) => work(createTransaction(prismaTransaction)),
      );
    } catch (error) {
      throw mapCartPersistenceError(error);
    }
  }
}

function createTransaction(transaction: Transaction): CartTransaction {
  let pricing: ReturnType<typeof loadPromotionPricing> | undefined;
  const getPricing = () => pricing ??= loadPromotionPricing(transaction);
  return {
    findCartByTokenHash: async (tokenHash) => {
      const cart = await transaction.cart.findFirst({
        where: { guestTokenHash: tokenHash },
        select: { id: true, guestTokenHash: true, customerId: true, status: true, expiresAt: true, version: true },
      });
      return cart ? mapIdentity(cart) : null;
    },
    findActiveCartByCustomerId: async (customerId) => {
      const cart = await transaction.cart.findFirst({
        where: { customerId, status: "ACTIVE" },
        select: { id: true, guestTokenHash: true, customerId: true, status: true, expiresAt: true, version: true },
      });
      return cart ? mapIdentity(cart) : null;
    },
    createCart: async (input) =>
      mapIdentity(
        await transaction.cart.create({
          data: {
            guestTokenHash: input.tokenHash,
            customerId: input.customerId,
            expiresAt: input.expiresAt,
          },
          select: { id: true, guestTokenHash: true, customerId: true, status: true, expiresAt: true, version: true },
        }),
      ),
    resetCart: async (input) => {
      await transaction.cartItem.deleteMany({ where: { cartId: input.id } });
      return mapIdentity(
        await transaction.cart.update({
          where: { id: input.id },
          data: {
            status: "ACTIVE",
            expiresAt: input.expiresAt,
            version: { increment: 1 },
          },
          select: { id: true, guestTokenHash: true, customerId: true, status: true, expiresAt: true, version: true },
        }),
      );
    },
    findVariant: async (selection) => {
      const { variantId, comboKey } = cartSelection(selection);
      const variant = await transaction.productVariant.findUnique({
        where: { id: variantId },
        include: variantInclude,
      });
      return variant ? mapVariant(transaction, variant, await getPricing(), comboKey) : null;
    },
    findItem: async (cartId, selection) => {
      const item = await transaction.cartItem.findFirst({
        where: { cartId, ...selectionWhere(selection) },
        include: { variant: { include: variantInclude } },
      });
      return item ? mapItem(transaction, item, await getPricing()) : null;
    },
    setItem: async (input) => {
      const { variantId, comboKey } = cartSelection(input.variantId);
      const data = { quantity: input.quantity, unitPriceSnapshotInCents: input.unitPriceSnapshotInCents };
      const updated = await transaction.cartItem.updateMany({
        where: { cartId: input.cartId, ...selectionWhere(input.variantId) }, data,
      });
      if (!updated.count) await transaction.cartItem.create({ data: { ...data, cartId: input.cartId, variantId, comboKey } });
    },
    removeItem: async (cartId, selection) => {
      const result = await transaction.cartItem.deleteMany({
        where: { cartId, ...selectionWhere(selection) },
      });
      return result.count === 1;
    },
    clearItems: async (cartId) => {
      await transaction.cartItem.deleteMany({ where: { cartId } });
    },
    assignCartToCustomer: async (input) =>
      mapIdentity(
        await transaction.cart.update({
          where: { id: input.cartId },
          data: {
            guestTokenHash: null,
            customerId: input.customerId,
            expiresAt: input.expiresAt,
            version: { increment: 1 },
          },
          select: { id: true, guestTokenHash: true, customerId: true, status: true, expiresAt: true, version: true },
        }),
      ),
    abandonCart: async (cartId, expiresAt) => {
      await transaction.cart.update({
        where: { id: cartId },
        data: { status: "ABANDONED", expiresAt, version: { increment: 1 } },
      });
    },
    touchCart: async (cartId, expiresAt) => {
      await transaction.cart.update({
        where: { id: cartId },
        data: { expiresAt, version: { increment: 1 } },
      });
    },
    readCart: async (cartId) =>
      mapCart(
        transaction,
        await transaction.cart.findUniqueOrThrow({
          where: { id: cartId },
          include: cartInclude,
        }),
        await getPricing(),
      ),
  };
}

function mapIdentity(row: {
  id: string;
  guestTokenHash: string | null;
  customerId: string | null;
  status: "ACTIVE" | "CONVERTED" | "ABANDONED";
  expiresAt: Date;
  version: number;
}): CartIdentity {
  return row;
}

type Pricing = Awaited<ReturnType<typeof loadPromotionPricing>>;

function cartSelection(selection: string) {
  const [variantId = "", ...ids] = selection.split(":");
  return { variantId, comboKey: ids.length ? ids.join(":") : null };
}

function selectionWhere(selection: string): Prisma.CartItemWhereInput {
  const { variantId, comboKey } = cartSelection(selection);
  return comboKey ? { variantId, comboKey } : {
    variantId, OR: [{ comboKey: null }, { comboKey: { isSet: false } }],
  };
}

async function mapVariant(db: Transaction, row: VariantRow, pricing: Pricing, comboKey: string | null): Promise<CartVariantRecord> {
  const isCombo = row.product.isPerfuminaDiffuserCombo === true;
  const components = isCombo && comboKey ? await resolveCombo(db, comboKey) : null;
  const image = row.product.images[0];
  return {
    id: comboKey ? [row.id, comboKey].join(":") : row.id,
    sku: row.sku,
    name: components ? comboDescription(components) : row.name,
    isActive: row.isActive && (isCombo ? Boolean(components) : !comboKey),
    priceInCents: row.priceInCents,
    ...pricing(row.productId, row.product.categories.map(({ categoryId }) => categoryId), row.priceInCents, row.promotionalPriceInCents),
    netContent: readNetContent(row.attributes),
    stockRequirements: isCombo ? (components?.map(({ variantId, availableStock }) => ({ variantId, availableStock })) ?? [])
      : row.inventory ? [{ variantId: row.id, availableStock: calculateAvailableStock(row.inventory.stockOnHand, row.inventory.stockReserved) }] : [],
    product: {
      id: row.product.id,
      name: row.product.name,
      slug: row.product.slug,
      status: row.product.status,
      image: image ? { url: image.url, altText: image.altText } : null,
    },
    inventory: isCombo ? { stockOnHand: components ? Math.min(...components.map((item) => item.availableStock)) : 0, stockReserved: 0 } : row.inventory
      ? {
          stockOnHand: row.inventory.stockOnHand,
          stockReserved: row.inventory.stockReserved,
        }
      : null,
  };
}

async function mapItem(db: Transaction, row: CartRow["items"][number], pricing: Pricing): Promise<CartItemRecord> {
  const variant = await mapVariant(db, row.variant, pricing, row.comboKey);
  return {
    id: row.id,
    variantId: variant.id,
    quantity: row.quantity,
    unitPriceSnapshotInCents: row.unitPriceSnapshotInCents,
    createdAt: row.createdAt,
    variant: row.comboKey && row.variant.product.isPerfuminaDiffuserCombo && !variant.stockRequirements?.length
      ? { ...variant, name: comboDescription(await describeUnavailableCombo(db, row.comboKey)) }
      : variant,
  };
}

async function mapCart(db: Transaction, row: CartRow, pricing: Pricing): Promise<CartRecord> {
  return {
    ...mapIdentity(row),
    items: await Promise.all(row.items.map((item) => mapItem(db, item, pricing))),
  };
}

function mapCartPersistenceError(error: unknown): Error {
  if (error instanceof Error && "code" in error && error.code === "P2034") {
    return new ConflictError(
      "El carrito cambió en otra pestaña; volvé a intentar la operación.",
    );
  }
  if (error instanceof Error && "code" in error && error.code === "P2002") {
    return new ConflictError(
      "El carrito se actualizó al mismo tiempo; volvé a intentar la operación.",
    );
  }
  return error instanceof Error ? error : new Error("Error de persistencia del carrito.");
}
