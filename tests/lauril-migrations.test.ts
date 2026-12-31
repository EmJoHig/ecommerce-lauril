import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

const script = readFileSync(new URL("../scripts/lauril-migrations.mongosh.js", import.meta.url), "utf8");
const old = "cart_items_cart_id_variant_id_key";
const next = "cart_items_cart_id_variant_id_combo_key_key";
const promo = "promotions_is_active_starts_at_ends_at_idx";
const indexes = {
  [old]: { key: { cart_id: 1, variant_id: 1 }, unique: true },
  [next]: { key: { cart_id: 1, variant_id: 1, combo_key: 1 }, unique: true },
  [promo]: { key: { is_active: 1, starts_at: 1, ends_at: 1 } },
  other: { key: { variant_id: 1 } },
} as const;

function fixture({
  cart = [old, "other"], hasPromotion = false, hasCombo = false, hasComboLine = false,
  failCreate = false, excessiveRole = false, atlasError,
}: {
  cart?: string[];
  hasPromotion?: boolean;
  hasCombo?: boolean;
  hasComboLine?: boolean;
  failCreate?: boolean;
  excessiveRole?: boolean;
  atlasError?: string;
} = {}) {
  const operations: string[] = [];
  const rows = new Map<string, string[]>([["cart_items", [...cart]]]);
  if (hasPromotion) rows.set("promotions", [promo]);
  const privileges = [
    { resource: { db: "lauril_ecommerce", collection: "promotions" }, actions: ["createIndex", "listIndexes"] },
    { resource: { db: "lauril_ecommerce", collection: "cart_items" }, actions: ["dropIndex", "createIndex", "listIndexes", "find"] },
    { resource: { db: "lauril_ecommerce", collection: "products" }, actions: excessiveRole ? ["find", "dropCollection"] : ["find"] },
  ];
  const database = {
    cart_items: { findOne: async () => hasComboLine ? { _id: "sample" } : null },
    products: { findOne: async () => hasCombo ? { _id: "sample" } : null },
    runCommand: async (command: { listIndexes?: string; connectionStatus?: number;
      createIndexes?: string; indexes?: { name: string }[]; dropIndexes?: string; index?: string }) => {
      if (command.listIndexes) {
        if (atlasError) throw Object.assign(new Error(atlasError), { code: 8000 });
        const names = rows.get(command.listIndexes);
        if (!names) throw Object.assign(new Error("Missing collection"), { code: 26 });
        return { cursor: { id: "0", firstBatch: names.map(name => ({ name, ...indexes[name as keyof typeof indexes] })) } };
      }
      if (command.connectionStatus) {
        return { authInfo: { authenticatedUsers: [{}], authenticatedUserPrivileges: privileges } };
      }
      if (command.createIndexes) {
        const name = command.indexes![0]!.name;
        operations.push(`create ${name}`);
        if (failCreate && name === next) throw Object.assign(new Error("Duplicate"), { code: 11000 });
        rows.set(command.createIndexes, [...(rows.get(command.createIndexes) ?? []), name]);
        return { ok: 1 };
      }
      if (command.dropIndexes) {
        operations.push(`drop ${command.index}`);
        rows.set(command.dropIndexes, rows.get(command.dropIndexes)!.filter(name => name !== command.index));
        return { ok: 1 };
      }
      throw new Error("Unexpected database command");
    },
  };

  return {
    operations, rows,
    async run(operation: string, from: string, to: string) {
      const output: string[] = [];
      const exit = Symbol();
      try {
        await runInNewContext(script, {
          process: { env: { LAURIL_MIGRATION: operation, LAURIL_SCHEMA_FROM: from, LAURIL_SCHEMA_TO: to } },
          Mongo: class { getDB() { return database; } },
          EJSON: JSON,
          print: (message: string) => output.push(message),
          quit: () => { throw exit; },
        });
        return { ok: true, output };
      } catch (error) {
        if (error !== exit) throw error;
        return { ok: false, output };
      }
    },
  };
}

describe("migraciones dirigidas de Lauril CLI", () => {
  it("no modifica índices con el mismo esquema operativo aunque falte uno", async () => {
    const db = fixture({ cart: [next] });
    expect(await db.run("plan", "combos", "combos")).toEqual({ ok: true, output: ["LAURIL DDL aditivo pendiente."] });
    const result = await db.run("apply", "combos", "combos");
    expect(result.ok).toBe(false);
    expect(result.output.join(" ")).toContain("No se aplicará DDL");
    expect(db.operations).toEqual([]);
  });
  it("distingue la creación aditiva del retiro de la restricción de carrito", async () => {
    const db = fixture();
    expect(await db.run("plan", "base", "promotions")).toEqual({ ok: true, output: ["LAURIL DDL aditivo pendiente."] });
    expect((await db.run("apply", "base", "promotions")).ok).toBe(true);
    expect(db.operations).toEqual(["create " + promo]);
  });

  it("identifica el rechazo de Atlas durante la lectura DDL sin imprimir el error original", async () => {
    const db = fixture({ atlasError: "bad auth: authentication failed mongodb+srv://usuario:secreto@ejemplo" });
    const result = await db.run("authorize", "base", "combos");
    expect(result.ok).toBe(false);
    expect(result.output.join(" ")).toContain("identidad DDL (authorize). Código MongoDB: 8000. Atlas rechazó la autenticación.");
    expect(result.output.join(" ")).not.toContain("secreto");
  });

  it("no atribuye un 8000 genérico a autenticación o permisos", async () => {
    const db = fixture({ atlasError: "AtlasError: unknown" });
    expect((await db.run("authorize", "base", "combos")).output.join(" ")).toContain("Atlas no distinguió la causa (8000)");
  });

  it("planifica y autoriza el cambio sin ejecutar DDL", async () => {
    const db = fixture();
    expect(await db.run("plan", "base", "combos")).toEqual({ ok: true, output: ["LAURIL DDL pendiente."] });
    expect((await db.run("authorize", "base", "combos")).ok).toBe(true);
    expect(db.operations).toEqual([]);
  });

  it("incorpora promociones y verifica el reemplazo antes de quitar el índice anterior", async () => {
    const db = fixture();
    expect((await db.run("apply", "base", "combos")).ok).toBe(true);
    expect(db.operations).toEqual([`create ${promo}`, `create ${next}`, `drop ${old}`]);
    expect(db.rows.get("cart_items")).toEqual(["other", next]);
    expect((await db.run("verify", "base", "combos")).ok).toBe(true);
    expect((await db.run("apply", "base", "combos")).ok).toBe(true);
    expect(db.operations).toHaveLength(3);
  });

  it("conserva el índice anterior si falla la creación del reemplazo", async () => {
    const db = fixture({ hasPromotion: true, failCreate: true });
    const result = await db.run("apply", "promotions", "combos");
    expect(result.ok).toBe(false);
    expect(result.output.at(-1)).toContain("11000");
    expect(db.rows.get("cart_items")).toEqual([old, "other"]);
    expect(db.operations).toEqual([`create ${next}`]);
  });

  it("recupera desde un DDL parcial y conserva promociones", async () => {
    const db = fixture({ cart: [old, next, "other"], hasPromotion: true });
    expect((await db.run("plan", "combos", "base")).ok).toBe(false);
    expect((await db.run("recover", "combos", "base")).ok).toBe(true);
    expect((await db.run("apply", "combos", "base")).ok).toBe(true);
    expect(db.operations).toEqual([`drop ${next}`]);
    expect(db.rows.get("promotions")).toEqual([promo]);
  });

  it("recrea primero el índice anterior al revertir una migración completa", async () => {
    const db = fixture({ cart: [next, "other"], hasPromotion: true });
    expect((await db.run("apply", "combos", "promotions")).ok).toBe(true);
    expect(db.operations).toEqual([`create ${old}`, `drop ${next}`]);
  });

  it("frena el rollback si existen documentos incompatibles con el código anterior", async () => {
    for (const db of [
      fixture({ cart: [next], hasCombo: true, hasPromotion: true }),
      fixture({ cart: [next], hasComboLine: true, hasPromotion: true }),
    ]) {
      expect((await db.run("apply", "combos", "promotions")).ok).toBe(false);
      expect(db.operations).toEqual([]);
    }
  });

  it("rechaza una identidad de migración con privilegios que exceden el alcance", async () => {
    const db = fixture({ excessiveRole: true });
    expect((await db.run("authorize", "base", "combos")).ok).toBe(false);
    expect(db.operations).toEqual([]);
  });
});
