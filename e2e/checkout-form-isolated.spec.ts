import { readFile } from "node:fs/promises";
import { build } from "esbuild";
import { test, expect, type Page } from "@playwright/test";

// Exercise React's real form-action reset in an isolated browser. Only the action
// is replaced: the checkout component, React and PendingButton are the real ones.
// No backend: npx playwright test --config=e2e checkout-form-isolated.spec.ts --workers=1
let page: Page;
let script: string;
let styles: string;

test.beforeAll(async () => {
  const bundle = await build({
    stdin: {
      resolveDir: process.cwd(), loader: "tsx",
      contents: `
        import { createRoot } from "react-dom/client";
        import { CheckoutForm } from "./src/modules/orders/presentation/checkout-form";
        window.submissions = [];
        const quotes = [
          { methodId: "pickup", name: "Retiro en Tecnoclean", amount: "$ 0", total: "$ 4.500", requiresAddress: false },
          { methodId: "plata", name: "Envío a La Plata", amount: "$ 2.500", total: "$ 7.000", requiresAddress: true },
          { methodId: "berisso", name: "Envío a Berisso", amount: "$ 3.500", total: "$ 8.000", requiresAddress: true },
        ].map(q => ({ ...q, description: null, type: q.requiresAddress ? "LOCAL_DELIVERY" : "PICKUP" }));
        createRoot(document.getElementById("root")).render(<CheckoutForm
          checkoutKey={"A".repeat(43)} authenticatedBuyer={{firstName:"Ana",lastName:"Cliente",email:"ana@example.com",phone:"2215551234"}}
          addresses={[
            {id:"home",label:"Casa",summary:"La Plata",isDefault:true},
            {id:"work",label:"Trabajo",summary:"Berisso",isDefault:false}
          ]} quotes={quotes} itemsSubtotal="$ 4.500"
          items={[{sku:"SKU",productName:"Producto",variantName:"Única",quantity:1,unitPrice:"$ 4.500",subtotal:"$ 4.500"}]}
        />);
      `,
    },
    bundle: true, write: false, format: "iife", jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    plugins: [{
      name: "checkout-action-stub",
      setup(builder) {
        builder.onResolve({ filter: /^\.\/checkout-actions$/ }, () => ({ path: "action", namespace: "stub" }));
        builder.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: `
          export async function confirmCheckoutAction(previous, data) {
            const values = Object.fromEntries(data);
            window.submissions.push(values);
            return { status: "error", message: "La modalidad de entrega no corresponde a la localidad y provincia indicadas.", values };
          }
        ` }));
      },
    }],
  });
  script = bundle.outputFiles[0]!.text;
  styles = await readFile("src/app/globals.css", "utf8");
});

test.beforeEach(async ({ page: currentPage }) => {
  page = currentPage;
  await page.route("**/*", (route) => route.abort());
  await page.setContent('<div class="store-shell"><main id="root"></main></div>');
  await page.addStyleTag({ content: styles });
  await page.addScriptTag({ content: script });
  await expect(page.getByRole("button", { name: "Confirmar pedido" })).toBeVisible();
});

const field = (name: string) => page.locator(`[name="${name}"]`);
async function newAddress() {
  await page.locator('[name="shippingMethodId"][value="berisso"]').check();
  await page.getByRole("radio", { name: "Cargar otra dirección" }).check();
  for (const [name, value] of Object.entries({
    recipientFirstName: "Ana", recipientLastName: "Cliente", shippingPhone: "2215551234",
    street: "Calle 68", streetNumber: "1261", floorApartment: "2 B", city: "La Plata",
    province: "Buenos Aires", postalCode: "1900", references: "Portón negro",
  })) await field(name).fill(value);
}
async function reject() {
  await page.getByRole("button", { name: "Confirmar pedido" }).click();
  await expect(page.getByRole("alert")).toHaveText("La modalidad de entrega no corresponde a la localidad y provincia indicadas.");
}

test.describe("checkout form regression", () => {
  test("conserva Berisso, dirección y total después del rechazo y permite corregir", async () => {
    await newAddress();
    await reject();
    await expect(page.locator('[value="berisso"][name="shippingMethodId"]')).toBeChecked();
    await expect(field("city")).toHaveValue("La Plata");
    await expect(field("references")).toHaveValue("Portón negro");
    await expect(page.locator(".checkout-summary")).toContainText("$ 3.500");
    await expect(page.locator(".cart-summary__total")).toContainText("$ 8.000");
    await field("city").fill("Berisso");
    await reject();
    await expect(field("city")).toHaveValue("Berisso");
    expect(await page.evaluate(() => (window as unknown as { submissions: unknown[] }).submissions.at(-1)))
      .toMatchObject({ shippingMethodId: "berisso", city: "Berisso", references: "Portón negro" });
  });

  test("sincroniza retiro y envío, conservando la dirección al cambiar, también en móvil", async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await newAddress();
    await reject();
    await field("street").fill("Calle corregida");
    await page.locator('[name="shippingMethodId"][value="pickup"]').check();
    await expect(field("city")).toBeHidden();
    await expect(page.locator(".checkout-summary")).toContainText("$ 0");
    await expect(page.locator(".cart-summary__total")).toContainText("$ 4.500");
    await page.locator('[name="shippingMethodId"][value="plata"]').check();
    await expect(field("city")).toBeVisible();
    await expect(field("street")).toHaveValue("Calle corregida");
    await expect(page.locator(".checkout-summary")).toContainText("$ 2.500");
    await expect(page.locator(".cart-summary__total")).toContainText("$ 7.000");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });

  test("conserva modo y dirección guardada después del rechazo", async () => {
    await page.locator('[name="shippingMethodId"][value="berisso"]').check();
    await field("savedAddressId").selectOption("work");
    await reject();
    await expect(page.locator('[name="shippingMethodId"][value="berisso"]')).toBeChecked();
    await expect(page.getByRole("radio", { name: "Usar dirección guardada" })).toBeChecked();
    await expect(field("savedAddressId")).toHaveValue("work");
    await expect(page.locator(".cart-summary__total")).toContainText("$ 8.000");
  });
});
