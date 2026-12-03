import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { DeliveryOptions } from "@/modules/shipping/presentation/delivery-options";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

it("ofrece consulta por código postal en ficha, carrito y checkout", () => {
  const contexts: Parameters<typeof DeliveryOptions>[0][] = [
    { slug: "papaya", variantId: "variante", quantity: 2 },
    { cartRevision: "1" },
    { cartRevision: "1", checkout: true, initialPostalCode: "1900" },
  ];
  const [product, cart, checkout] = contexts.map((props) => renderToStaticMarkup(createElement(DeliveryOptions, props)));
  for (const html of [product, cart, checkout]) {
    expect(html).toContain("Código postal");
    expect(html).toContain("Consultar entrega");
  }
  expect(checkout).toContain('value="1900"');
});
