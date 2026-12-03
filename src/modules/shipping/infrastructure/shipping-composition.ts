import "server-only";

import { getPrisma } from "@/shared/infrastructure/prisma";
import { ShippingAdminService } from "../application/shipping-admin-service";
import { PrismaShippingRepository } from "./prisma-shipping-repository";
import { shippingCoverageMissing } from "../domain/shipping";
import { CustomShippingProvider } from "../application/custom-shipping-provider";

export function getShippingAdminService() {
  return new ShippingAdminService(new PrismaShippingRepository(getPrisma()));
}

export function getPublicShippingMethods() {
  return new PrismaShippingRepository(getPrisma()).listActive()
    .then((methods) => methods.filter((method) => !shippingCoverageMissing(method)));
}

export function getShippingProvider() {
  return new CustomShippingProvider(new PrismaShippingRepository(getPrisma()));
}
