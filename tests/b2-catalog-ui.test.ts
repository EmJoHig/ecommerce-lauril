import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { CatalogProduct } from "@/modules/catalog/domain/product";

vi.mock("@/shared/presentation/product-image", () => ({ ProductImage: () => createElement("span", { "data-image": "product" }) }));
vi.mock("@/modules/catalog/presentation/add-to-cart-button", () => ({ AddToCartButton: () => createElement("button", null, "Agregar al carrito") }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/modules/cart/presentation/cart-actions", () => ({ addCartItemAction: vi.fn() }));
vi.mock("@/modules/catalog/presentation/catalog-auto-form", () => ({
  CatalogAutoForm: ({ children }: { children: React.ReactNode }) => createElement("form", null, children),
  CatalogProductArea: ({ children }: { children: React.ReactNode }) => createElement("div", null, children),
}));

import { ProductCard } from "@/modules/catalog/presentation/product-card";
import { ProductDetail } from "@/modules/catalog/presentation/product-detail";
import { PublicCatalog } from "@/modules/catalog/presentation/public-catalog";
import { catalogReturnHref } from "@/modules/catalog/presentation/catalog-links";

const product: CatalogProduct = {
  id: "p1", name: "Perfume para textiles", slug: "perfume-para-textiles", shortDescription: null,
  description: null, featured: false, seoTitle: null, seoDescription: null,
  imageUrl: null, imageAlt: null, images: [], categories: [],
  variants: [
    { id: "v1", sku: "SKU1", name: "Coco", attributes: {}, priceInCents: 380000n, promotionalPriceInCents: null, currentPriceInCents: 380000n, availableStock: 3, isDefault: true },
    { id: "v2", sku: "SKU2", name: "Vainilla", attributes: {}, priceInCents: 420000n, promotionalPriceInCents: null, currentPriceInCents: 420000n, availableStock: 0, isDefault: false },
  ],
};

it("acompaña el precio Desde con la medida de la variante promocionada que lo determina", () => {
  const [first, second] = product.variants;
  const variants = [
    { ...first!, attributes: { contenidoNetoCantidad: "250", contenidoNetoUnidad: "ml" } },
    { ...second!, promotionalPriceInCents: 320000n, currentPriceInCents: 320000n,
      attributes: { contenidoNetoCantidad: "500", contenidoNetoUnidad: "ml" } },
  ];
  const html = renderToStaticMarkup(createElement(ProductCard, { product: { ...product, variants }, storeName: "Lauril" }));
  expect(html).toContain("<small>Desde</small><del>$ 4.200,00</del><strong>$ 3.200,00</strong>");
  expect(html).toContain('<small class="measure-price">500 ml · $ 6.400,00 por l</small>');
  expect(html).not.toContain("$ 15.200,00 por l");
});

describe("catálogo público B2", () => {
  it("envía productos con variantes a la elección explícita", () => {
    const html = renderToStaticMarkup(createElement(ProductCard, { product, storeName: "Lauril" }));
    expect(html).toContain("Ver variantes");
    expect(html).toContain("2 variantes");
    expect(html).not.toContain("Agregar al carrito");
  });

  it("mantiene compra directa en productos de una variante", () => {
    const html = renderToStaticMarkup(createElement(ProductCard, { product: { ...product, variants: product.variants.slice(0, 1) }, storeName: "Lauril" }));
    expect(html).toContain("Agregar al carrito");
    expect(html).not.toContain("Ver variantes");
  });

  it("muestra precios y stock por variante antes de comprar", () => {
    const html = renderToStaticMarkup(createElement(ProductDetail, {
      name: product.name, slug: product.slug, images: [],
      variants: product.variants.map((variant) => ({
        id: variant.id, sku: variant.sku, name: variant.name,
        price: `$ ${variant.currentPriceInCents / 100n}`, regularPrice: null,
        availableStock: variant.availableStock, isDefault: variant.isDefault,
      })),
    }));
    expect(html).toContain("Elegí una variante");
    expect(html).toContain("Coco");
    expect(html).toContain("Vainilla");
    expect(html).toContain("Sin stock");
    expect(html).toContain('aria-pressed="true"');
  });

  it("no crea enlaces navegables a páginas fuera de rango", () => {
    const html = renderToStaticMarkup(createElement(PublicCatalog, {
      page: { items: [], total: 24, page: 1, pageSize: 12, pageCount: 2 },
      categories: [], fragrances: [], currentFragrances: [], search: "", sort: "featured", storeName: "Lauril",
    }));
    expect(html).toContain('aria-disabled="true">← Anterior</span>');
    expect(html).toContain("Siguiente →</a>");
  });

  it("lleva la búsqueda, filtros, orden y página de la tarjeta a la vuelta al catálogo", () => {
    const html = renderToStaticMarkup(createElement(PublicCatalog, {
      page: { items: [product], total: 24, page: 2, pageSize: 12, pageCount: 2 },
      categories: [], fragrances: [], search: "perfume té", sort: "name-desc",
      currentCategory: "textiles", currentFragrances: ["coco vainilla", "bebe"], storeName: "Lauril",
    }));
    const href = /href="(\/producto\/perfume-para-textiles\?[^"]+)"/.exec(html)?.[1]?.replaceAll("&amp;", "&");
    expect(href).toBeDefined();
    const params = new URL(href!, "https://lauril.test").searchParams;
    const query = { ...Object.fromEntries(params), fragancia: params.getAll("fragancia") };
    expect(catalogReturnHref({ ...query, returnTo: "//otro.test" }))
      .toBe("/productos?buscar=perfume+t%C3%A9&orden=name-desc&categoria=textiles&fragancia=coco+vainilla&fragancia=bebe&pagina=2");
  });

  it("ofrece limpiar los filtros junto al estado sin resultados", () => {
    const html = renderToStaticMarkup(createElement(PublicCatalog, {
      page: { items: [], total: 0, page: 1, pageSize: 12, pageCount: 0 },
      categories: [], fragrances: [], currentFragrances: [], search: "sin coincidencias", sort: "featured", storeName: "Lauril",
    }));
    expect(html).toMatch(/No encontramos productos<\/h2>.*href="\/productos">Limpiar filtros<\/a>/);
    expect(html.indexOf("Limpiar filtros")).toBeLessThan(html.indexOf("catalog-filters-mobile"));
  });
});
