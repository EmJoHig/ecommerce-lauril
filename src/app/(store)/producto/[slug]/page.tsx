import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCatalogService } from "@/modules/catalog/infrastructure/catalog-composition";
import { ProductDetail } from "@/modules/catalog/presentation/product-detail";
import { catalogReturnHref } from "@/modules/catalog/presentation/catalog-links";
import { getServerEnv } from "@/shared/infrastructure/env";
import { pricePerMeasure, readNetContent } from "@/modules/catalog/domain/net-content";
import { formatMeasurePrice, formatNetContent } from "@/modules/catalog/presentation/measure-price";
import { formatMoney, moneyToDecimalString } from "@/shared/domain/money";
import { getPublicStoreSettings } from "@/modules/store-settings/infrastructure/store-settings-composition";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params; const [product, settings] = await Promise.all([getCatalogService().getProduct(slug), getPublicStoreSettings()]); if (!product) return {};
  const description = product.seoDescription ?? product.shortDescription ?? product.description ?? `Conocé ${product.name} en ${settings.storeName}.`;
  const canonical = `${getServerEnv().APP_URL}/producto/${product.slug}`;
  return { title: product.seoTitle ?? product.name, description, alternates: { canonical }, openGraph: { type: "website", title: product.seoTitle ?? product.name, description, url: canonical, images: product.images.map((image) => ({ url: image.url, alt: image.altText })) } };
}

export default async function ProductPage({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await params; const [product, settings] = await Promise.all([getCatalogService().getProduct(slug), getPublicStoreSettings()]); if (!product) notFound();
  const canonical = `${getServerEnv().APP_URL}/producto/${product.slug}`;
  const jsonLd = { "@context": "https://schema.org", "@type": "Product", name: product.name, description: product.description ?? product.shortDescription ?? undefined, image: product.images.map((image) => new URL(image.url, getServerEnv().APP_URL).toString()), category: product.categories.map((category) => category.name).join(", "), offers: product.variants.map((variant) => ({ "@type": "Offer", sku: variant.sku, name: variant.name, priceCurrency: "ARS", price: moneyToDecimalString(variant.currentPriceInCents), availability: variant.availableStock > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock", url: canonical })) };
  const returnHref = catalogReturnHref(await searchParams);
  const description = product.description && product.shortDescription && !product.description.includes(product.shortDescription)
    ? `${product.shortDescription}\n\n${product.description}`
    : product.description ?? product.shortDescription;
  const variants = product.variants.map((variant) => {
    const content = readNetContent(variant.attributes);
    return {
      id: variant.id, sku: variant.sku, name: variant.name,
      price: formatMoney(variant.currentPriceInCents),
      regularPrice: variant.promotionalPriceInCents === null ? null : formatMoney(variant.priceInCents),
      discountPercent: variant.discountPercent ?? null,
      measurePrice: formatMeasurePrice(pricePerMeasure(variant.currentPriceInCents, content)),
      netContent: formatNetContent(content),
      availableStock: variant.availableStock, isDefault: variant.isDefault,
    };
  });
  return <section className="product-detail section"><script dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} type="application/ld+json" /><div className="product-detail__heading"><Link className="text-link" href={returnHref}>← Volver al catálogo</Link><p className="eyebrow">{product.categories.map((category) => category.name).join(" · ") || settings.storeName}</p><h1>{product.name}</h1></div><ProductDetail comboOptions={product.comboOptions} description={description} images={product.images} name={product.name} slug={product.slug} variants={variants} /></section>;
}
