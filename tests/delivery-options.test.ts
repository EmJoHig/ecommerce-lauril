import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ShippingMethodState } from "@/modules/shipping/domain/shipping";
import { formatMoney } from "@/shared/domain/money";

const mocks = vi.hoisted(() => ({ listActive: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/shared/infrastructure/prisma", () => ({ getPrisma: () => ({}) }));
vi.mock("@/modules/shipping/infrastructure/prisma-shipping-repository", () => ({
  PrismaShippingRepository: class { listActive = mocks.listActive; },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/modules/cart/presentation/cart-actions", () => ({ addCartItemAction: vi.fn() }));
vi.mock("@/modules/cart/presentation/cart-controls", () => ({
  CartQuantityControl: () => null, RemoveCartItemButton: () => null,
}));
vi.mock("@/shared/presentation/product-image", () => ({ ProductImage: () => null }));

import { DeliveryOptions } from "@/modules/shipping/presentation/delivery-options";
import { ProductDetail } from "@/modules/catalog/presentation/product-detail";
import { CartDrawer } from "@/modules/cart/presentation/cart-drawer";

const methods: ShippingMethodState[] = [
  { id: "pickup", code: "RETIRO_LOCAL", name: "Retiro en Tecnoclean", type: "PICKUP", costInCents: 0n, requiresAddress: false },
  { id: "plata", code: "ENVIO_LA_PLATA", name: "Envío a La Plata", type: "LOCAL_DELIVERY", costInCents: 250000n, requiresAddress: true },
  { id: "berisso", code: "ENVIO_BERISSO", name: "Envío a Berisso", type: "LOCAL_DELIVERY", costInCents: 350000n, requiresAddress: true },
].map((method) => ({ ...method, description: null, minimumSubtotalInCents: null, freeShippingFromInCents: null, isActive: true, sortOrder: 0 })) as ShippingMethodState[];

describe("public delivery information", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listActive.mockResolvedValue(methods);
  });

  it("muestra en producto los nombres y costos obtenidos de métodos admitidos B1", async () => {
    const html = renderToStaticMarkup(createElement(ProductDetail, {
      name: "Producto", images: [],
      variants: [{ id: "variant", sku: "SKU", name: "Única", price: "$ 4.500", regularPrice: null, availableStock: 2, isDefault: true }],
      deliveryOptions: await DeliveryOptions(),
    }));
    expect(mocks.listActive).toHaveBeenCalledOnce();
    expect(html).toContain("Retiro en Tecnoclean");
    expect(html).toContain("Gratuito");
    for (const method of methods.slice(1)) {
      expect(html).toContain(method.name);
      expect(html).toContain(formatMoney(method.costInCents));
    }
    expect(html).not.toContain("Código postal");
  });

  it("refleja cambios de nombre y excluye inactivos, heredados y tarifas incompatibles", async () => {
    mocks.listActive.mockResolvedValue([
      { ...methods[0]!, name: "Punto de retiro actualizado" },
      { ...methods[1]!, isActive: false },
      { ...methods[2]!, costInCents: 100n },
      { ...methods[2]!, code: "ENVIO_FIJO", name: "Envío nacional" },
    ]);
    const html = renderToStaticMarkup(await DeliveryOptions());
    expect(html).toContain("Punto de retiro actualizado");
    expect(html).not.toContain("Retiro en Tecnoclean");
    expect(html).not.toContain("Envío a La Plata");
    expect(html).not.toContain("Envío a Berisso");
    expect(html).not.toContain("Envío nacional");
    mocks.listActive.mockResolvedValue([]);
    expect(renderToStaticMarkup(await DeliveryOptions())).toContain("No hay modalidades de entrega disponibles");
  });

  it("reemplaza la calculadora del carrito lateral por las mismas modalidades", async () => {
    const html = renderToStaticMarkup(createElement(CartDrawer, {
      deliveryOptions: await DeliveryOptions(),
      cart: { itemCount: 1, subtotal: "$ 4.500", hasIssues: false, items: [{
        id: "item", variantId: "variant", productSlug: "producto", productName: "Producto", variantName: "Única",
        imageUrl: null, imageAlt: "Producto", quantity: 1, availableStock: 2, unitPrice: "$ 4.500",
        lineSubtotal: "$ 4.500", availability: "AVAILABLE", availabilityMessage: null,
      }] },
    }));
    expect(html).toContain("Modalidades de entrega");
    expect(html).toContain("Envío a Berisso");
    expect(html).not.toContain("drawer-postcode");
    expect(html).not.toContain("Calcular");
    expect(html).not.toContain("cotización por código postal");
  });
});
