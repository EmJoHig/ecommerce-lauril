import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  confirm: vi.fn(),
  getCurrentCustomer: vi.fn(),
  getGuestCartToken: vi.fn(),
  headers: vi.fn(),
  assertRateLimit: vi.fn(),
  redirect: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: mocks.headers }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/modules/customers/presentation/customer-session", () => ({ getCurrentCustomer: mocks.getCurrentCustomer }));
vi.mock("@/modules/cart/presentation/guest-cart-cookie", () => ({
  deleteGuestCartCookie: vi.fn(),
  getGuestCartToken: mocks.getGuestCartToken,
}));
vi.mock("@/shared/infrastructure/rate-limit", () => ({ assertRateLimit: mocks.assertRateLimit }));
vi.mock("@/modules/orders/infrastructure/order-composition", () => ({
  getCheckoutService: () => ({ confirm: mocks.confirm }),
}));
vi.mock("@/modules/orders/presentation/guest-order-cookie", () => ({ setGuestOrderCookie: vi.fn() }));

import { confirmCheckoutAction } from "@/modules/orders/presentation/checkout-actions";
import { initialCheckoutActionState } from "@/modules/orders/presentation/checkout-action-state";
import { ValidationError } from "@/shared/domain/errors";

const shippingMethodId = "10000000-0000-4000-8000-000000000007";
const checkoutKey = "A".repeat(43);

describe("confirmCheckoutAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getCurrentCustomer.mockResolvedValue(null);
    mocks.redirect.mockImplementation(() => { throw new Error("NEXT_REDIRECT"); });
  });

  it("transmite la aceptación voluntaria del correo promocional", async () => {
    mocks.getCurrentCustomer.mockResolvedValue({ id: "10000000-0000-4000-8000-000000000002" });
    mocks.headers.mockResolvedValue(new Headers());
    mocks.confirm.mockResolvedValue({ order: { number: 10001n }, reused: false });
    await expect(confirmCheckoutAction(initialCheckoutActionState, form({ promotionalEmailConsent: "yes" }))).rejects.toThrow("NEXT_REDIRECT");
    expect(mocks.confirm).toHaveBeenCalledWith(expect.objectContaining({ promotionalEmailConsent: true }));
  });

  it("devuelve el error de entrega y todos los valores para corregir la dirección", async () => {
    mocks.getCurrentCustomer.mockResolvedValue({ id: "10000000-0000-4000-8000-000000000002" });
    mocks.headers.mockResolvedValue(new Headers());
    mocks.confirm.mockRejectedValue(new ValidationError("La modalidad de entrega no corresponde a la localidad y provincia indicadas."));
    const submitted = form({ city: "La Plata" });
    const result = await confirmCheckoutAction(initialCheckoutActionState, submitted);
    expect(result).toMatchObject({ status: "error", message: "La modalidad de entrega no corresponde a la localidad y provincia indicadas." });
    const values = Object.fromEntries(submitted);
    delete values.checkoutKey;
    delete values.confirmTermsVersion;
    delete values.reviewKey;
    expect(result.values).toEqual(values);
    expect(mocks.redirect).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("exige aceptación expresa antes de confirmar y conserva los datos", async () => {
    mocks.getCurrentCustomer.mockResolvedValue({ id: "10000000-0000-4000-8000-000000000002" });
    const data = form({ city: "La Plata" });
    data.delete("confirmTermsVersion");
    const result = await confirmCheckoutAction(initialCheckoutActionState, data);
    expect(result).toMatchObject({
      status: "error",
      message: "Confirmá el pedido para aceptar las condiciones de compra.",
      values: { city: "La Plata" },
    });
    expect(mocks.confirm).not.toHaveBeenCalled();
  });

  it("rechaza invocación invitada aunque tenga cookie y datos de comprador", async () => {
    mocks.getGuestCartToken.mockResolvedValue("guest-cookie");
    await expect(confirmCheckoutAction(initialCheckoutActionState, form())).rejects.toThrow("NEXT_REDIRECT");
    expect(mocks.redirect).toHaveBeenCalledWith("/login?returnTo=/checkout");
    expect(mocks.confirm).not.toHaveBeenCalled();
    expect(mocks.getGuestCartToken).not.toHaveBeenCalled();
  });

  it("rechaza sin sesión válida antes de procesar datos manipulados", async () => {
    await expect(confirmCheckoutAction(initialCheckoutActionState, form({ email: "no-es-email", customerId: "otro" }))).rejects.toThrow("NEXT_REDIRECT");
    expect(mocks.confirm).not.toHaveBeenCalled();
    expect(mocks.assertRateLimit).not.toHaveBeenCalled();
  });

  it("ignora datos de comprador enviados por cliente para una sesión autenticada", async () => {
    mocks.getCurrentCustomer.mockResolvedValue({ id: "10000000-0000-4000-8000-000000000002" });
    mocks.headers.mockResolvedValue(new Headers({
      "x-forwarded-for": "198.51.100.99, 203.0.113.10",
    }));
    mocks.confirm.mockResolvedValue({ order: { number: 10001n }, reused: false });
    mocks.redirect.mockImplementation(() => { throw new Error("NEXT_REDIRECT"); });

    await expect(confirmCheckoutAction(initialCheckoutActionState, form({
      firstName: "Manipulado",
      lastName: "Desde cliente",
      email: "atacante@example.com",
      phone: "+54 11 0000-0000",
      addressMode: "saved",
      savedAddressId: "10000000-0000-4000-8000-000000000008",
    }))).rejects.toThrow("NEXT_REDIRECT");

    expect(mocks.confirm).toHaveBeenCalledOnce();
    expect(mocks.confirm.mock.calls[0]?.[0]).toMatchObject({
      owner: { kind: "customer", customerId: "10000000-0000-4000-8000-000000000002" },
      checkoutKey,
      shippingMethodId,
      reviewKey: "B".repeat(43),
      acceptedTermsVersion: "lauril-3",
      promotionalEmailConsent: false,
    });
    expect(mocks.confirm.mock.calls[0]?.[0]).not.toHaveProperty("guestBuyer");
    expect(mocks.assertRateLimit).toHaveBeenNthCalledWith(1, {
      scope: "checkout-confirm:ip",
      identity: "203.0.113.10",
      limit: 20,
      windowMs: 10 * 60_000,
    });
    expect(mocks.assertRateLimit).toHaveBeenNthCalledWith(2, {
      scope: "checkout-confirm:owner",
      identity: "10000000-0000-4000-8000-000000000002",
      limit: 8,
      windowMs: 10 * 60_000,
    });
  });
});

function form(overrides: Record<string, string> = {}) {
  const values = {
    checkoutKey,
    confirmTermsVersion: "lauril-3",
    reviewKey: "B".repeat(43),
    shippingMethodId,
    firstName: "Ana",
    lastName: "Pérez",
    email: "ana@example.com",
    phone: "+54 11 5555-0000",
    addressMode: "new",
    savedAddressId: "",
    recipientFirstName: "Ana",
    recipientLastName: "Pérez",
    shippingPhone: "+54 11 5555-0000",
    street: "San Martín",
    streetNumber: "1234",
    floorApartment: "2 B",
    city: "CABA",
    province: "Buenos Aires",
    postalCode: "1000",
    references: "Portón negro",
    ...overrides,
  };
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}
