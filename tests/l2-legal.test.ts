import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { WithdrawalForm } from "@/app/(store)/arrepentimiento/form";
import { getCommercialIdentity } from "@/modules/store-settings/infrastructure/commercial-identity";
import type { StoreSettings } from "@/modules/store-settings/domain/store-settings";

vi.mock("server-only", () => ({}));
vi.mock("@/app/(store)/arrepentimiento/action", () => ({ submitWithdrawalRequest: vi.fn() }));
vi.mock("react", async (importOriginal) => ({
  ...await importOriginal<typeof import("react")>(),
  useActionState: () => [{ status: "success", message: "Solicitud recibida", code: "ARR-PRUEBA" }, vi.fn(), false],
}));

afterEach(() => vi.unstubAllEnvs());

it("publica la identidad comercial solo con habilitación explícita", () => {
  const settings = {
    storeName: "Lauril", publicEmail: "atencion@example.invalid", phone: null, whatsapp: null,
    businessAddress: "Punto de retiro de prueba", sellerName: "Titular de prueba", sellerCuit: "20000000001",
    sellerFiscalAddress: "Domicilio de prueba", fiscalDataUrl: null, fiscalDataLogoUrl: null,
    instagramUrl: null, facebookUrl: null, publicDescription: null,
  } satisfies StoreSettings;
  vi.stubEnv("STORE_COMMERCIAL_ADDRESS", "Comercio de prueba");
  vi.stubEnv("STORE_COMMERCIAL_IDENTITY_PUBLISHED", "false");
  expect(getCommercialIdentity(settings)).toMatchObject({
    distributor: "Tecnoclean", owner: null, cuit: null, legalAddress: null, commercialAddress: null,
  });
  vi.stubEnv("STORE_COMMERCIAL_IDENTITY_PUBLISHED", "true");
  expect(getCommercialIdentity(settings)).toMatchObject({
    owner: settings.sellerName, cuit: settings.sellerCuit,
    legalAddress: settings.sellerFiscalAddress, commercialAddress: "Comercio de prueba",
  });
});

it("muestra una constancia de arrepentimiento guardable en el mismo medio", () => {
  const html = renderToStaticMarkup(createElement(WithdrawalForm, { requestKey: "unused" }));
  expect(html).toContain("ARR-PRUEBA");
  expect(html).toContain("Imprimir o guardar en PDF");
  expect(html).not.toContain("name=\"orderNumber\"");
});
