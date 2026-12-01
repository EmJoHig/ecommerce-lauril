import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CustomerRecord, CustomerRepository } from "@/modules/customers/application/customer-repository";
import { getCustomerService } from "@/modules/customers/infrastructure/customer-composition";
import { hashSessionToken } from "@/modules/auth/domain/session-token";

const mocks = vi.hoisted(() => ({
  env: {
    NODE_ENV: "production" as const,
    APP_URL: "https://lauril.example.com",
    RESEND_API_KEY: undefined as string | undefined,
    EMAIL_FROM: undefined as string | undefined,
    BCRYPT_COST: 10,
    CUSTOMER_SESSION_TTL_DAYS: 30,
    PASSWORD_RESET_TTL_MINUTES: 30,
  },
  repository: {
    createCustomerWithSession: vi.fn<CustomerRepository["createCustomerWithSession"]>(),
    findByEmail: vi.fn<CustomerRepository["findByEmail"]>(),
    createSession: vi.fn<CustomerRepository["createSession"]>(),
    findById: vi.fn<CustomerRepository["findById"]>(),
    updateProfile: vi.fn<CustomerRepository["updateProfile"]>(),
    listAddresses: vi.fn<CustomerRepository["listAddresses"]>(),
    createPasswordReset: vi.fn<CustomerRepository["createPasswordReset"]>(),
  },
  fetch: vi.fn<typeof fetch>(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/shared/infrastructure/env", () => ({ getServerEnv: () => mocks.env }));
vi.mock("@/shared/infrastructure/prisma", () => ({ getPrisma: () => ({}) }));
vi.mock("@/modules/customers/infrastructure/prisma-customer-repository", () => ({
  PrismaCustomerRepository: class { constructor() { return mocks.repository; } },
}));

const context = { ipAddress: null, userAgent: null };
const registration = {
  email: "cliente@example.com", firstName: "Ana", lastName: "Cliente",
  phone: "221 555 1234", password: "Clave-segura-123", passwordConfirmation: "Clave-segura-123",
};
const configurations = [
  { label: "sin Resend", key: undefined, from: undefined },
  { label: "con EMAIL_FROM y sin clave", key: undefined, from: "Lauril <no-reply@example.com>" },
  { label: "con Resend completo", key: "resend-test-key", from: "Lauril <no-reply@example.com>" },
];

describe("customer composition in production", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.env.RESEND_API_KEY = undefined;
    mocks.env.EMAIL_FROM = undefined;
    vi.stubGlobal("fetch", mocks.fetch);
    mocks.fetch.mockResolvedValue(new Response(JSON.stringify({ id: "email-id" }), { status: 200 }));
    mocks.repository.createCustomerWithSession.mockImplementation(async (input) => {
      const customer: CustomerRecord = {
        id: "customer-id", userId: "user-id", ...input,
        status: "ACTIVE", userStatus: "ACTIVE", createdAt: new Date(), updatedAt: new Date(),
      };
      mocks.repository.findByEmail.mockResolvedValue(customer);
      mocks.repository.findById.mockResolvedValue(customer);
      mocks.repository.updateProfile.mockResolvedValue({ ...customer, firstName: "María" });
      return customer;
    });
    mocks.repository.createSession.mockResolvedValue(undefined);
    mocks.repository.createPasswordReset.mockResolvedValue(undefined);
    mocks.repository.listAddresses.mockResolvedValue([]);
  });

  afterEach(() => vi.unstubAllGlobals());

  it.each(configurations)("permite registro, login y cuenta $label sin enviar correo", async ({ key, from }) => {
    mocks.env.RESEND_API_KEY = key;
    mocks.env.EMAIL_FROM = from;
    const service = getCustomerService();
    const registered = await service.register(registration, context);
    const session = await service.login(registration, context);
    expect(session.customer.id).toBe(registered.customer.id);
    expect(session.customer).not.toHaveProperty("passwordHash");
    expect(mocks.repository.createSession).toHaveBeenCalledOnce();
    expect(await service.getProfile(session.customer.id)).toMatchObject({ email: registration.email });
    expect(await service.updateProfile(session.customer.id, { ...registration, firstName: "María" }))
      .toMatchObject({ firstName: "María" });
    expect(await service.listAddresses(session.customer.id)).toEqual([]);
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it.each(configurations.slice(0, 2))("rechaza el envío de recuperación $label sin devolver enlaces", async ({ key, from }) => {
    mocks.env.RESEND_API_KEY = key;
    mocks.env.EMAIL_FROM = from;
    const service = getCustomerService();
    await service.register(registration, context);
    await expect(service.requestPasswordReset(registration.email, context))
      .rejects.toThrow(/^Configuración de email incompleta: RESEND_API_KEY/);
    expect(mocks.fetch).not.toHaveBeenCalled();
    expect(mocks.repository.createPasswordReset).toHaveBeenCalledWith(expect.objectContaining({
      tokenHash: expect.stringMatching(/^[a-f0-9]{64}$/),
    }));
  });

  it("envía recuperación con Resend configurado sin preview y persiste solo el hash", async () => {
    mocks.env.RESEND_API_KEY = "resend-test-key";
    mocks.env.EMAIL_FROM = "Lauril <no-reply@example.com>";
    const service = getCustomerService();
    await service.register(registration, context);
    await expect(service.requestPasswordReset(registration.email, context))
      .resolves.toEqual({ developmentPreviewUrl: null });
    expect(mocks.fetch).toHaveBeenCalledOnce();
    const [url, request] = mocks.fetch.mock.calls[0]!;
    expect(url).toBe("https://api.resend.com/emails");
    const body = JSON.parse(request!.body as string) as { text: string; to: string[] };
    expect(body.to).toEqual([registration.email]);
    const token = body.text.match(/#token=([A-Za-z0-9_-]{43})/)![1]!;
    expect(mocks.repository.createPasswordReset).toHaveBeenCalledWith(expect.objectContaining({
      tokenHash: hashSessionToken(token),
    }));
    expect(JSON.stringify(mocks.repository.createPasswordReset.mock.calls)).not.toContain(token);
  });

  it("propaga el rechazo de Resend sin simular entrega ni exponer su respuesta", async () => {
    mocks.env.RESEND_API_KEY = "resend-test-key";
    mocks.env.EMAIL_FROM = "Lauril <no-reply@example.com>";
    mocks.fetch.mockResolvedValue(new Response("provider-sensitive-response", { status: 503 }));
    const service = getCustomerService();
    await service.register(registration, context);
    await expect(service.requestPasswordReset(registration.email, context))
      .rejects.toThrow("No se pudo enviar el email de recuperación (Resend HTTP 503).");
  });
});
