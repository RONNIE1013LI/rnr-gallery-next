import { priceText } from "@/test/price-text";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  defaultProductRegistry,
  parseProductRegistry,
  schemaFromRegistry,
} from "@/domain/catalogue/product-registry";
import { deliveryCopy } from "@/domain/content/delivery-copy";
import { getProductBySlug } from "@/domain/catalogue/products";
import AustraliaProductPage from "./page";

const state = vi.hoisted(() => ({
  registry: undefined as unknown,
  selection: null as unknown,
  track: vi.fn(),
}));

vi.mock("@/server/admin/product-registry-runtime", () => ({
  getSafePublicProductRegistry: async () => ({ registry: state.registry }),
}));
vi.mock("@/server/gallery/gallery-runtime", () => ({
  getGalleryRuntime: () => ({
    selectionService: { resolve: vi.fn().mockImplementation(async () => state.selection) },
  }),
}));
vi.mock("@/components/analytics-event-tracker", () => ({
  AnalyticsEventTracker: (props: unknown) => {
    state.track(props);
    return null;
  },
}));

function enabledAustraliaRegistry() {
  const registry = structuredClone(defaultProductRegistry);
  for (const product of registry.markets.AU.products) {
    for (const size of product.sizes) size.amountInclTaxCents = 40_000;
    for (const charge of product.charges) charge.amountInclTaxCents = 2_000;
  }
  for (const fee of registry.markets.AU.peoplePets.fees) {
    fee.amountInclTaxCents = 5_000;
  }
  registry.markets.AU.peoplePets.additionalEachInclTaxCents = 3_000;
  for (const fee of registry.markets.AU.urgentServiceFees) {
    fee.amountInclTaxCents = 9_000;
  }
  for (const shipping of registry.markets.AU.shippingMethods) {
    if (shipping.source === "fixed") shipping.amountInclTaxCents = 3_500;
  }
  const canvas = registry.markets.AU.products.find(
    (product) => product.productKey === "digital-oil-painting-canvas",
  )!;
  canvas.sizes.find((size) => size.sizeKey === "a4")!.amountInclTaxCents = 41_234;
  registry.markets.AU.peoplePets.fees.find((fee) => fee.count === 1)!
    .amountInclTaxCents = 6_789;
  registry.markets.AU.enabled = true;
  return parseProductRegistry(registry);
}

describe("AustraliaProductPage analytics", () => {
  beforeEach(() => {
    state.registry = enabledAustraliaRegistry();
    state.track.mockClear();
    const designId = "c".repeat(64);
    state.selection = {
      id: designId,
      title: "Private Australian design title",
      altText: "Private Australian design alt text",
      imageUrl: `/gallery-images/${designId}?v=${"d".repeat(64)}`,
      contentHash: "d".repeat(64),
      productSlug: "digital-oil-painting-canvas",
      width: 1200,
      height: 1600,
    };
  });

  it("tracks the fixed AU price-book quote in AUD without conversion or design details", async () => {
    render(await AustraliaProductPage({
      params: Promise.resolve({ slug: "digital-oil-painting-canvas" }),
      searchParams: Promise.resolve({ design: "c".repeat(64) }),
    }));

    expect(screen.getByText(priceText("$480.23 AUD"), { selector: "bdi" }).closest("p"))
      .toHaveTextContent("From $480.23 AUD");
    expect(state.track).toHaveBeenCalledWith({
      event: {
        event: "view_item",
        currency: "AUD",
        value: 480.23,
        items: [{
          item_id: "digital-oil-painting-canvas",
          item_name: "Digital Oil Painting Canvas",
          item_category: "canvas",
          item_variant: "a4",
          price: 480.23,
          quantity: 1,
        }],
      },
      scopeKey: "AU:digital-oil-painting-canvas:a4",
    });
    const payload = JSON.stringify(state.track.mock.calls);
    expect(payload).not.toContain("Private Australian design title");
    expect(payload).not.toContain("gallery-images");
  });

  it("publishes registry sizes and Australian delivery details without incomplete optional product data", async () => {
    const product = getProductBySlug("digital-oil-painting-canvas")!;
    const sizes = schemaFromRegistry(state.registry as typeof defaultProductRegistry, product.key)!.sizes;
    const { container } = render(await AustraliaProductPage({
      params: Promise.resolve({ slug: product.slug }),
      searchParams: Promise.resolve({ design: "c".repeat(64), size: "a3" }),
    }));

    for (const size of sizes) {
      expect(screen.getByText(size.label)).toBeVisible();
    }
    expect(screen.getByText("In stock")).toBeVisible();
    expect(screen.getByText(deliveryCopy.production)).toBeVisible();
    expect(screen.getByText(deliveryCopy.australiaDhl)).toBeVisible();
    expect(screen.getByText(deliveryCopy.australiaStandard)).toBeVisible();
    expect(screen.getByText(deliveryCopy.australiaRemote)).toBeVisible();
    expect(screen.getByRole("link", { name: "delivery estimates for Australia" })).toHaveAttribute("href", "/shipping-delivery");
    expect(JSON.parse(container.querySelector("#rnr-product-breadcrumbs")?.textContent ?? "{}").itemListElement[1])
      .toMatchObject({ name: "Shop", item: "https://rnrgallery.com/au/shop" });
    expect(screen.getByText("Proof before printing")).toBeVisible();
    expect(screen.getByText("Two revisions included")).toBeVisible();
    expect(screen.getByRole("link", { name: "Returns & refunds" }))
      .toHaveAttribute("href", "/returns-refunds");
    expect(screen.getByRole("link", { name: "Start Your Design" }))
      .toHaveAttribute(
        "href",
        `/au/products/digital-oil-painting-canvas/configure?design=${"c".repeat(64)}&size=a3`,
      );

    const data = JSON.parse(container.querySelector("#rnr-product-data")?.textContent ?? "{}");
    expect(data.offers.shippingDetails).toBeUndefined();
    expect(data.offers.hasMerchantReturnPolicy).toBeUndefined();
  });
});
