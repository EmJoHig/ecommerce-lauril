import { expect, it, vi } from "vitest";
import { validateManifest, selectorPipeline, getOnlyTransport, runStagingCapture } from "../scripts/validate-b1-staging";
const now = Date.now();
const head = "a".repeat(40);
const approval = { approval:"owner-approval", application:"Lauril Ecommerce",environment:"staging-test",
  testCredentialsAndUnchangedWebhooksConfirmed:true,database:"isolated",sourceHead:head,
  expiresAt:new Date(now+60000).toISOString(),mode:"audit",maxQueryMs:2000 };
it("rechaza autorización vencida, revisión/base/entorno/aplicación distintos antes de conectar",()=>{
  expect(validateManifest(approval,head,"mongodb://127.0.0.1/isolated",now).mode).toBe("audit");
  for(const m of [{...approval,application:"Tecnoclean Ecommerce"},{...approval,environment:"production"},
    {...approval,expiresAt:new Date(now-1).toISOString()},{...approval,sourceHead:"b".repeat(40)},
    {...approval,database:"production"}]) expect(()=>validateManifest(m,head,"mongodb://127.0.0.1/isolated",now)).toThrow();
});
it("exige objetivo y refund conocido con huella antes de habilitar recuperación",()=>{
  expect(()=>validateManifest({...approval,mode:"observe"},head,"mongodb://127.0.0.1/isolated",now)).toThrow();
  const target={orderNumber:"10021",attemptId:"df8ff0c2-11a3-461b-8f51-f20a1ca76112",resourceId:"ORDTST123",totalInCents:"450000"};
  expect(()=>validateManifest({...approval,mode:"recover",target},head,"mongodb://127.0.0.1/isolated",now)).toThrow();
});
it("bloquea POST incluso en Request, redirecciones y otros recursos antes del transporte",async()=>{
  const send=vi.fn<typeof fetch>().mockResolvedValue(new Response("{}"));
  const record=vi.fn(async()=>{}); const get=getOnlyTransport("ORDTST123",send,record);
  const url="https://api.mercadopago.com/v1/orders/ORDTST123";
  for(const input of [new Request(url,{method:"POST"}),url+"/refund",url+"?token=secret",url.replace("api.mercadopago.com","evil.test")])
    await expect(get(input)).rejects.toThrow("B1_POST_OR_FOREIGN_RESOURCE_BLOCKED");
  await expect(get(url,{method:"POST"})).rejects.toThrow(); expect(send).not.toHaveBeenCalled(); expect(record).not.toHaveBeenCalled();
  await get(url); expect(send).toHaveBeenCalledWith(url,{redirect:"error"}); expect(record).toHaveBeenCalledTimes(1);
});
it("convierte selector Prisma sin eval y rechaza formato ajeno o escritura",()=>{
  const p=selectorPipeline('db.payment_attempts.aggregate([ { $lookup: { from: "payment_refunds", }, }, { $match: { updated_at: DateTime("2026-11-30 18:43:31.474 +00:00:00"), }, }, { $limit: 25, }, ])');
  expect(p[1]).toEqual({$match:{updated_at:{$date:"2026-11-30T18:43:31.474Z"}}});
  for(const q of ['process.exit(1)','db.payment_attempts.aggregate([{ $out: "payment_refunds" }])',
    'db.payment_attempts.aggregate([{ $limit: 25 }])']) expect(()=>selectorPipeline(q)).toThrow();
});

it("captura selector real, explain e índices en Mongo efímero sin MP ni escrituras de negocio",async()=>{
  const { assertLabConfiguration, startIsolatedMongo, createRunDirectory } = await import("../scripts/b1-reg03-lab");
  const { execFile } = await import("node:child_process"); const { promisify } = await import("node:util");
  const { readFile,writeFile } = await import("node:fs/promises"); const { join } = await import("node:path");
  const exec=promisify(execFile); assertLabConfiguration(process.env,[]);
  const directory=await createRunDirectory(); const mongo=await startIsolatedMongo(directory);
  const env={...process.env,MONGODB_URI:mongo.uri};
  try {
    await exec(process.execPath,["node_modules/prisma/build/index.js","db","push","--skip-generate"],{env,windowsHide:true});
    await exec(process.execPath,["node_modules/tsx/dist/cli.mjs","scripts/ensure-mongodb-indexes.ts"],{env,windowsHide:true});
    const {stdout}=await exec("git",["rev-parse","HEAD"],{windowsHide:true});
    const file=join(directory,"approval.json"), output=join(directory,"capture.json");
    await writeFile(file,JSON.stringify({...approval,sourceHead:stdout.trim(),database:"b1_reg03",expiresAt:new Date(Date.now()+60000).toISOString(),maxQueryMs:10000}));
    await exec(process.execPath,["node_modules/tsx/dist/cli.mjs","scripts/validate-b1-staging.ts",file,output],
      {windowsHide:true,env:{...process.env,B1_STAGING_MONGODB_URI:mongo.uri}});
    const raw=await readFile(output,"utf8"), result=JSON.parse(raw);
    expect(result.status).toBe("captured"); expect(result.selector.returned).toBe(0);
    expect(result.audit.stats.length).toBeGreaterThan(0); expect(result.http).toEqual([]);
    expect(result.regressionsApproved).toEqual([]); expect(raw).not.toContain(mongo.uri);
    await expect(exec(process.execPath,["node_modules/tsx/dist/cli.mjs","scripts/validate-b1-staging.ts",file,output],
      {windowsHide:true,env:{...process.env,B1_STAGING_MONGODB_URI:mongo.uri}})).rejects.toThrow();
  } finally { await mongo.close(); }
},60000);

it("recupera sólo el refund autorizado por GET y conserva venta/inventario tras gracia natural",async()=>{
  const { assertLabConfiguration,startIsolatedMongo,createRunDirectory,startProviderSimulator,fingerprint }=await import("../scripts/b1-reg03-lab");
  const { createFixture }=await import("../scripts/validate-b1-reg03");
  const { PrismaClient }=await import("../src/generated/prisma/client");
  const { PrismaPaymentAttemptRepository }=await import("../src/modules/payments/infrastructure/prisma-payment-attempt-repository");
  const { PrismaPaymentConfirmationUnitOfWork }=await import("../src/modules/payments/infrastructure/prisma-payment-confirmation-unit-of-work");
  const { FinalizeMercadoPagoPayment }=await import("../src/modules/payments/application/finalize-mercado-pago-payment");
  const { RequestPaymentRefund }=await import("../src/modules/payments/application/request-payment-refund");
  const { PrismaAdminPaymentRefundRepository }=await import("../src/modules/payments/infrastructure/prisma-admin-payment-refund-repository");
  const { PrismaPaymentRefundRepository }=await import("../src/modules/payments/infrastructure/prisma-payment-refund-repository");
  const { MercadoPagoOrdersGateway }=await import("../src/modules/payments/infrastructure/mercado-pago-orders-gateway");
  const {execFile}=await import("node:child_process"),{promisify}=await import("node:util"),{readFile,writeFile}=await import("node:fs/promises"),{join}=await import("node:path");
  const exec=promisify(execFile); assertLabConfiguration(process.env,[]);
  const directory=await createRunDirectory(),mongo=await startIsolatedMongo(directory);
  const prisma=new PrismaClient({datasourceUrl:mongo.uri}); let provider:Awaited<ReturnType<typeof startProviderSimulator>>|undefined;
  try {
    const env={...process.env,MONGODB_URI:mongo.uri};
    await exec(process.execPath,["node_modules/prisma/build/index.js","db","push","--skip-generate"],{env,windowsHide:true});
    const target=await createFixture(prisma); provider=await startProviderSimulator("LABCAPTURE","lauril-order-1-attempt-1");
    const gateway=new MercadoPagoOrdersGateway("LOCAL-ONLY","https://example.test",{baseUrl:provider.origin});
    const attempts=new PrismaPaymentAttemptRepository(prisma);
    const attempt=await attempts.acquireActive({orderId:target.orderId,provider:"MERCADO_PAGO",amountInCents:450000n,currency:"ARS",createdAt:new Date()});
    await attempts.updateSnapshot({id:attempt.id,status:"PENDING",providerResourceId:"LABCAPTURE",checkoutUrl:null,providerStatus:"created",providerStatusDetail:null,approvedAt:null,rejectedAt:null,refundedAmountInCents:0n});
    await new FinalizeMercadoPagoPayment(gateway,new PrismaPaymentConfirmationUnitOfWork(prisma)).execute(attempt.id,await gateway.getPaymentState("LABCAPTURE"),new Date());
    const refund=await new RequestPaymentRefund(new PrismaAdminPaymentRefundRepository(prisma),new PrismaPaymentRefundRepository(prisma),gateway).execute({orderId:target.orderId,actorUserId:target.actorUserId,amountInCents:null,expectedRemainingInCents:450000n});
    const {stdout}=await exec("git",["rev-parse","HEAD"],{windowsHide:true});
    const file=join(directory,"recovery.json"),output=join(directory,"recovery-evidence.json");
    await writeFile(file,JSON.stringify({...approval,mode:"recover",sourceHead:stdout.trim(),database:"b1_reg03",expiresAt:new Date(Date.now()+3600000).toISOString(),
      target:{orderNumber:"1",attemptId:attempt.id,resourceId:"LABCAPTURE",totalInCents:"450000",refundId:refund.id,providerRefundId:refund.providerRefundId,refundInCents:"450000",keySha256:fingerprint(refund.idempotencyKey)}}));
    const args=[file,output];
    const captureEnv={...process.env,B1_STAGING_MONGODB_URI:mongo.uri,B1_STAGING_MP_ACCESS_TOKEN:"LOCAL-ONLY"};
    const send:typeof fetch=(input,init)=>{
      const u=new URL(typeof input==="string"||input instanceof URL?input:input.url);
      if(u.origin!=="https://api.mercadopago.com"||init?.method!=="GET")throw Error("TEST_HTTP_BLOCKED");
      return fetch(provider!.origin+u.pathname,init);
    };
    await runStagingCapture(args,captureEnv,send); process.exitCode=0;
    const early=JSON.parse(await readFile(output,"utf8"));
    expect(early.status).toBe("stopped"); expect(early.failure.reason).toBe("B1_GRACE_REQUIRED");
    console.info("B1 capture: espera natural de cinco minutos, sólo Mongo efímero y proveedor loopback");
    const row=await attempts.findById(attempt.id); const eligible=row!.updatedAt.getTime()+301000;
    while(Date.now()<eligible) await new Promise(r=>setTimeout(r,Math.min(30000,eligible-Date.now())));
    args[args.length-1]=join(directory,"recovered.json");
    await runStagingCapture(args,captureEnv,send);
    const result=JSON.parse(await readFile(args.at(-1)!,"utf8"));
    expect(result.status).toBe("captured"); expect(result.after.refunds[0].status).toBe("CONFIRMED");
    expect(result.after.sales).toEqual(result.before.sales);expect(result.after.inventory).toEqual(result.before.inventory);
    expect(result.http.every((r:{method:string})=>r.method==="GET")).toBe(true);
    expect(provider.received.filter(r=>r.method==="POST")).toHaveLength(1);
    expect(await prisma.paymentReconciliationCheckpoint.count()).toBe(0);
  }finally{process.exitCode=0;await prisma.$disconnect();await provider?.close();await mongo.close();}
},340000);

it("traza cada envío real por operación y huellas sin secretos ni bodies y tolera fallo de logger",async()=>{
  const {MercadoPagoOrdersGateway}=await import("../src/modules/payments/infrastructure/mercado-pago-orders-gateway");
  const log=vi.spyOn(console,"info").mockImplementation(()=>{});
  const send=vi.fn<typeof fetch>().mockImplementation(async()=>new Response(JSON.stringify({status:"processed",transactions:{refunds:[{id:"R1",amount:"1.00",status:"processed"}]}})));
  try {
    const gateway=new MercadoPagoOrdersGateway("SECRET-TOKEN","https://example.test",{fetchFn:send});
    const input={providerResourceId:"PRIVATE-RESOURCE",idempotencyKey:"SECRET-KEY",kind:"PARTIAL" as const,amountInCents:100n,paymentTransactionId:"PRIVATE-TRANSACTION"};
    await gateway.refundOrder(input);
    const records=log.mock.calls.map(([s])=>JSON.parse(String(s)));
    expect(records.map(r=>r.phase)).toEqual(["dispatch","response"]);
    expect(records[0]).toMatchObject({operation:"refund",method:"POST"});
    expect(records[0].requestId).toBe(records[1].requestId);
    const raw=JSON.stringify(records);for(const value of ["SECRET-TOKEN","SECRET-KEY","PRIVATE-RESOURCE","PRIVATE-TRANSACTION","Bearer","transactions"])expect(raw).not.toContain(value);
    log.mockImplementation(()=>{throw new Error("logger unavailable");});
    expect(await gateway.refundOrder(input)).toMatchObject({providerRefundId:"R1"});
  } finally {log.mockRestore();}
});

it("parches runtime conservan glob de ambas ramas, mapas de fuente y exportación Excel",async()=>{
  const {createRequire}=await import("node:module"),{dirname}=await import("node:path");const require=createRequire(import.meta.url);
  const minimatch3=require("minimatch") as (path:string,pattern:string)=>boolean;
  const minimatch5=require(require.resolve("minimatch",{paths:[dirname(require.resolve("readdir-glob"))]})) as (path:string,pattern:string)=>boolean;
  for(const match of [minimatch3,minimatch5]){expect(match("ventas/a.csv","{ventas,refunds}/*.{csv,json}")).toBe(true);expect(match("secrets/a.txt","{ventas,refunds}/*.{csv,json}")).toBe(false);}
  expect(require("minimatch/node_modules/brace-expansion/package.json").version).toBe("1.1.21");
  expect(require("readdir-glob/node_modules/brace-expansion/package.json").version).toBe("2.1.7");
  const {SourceMapGenerator,SourceMapConsumer}=require("source-map-js");
  expect(require("source-map-js/package.json").version).toBe("1.2.2");
  const generator=new SourceMapGenerator({file:"compiled.js"});generator.addMapping({generated:{line:1,column:0},source:"original.ts",original:{line:2,column:1}});
  const consumer=new SourceMapConsumer(generator.toJSON());expect(consumer.originalPositionFor({line:1,column:0})).toMatchObject({source:"original.ts",line:2,column:1});
  const ExcelJS=(await import("exceljs")).default;const w=new ExcelJS.Workbook();w.addWorksheet("Pagos").addRow(["ARS",4500]);
  const copy=new ExcelJS.Workbook();await copy.xlsx.load(await w.xlsx.writeBuffer());expect(copy.getWorksheet("Pagos")!.getCell("B1").value).toBe(4500);
});


it("B1 consolidado: traza providerCode sanitizado y estado HTTP sin exponer respuestas", async () => {
  const { MercadoPagoOrdersGateway } = await import("../src/modules/payments/infrastructure/mercado-pago-orders-gateway");
  const log = vi.spyOn(console, "info").mockImplementation(() => {});
  try {
    for (const [body, code] of [
      [{ errors: [{ code: "unprocessable_content", message: "PRIVATE-PII" }], token: "SECRET-TOKEN" }, "unprocessable_content"],
      [{ code: "bad code SECRET-TOKEN" }, null],
      [{ errors: [{ code: "x".repeat(101) }] }, null],
      ["PRIVATE-PII", null],
    ] as const) {
      log.mockClear();
      const gateway = new MercadoPagoOrdersGateway("SECRET-TOKEN", "https://example.test", {
        fetchFn: async () => new Response(JSON.stringify(body), { status: 422 }),
      });
      await expect(gateway.getPaymentState("PRIVATE-RESOURCE")).rejects.toMatchObject({ code: "INVALID_REQUEST", providerCode: code });
      const records = log.mock.calls.map(([s]) => JSON.parse(String(s)));
      expect(records.map(r => r.phase)).toEqual(["dispatch", "response", "failed"]);
      expect(records[2]).toMatchObject({ status: 422, providerCode: code, requestId: records[0].requestId });
      for (const secret of ["PRIVATE-PII", "SECRET-TOKEN", "PRIVATE-RESOURCE", "message", "errors"]) expect(JSON.stringify(records)).not.toContain(secret);
    }
    log.mockImplementation(() => { throw Error("logger unavailable"); });
    const gateway = new MercadoPagoOrdersGateway("SECRET", "https://example.test", {
      fetchFn: async () => new Response('{"errors":[{"code":"unprocessable_content"}]}', { status: 422 }),
    });
    await expect(gateway.getPaymentState("PRIVATE")).rejects.toMatchObject({ providerCode: "unprocessable_content" });
  } finally { log.mockRestore(); }
});
