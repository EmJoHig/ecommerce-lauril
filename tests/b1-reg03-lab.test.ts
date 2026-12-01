import { expect, it, vi } from "vitest";
import { assertLabConfiguration, createTransportGate, evidenceJson, fingerprint, startProviderSimulator } from "../scripts/b1-reg03-lab";
import { MercadoPagoOrdersGateway } from "@/modules/payments/infrastructure/mercado-pago-orders-gateway";

it("rechaza configuración real, producción y argumentos sin revelar sus valores", () => {
  expect(() => assertLabConfiguration({}, [])).not.toThrow();
  for (const env of [{ MONGODB_URI: "mongodb://sensitive" }, { DATABASE_URL: "sensitive" },
    { MERCADO_PAGO_ACCESS_TOKEN: "sensitive" }, { MERCADO_PAGO_WEBHOOK_SECRET: "sensitive" },
    { MERCADO_PAGO_ENABLED: "true" }, { NODE_ENV: "production" }]) {
    expect(() => assertLabConfiguration(env, [])).toThrow(/REG03_/);
    try { assertLabConfiguration(env, []); } catch (error) { expect(String(error)).not.toContain("sensitive"); }
  }
  expect(() => assertLabConfiguration({}, ["--order=10031"])).toThrow("REG03_ARGUMENTS_FORBIDDEN");
});

it("rechaza destinos externos, credenciales y recursos arbitrarios antes del transporte", async () => {
  const send = vi.fn<typeof fetch>();
  for (const origin of ["https://api.mercadopago.com", "http://localhost:80", "http://127.0.0.1:80/?secret=value",
    "http://user:secret@127.0.0.1:80", "http://127.0.0.1:80/path"]) {
    expect(() => createTransportGate(origin, "LAB-REG03", send)).toThrow();
  }
  expect(() => createTransportGate("http://127.0.0.1:23456", "10031", send)).toThrow();
  const gate = createTransportGate("http://127.0.0.1:23456", "LAB-REG03", send);
  for (const url of ["https://api.mercadopago.com/v1/orders/LAB-REG03", "http://127.0.0.1:23456/v1/orders/OTHER",
    "http://127.0.0.1:23456/v1/orders/LAB-REG03?secret=sensitive"]) {
    await expect(gate.fetch(url)).rejects.toThrow("REG03_HTTP_BLOCKED");
  }
  expect(send).not.toHaveBeenCalled();
  expect(evidenceJson(gate.entries)).not.toContain("sensitive");
});

it("permite un solo POST inicial y bloquea todo POST al entrar en reconciliación", async () => {
  const send = vi.fn<typeof fetch>().mockResolvedValue(new Response("{}"));
  const origin = "http://127.0.0.1:23456";
  const gate = createTransportGate(origin, "LAB-REG03", send);
  await gate.fetch(`${origin}/v1/orders/LAB-REG03/refund`, { method: "POST" });
  await expect(gate.fetch(`${origin}/v1/orders/LAB-REG03/refund`, { method: "POST" })).rejects.toThrow();
  const reconcileOnly = createTransportGate(origin, "LAB-REG03", send);
  reconcileOnly.reconcile();
  await expect(reconcileOnly.fetch(`${origin}/v1/orders/LAB-REG03/refund`, { method: "POST" })).rejects.toThrow();
  await reconcileOnly.fetch(`${origin}/v1/orders/LAB-REG03`);
  expect(send).toHaveBeenCalledTimes(2);
  expect(send.mock.calls[1]![1]?.redirect).toBe("error");
  expect(reconcileOnly.entries).toMatchObject([{ phase: "reconciliation", allowed: false }, { phase: "reconciliation", allowed: true }]);
});

it("simulador HTTP y gateway real conservan ID e importe, con un POST y GET sin notificaciones", async () => {
  const provider = await startProviderSimulator("LAB-REG03", "lauril-order-1-attempt-1");
  try {
    const gate = createTransportGate(provider.origin, "LAB-REG03");
    const gateway = new MercadoPagoOrdersGateway("DUMMY-SECRET", "https://example.test", { baseUrl: provider.origin, fetchFn: gate.fetch });
    expect((await gateway.getPaymentState("LAB-REG03")).refundedAmountInCents).toBe(0n);
    expect(await gateway.refundOrder({ providerResourceId: "LAB-REG03", idempotencyKey: "DUMMY-KEY",
      kind: "FULL", amountInCents: 450000n, paymentTransactionId: null })).toMatchObject({ providerRefundId: "LAB-REFUND" });
    gate.reconcile();
    const external = await gateway.getPaymentState("LAB-REG03");
    expect(external).toMatchObject({ refundedAmountInCents: 450000n,
      refunds: [{ providerRefundId: "LAB-REFUND", amountInCents: 450000n, status: "processed" }] });
    expect(provider.received).toEqual(gate.entries.map(({ method, path }) => ({ method, path })));
    const evidence = evidenceJson({ http: gate.entries, received: provider.received, keySha256: fingerprint("DUMMY-KEY") });
    expect(evidence).not.toContain("DUMMY-SECRET");
    expect(evidence).not.toContain("DUMMY-KEY");
  } finally { await provider.close(); }
});
