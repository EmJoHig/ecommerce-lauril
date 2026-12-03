import { getCatalogService } from "@/modules/catalog/infrastructure/catalog-composition";

export async function GET(request: Request) {
  const search = new URL(request.url).searchParams.get("q")?.trim() ?? "";
  if (search.length < 2) return Response.json([]);
  const products = await getCatalogService().listProducts({ search, limit: 5 });
  return Response.json(products.map(({ name, slug, imageUrl, imageAlt }) => ({
    name, slug, imageUrl, imageAlt: imageAlt ?? name,
  })));
}
