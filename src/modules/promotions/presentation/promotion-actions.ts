"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/modules/auth/presentation/session";
import { DomainError } from "@/shared/domain/errors";
import { parsePromotion } from "../application/promotion-admin-input";
import { changePromotion, savePromotion } from "../infrastructure/prisma-promotion-admin";

export async function savePromotionAction(_previous: string, form: FormData): Promise<string> {
  const admin = await requireAdmin("catalog.write");
  try {
    const id = form.get("id");
    await savePromotion(id ? z.uuid().parse(id) : null, parsePromotion(form), admin.id);
  } catch (error) {
    return error instanceof DomainError ? error.message : "Revisá los datos de la promoción e intentá nuevamente.";
  }
  revalidatePath("/", "layout");
  redirect("/admin/promociones?guardado=1");
}

export async function changePromotionAction(form: FormData) {
  const admin = await requireAdmin("catalog.write");
  const id = z.uuid().parse(form.get("id"));
  const action = z.enum(["activate", "deactivate", "delete"]).parse(form.get("operation"));
  try {
    await changePromotion(id, action, admin.id);
  } catch (error) {
    if (!(error instanceof DomainError)) throw error;
    redirect("/admin/promociones?error=1");
  }
  revalidatePath("/", "layout");
  redirect("/admin/promociones?guardado=1");
}
