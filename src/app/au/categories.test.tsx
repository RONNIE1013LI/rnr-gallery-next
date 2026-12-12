import { priceText } from "@/test/price-text";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  defaultProductRegistry,
  parseProductRegistry,
} from "@/domain/catalogue/product-registry";
import AustraliaCanvasPage, { generateMetadata as canvasMetadata } from "./canvas/page";
import AustraliaBannersPage, { generateMetadata as bannersMetadata } from "./banners/page";

const state = vi.hoisted(() => ({ registry: undefined as unknown }));

vi.mock("@/server/admin/product-registry-runtime", () => ({
  getSafePublicProductRegistry: async () => ({ registry: state.registry }),
}));

function enabledAustraliaRegistry() {
  const registry = structuredClone(defaultProductRegistry);
  for (const product of registry.markets.AU.products) {
    for (const size of product.sizes) size.amountInclTaxCents = 40_000;
    for (const charge of product.charges) charge.amountInclTaxCents = 3_000;
  }
  for (const fee of registry.markets.AU.peoplePets.fees) fee.amountInclTaxCents = fee.count * 6_000;
  registry.markets.AU.peoplePets.additionalEachInclTaxCents = 4_000;
  for (const fee of registry.markets.AU.urgentServiceFees) fee.amountInclTaxCents = 10_000;
  for (const shipping of registry.markets.AU.shippingMethods) shipping.amountInclTaxCents = 4_500;
  registry.markets.AU.enabled = true;
  return parseProductRegistry(registry);
}

describe("Australia category pages", () => {
  it("publishes the Canvas category in AUD with direct configuration links", async () => {
    state.registry = enabledAustraliaRegistry();
    render(await AustraliaCanvasPage());

    expect(screen.getByRole("heading", { name: "Custom Canvas Prints for Australia" }))
      .toBeVisible();
    expect(screen.getByRole("heading", { name: "Choosing personalised canvas for Australia" }))
      .toBeVisible();
    expect(screen.getAllByText(priceText("$400.00 AUD"), { selector: "bdi" })[0].closest("p")).toHaveTextContent("From $400.00 AUD");
    expect(screen.queryByText(/\bNZD\b/)).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Photo Print Canvas" }).closest("a"))
      .toHaveAttribute("href", "/au/products/photo-print-canvas/configure");
    expect(await canvasMetadata()).toMatchObject({
      alternates: { canonical: "https://rnrgallery.com/au/canvas" },
    });
  });

  it("publishes the Banners category in AUD with direct configuration links", async () => {
    state.registry = enabledAustraliaRegistry();
    render(await AustraliaBannersPage());

    expect(screen.getByRole("heading", { name: "Custom Banners for Australia" }))
      .toBeVisible();
    expect(screen.getByRole("heading", { name: "Choosing a banner for Australia" }))
      .toBeVisible();
    expect(screen.getAllByText(priceText("$400.00 AUD"), { selector: "bdi" })[0].closest("p")).toHaveTextContent("From $400.00 AUD");
    expect(screen.queryByText(/\bNZD\b/)).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Roll-Up Banner" }).closest("a"))
      .toHaveAttribute("href", "/au/products/roll-up-banner/configure");
    expect(await bannersMetadata()).toMatchObject({
      alternates: { canonical: "https://rnrgallery.com/au/banners" },
    });
  });
});
