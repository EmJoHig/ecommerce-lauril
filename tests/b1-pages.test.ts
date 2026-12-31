import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ShippingMethodState } from "@/modules/shipping/domain/shipping";

vi.mock("server-only", () => ({}));
vi.mock("@/modules/store-settings/infrastructure/store-settings-composition", () => ({
  getPublicStoreSettings: async () => ({
    storeName: "Lauril",
    publicEmail: "hola@example.com",
    phone: null,
    whatsapp: null,
    businessAddress: "Tecnoclean — Punto de retiro Lauril, domicilio de prueba",
    sellerName: null,
    sellerCuit: null,
    sellerFiscalAddress: null,
    fiscalDataUrl: null,
    fiscalDataLogoUrl: null,
    instagramUrl: null,
    facebookUrl: null,
    publicDescription: null,
  }),
}));
vi.mock("@/modules/shipping/infrastructure/shipping-composition", () => ({
  getPublicShippingMethods: async (): Promise<ShippingMethodState[]> => {
    const defaults = { description: null, minimumSubtotalInCents: null, freeShippingFromInCents: null, isActive: true };
    return [
      { ...defaults, id: "method-1", code: "RETIRO_LOCAL", name: "Retiro en Tecnoclean", type: "PICKUP", costInCents: 0n, requiresAddress: false, sortOrder: 1 },
      { ...defaults, id: "method-2", code: "ENVIO_LA_PLATA", name: "Entrega en La Plata", type: "LOCAL_DELIVERY", costInCents: 250000n, requiresAddress: true, sortOrder: 2 },
      { ...defaults, id: "method-3", code: "ENVIO_BERISSO", name: "Entrega en Berisso", type: "LOCAL_DELIVERY", costInCents: 350000n, requiresAddress: true, sortOrder: 3 },
    ];
  },
}));

import CommercialInformationPage from "@/app/(store)/informacion-comercial/page";
import TermsPage from "@/app/(store)/terminos-y-condiciones/page";
import PrivacyPage from "@/app/(store)/politica-de-privacidad/page";
import ReturnsPage from "@/app/(store)/cambios-y-devoluciones/page";
import ShippingInformationPage from "@/app/(store)/envios-y-entregas/page";

describe("páginas informativas B1", () => {
  it("renderiza títulos, enlaces y contacto configurado sin datos fiscales ficticios", async () => {
    const pages = await Promise.all([
      CommercialInformationPage(), TermsPage(), PrivacyPage(), ReturnsPage(), ShippingInformationPage(),
    ]);
    const html = pages.map((page) => renderToStaticMarkup(page)).join("\n");
    for (const title of ["Información comercial", "Términos y condiciones", "Política de privacidad", "Cambios y devoluciones", "Envíos y entregas"]) {
      expect(html).toContain(title);
    }
    expect(html).toContain("mailto:hola@example.com");
    expect(html).toContain('href="/arrepentimiento"');
    expect(html).toContain("limitada a La Plata y Berisso");
    expect(html).toContain("Retiro en Tecnoclean</strong> · Tarifa base $ 0,00");
    expect(html).toContain("Entrega en La Plata</strong> · Tarifa base $ 2.500,00");
    expect(html).toContain("Entrega en Berisso</strong> · Tarifa base $ 3.500,00");
    expect(html).toContain("hasta dos días hábiles desde la acreditación");
    expect(html).toContain("hasta un día hábil adicional");
    expect(html).toContain("10 días corridos");
    expect(html).not.toContain("48 horas hábiles");
    expect(html).not.toContain("24 horas hábiles");
    expect(html).not.toContain("mediante ARCA el comprobante fiscal que corresponda");
    expect(html).not.toContain("factura electrónica C");
    expect(html).toContain("30 días corridos");
    expect(html).toContain("Lauril se hará cargo de los gastos de traslado");
    expect(html).not.toMatch(/CUIT:|Titular:|Domicilio fiscal:|Formulario 960\/D|PENDIENTE/);
    expect(html).toContain("Tecnoclean — Punto de retiro Lauril");
  });
});
