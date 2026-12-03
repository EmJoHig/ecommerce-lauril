import { z } from "zod";
import { ValidationError } from "@/shared/domain/errors";
import { parseMoneyInputToCents } from "@/shared/domain/money";

export function parsePromotion(form: FormData) {
  const input = z.object({
    name: z.string().trim().min(1).max(120),
    scope: z.enum(["ALL", "PRODUCTS", "CATEGORY"]),
    type: z.enum(["PERCENTAGE", "FIXED"]),
    value: z.string().trim().min(1).max(25),
  }).parse(Object.fromEntries(form));
  const value = parseMoneyInputToCents(input.value);
  if (value <= 0n || (input.type === "PERCENTAGE" && value > 10000n)) {
    throw new ValidationError("El descuento debe ser positivo y el porcentaje no puede superar el 100 %.");
  }
  const productIds = input.scope === "PRODUCTS" ? [...new Set(z.array(z.uuid()).min(1).parse(form.getAll("productIds")))] : [];
  const categoryId = input.scope === "CATEGORY" ? z.uuid().parse(form.get("categoryId")) : null;
  const startsAt = readDate(form.get("startsAt"));
  const endsAt = readDate(form.get("endsAt"));
  if (startsAt && endsAt && endsAt <= startsAt) throw new ValidationError("La finalización debe ser posterior al inicio.");
  return { ...input, value, productIds, categoryId, startsAt, endsAt, isActive: form.get("isActive") === "on" };
}

function readDate(entry: FormDataEntryValue | null): Date | null {
  if (!entry) return null;
  const value = z.iso.datetime({ local: true, precision: -1 }).parse(entry);
  const date = new Date(`${value}:00-03:00`);
  if (Number.isNaN(date.getTime())) throw new ValidationError("Ingresá una fecha y hora válidas.");
  return date;
}
