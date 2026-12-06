import { RETURNING_CUSTOMER_VOUCHER_KEY } from "@/domain/promotions/thank-you-offer";
import { assertFirstOrderOfferAvailable } from "@/server/checkout/first-order-offer";
import { invalidateSuppliesInventory } from "@/server/supplies/inventory-cache";
import { suppliesOrderItems } from "@/server/db/schema/supplies-inventory";
import { reserveSuppliesForOrder } from "@/server/supplies/inventory";
import { isDeepStrictEqual } from "node:util";
import { and, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import type { NormalizedAddress } from "@/domain/address/types";
import {
  defaultProductRegistry,
  schemaFromRegistry,
  type ProductRegistryDocument,
} from "@/domain/catalogue/product-registry";
import {
  flattenBannerBundleUploadReferences,
  validateBannerBundleComponents,
  type BannerBundleComponentKey,
} from "@/domain/bundles/banner-bundle";
import type {
  RepricedCheckoutCart,
  RepricedCheckoutItem,
  RepricedCustomCheckoutItem,
} from "@/domain/checkout/types";
import type { DeliveryPreference } from "@/domain/configuration/types";
import type { getDatabase } from "@/server/db/client";
import {
  checkoutSessions,
  checkoutUploads,
  orderAddresses,
  orderItems,
  orders,
  shippingQuotes,
} from "@/server/db/schema";
import {
  AtomicOrderStateError,
  OrderConflictError,
  OrderNumberCollisionError,
  type OrderRepository,
  UnclaimableUploadError,
} from "./order-repository";
import { buildOrderPricingSnapshot } from "./order-pricing-snapshot";
import type { OrderItemPhotoMetadata } from "@/server/db/schema/orders";

type Database = ReturnType<typeof getDatabase>;

export function buildOrderItemCustomizationSnapshot(
  item: RepricedCheckoutItem,
) {
  const uploadReferences = Object.freeze([...(item.uploadReferences ?? [])]);
  if (!item.bundleComponents) {
    return Object.freeze({ bundleComponents: null, uploadReferences });
  }
  const bundleComponents = validateBannerBundleComponents(
    item.bundleComponents.map((component) => ({
      componentKey: component.componentKey,
      photoSubmissionMethod: component.photoSubmissionMethod,
      designText: component.designText,
      notes: component.notes,
      uploadReferences: [...component.uploadReferences],
      ...(component.mainPhotoUploadId
        ? { mainPhotoUploadId: component.mainPhotoUploadId }
        : {}),
      ...(component.extraBackgroundRemovalUploadIds
        ? {
            extraBackgroundRemovalUploadIds: [
              ...component.extraBackgroundRemovalUploadIds,
            ],
          }
        : {}),
    })),
  );
  if (!isDeepStrictEqual(
    flattenBannerBundleUploadReferences(bundleComponents),
    uploadReferences,
  )) {
    throw new AtomicOrderStateError("Bundle upload references changed before ordering");
  }
  return Object.freeze({ bundleComponents, uploadReferences });
}

export function buildOrderItemPhotoMetadata(
  item: RepricedCheckoutItem,
  uploads: readonly { id: string; originalName: string | null }[],
  productRegistry: ProductRegistryDocument = defaultProductRegistry,
): readonly OrderItemPhotoMetadata[] {
  if (item.kind === "supply") return Object.freeze([]);
  if (item.productKey === "banner-bundle") {
    if (!item.bundleComponents) {
      throw new AtomicOrderStateError("Banner Bundle photo selections are missing");
    }
    const selections = new Map<string, Readonly<{
      isMain: boolean;
      removeBackground: boolean;
      backgroundRemovalIncluded: boolean;
      backgroundRemovalChargeInclGstCents: number;
    }>>();
    for (const component of item.bundleComponents) {
      const mainId = component.mainPhotoUploadId;
      if (component.uploadReferences.length > 0 && !mainId) {
        throw new AtomicOrderStateError(
          "Banner Bundle component is missing an explicit main photo",
        );
      }
      const extraIds = new Set(component.extraBackgroundRemovalUploadIds ?? []);
      const chargeLine = item.unitPrice.lines.find(
        (line) => line.key === `${component.componentKey}-background-removals`,
      );
      if (extraIds.size > 0 && chargeLine?.amountInclGstCents === undefined) {
        throw new AtomicOrderStateError(
          "Banner Bundle background removal pricing is missing",
        );
      }
      const charge = extraIds.size > 0
        ? (chargeLine?.amountInclGstCents ?? 0) / extraIds.size
        : 0;
      if (!Number.isSafeInteger(charge) || charge < 0) {
        throw new AtomicOrderStateError(
          "Banner Bundle background removal pricing is invalid",
        );
      }
      for (const fileId of component.uploadReferences) {
        const isMain = mainId === fileId;
        selections.set(fileId, Object.freeze({
          isMain,
          removeBackground: isMain || extraIds.has(fileId),
          backgroundRemovalIncluded: isMain,
          backgroundRemovalChargeInclGstCents: extraIds.has(fileId) ? charge : 0,
        }));
      }
    }
    return Object.freeze(item.uploadReferences.map((fileId, index) => {
      const selection = selections.get(fileId);
      if (!selection) {
        throw new AtomicOrderStateError(
          "Banner Bundle upload references changed before ordering",
        );
      }
      const upload = uploads.find((candidate) => candidate.id === fileId);
      return Object.freeze({
        fileId,
        url: `/api/admin/uploads/${fileId}`,
        originalName: upload?.originalName ?? "Uploaded photo",
        position: index + 1,
        role: selection.isMain ? "main" as const : "additional" as const,
        ...selection,
      });
    }));
  }

  const mainId = item.mainPhotoUploadId;
  const extraIds = new Set(item.extraBackgroundRemovalUploadIds ?? []);
  const charge = item.unitPrice.lines.find((line) => /background-removals$/.test(line.key))?.amountInclGstCents ?? 0;
  const schema = schemaFromRegistry(productRegistry, item.productKey);
  if (schema?.extraBackgroundRemovalFeeInclGstCents !== undefined && item.uploadReferences.length > 0 && !mainId) {
    throw new AtomicOrderStateError("Photo order item is missing an explicit main photo");
  }
  return Object.freeze(item.uploadReferences.map((fileId, index) => {
    const isMain = mainId === fileId;
    const upload = uploads.find((candidate) => candidate.id === fileId);
    return Object.freeze({
      fileId,
      url: `/api/admin/uploads/${fileId}`,
      originalName: upload?.originalName ?? "Uploaded photo",
      position: index + 1,
      role: isMain ? "main" : "additional",
      isMain,
      removeBackground: isMain || extraIds.has(fileId),
      backgroundRemovalIncluded: isMain,
      backgroundRemovalChargeInclGstCents: extraIds.has(fileId) ? charge : 0,
    });
  }));
}

function productionAddressText(address: NormalizedAddress) {
  return [
    address.fullName,
    address.building,
    address.street,
    address.suburb,
    address.region,
    address.postcode,
    address.country,
  ].map((value) => value.trim()).filter(Boolean).join("\n");
}

const productionComponentLabels: Readonly<Record<BannerBundleComponentKey, string>> = {
  "roll-up": "Roll-Up Banner",
  "wall-banner": "Wall Banner",
};

type WebProductionSourceItem = Pick<
  RepricedCheckoutItem,
  | "productTitle"
  | "sizeLabel"
  | "quantity"
  | "designText"
  | "notes"
  | "neededDate"
  | "urgentServiceConfirmed"
> & Readonly<{
  bundleComponents?: RepricedCheckoutItem["bundleComponents"] | null;
}>;

function productionCustomizationText(
  item: WebProductionSourceItem,
  field: "designText" | "notes",
): string {
  if (!item.bundleComponents) return item[field] ?? "";
  const descriptor = field === "designText" ? "wording" : "design instructions";
  return item.bundleComponents.map((component) => {
    const value = component[field].trim();
    return value
      ? `${productionComponentLabels[component.componentKey]} — ${descriptor}\n${value}`
      : "";
  }).filter(Boolean).join("\n\n");
}

type WebProductionJobBase = Readonly<{
  order: Readonly<{ id: string; orderNumber: string }>;
  billingAddress: NormalizedAddress;
  deliveryAddress: NormalizedAddress;
  deliveryMethod: DeliveryPreference;
  orderItemIds: readonly string[];
  now: Date;
}>;
type PaidStatus = "paid" | "refunded";
type UnpaidStatus = "awaiting_payment" | "processing" | "failed" | "cancelled";
type PersistedWebProductionJobInput = WebProductionJobBase & Readonly<{
  items: readonly WebProductionSourceItem[];
  paymentStatus: PaidStatus | UnpaidStatus;
}>;
type CartWebProductionJobInput = WebProductionJobBase & Readonly<{
  cart: RepricedCheckoutCart;
  paymentStatus: PaidStatus;
}>;

export function buildWebProductionJobSnapshot(
  input: WebProductionJobBase & Readonly<{
    items: readonly WebProductionSourceItem[];
    paymentStatus: UnpaidStatus;
  }>,
): null;
export function buildWebProductionJobSnapshot(
  input: WebProductionJobBase & Readonly<{
    items: readonly WebProductionSourceItem[];
    paymentStatus: PaidStatus;
  }>,
): NonNullable<ReturnType<typeof buildWebProductionJobSnapshotImplementation>>;
export function buildWebProductionJobSnapshot(
  input: CartWebProductionJobInput,
): ReturnType<typeof buildWebProductionJobSnapshotImplementation>;
export function buildWebProductionJobSnapshot(
  input: PersistedWebProductionJobInput | CartWebProductionJobInput,
) {
  return buildWebProductionJobSnapshotImplementation(input);
}

function buildWebProductionJobSnapshotImplementation(
  input: PersistedWebProductionJobInput | CartWebProductionJobInput,
) {
  if (input.paymentStatus !== "paid" && input.paymentStatus !== "refunded") {
    return null;
  }
  const sourceItems: readonly WebProductionSourceItem[] = "items" in input
    ? input.items.filter((item) => typeof item.neededDate === "string")
    : input.cart.items.filter((item): item is RepricedCustomCheckoutItem => item.kind !== "supply").map((item) => ({ ...item, bundleComponents: item.bundleComponents ?? null }));
  if (sourceItems.length === 0) return null;
  if (input.orderItemIds.length !== sourceItems.length) {
    throw new AtomicOrderStateError("Production job item links are incomplete");
  }
  const neededDate = [...sourceItems]
    .map((item) => item.neededDate).filter((date): date is string => typeof date === "string")
    .sort()[0];
  if (!neededDate) {
    throw new AtomicOrderStateError("Production job required date is missing");
  }
  const items = Object.freeze(sourceItems.map((item, position) => Object.freeze({
    position,
    sourceOrderItemId: input.orderItemIds[position],
    productTitle: item.productTitle,
    sizeLabel: item.sizeLabel,
    quantity: item.quantity,
    designText: productionCustomizationText(item, "designText"),
    notes: productionCustomizationText(item, "notes"),
    createdAt: input.now,
  })));
  const designRequirements = items
    .map((item) => item.designText.trim())
    .filter(Boolean)
    .join("\n\n");
  const internalNotes = items
    .map((item) => item.notes.trim())
    .filter(Boolean)
    .join("\n\n");
  return Object.freeze({
    job: Object.freeze({
      jobNumber: input.order.orderNumber,
      source: "web" as const,
      orderId: input.order.id,
      customerName: input.billingAddress.fullName,
      customerEmail: input.billingAddress.email,
      customerPhone: input.billingAddress.phone,
      customerSource: "web" as const,
      urgent: sourceItems.some((item) => item.urgentServiceConfirmed),
      neededDate,
      deliveryMethod: input.deliveryMethod,
      deliveryAddress: productionAddressText(input.deliveryAddress),
      designRequirements,
      internalNotes,
      createdAt: input.now,
      updatedAt: input.now,
    }),
    items,
  });
}

export function calculateOrderTotals(
  product: {
    subtotalExGstCents: number;
    gstCents: number;
    totalInclGstCents: number;
  },
  shipping: {
    shippingExGstCents: number;
    shippingGstCents: number;
    shippingTotalInclGstCents: number;
  },
) {
  const totalExGstCents = product.subtotalExGstCents + shipping.shippingExGstCents;
  const totalGstCents = product.gstCents + shipping.shippingGstCents;
  const totalInclGstCents = product.totalInclGstCents
    + shipping.shippingTotalInclGstCents;
  const values = [
    product.subtotalExGstCents,
    product.gstCents,
    product.totalInclGstCents,
    shipping.shippingExGstCents,
    shipping.shippingGstCents,
    shipping.shippingTotalInclGstCents,
    totalExGstCents,
    totalGstCents,
    totalInclGstCents,
  ];
  if (values.some((value) => !Number.isSafeInteger(value) || value < 0)) {
    throw new AtomicOrderStateError("Order totals must be non-negative safe integer cents");
  }
  if (
    product.totalInclGstCents !== product.subtotalExGstCents + product.gstCents ||
    shipping.shippingTotalInclGstCents !==
      shipping.shippingExGstCents + shipping.shippingGstCents ||
    totalInclGstCents !== totalExGstCents + totalGstCents
  ) {
    throw new AtomicOrderStateError("Order totals do not balance");
  }
  return { totalExGstCents, totalGstCents, totalInclGstCents };
}

function isOrderNumberCollision(error: unknown): boolean {
  const seen = new Set<object>();
  let current = error;
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    if (
      "code" in current &&
      current.code === "23505" &&
      "constraint" in current &&
      current.constraint === "orders_order_number_unique"
    ) {
      return true;
    }
    current = "cause" in current ? current.cause : undefined;
  }
  return false;
}

export function createDrizzleOrderRepository(database: Database): OrderRepository {
  return {
    async findSessionByTokenDigest(tokenDigest, now) {
      const [session] = await database
        .select()
        .from(checkoutSessions)
        .where(and(
          eq(checkoutSessions.tokenDigest, tokenDigest),
          gt(checkoutSessions.expiresAt, now),
        ))
        .limit(1);
      return session ?? null;
    },

    async findBySession(sessionId) {
      const [order] = await database
        .select()
        .from(orders)
        .where(eq(orders.checkoutSessionId, sessionId))
        .limit(1);
      return order ?? null;
    },

    async getCheckoutState(sessionId) {
      const [session] = await database
        .select()
        .from(checkoutSessions)
        .where(eq(checkoutSessions.id, sessionId))
        .limit(1);
      return session ?? null;
    },

    async findOwnedUploadIds(sessionId, uploadIds) {
      if (uploadIds.length === 0) return [];
      const rows = await database
        .select({ id: checkoutUploads.id })
        .from(checkoutUploads)
        .where(and(
          eq(checkoutUploads.checkoutSessionId, sessionId),
          inArray(checkoutUploads.id, uploadIds),
          isNull(checkoutUploads.claimedByOrderItemId),
          isNull(checkoutUploads.cleanupClaimedAt),
        ));
      return rows.map(({ id }) => id);
    },

    async createAtomicOrder(input) {
      try {
        const created = await database.transaction(async (transaction) => {
          const [locked] = await transaction
            .select()
            .from(checkoutSessions)
            .where(eq(checkoutSessions.id, input.sessionId))
            .for("update")
            .limit(1);
          if (!locked) throw new AtomicOrderStateError();

          const [existing] = await transaction
            .select()
            .from(orders)
            .where(eq(orders.checkoutSessionId, input.sessionId))
            .limit(1);
          if (existing) {
            if (existing.idempotencyKey !== input.idempotencyKey) {
              throw new OrderConflictError();
            }
            return existing;
          }

          const clock = await transaction.execute<{ now: Date }>(
            sql`select clock_timestamp() as "now"`,
          );
          const lockedAt = new Date(clock.rows[0].now);
          if (
            !Number.isFinite(lockedAt.getTime()) ||
            locked.expiresAt.getTime() <= lockedAt.getTime()
          ) {
            throw new AtomicOrderStateError("The checkout session expired");
          }

          if (
            locked.completedAt ||
            locked.customerId !== input.expectedCustomerId ||
            locked.version !== input.expectedVersion ||
            locked.cartDigest !== input.expectedCartDigest ||
            input.cart.cartDigest !== input.expectedCartDigest ||
            locked.deliveryMethod !== input.deliveryMethod ||
            !isDeepStrictEqual(locked.cartSnapshot, input.cart) ||
            !isDeepStrictEqual(locked.billingAddress, input.billingAddress) ||
            !isDeepStrictEqual(locked.deliveryAddress, input.deliveryAddress)
          ) {
            throw new AtomicOrderStateError();
          }

          await assertFirstOrderOfferAvailable(transaction, locked.customerId,
            input.cart.promotion?.key === "first-order-20-v1",
            input.cart.promotion?.key === RETURNING_CUSTOMER_VOUCHER_KEY);

          let shippingQuoteId: string | null = null;
          const shippingSnapshot = input.shipping.kind === "pickup"
            ? {
                shippingProvider: null,
                shippingServiceCode: "pickup",
                shippingServiceName: "Pickup",
                shippingProviderReference: null,
                shippingIsTest: false,
                shippingRequestDigest: null,
                shippingExGstCents: 0,
                shippingGstCents: 0,
                shippingTotalInclGstCents: 0,
              }
            : (() => {
                const expiry = input.shipping.quote.expiresAt.getTime();
                if (
                  !Number.isFinite(expiry) ||
                  expiry <= lockedAt.getTime()
                ) {
                  throw new AtomicOrderStateError("The fresh shipping quote expired");
                }
                return {
                  shippingProvider: input.shipping.quote.provider,
                  shippingServiceCode: input.shipping.quote.serviceCode,
                  shippingServiceName: input.shipping.quote.serviceName,
                  shippingProviderReference: input.shipping.quote.providerReference,
                  shippingIsTest: input.shipping.quote.isTest,
                  shippingRequestDigest: input.shipping.requestDigest,
                  shippingExGstCents: input.shipping.quote.amountExGstCents,
                  shippingGstCents: input.shipping.quote.gstCents,
                  shippingTotalInclGstCents: input.shipping.quote.amountInclGstCents,
                };
              })();

          if (input.shipping.kind === "post") {
            const [quote] = await transaction
              .insert(shippingQuotes)
              .values({
                checkoutSessionId: input.sessionId,
                requestDigest: input.shipping.requestDigest,
                ...input.shipping.quote,
              })
              .onConflictDoUpdate({
                target: [
                  shippingQuotes.checkoutSessionId,
                  shippingQuotes.provider,
                  shippingQuotes.providerReference,
                ],
                set: {
                  requestDigest: input.shipping.requestDigest,
                  serviceCode: input.shipping.quote.serviceCode,
                  serviceName: input.shipping.quote.serviceName,
                  amountExGstCents: input.shipping.quote.amountExGstCents,
                  gstCents: input.shipping.quote.gstCents,
                  amountInclGstCents: input.shipping.quote.amountInclGstCents,
                  rawResponseHash: input.shipping.quote.rawResponseHash,
                  isTest: input.shipping.quote.isTest,
                  expiresAt: input.shipping.quote.expiresAt,
                },
              })
              .returning({ id: shippingQuotes.id });
            shippingQuoteId = quote.id;
          }

          const { totalExGstCents, totalGstCents, totalInclGstCents } =
            calculateOrderTotals(input.cart, shippingSnapshot);
          const pricingSnapshot = buildOrderPricingSnapshot(input.cart, input.shipping);
          if (pricingSnapshot.finalTotalCents !== totalInclGstCents) {
            throw new AtomicOrderStateError("The immutable pricing snapshot does not balance");
          }
          const [order] = await transaction
            .insert(orders)
            .values({
              orderNumber: input.orderNumber,
              paymentReference: input.orderNumber,
              checkoutSessionId: input.sessionId,
              checkoutSessionVersion: input.expectedVersion,
              idempotencyKey: input.idempotencyKey,
              customerId: locked.customerId,
              customerEmail: input.billingAddress.email,
              market: input.cart.market,
              currency: input.cart.currency,
              priceBookRevision: input.cart.priceBookRevision,
              taxJurisdiction: input.cart.taxJurisdiction,
              taxRateBasisPoints: input.cart.taxRateBasisPoints,
              discountCents: input.cart.discountCents,
              designSurchargeCents: input.cart.designSurchargeCents,
              pricingSnapshot,
              deliveryMethod: input.deliveryMethod,
              shippingQuoteId,
              attribution: input.attribution ?? null,
              ...shippingSnapshot,
              productSubtotalExGstCents: input.cart.subtotalExGstCents,
              productGstCents: input.cart.gstCents,
              productTotalInclGstCents: input.cart.totalInclGstCents,
              totalExGstCents,
              totalGstCents,
              totalInclGstCents,
            })
            .returning();

          if (input.cart.items.some((item) => item.kind === "supply")) {
            await reserveSuppliesForOrder(transaction, order.id, input.cart, input.deliveryMethod, input.now);
          }
          for (const [position, item] of input.cart.items.entries()) {
            if (item.kind === "supply") {
              await transaction.insert(suppliesOrderItems).values({ orderId: order.id, position,
                clientItemId: item.clientItemId, productKey: item.productKey, productSlug: item.productSlug,
                productTitle: item.productTitle, sizeKey: item.sizeKey, sizeLabel: item.sizeLabel,
                supplySnapshot: item.supplySnapshot, quantity: item.quantity, priceLines: item.unitPrice.lines,
                unitSubtotalExGstCents: item.unitPrice.subtotalExGstCents, unitGstCents: item.unitPrice.gstCents,
                unitTotalInclGstCents: item.unitPrice.totalInclGstCents, lineSubtotalExGstCents: item.lineSubtotalExGstCents,
                lineGstCents: item.lineGstCents, lineTotalInclGstCents: item.lineTotalInclGstCents });
              continue;
            }
            const customizationSnapshot = buildOrderItemCustomizationSnapshot(item);
            const itemUploads = !item.uploadReferences?.length ? [] : await transaction
              .select({ id: checkoutUploads.id, originalName: checkoutUploads.originalName })
              .from(checkoutUploads)
              .where(and(
                eq(checkoutUploads.checkoutSessionId, input.sessionId),
                inArray(checkoutUploads.id, [...item.uploadReferences]),
              ));
            const photoMetadata = buildOrderItemPhotoMetadata(item, itemUploads, input.productRegistry);
            const [orderItem] = await transaction
              .insert(orderItems)
              .values({
                checkoutSessionId: input.sessionId,
                orderId: order.id,
                position,
                clientItemId: item.clientItemId,
                productKey: item.productKey,
                productSlug: item.productSlug,
                productTitle: item.productTitle,
                galleryDesignId: item.galleryDesign?.id,
                galleryDesignTitle: item.galleryDesign?.title,
                galleryDesignContentHash: item.galleryDesign?.contentHash,
                galleryDesignProductSlug: item.galleryDesign?.productSlug,
                sizeKey: item.sizeKey,
                sizeLabel: item.sizeLabel,
                orientation: item.orientation,
                peoplePets: item.peoplePets,
                photoSubmissionMethod: item.photoSubmissionMethod,
                designText: item.designText,
                notes: item.notes,
                neededDate: item.neededDate,
                urgentServiceConfirmed: item.urgentServiceConfirmed,
                urgentWorkingDays: item.urgentService.workingDays,
                quantity: item.quantity,
                priceLines: item.unitPrice.lines,
                uploadReferences: customizationSnapshot.uploadReferences,
                photoMetadata,
                bundleComponents: customizationSnapshot.bundleComponents,
                unitSubtotalExGstCents: item.unitPrice.subtotalExGstCents,
                unitGstCents: item.unitPrice.gstCents,
                unitTotalInclGstCents: item.unitPrice.totalInclGstCents,
                lineSubtotalExGstCents: item.lineSubtotalExGstCents,
                lineGstCents: item.lineGstCents,
                lineTotalInclGstCents: item.lineTotalInclGstCents,
              })
              .returning({ id: orderItems.id });
            if (customizationSnapshot.uploadReferences.length > 0) {
              const claimed = await transaction
                .update(checkoutUploads)
                .set({ claimedByOrderItemId: orderItem.id, claimedAt: input.now })
                .where(and(
                  eq(checkoutUploads.checkoutSessionId, input.sessionId),
                  inArray(checkoutUploads.id, [...customizationSnapshot.uploadReferences]),
                  isNull(checkoutUploads.claimedByOrderItemId),
                  isNull(checkoutUploads.cleanupClaimedAt),
                ))
                .returning({ id: checkoutUploads.id });
              if (claimed.length !== customizationSnapshot.uploadReferences.length) {
                throw new UnclaimableUploadError();
              }
            }
          }

          await transaction.insert(orderAddresses).values([
            { orderId: order.id, kind: "billing", ...input.billingAddress },
            { orderId: order.id, kind: "delivery", ...input.deliveryAddress },
          ]);

          const completed = await transaction
            .update(checkoutSessions)
            .set({
              completedAt: input.now,
              selectedShippingQuoteId: shippingQuoteId,
              updatedAt: input.now,
            })
            .where(and(
              eq(checkoutSessions.id, input.sessionId),
              eq(checkoutSessions.version, input.expectedVersion),
              eq(checkoutSessions.cartDigest, input.expectedCartDigest),
              isNull(checkoutSessions.completedAt),
            ))
            .returning({ id: checkoutSessions.id });
          if (completed.length !== 1) throw new AtomicOrderStateError();
          return order;
        });
        if (input.cart.items.some((item) => item.kind === "supply")) invalidateSuppliesInventory();
        return created;
      } catch (error) {
        if (isOrderNumberCollision(error)) throw new OrderNumberCollisionError();
        throw error;
      }
    },
  };
}
