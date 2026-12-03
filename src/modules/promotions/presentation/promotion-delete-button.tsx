"use client";

import { AdminActionButton } from "@/modules/admin/presentation/admin-action-icon";
import { changePromotionAction } from "./promotion-actions";

export function PromotionDeleteButton({ id, name }: { id: string; name: string }) {
  return <form action={changePromotionAction} onSubmit={(event) => {
    if (!window.confirm(`¿Eliminar la promoción «${name}»?`)) event.preventDefault();
  }}>
    <input name="id" type="hidden" value={id} />
    <input name="operation" type="hidden" value="delete" />
    <AdminActionButton icon="delete" label="Eliminar promoción" />
  </form>;
}
