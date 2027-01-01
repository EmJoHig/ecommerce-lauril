import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  env: { MERCADO_PAGO_ENABLED: false, MERCADO_PAGO_ACCESS_TOKEN: "token", MERCADO_PAGO_WEBHOOK_SECRET: "secret" },
  processor: { execute: vi.fn() },
  handle: vi.fn(),
}));
vi.mock("@/shared/infrastructure/env", () => ({ getServerEnv: () => mocks.env }));
vi.mock("@/modules/payments/infrastructure/payment-composition", () => ({
  getMercadoPagoWebhookProcessor: () => mocks.processor,
}));
vi.mock("@/modules/payments/presentation/mercado-pago-webhook-handler", () => ({
  handleMercadoPagoWebhook: mocks.handle,
}));

import { POST } from "@/app/api/payments/mercado-pago/webhook/route";

describe("webhook con nuevos cobros deshabilitados", () => {
  beforeEach(() => {
    mocks.env.MERCADO_PAGO_ACCESS_TOKEN = "token";
    mocks.env.MERCADO_PAGO_WEBHOOK_SECRET = "secret";
    mocks.handle.mockReset();
  });

  it("mantiene disponible el procesador con las credenciales configuradas", () => {
    const request = new Request("https://example.test", { method: "POST" });
    POST(request);
    expect(mocks.handle).toHaveBeenCalledWith(request, {
      enabled: true, secret: "secret", processor: mocks.processor,
    });
  });

  it("rechaza el procesamiento sin secreto", () => {
    mocks.env.MERCADO_PAGO_WEBHOOK_SECRET = "";
    POST(new Request("https://example.test", { method: "POST" }));
    expect(mocks.handle).toHaveBeenCalledWith(expect.any(Request), {
      enabled: false, secret: "", processor: null,
    });
  });
});
