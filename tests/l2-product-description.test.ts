import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/modules/catalog/infrastructure/catalog-composition", () => ({
  getCatalogService: () => ({ getProduct: async () => ({
    name: "Perfumina", slug: "perfumina", shortDescription: "Fragancia floral",
    description: "Fabricante: ejemplo. Advertencia: uso externo.",
    images: [], categories: [], variants: [],
  }) }),
}));
vi.mock("@/modules/store-settings/infrastructure/store-settings-composition", () => ({
  getPublicStoreSettings: async () => ({ storeName: "Lauril" }),
}));
vi.mock("@/shared/infrastructure/env", () => ({ getServerEnv: () => ({ APP_URL: "https://example.invalid" }) }));
vi.mock("@/modules/catalog/presentation/product-detail", () => ({
  ProductDetail: ({ description }: { description: string }) => createElement("p", null, description),
}));

import ProductPage from "@/app/(store)/producto/[slug]/page";

it("conserva la descripción comercial al agregar información de etiqueta", async () => {
  const element = await ProductPage({ params: Promise.resolve({ slug: "perfumina" }), searchParams: Promise.resolve({}) });
  const html = renderToStaticMarkup(element);
  expect(html).toContain("Fragancia floral");
  expect(html).toContain("Fabricante: ejemplo. Advertencia: uso externo.");
});
