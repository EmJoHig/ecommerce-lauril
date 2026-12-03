import { getServerEnv } from "@/shared/infrastructure/env";
import { getPrisma } from "@/shared/infrastructure/prisma";
import { CatalogPriceService } from "../application/catalog-price-service";
import { PrismaCatalogPriceRepository } from "./prisma-catalog-price-repository";
import { CatalogAdminService } from "../application/catalog-admin-service";
import { createObjectStorage } from "./object-storage-composition";
import { PrismaCatalogAdminRepository } from "./prisma-catalog-admin-repository";

export function getCatalogAdminService(): CatalogAdminService {
  return new CatalogAdminService(
    new PrismaCatalogAdminRepository(getPrisma()),
    createObjectStorage(getServerEnv()),
  );
}

export function getCatalogPriceRepository() {
  return new PrismaCatalogPriceRepository(getPrisma());
}

export function getCatalogPriceService() {
  return new CatalogPriceService(getCatalogPriceRepository());
}
