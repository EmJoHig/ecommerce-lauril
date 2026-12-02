import ExcelJS from "exceljs";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

describe("catalog import workbook", () => {
  it("lee encabezados legados y conserva los valores monetarios como texto", async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Productos");
    sheet.addRow(["Nombre", "Stock", "SKU", "Precio", "Precio oferta", "Categorías", "Mostrar en tienda", "Descripción", "IDProduct"]);
    sheet.addRow(["BRUMA AROMATICA TEXTIL UVA", "100", "BAT-017", "4500", null, "Perfuminas textiles", "Si", null, 1]);
    const buffer = await workbook.xlsx.writeBuffer();
    const { parseCatalogImportWorkbook } = await import("@/modules/catalog/infrastructure/catalog-import-workbook");
    const source = await parseCatalogImportWorkbook(new Uint8Array(buffer));
    const { validateCatalogImport } = await import("@/modules/catalog/application/catalog-import");
    expect(validateCatalogImport(source).rows[0]).not.toHaveProperty("netContent");
    expect(source).toMatchObject({ hasFragranceColumn: false, allowLegacyFragranceInference: true, workbookErrors: [], rows: [{ rowNumber: 2, sku: "BAT-017", price: "4500", category: "Perfuminas textiles" }] });
  });

  it("genera la plantilla con el orden requerido y listas desplegables", async () => {
    const { createCatalogImportTemplate, parseCatalogImportWorkbook } = await import("@/modules/catalog/infrastructure/catalog-import-workbook");
    const bytes = await createCatalogImportTemplate();
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(bytes.buffer as never);
    const sheet = workbook.getWorksheet("Productos");
    expect(sheet?.getRow(1).values).toEqual([undefined, "Nombre", "SKU", "Categoría", "Fragancia", "Precio", "Precio oferta", "Stock", "Mostrar en tienda", "Descripción", "Contenido neto", "Unidad de medida", "Precio por unidad no aplica"]);
    expect(sheet?.getCell("C2").dataValidation.type).toBe("list");
    expect(sheet?.getCell("H2").dataValidation.formulae).toEqual(['"Si,No"']);
    expect(sheet?.getCell("K2").dataValidation.formulae).toEqual(['"ml,l,g,kg,m,m²,m³,u"']);
    sheet!.getCell("J2").value = 0.05;
    sheet!.getCell("K2").value = "l";
    sheet!.getCell("L3").value = "Sí";
    sheet!.getCell("J4").value = "20";
    const source = await parseCatalogImportWorkbook(new Uint8Array(await workbook.xlsx.writeBuffer()));
    const { validateCatalogImport } = await import("@/modules/catalog/application/catalog-import");
    const preview = validateCatalogImport(source);
    expect(preview.rows.map(({ netContent }) => netContent)).toEqual([
      { quantity: "0.05", unit: "l", exempt: false },
      { quantity: null, unit: null, exempt: true },
    ]);
    expect(preview.errors).toEqual([{ row: 4, reason: expect.stringContaining("unidad de medida") }]);
  });
});
