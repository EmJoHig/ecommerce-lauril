import { describe, expect, it } from "vitest";
import { assertLaurilShippingAddress, quoteShippingMethod, validateShippingMethodDraft, type ShippingMethodState } from "@/modules/shipping/domain/shipping";
import { ValidationError } from "@/shared/domain/errors";

const method: ShippingMethodState = {
  id: "10000000-0000-4000-8000-000000000001", code: "ENVIO_FIJO", name: "Envío fijo",
  description: null, type: "FLAT_RATE", costInCents: 450000n, requiresAddress: true,
  minimumSubtotalInCents: null, freeShippingFromInCents: 8000000n, isActive: true, sortOrder: 1, postalCodes: "1900",
};

describe("métodos de entrega", () => {
  it("cotiza una tarifa fija en centavos exactos", () => {
    expect(quoteShippingMethod(method, 1000000n, "B1900ABC")?.amountInCents).toBe(450000n);
  });

  it("aplica envío gratis al alcanzar el umbral", () => {
    expect(quoteShippingMethod(method, 8000000n, "1900")?.amountInCents).toBe(0n);
  });

  it("no ofrece métodos inactivos ni por debajo de su mínimo", () => {
    expect(quoteShippingMethod({ ...method, isActive: false }, 9000000n, "1900")).toBeNull();
    expect(quoteShippingMethod({ ...method, minimumSubtotalInCents: 2000000n }, 1999999n, "1900")).toBeNull();
  });

  it("retiro en local no requiere dirección", () => {
    const quote = quoteShippingMethod({ ...method, type: "PICKUP", requiresAddress: false, costInCents: 0n }, 1n);
    expect(quote).toMatchObject({ type: "PICKUP", requiresAddress: false, amountInCents: 0n });
  });

  it("rechaza políticas de dirección inconsistentes", () => {
    expect(() => validateShippingMethodDraft({ ...method, type: "PICKUP", requiresAddress: true })).toThrow(ValidationError);
    expect(() => validateShippingMethodDraft({ ...method, type: "LOCAL_DELIVERY", requiresAddress: false })).toThrow(ValidationError);
  });

  it("aplica la tarifa configurada y comprueba código postal y localidad", () => {
    const laPlata = { ...method, code: "ENVIO_LA_PLATA", type: "LOCAL_DELIVERY" as const, costInCents: 250000n, freeShippingFromInCents: null };
    const berisso = { ...laPlata, code: "ENVIO_BERISSO", costInCents: 350000n };
    expect(quoteShippingMethod({ ...laPlata, costInCents: 300000n }, 400000n, "1900")?.amountInCents).toBe(300000n);
    expect(quoteShippingMethod(laPlata, 400000n, "1923")).toBeNull();
    expect(quoteShippingMethod({ ...method, postalCodes: null }, 400000n, "1900")).toBeNull();
    expect(quoteShippingMethod({ ...method, type: "TO_COORDINATE", requiresAddress: false, costInCents: 0n }, 400000n, "1900")?.pricePending).toBe(true);
    expect(() => assertLaurilShippingAddress(laPlata.code, { city: "La Plata", province: "Buenos Aires" })).not.toThrow();
    expect(() => assertLaurilShippingAddress(berisso.code, { city: "La Plata", province: "Buenos Aires" })).toThrow(ValidationError);
  });
});
