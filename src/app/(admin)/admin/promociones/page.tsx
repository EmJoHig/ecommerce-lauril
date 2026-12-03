import { PromotionDeleteButton } from "@/modules/promotions/presentation/promotion-delete-button";
import { AdminActionButton, AdminActionLink } from "@/modules/admin/presentation/admin-action-icon";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/modules/auth/presentation/session";
import { listPromotions, listPromotionTargets } from "@/modules/promotions/infrastructure/prisma-promotion-admin";
import { changePromotionAction } from "@/modules/promotions/presentation/promotion-actions";
import { PromotionForm } from "@/modules/promotions/presentation/promotion-form";
import { formatMoney, formatMoneyInput } from "@/shared/domain/money";

export const dynamic = "force-dynamic";

const date = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Argentina/Buenos_Aires", dateStyle: "short", timeStyle: "short",
});

export default async function PromotionsPage({ searchParams }: { searchParams: Promise<{ editar?: string; guardado?: string; error?: string }> }) {
  await requireAdmin("catalog.write");
  const query = await searchParams;
  const promotions = await listPromotions();
  const selected = promotions.find(({ id }) => id === query.editar);
  if (query.editar && query.editar !== "nueva" && !selected) notFound();
  const [products, categories] = query.editar ? await listPromotionTargets() : [[], []];
  const now = new Date();

  return <>
    <div className="admin-heading"><h1>Promociones</h1><Link className="button button--dark" href="/admin/promociones?editar=nueva">Nueva promoción</Link></div>
    {query.guardado ? <p className="form-success" role="status">Cambios guardados.</p> : null}
    {query.error ? <p className="form-error" role="alert">La promoción ya no está disponible.</p> : null}
    {query.editar ? <PromotionForm key={query.editar} products={products} categories={categories} initial={{
      id: selected?.id, name: selected?.name ?? "", scope: selected?.scope ?? "PRODUCTS",
      type: selected?.type ?? "PERCENTAGE", value: selected ? formatMoneyInput(selected.value) : "",
      startsAt: selected?.startsAt ? date.format(selected.startsAt).replace(" ", "T") : "",
      endsAt: selected?.endsAt ? date.format(selected.endsAt).replace(" ", "T") : "",
      categoryId: selected?.categoryId ?? null, productIds: selected?.productIds ?? [], isActive: selected?.isActive ?? false,
    }} /> : <section className="admin-panel admin-table-wrap">
      {promotions.length ? <table className="admin-table"><thead><tr><th>Promoción</th><th>Alcance</th><th>Descuento</th><th>Estado</th><th>Acciones</th></tr></thead>
        <tbody>{promotions.map((promotion) => <tr key={promotion.id}>
          <td><strong>{promotion.name}</strong>{promotion.startsAt || promotion.endsAt ? <small>{promotion.startsAt ? `Desde ${date.format(promotion.startsAt)}` : ""} {promotion.endsAt ? `Hasta ${date.format(promotion.endsAt)}` : ""}</small> : null}</td>
          <td>{promotion.scope === "ALL" ? "Toda la tienda" : promotion.scope === "CATEGORY" ? "Categoría" : `${promotion.productIds.length} producto(s)`}</td>
          <td>{promotion.type === "PERCENTAGE" ? `${formatMoneyInput(promotion.value)} %` : formatMoney(promotion.value)}</td>
          <td>{!promotion.isActive ? "Inactiva" : promotion.endsAt && promotion.endsAt <= now ? "Vencida" : promotion.startsAt && promotion.startsAt > now ? "Programada" : "Vigente"}</td>
          <td><div className="table-actions">
            <AdminActionLink icon="edit" label="Editar promoción" href={`/admin/promociones?editar=${promotion.id}`} />
            <form action={changePromotionAction}><input name="id" type="hidden" value={promotion.id} />
              <AdminActionButton icon={promotion.isActive ? "deactivate" : "activate"} label={promotion.isActive ? "Desactivar promoción" : "Activar promoción"} name="operation" value={promotion.isActive ? "deactivate" : "activate"} />
            </form>
            <PromotionDeleteButton id={promotion.id} name={promotion.name} />
          </div></td>
        </tr>)}</tbody></table> : <p className="empty-state empty-state--small">Todavía no hay promociones.</p>}
    </section>}
  </>;
}
