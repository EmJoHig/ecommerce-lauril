import "server-only";

import type { StoreSettings } from "../domain/store-settings";

export const consumerComplaintUrl = "https://autogestion.produccion.gob.ar/consumidores";

export function getCommercialIdentity(settings: StoreSettings) {
  const published = process.env.STORE_COMMERCIAL_IDENTITY_PUBLISHED === "true";

  return {
    distributor: "Tecnoclean",
    owner: published ? settings.sellerName : null,
    cuit: published ? settings.sellerCuit : null,
    legalAddress: published ? settings.sellerFiscalAddress : null,
    commercialAddress: published ? process.env.STORE_COMMERCIAL_ADDRESS?.trim() || null : null,
    supportHours: process.env.STORE_SUPPORT_HOURS?.trim() || "lunes a sábado, de 9:00 a 19:00",
  };
}
