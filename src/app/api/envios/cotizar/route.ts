import { NextResponse } from "next/server";
import { getRequestCart } from "@/modules/cart/presentation/cart-query";
import { MAX_CART_ITEM_QUANTITY } from "@/modules/cart/domain/cart";
import { getCatalogService } from "@/modules/catalog/infrastructure/catalog-composition";
import { getShippingProvider } from "@/modules/shipping/infrastructure/shipping-composition";
import { normalizePostalCode } from "@/modules/shipping/domain/shipping";
import { formatMoney } from "@/shared/domain/money";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const postalCode = normalizePostalCode((params.get("cp") ?? "").slice(0, 20));
  if (!postalCode) return NextResponse.json({ message: "Ingresá un código postal argentino válido." }, { status: 400 });

  const slug = params.get("producto");
  let subtotal: bigint;
  if (slug) {
    const quantity = Number(params.get("cantidad"));
    const product = await getCatalogService().getProduct(slug);
    const variant = product?.variants.find(({ id }) => id === params.get("variante"));
    if (!variant || !Number.isInteger(quantity) || quantity < 1 || quantity > Math.min(variant.availableStock, MAX_CART_ITEM_QUANTITY)) {
      return NextResponse.json({ message: "Revisá la variante y la cantidad para cotizar el envío." }, { status: 400 });
    }
    subtotal = variant.currentPriceInCents * BigInt(quantity);
  } else {
    const cart = await getRequestCart();
    if (!cart.items.length || cart.hasIssues) {
      return NextResponse.json({ message: "Revisá el carrito para cotizar el envío." }, { status: 400 });
    }
    subtotal = cart.subtotalInCents;
  }

  const quotes = await getShippingProvider().quoteAll(subtotal, postalCode);
  const response = NextResponse.json({
    postalCode,
    methods: quotes.map(({ methodId, name, type, description, amountInCents, pricePending }) => ({
      methodId, name, type, description,
      amount: pricePending ? "A coordinar" : amountInCents === 0n ? "Gratis" : formatMoney(amountInCents),
    })),
  }, { headers: { "Cache-Control": "private, no-store" } });
  response.cookies.set("lauril_cp", postalCode, {
    sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30,
    secure: new URL(request.url).protocol === "https:",
  });
  return response;
}
