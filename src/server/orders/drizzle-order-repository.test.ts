import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { normalizeAddress } from "@/domain/address/schema";
import { repriceCart } from "@/domain/checkout/reprice-cart";
import {
  buildOrderItemCustomizationSnapshot,
  buildOrderItemPhotoMetadata,
  buildWebProductionJobSnapshot,
  calculateOrderTotals,
} from "./drizzle-order-repository";

describe("atomic order totals", () => {
  it("rejects a safe product and shipping sum that overflows safe cents", () => {
    expect(() => calculateOrderTotals({
      subtotalExGstCents: Number.MAX_SAFE_INTEGER - 10,
      gstCents: 5,
      totalInclGstCents: Number.MAX_SAFE_INTEGER - 5,
    }, {
      shippingExGstCents: 20,
      shippingGstCents: 3,
      shippingTotalInclGstCents: 23,
    })).toThrow("safe integer cents");
  });
});

describe("order item customisation snapshot", () => {
  it.each([
    ["photo-print-canvas", "a4", 0],
    ["digital-oil-painting-canvas", "a4", 1],
    ["custom-themed-canvas", "a3", 0],
  ] as const)("persists %s uploads without requiring background removal selections", (productKey, sizeKey, peoplePets) => {
    const id = randomUUID();
    const [item] = repriceCart({ version: 1, items: [{
      clientItemId: randomUUID(), productKey, sizeKey,
      orientation: "landscape", peoplePets, photoSubmissionMethod: "upload",
      uploadReferences: [id], designText: "", notes: "", neededDate: "2027-08-10",
      urgentServiceConfirmed: false, quantity: 1,
    }] }).items;
    expect(buildOrderItemPhotoMetadata(item, [{ id, originalName: "family.jpg" }]))
      .toEqual([expect.objectContaining({
        fileId: id,
        originalName: "family.jpg",
        position: 1,
        role: "additional",
        isMain: false,
        removeBackground: false,
        backgroundRemovalIncluded: false,
        backgroundRemovalChargeInclGstCents: 0,
      })]);
  });

  it("persists explicit main and paid additional background removal metadata", () => {
    const ids = [randomUUID(), randomUUID(), randomUUID()];
    const item = repriceCart({
      version: 1,
      items: [{ clientItemId: randomUUID(), productKey: "digital-oil-painting-banner", sizeKey: "160x80", peoplePets: 1, photoSubmissionMethod: "upload", uploadReferences: ids, mainPhotoUploadId: ids[1], extraBackgroundRemovalUploadIds: [ids[2]], designText: "", notes: "", neededDate: "2027-08-10", urgentServiceConfirmed: false, urgentWorkingDays: 5, quantity: 1 }],
      shipping: { country: "NZ", method: "standard" },
    });
    const photos = buildOrderItemPhotoMetadata(item.items[0], ids.map((id, i) => ({ id, originalName: `photo-${i + 1}.png` })));
    expect(() => buildOrderItemPhotoMetadata({ ...item.items[0], mainPhotoUploadId: undefined }, []))
      .toThrow("Photo order item is missing an explicit main photo");
    expect(photos.map((photo) => ({ position: photo.position, role: photo.role, removeBackground: photo.removeBackground, backgroundRemovalIncluded: photo.backgroundRemovalIncluded }))).toEqual([
      { position: 1, role: "additional", removeBackground: false, backgroundRemovalIncluded: false },
      { position: 2, role: "main", removeBackground: true, backgroundRemovalIncluded: true },
      { position: 3, role: "additional", removeBackground: true, backgroundRemovalIncluded: false },
    ]);
  });

  it("persists each Banner Bundle component main photo and paid background removal", () => {
    const ids = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
    const [item] = repriceCart({
      version: 1,
      items: [{
        clientItemId: randomUUID(),
        productKey: "banner-bundle",
        sizeKey: "rollup-wall-200x100",
        peoplePets: 0,
        photoSubmissionMethod: "upload",
        designText: "",
        notes: "",
        neededDate: "2027-08-10",
        urgentServiceConfirmed: false,
        quantity: 1,
        uploadReferences: ids,
        bundleComponents: [
          {
            componentKey: "roll-up",
            photoSubmissionMethod: "upload",
            designText: "Roll-up wording",
            notes: "",
            uploadReferences: ids.slice(0, 2),
            mainPhotoUploadId: ids[1],
            extraBackgroundRemovalUploadIds: [ids[0]],
          },
          {
            componentKey: "wall-banner",
            photoSubmissionMethod: "upload",
            designText: "Wall Banner wording",
            notes: "",
            uploadReferences: ids.slice(2),
            mainPhotoUploadId: ids[2],
            extraBackgroundRemovalUploadIds: [ids[3]],
          },
        ],
      }],
      shipping: { country: "NZ", method: "standard" },
    }).items;
    const lineAmounts = new Map(item.unitPrice.lines.map((line) => [
      line.key,
      line.amountInclGstCents ?? 0,
    ]));

    expect(buildOrderItemPhotoMetadata(
      item,
      ids.map((id, index) => ({ id, originalName: `bundle-${index + 1}.jpg` })),
    )).toEqual([
      expect.objectContaining({
        fileId: ids[0], role: "additional", isMain: false,
        removeBackground: true, backgroundRemovalIncluded: false,
        backgroundRemovalChargeInclGstCents:
          lineAmounts.get("roll-up-background-removals"),
      }),
      expect.objectContaining({
        fileId: ids[1], role: "main", isMain: true,
        removeBackground: true, backgroundRemovalIncluded: true,
        backgroundRemovalChargeInclGstCents: 0,
      }),
      expect.objectContaining({
        fileId: ids[2], role: "main", isMain: true,
        removeBackground: true, backgroundRemovalIncluded: true,
        backgroundRemovalChargeInclGstCents: 0,
      }),
      expect.objectContaining({
        fileId: ids[3], role: "additional", isMain: false,
        removeBackground: true, backgroundRemovalIncluded: false,
        backgroundRemovalChargeInclGstCents:
          lineAmounts.get("wall-banner-background-removals"),
      }),
    ]);
  });

  it("stores null for an ordinary product", () => {
    const [item] = repriceCart({
      version: 1,
      items: [{
        clientItemId: randomUUID(),
        productKey: "photo-print-canvas",
        sizeKey: "a4",
        orientation: "landscape",
        peoplePets: 0,
        photoSubmissionMethod: "later",
        designText: "Family",
        notes: "",
        neededDate: "2026-08-12",
        urgentServiceConfirmed: false,
        quantity: 1,
        uploadReferences: [],
      }],
    }, { now: new Date("2026-08-04T00:00:00.000Z") }).items;

    expect(buildOrderItemCustomizationSnapshot(item)).toEqual({
      bundleComponents: null,
      uploadReferences: [],
    });
  });

  it("deep-freezes both Bundle groups and one flattened upload union", () => {
    const uploadIds = [randomUUID(), randomUUID(), randomUUID()];
    const [item] = repriceCart({
      version: 1,
      items: [{
        clientItemId: randomUUID(),
        productKey: "banner-bundle",
        sizeKey: "rollup-wall-200x100",
        peoplePets: 0,
        photoSubmissionMethod: "upload",
        designText: "",
        notes: "",
        neededDate: "2026-08-12",
        urgentServiceConfirmed: false,
        quantity: 1,
        uploadReferences: uploadIds,
        bundleComponents: [
          {
            componentKey: "roll-up",
            photoSubmissionMethod: "upload",
            designText: "Roll-up wording",
            notes: "Roll-up notes",
            uploadReferences: uploadIds.slice(0, 2),
            mainPhotoUploadId: uploadIds[0],
            extraBackgroundRemovalUploadIds: [uploadIds[1]],
          },
          {
            componentKey: "wall-banner",
            photoSubmissionMethod: "upload",
            designText: "Wall wording",
            notes: "Wall notes",
            uploadReferences: uploadIds.slice(2),
            mainPhotoUploadId: uploadIds[2],
          },
        ],
      }],
    }, { now: new Date("2026-08-04T00:00:00.000Z") }).items;

    const snapshot = buildOrderItemCustomizationSnapshot(item);

    expect(snapshot.uploadReferences).toEqual(uploadIds);
    expect(new Set(snapshot.uploadReferences).size).toBe(uploadIds.length);
    expect(snapshot.bundleComponents?.map(({ componentKey }) => componentKey)).toEqual([
      "roll-up",
      "wall-banner",
    ]);
    expect(snapshot.bundleComponents).not.toBe(item.bundleComponents);
    expect(Object.isFrozen(snapshot)).toBe(true);
    expect(Object.isFrozen(snapshot.uploadReferences)).toBe(true);
    expect(Object.isFrozen(snapshot.bundleComponents)).toBe(true);
    expect(Object.isFrozen(snapshot.bundleComponents?.[0])).toBe(true);
    expect(Object.isFrozen(snapshot.bundleComponents?.[0].uploadReferences)).toBe(true);
    expect(Object.isFrozen(
      snapshot.bundleComponents?.[0].extraBackgroundRemovalUploadIds,
    )).toBe(true);
  });
});

describe("web order production job snapshot", () => {
  it.each(["awaiting_payment", "processing", "failed", "cancelled"] as const)(
    "does not admit a %s web order to production",
    (paymentStatus) => {
      const now = new Date("2026-08-04T00:00:00.000Z");
      const priced = repriceCart({
        version: 1,
        items: [{
          clientItemId: randomUUID(),
          productKey: "photo-print-canvas",
          sizeKey: "a4",
          orientation: "landscape",
          peoplePets: 0,
          photoSubmissionMethod: "later",
          designText: "Family",
          notes: "",
          neededDate: "2026-08-12",
          urgentServiceConfirmed: false,
          quantity: 1,
          uploadReferences: [],
        }],
      }, { now });
      const address = normalizeAddress({
        country: "NZ",
        fullName: "Aroha Ngata",
        building: "",
        street: "12 Queen Street",
        suburb: "Auckland Central",
        region: "Auckland",
        postcode: "1010",
        phone: "021 123 4567",
        email: "aroha@example.test",
      });

      expect(buildWebProductionJobSnapshot({
        order: { id: randomUUID(), orderNumber: "RNR-2026-UNPAID" },
        items: priced.items,
        billingAddress: address,
        deliveryAddress: address,
        deliveryMethod: "post",
        orderItemIds: [randomUUID()],
        now,
        paymentStatus,
      })).toBeNull();
    },
  );

  it("maps all ordered items and the earliest required date without copying money", () => {
    const now = new Date("2026-08-04T00:00:00.000Z");
    const priced = repriceCart({
      version: 1,
      items: [
        {
          clientItemId: randomUUID(),
          productKey: "photo-print-canvas",
          sizeKey: "a4",
          orientation: "landscape",
          peoplePets: 0,
          photoSubmissionMethod: "later",
          designText: "  First design  ",
          notes: "  First note  ",
          neededDate: "2026-08-12",
          urgentServiceConfirmed: false,
          quantity: 1,
          uploadReferences: [],
        },
        {
          clientItemId: randomUUID(),
          productKey: "roll-up-banner",
          sizeKey: "standard",
          peoplePets: 0,
          photoSubmissionMethod: "later",
          designText: "Second design",
          notes: "Second note",
          neededDate: "2026-08-08",
          urgentServiceConfirmed: true,
          quantity: 2,
          uploadReferences: [],
        },
      ],
    }, { now });
    const address = normalizeAddress({
      country: "NZ",
      fullName: "Aroha Ngata",
      building: "",
      street: "12 Queen Street",
      suburb: "Auckland Central",
      region: "Auckland",
      postcode: "1010",
      phone: "021 123 4567",
      email: "AROHA@EXAMPLE.TEST",
    });
    const orderItemIds = [randomUUID(), randomUUID()];

    const snapshot = buildWebProductionJobSnapshot({
      order: { id: randomUUID(), orderNumber: "RNR-2026-ABC123" },
      items: priced.items,
      billingAddress: address,
      deliveryAddress: address,
      deliveryMethod: "post",
      orderItemIds,
      now,
      paymentStatus: "paid",
    });

    expect(snapshot.job).toEqual(expect.objectContaining({
      jobNumber: "RNR-2026-ABC123",
      source: "web",
      customerName: "Aroha Ngata",
      customerEmail: "AROHA@EXAMPLE.TEST",
      customerPhone: "+64211234567",
      customerSource: "web",
      urgent: true,
      neededDate: "2026-08-08",
      deliveryMethod: "post",
      deliveryAddress: "Aroha Ngata\n12 Queen Street\nAuckland Central\nAuckland\n1010\nNZ",
    }));
    expect(snapshot.job).not.toHaveProperty("amountPayableCents");
    expect(snapshot.items).toEqual([
      expect.objectContaining({
        position: 0,
        sourceOrderItemId: orderItemIds[0],
        productTitle: "Photo Print Canvas",
        sizeLabel: "A4 — 29.7 × 21 cm",
        quantity: 1,
        designText: "  First design  ",
        notes: "  First note  ",
      }),
      expect.objectContaining({
        position: 1,
        sourceOrderItemId: orderItemIds[1],
        productTitle: "Roll-Up Banner",
        sizeLabel: "85 × 200 cm",
        quantity: 2,
      }),
    ]);
    expect(snapshot.job).toMatchObject({
      designRequirements: "First design\n\nSecond design",
      internalNotes: "First note\n\nSecond note",
    });
  });

  it("projects labelled Bundle component wording and instructions without flattening the order snapshot", () => {
    const now = new Date("2026-08-04T00:00:00.000Z");
    const priced = repriceCart({
      version: 1,
      items: [{
        clientItemId: randomUUID(),
        productKey: "banner-bundle",
        sizeKey: "rollup-wall-200x100",
        peoplePets: 0,
        photoSubmissionMethod: "later",
        designText: "",
        notes: "",
        neededDate: "2026-08-12",
        urgentServiceConfirmed: false,
        quantity: 1,
        uploadReferences: [],
        bundleComponents: [
          {
            componentKey: "roll-up",
            photoSubmissionMethod: "later",
            designText: "Roll-Up wording",
            notes: "Keep the logo clear",
            uploadReferences: [],
          },
          {
            componentKey: "wall-banner",
            photoSubmissionMethod: "later",
            designText: "Wall Banner wording",
            notes: "Use the wide layout",
            uploadReferences: [],
          },
        ],
      }],
    }, { now });
    const address = normalizeAddress({
      country: "NZ",
      fullName: "Aroha Ngata",
      building: "",
      street: "12 Queen Street",
      suburb: "Auckland Central",
      region: "Auckland",
      postcode: "1010",
      phone: "021 123 4567",
      email: "aroha@example.test",
    });

    const snapshot = buildWebProductionJobSnapshot({
      order: { id: randomUUID(), orderNumber: "RNR-2026-BUNDLE" },
      items: priced.items,
      billingAddress: address,
      deliveryAddress: address,
      deliveryMethod: "post",
      orderItemIds: [randomUUID()],
      now,
      paymentStatus: "paid",
    });

    expect(snapshot.items[0]).toMatchObject({
      designText: "Roll-Up Banner — wording\nRoll-Up wording\n\nWall Banner — wording\nWall Banner wording",
      notes: "Roll-Up Banner — design instructions\nKeep the logo clear\n\nWall Banner — design instructions\nUse the wide layout",
    });
    expect(snapshot.job).toMatchObject({
      designRequirements: snapshot.items[0].designText,
      internalNotes: snapshot.items[0].notes,
    });
    expect(priced.items[0].bundleComponents?.map((component) => component.designText)).toEqual([
      "Roll-Up wording",
      "Wall Banner wording",
    ]);
  });
});
