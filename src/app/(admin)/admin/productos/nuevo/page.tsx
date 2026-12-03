import { comboSlug } from "@/modules/catalog/domain/perfumina-diffuser-combo";
import { requireAdmin } from "@/modules/auth/presentation/session";
import { getCatalogAdminService } from "@/modules/catalog/infrastructure/catalog-admin-composition";
import { ProductForm, type ProductFormModel } from "@/modules/catalog/presentation/product-form";

export const dynamic = "force-dynamic";
export default async function NewProductPage({ searchParams }: { searchParams: Promise<{ combo?: string }> }) {
  await requireAdmin("catalog.write");
  const categories = await getCatalogAdminService().listCategories();
  const isCombo = (await searchParams).combo === "1";
  const initial: ProductFormModel = { isCombo, name: isCombo ? "Combo Perfumina + Difusor" : "", slug: isCombo ? comboSlug : "", shortDescription: isCombo ? "Incluye una perfumina y un difusor, con fragancias a elección." : "", description: "", status: "DRAFT", featured: false, categoryIds: [], images: [], variants: [{ clientId: "new-default", sku: isCombo ? "COMBO-PERF-DIF" : "", name: "Única", price: isCombo ? "10000" : "", measurePriceExempt: isCombo, promotionalPrice: "", cost: "", isDefault: true, isActive: true, initialStock: 0, stockOnHand: 0, stockReserved: 0, minimumStock: 0 }] };
  return <><div className="admin-heading"><div><p className="eyebrow">Catálogo</p><h1>{isCombo ? "Nuevo combo" : "Nuevo producto"}</h1><p>{isCombo ? "Creá el combo como borrador. La disponibilidad se calcula a partir de sus componentes." : "Configurá el producto, sus variantes y el stock inicial."}</p></div></div><ProductForm categories={categories.map(({ id, name, isActive }) => ({ id, name, isActive }))} initial={initial} /></>;
}
