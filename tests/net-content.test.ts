import { expect, it } from "vitest";
import { parseNetContent, pricePerMeasure, readNetContent } from "@/modules/catalog/domain/net-content";
import { withNetContent } from "@/modules/catalog/infrastructure/net-content-attributes";

it("usa 10 ml hasta 50 ml inclusive y aplica el mismo límite a litros", () => {
  expect(pricePerMeasure(10_000n, parseNetContent("50", "ml"))).toEqual({ amountInCents: 2_000n, reference: "10 ml" });
  expect(pricePerMeasure(10_000n, parseNetContent("0,05", "l"))).toEqual({ amountInCents: 2_000n, reference: "10 ml" });
  expect(pricePerMeasure(10_000n, parseNetContent("0.0501", "l"))).toEqual({ amountInCents: 199_601n, reference: "l" });
  expect(pricePerMeasure(10_000n, parseNetContent("500", "ml"))).toEqual({ amountInCents: 20_000n, reference: "l" });
});

it("usa 10 g hasta 50 g inclusive y el kilogramo por encima del límite", () => {
  expect(pricePerMeasure(10_000n, parseNetContent("50", "g"))).toEqual({ amountInCents: 2_000n, reference: "10 g" });
  expect(pricePerMeasure(10_000n, parseNetContent("0.05", "kg"))).toEqual({ amountInCents: 2_000n, reference: "10 g" });
  expect(pricePerMeasure(10_000n, parseNetContent("0,5", "kg"))).toEqual({ amountInCents: 20_000n, reference: "kg" });
});

it("calcula por metro, superficie, volumen y unidad con redondeo a centavos", () => {
  expect(pricePerMeasure(101n, parseNetContent("2", "m"))).toEqual({ amountInCents: 51n, reference: "m" });
  expect(pricePerMeasure(100n, parseNetContent("3", "m2"))).toEqual({ amountInCents: 33n, reference: "m²" });
  expect(pricePerMeasure(101n, parseNetContent("0.5", "m3"))).toEqual({ amountInCents: 202n, reference: "m³" });
  expect(pricePerMeasure(101n, parseNetContent("2,0", "u"))).toEqual({ amountInCents: 51n, reference: "unidad" });
});

it("omite equivalentes idénticos, pendientes o exentos y valida el contenido", () => {
  for (const content of [
    parseNetContent("10", "ml"), parseNetContent("1", "kg"), parseNetContent(),
    parseNetContent("", "", true), parseNetContent("250", "ml", true),
    readNetContent({ fragancia: "Lavanda" }), readNetContent({ contenidoNetoCantidad: "incompleto" }),
  ]) {
    expect(pricePerMeasure(10_000n, content)).toBeNull();
  }
  for (const quantity of ["", "0", "-1", "1e3", "0.0000001"]) {
    expect(() => parseNetContent(quantity, "ml")).toThrow();
  }
  expect(() => parseNetContent("1.5", "u")).toThrow();
  expect(() => parseNetContent("200", "desconocida")).toThrow();
});

it("conserva los atributos existentes y solo actualiza el contenido cuando se informa", () => {
  const previous = { fragancia: "Lavanda", ficha: { verificada: true }, contenidoNetoCantidad: "500", contenidoNetoUnidad: "ml" };
  expect(withNetContent(previous, undefined)).toEqual(previous);
  const updated = withNetContent(previous, parseNetContent("0,25", "l", true));
  expect(readNetContent(updated)).toEqual({ quantity: "0.25", unit: "l", exempt: true });
  expect(updated).toMatchObject({ fragancia: "Lavanda", ficha: { verificada: true } });
  expect(withNetContent(previous, null)).toEqual({ fragancia: "Lavanda", ficha: { verificada: true } });
});
