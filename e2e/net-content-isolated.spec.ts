import { readFile } from "node:fs/promises";
import { build } from "esbuild";
import { expect, test } from "@playwright/test";

test("actualiza el precio por medida al seleccionar otra variante", async ({ page }) => {
  const bundle = await build({
    stdin: {
      resolveDir: process.cwd(), loader: "tsx",
      contents: `
        import { createRoot } from "react-dom/client";
        import { ProductDetail } from "./src/modules/catalog/presentation/product-detail";
        import { parseNetContent, pricePerMeasure } from "./src/modules/catalog/domain/net-content";
        import { formatMeasurePrice, formatNetContent } from "./src/modules/catalog/presentation/measure-price";
        import { effectivePrice, formatMoney } from "./src/shared/domain/money";

        const variants = [
          { id: "small", sku: "TEST-01", name: "Envase chico", price: 100000n, promotion: null, content: parseNetContent("50", "ml") },
          { id: "large", sku: "TEST-02", name: "Envase grande", price: 240000n, promotion: 160000n, content: parseNetContent("500", "ml") },
        ].map(({ id, sku, name, price, promotion, content }) => {
          const current = effectivePrice(price, promotion);
          return {
            id, sku, name, price: formatMoney(current),
            regularPrice: promotion === null ? null : formatMoney(price),
            measurePrice: formatMeasurePrice(pricePerMeasure(current, content)),
            netContent: formatNetContent(content), availableStock: 5, isDefault: id === "small",
          };
        });
        createRoot(document.getElementById("root")).render(
          <ProductDetail name="Producto de prueba" images={[]} variants={variants} />
        );
      `,
    },
    bundle: true, write: false, format: "iife", jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    plugins: [{
      name: "isolate-product-detail",
      setup(builder) {
        builder.onResolve({ filter: /^(next\/navigation|@\/modules\/cart\/presentation\/cart-actions|@\/shared\/presentation\/product-image)$/ },
          ({ path }) => ({ path, namespace: "isolated" }));
        builder.onLoad({ filter: /.*/, namespace: "isolated" }, () => ({
          contents: "export const useRouter = () => ({}), addCartItemAction = () => {}, ProductImage = () => null;",
        }));
      },
    }],
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/*", (route) => route.abort());
  await page.setContent('<div class="store-shell"><main id="root"></main></div>');
  await page.addStyleTag({ content: await readFile("src/app/globals.css", "utf8") });
  await page.addScriptTag({ content: bundle.outputFiles[0]!.text });

  const price = page.locator(".product-detail__price");
  await expect(price.locator(".measure-price")).toHaveText("$ 200,00 por 10 ml");
  await page.getByRole("button", { name: /Envase grande/ }).click();
  await expect(price.locator("strong")).toHaveText("$ 1.600,00");
  await expect(price.locator(".measure-price")).toHaveText("$ 3.200,00 por l");
  expect(await price.evaluate((element) => {
    const principal = element.querySelector("strong")!;
    const equivalent = element.querySelector(".measure-price")!;
    return parseFloat(getComputedStyle(equivalent).fontSize) < parseFloat(getComputedStyle(principal).fontSize);
  })).toBe(true);
});
