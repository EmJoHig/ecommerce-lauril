import { afterEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ lstat: vi.fn(), handler: vi.fn() }));
vi.mock("node:fs/promises", () => ({ lstat: mocks.lstat }));
vi.mock("@/shared/infrastructure/env", () => ({ getServerEnv: () => ({ MERCADO_PAGO_ENABLED: true, MERCADO_PAGO_ACCESS_TOKEN: "token", MERCADO_PAGO_WEBHOOK_SECRET: "secret" }) }));
vi.mock("@/modules/payments/infrastructure/payment-composition", () => ({ getMercadoPagoWebhookProcessor: vi.fn() }));
vi.mock("@/modules/payments/presentation/mercado-pago-webhook-handler", () => ({ handleMercadoPagoWebhook: mocks.handler }));

import { isFinancialWindowPending } from "@/modules/payments/infrastructure/financial-window";
import { MercadoPagoOrdersGateway } from "@/modules/payments/infrastructure/mercado-pago-orders-gateway";
import { POST } from "@/app/api/payments/mercado-pago/webhook/route";

afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });

it("bloquea la ventana pendiente y falla cerrado ante errores de lectura", async () => {
  vi.stubEnv("LAURIL_FINANCIAL_GUARD", "");
  expect(await isFinancialWindowPending()).toBe(false);
  vi.stubEnv("LAURIL_FINANCIAL_GUARD", "/root/lauril-releases/deploy/pending");
  mocks.lstat.mockResolvedValueOnce({});
  expect(await isFinancialWindowPending()).toBe(true);
  mocks.lstat.mockRejectedValueOnce(Object.assign(new Error(), { code: "ENOENT" }))
    .mockResolvedValueOnce({ isDirectory: () => true, isSymbolicLink: () => false });
  expect(await isFinancialWindowPending()).toBe(false);
  mocks.lstat.mockRejectedValueOnce(Object.assign(new Error(), { code: "EACCES" }));
  expect(await isFinancialWindowPending()).toBe(true);
  mocks.lstat.mockRejectedValueOnce(Object.assign(new Error(), { code: "ENOENT" }))
    .mockRejectedValueOnce(Object.assign(new Error(), { code: "ENOENT" }));
  expect(await isFinancialWindowPending()).toBe(true);
  vi.stubEnv("LAURIL_FINANCIAL_GUARD", "/ruta-inesperada");
  expect(await isFinancialWindowPending()).toBe(true);
});

it("mantiene el webhook en reintento sin procesar eventos durante la ventana", async () => {
  vi.stubEnv("LAURIL_FINANCIAL_GUARD", "/root/lauril-releases/deploy/pending");
  mocks.lstat.mockResolvedValue({});
  const response = await POST(new Request("https://lauril.test/webhook", { method: "POST" }));
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ status: "unavailable" });
  expect(mocks.handler).not.toHaveBeenCalled();
  mocks.lstat.mockRejectedValueOnce(Object.assign(new Error(), { code: "ENOENT" }))
    .mockResolvedValueOnce({ isDirectory: () => true, isSymbolicLink: () => false });
  mocks.handler.mockResolvedValueOnce(new Response(null, { status: 401 }));
  expect((await POST(new Request("https://lauril.test/webhook", { method: "POST" }))).status).toBe(401);
  expect(mocks.handler).toHaveBeenCalledOnce();
});

it("bloquea solicitudes al proveedor durante la ventana", async () => {
  vi.stubEnv("LAURIL_FINANCIAL_GUARD", "/root/lauril-releases/deploy/pending");
  mocks.lstat.mockResolvedValue({});
  const fetchFn = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: "order", status: "created", currency: "ARS", total_amount: "46.00" })));
  const gateway = new MercadoPagoOrdersGateway("token", "https://lauril.test", { fetchFn, baseUrl: "https://api.test" });
  await expect(gateway.createCheckout({ idempotencyKey: "key", orderId: "id", orderNumber: 1n, attemptNumber: 1, amountInCents: 4600n, currency: "ARS", payerEmail: "test@example.invalid" })).rejects.toMatchObject({ code: "UNAVAILABLE" });
  await expect(gateway.refundOrder({ providerResourceId: "order", idempotencyKey: "key", kind: "FULL", amountInCents: 4600n, paymentTransactionId: null })).rejects.toMatchObject({ code: "UNAVAILABLE" });
  await expect(gateway.getPaymentState("order")).rejects.toMatchObject({ code: "UNAVAILABLE" });
  expect(fetchFn).not.toHaveBeenCalled();
  mocks.lstat.mockRejectedValueOnce(Object.assign(new Error(), { code: "ENOENT" }))
    .mockResolvedValueOnce({ isDirectory: () => true, isSymbolicLink: () => false });
  await gateway.getPaymentState("order");
  expect(fetchFn).toHaveBeenCalledOnce();
});
