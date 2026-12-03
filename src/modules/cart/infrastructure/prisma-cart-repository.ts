import { loadPromotionPricing } from "@/modules/promotions/infrastructure/prisma-promotion-pricing";
import { readNetContent } from "@/modules/catalog/domain/net-content";
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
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
    return cart ? mapCart(cart, await loadPromotionPricing(this.prisma, now)) : null;
  }

  async findActiveByCustomerId(customerId: string, now: Date): Promise<CartRecord | null> {
    const cart = await this.prisma.cart.findFirst({
      where: { customerId, status: "ACTIVE", expiresAt: { gt: now } },
      include: cartInclude,
    });
    return cart ? mapCart(cart, await loadPromotionPricing(this.prisma, now)) : null;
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
    findVariant: async (variantId) => {
      const variant = await transaction.productVariant.findUnique({
        where: { id: variantId },
        include: variantInclude,
      });
      return variant ? mapVariant(variant, await getPricing()) : null;
    },
    findItem: async (cartId, variantId) => {
      const item = await transaction.cartItem.findUnique({
        where: { cartId_variantId: { cartId, variantId } },
        include: { variant: { include: variantInclude } },
      });
      return item ? mapItem(item, await getPricing()) : null;
    },
    setItem: async (input) => {
      await transaction.cartItem.upsert({
        where: {
          cartId_variantId: {
            cartId: input.cartId,
            variantId: input.variantId,
          },
        },
        update: {
          quantity: input.quantity,
          unitPriceSnapshotInCents: input.unitPriceSnapshotInCents,
        },
        create: input,
      });
    },
    removeItem: async (cartId, variantId) => {
      const result = await transaction.cartItem.deleteMany({
        where: { cartId, variantId },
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

function mapVariant(row: VariantRow, pricing: Pricing): CartVariantRecord {
  const image = row.product.images[0];
  return {
    id: row.id,
    sku: row.sku,
    name: row.name,
    isActive: row.isActive,
    priceInCents: row.priceInCents,
    ...pricing(row.productId, row.product.categories.map(({ categoryId }) => categoryId), row.priceInCents, row.promotionalPriceInCents),
    netContent: readNetContent(row.attributes),
    product: {
      id: row.product.id,
      name: row.product.name,
      slug: row.product.slug,
      status: row.product.status,
      image: image ? { url: image.url, altText: image.altText } : null,
    },
    inventory: row.inventory
      ? {
          stockOnHand: row.inventory.stockOnHand,
          stockReserved: row.inventory.stockReserved,
        }
      : null,
  };
}

function mapItem(row: CartRow["items"][number], pricing: Pricing): CartItemRecord {
  return {
    id: row.id,
    variantId: row.variantId,
    quantity: row.quantity,
    unitPriceSnapshotInCents: row.unitPriceSnapshotInCents,
    createdAt: row.createdAt,
    variant: mapVariant(row.variant, pricing),
  };
}

function mapCart(row: CartRow, pricing: Pricing): CartRecord {
  return {
    ...mapIdentity(row),
    items: row.items.map((item) => mapItem(item, pricing)),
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
