import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
import { CheckoutForm } from "@/modules/orders/presentation/checkout-form";

vi.mock("@/modules/orders/presentation/checkout-actions", () => ({ confirmCheckoutAction: vi.fn() }));
vi.mock("react", async (importOriginal) => ({
  ...await importOriginal<typeof import("react")>(),
  useActionState: () => [{ status: "error", message: "Revisá los campos indicados.", fieldErrors: { postalCode: "Código postal incorrecto" } }, vi.fn(), false],
}));

it("asocia el error al campo de dirección y reutiliza el total de la cotización", () => {
  const html = renderToStaticMarkup(createElement(CheckoutForm, {
    checkoutKey: "checkout-test",
    authenticatedBuyer: { firstName: "Persona", lastName: "Prueba", email: "b2@example.invalid", phone: "2215550101" },
    addresses: [],
    quotes: [{ methodId: "delivery", name: "Entrega en La Plata", description: null, type: "LOCAL_DELIVERY", amount: "$ 2.500,00", total: "$ 11.500,00", requiresAddress: true, reviewKey: "review-test", pricePending: false, zeroTotal: false }],
    items: [],
    itemsSubtotal: "$ 9.000,00", postalCode: "1900", savings: null, mercadoPagoAvailable: false,
  }));
  const field = /<input[^>]+name="postalCode"[^>]*>/.exec(html)?.[0] ?? "";
  const errorId = /aria-describedby="([^"]+)"/.exec(field)?.[1];
  expect(field).toContain('aria-invalid="true"');
  expect(errorId).toBeDefined();
  expect(html).toContain(`id="${errorId}">Código postal incorrecto</small>`);
  expect(html).toContain('role="alert" tabindex="-1">Revisá los campos indicados.');
  expect(html).toContain("Total</span><strong>$ 11.500,00</strong>");
  expect(html).not.toContain('name="acceptTerms"');
  expect(html).toMatch(/<button(?=[^>]*name="confirmTermsVersion")(?=[^>]*value="lauril-3")/);
  expect(html).toContain("excepcionalmente, hasta cinco días hábiles");
  expect(html).toContain("Quiero recibir ofertas y novedades por e-mail");
  expect(html).toMatch(/<input(?=[^>]*name="promotionalEmailConsent")(?![^>]*checked)/);
  expect(html).toContain('href="/terminos-y-condiciones"');
  expect(html).toContain('href="/politica-de-privacidad"');
  expect(html).toContain('href="/arrepentimiento"');
});
