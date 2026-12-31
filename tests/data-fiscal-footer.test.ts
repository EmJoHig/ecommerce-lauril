import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ settings: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/modules/store-settings/infrastructure/store-settings-composition", () => ({ getPublicStoreSettings: mocks.settings }));
vi.mock("@/modules/customers/presentation/customer-session", () => ({ getCurrentCustomer: async () => null }));
vi.mock("@/modules/customers/presentation/customer-actions", () => ({ logoutCustomerAction: vi.fn() }));
vi.mock("@/modules/cart/presentation/cart-indicator", () => ({ CartIndicator: () => null }));
vi.mock("@/modules/catalog/presentation/header-search", () => ({ HeaderSearch: () => null }));
vi.mock("@/app/(store)/contact-modal", () => ({ ContactModal: () => null }));
vi.mock("@/app/(store)/navigation-loading", () => ({ NavigationLoading: () => null }));

import StoreLayout from "@/app/(store)/layout";

it("muestra el logo fiscal enlazado solo cuando se configuraron ambas URL", async () => {
  const settings = { storeName: "Lauril", publicEmail: "contacto@example.invalid", whatsapp: null,
    phone: null, publicDescription: null, facebookUrl: null, instagramUrl: null,
    fiscalDataUrl: "https://example.invalid/fiscal", fiscalDataLogoUrl: "https://example.invalid/logo.png" };
  mocks.settings.mockResolvedValue(settings);
  const complete = renderToStaticMarkup(await StoreLayout({ children: createElement("div") }));
  expect(complete).toContain('href="https://example.invalid/fiscal"');
  expect(complete).toContain('src="https://example.invalid/logo.png"');
  expect(complete).toContain('alt="Formulario 960/D - Data Fiscal"');

  mocks.settings.mockResolvedValue({ ...settings, fiscalDataUrl: null });
  const incomplete = renderToStaticMarkup(await StoreLayout({ children: createElement("div") }));
  expect(incomplete).not.toContain('alt="Formulario 960/D - Data Fiscal"');
});
