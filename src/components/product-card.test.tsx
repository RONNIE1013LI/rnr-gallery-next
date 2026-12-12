import { priceText } from "@/test/price-text";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as analytics from "@/domain/analytics/client";
import { useLinkStatus } from "next/link";
import { products } from "@/domain/catalogue/products";
import { ProductCard } from "./product-card";
import { CataloguePage } from "./catalogue-page";
import styles from "./storefront.module.css";

vi.mock("@/domain/analytics/client", () => ({
  emitAnalyticsEvent: vi.fn(() => true),
}));

vi.mock("next/link", async (importOriginal) => ({
  ...await importOriginal<typeof import("next/link")>(),
  useLinkStatus: vi.fn(),
}));

beforeEach(() => {
  vi.mocked(analytics.emitAnalyticsEvent).mockClear();
  vi.mocked(useLinkStatus).mockReturnValue({ pending: false });
});

describe("ProductCard", () => {
  it("shows feedback inside the product link while navigation is pending", () => {
    vi.mocked(useLinkStatus).mockReturnValue({ pending: true });
    render(<ProductCard product={products[1]} />);

    expect(screen.getByRole("link")).toContainElement(screen.getByText("Opening artwork options…"));
  });

  it("shortens only the standard roll-up description, preserving custom catalogue copy", () => {
    const product = products.find(({ key }) => key === "roll-up-banner")!;
    const { rerender } = render(<ProductCard product={product} />);
    expect(screen.getByText(/Custom 85 × 200 cm roll-up banner/)).toBeVisible();
    expect(screen.queryByText(/grey-backed PET/)).not.toBeInTheDocument();
    rerender(<ProductCard product={{ ...product, summary: "Custom package details" }} />);
    expect(screen.getByText("Custom package details")).toBeVisible();
  });

  it("presents one clear product destination and starting price", () => {
    const product = products[1];
    render(<ProductCard product={product} priority />);

    const productImage = screen.getByRole("img", { name: product.image.alt });
    const productLink = screen.getByRole("link");

    expect(screen.getByRole("heading", { name: product.title })).toBeVisible();
    expect(productImage)
      .toHaveAttribute("fetchpriority", "high");
    expect(productImage).toHaveAttribute("loading", "eager");
    expect(productImage).toHaveAttribute(
      "sizes",
      "(max-width: 560px) calc(100vw - 2.5rem - 2px), (max-width: 650px) calc(92vw - 2px), (max-width: 1100px) calc(44.75vw - 2px), (max-width: 1363px) calc(29vw - 2px), (max-width: 1567px) calc(21.125vw - 2px), 328px",
    );
    expect(productLink).toContainElement(productImage);
    expect(productLink).toContainElement(screen.getByRole("heading", { name: product.title }));
    expect(productLink).toHaveAttribute(
      "href",
      `/products/${product.slug}/configure`,
    );
    expect(screen.getByText("Create Your Artwork")).toHaveClass(styles.primaryButton);
    expect(screen.getByText(priceText("$120.75 NZD"), { selector: "bdi" }).closest("p")).toHaveTextContent("From $120.75 NZD incl GST");
    expect(screen.queryByText(/excl GST/i)).not.toBeInTheDocument();
  });

  it("renders a fixed Australian price and AU route without NZ fallback", () => {
    const product = products[1];
    render(
      <ProductCard
        product={product}
        market="AU"
        priceInclTaxCents={32_000}
      />,
    );

    expect(screen.getByRole("link")).toHaveAttribute(
      "href",
      `/au/products/${product.slug}/configure`,
    );
    expect(screen.getByText(priceText("$320.00 AUD"), { selector: "bdi" }).closest("p")).toHaveTextContent("From $320.00 AUD");
    expect(screen.queryByText(/\bNZD\b/)).not.toBeInTheDocument();
  });
});

describe("CataloguePage image loading", () => {
  it.each(["NZ", "AU"] as const)("keeps %s category navigation in its market and marks the current page", (market) => {
    const prefix = market === "AU" ? "/au" : "";
    render(<CataloguePage eyebrow="Banners" title="Banners" description="Choose a format" path={`${prefix}/banners`} market={market} products={[]} />);
    const navigation = within(screen.getByRole("navigation", { name: "Browse artwork categories" }));
    expect(navigation.getByRole("link", { name: "Banners" })).toHaveAttribute("href", `${prefix}/banners`);
    expect(navigation.getByRole("link", { name: "Banners" })).toHaveAttribute("aria-current", "page");
    expect(navigation.getByRole("link", { name: "Canvas" })).toHaveAttribute("href", `${prefix}/canvas`);
    expect(navigation.getByRole("link", { name: "Canvas" })).not.toHaveAttribute("aria-current");
    expect(navigation.getByRole("link", { name: "Family" })).toHaveAttribute("href", "/design-gallery?occasion=family-portrait");
  });

  it("tracks the visible item list and the selected product without delaying navigation", async () => {
    render(
      <CataloguePage
        eyebrow="Products"
        title="Shop"
        description="Choose a format"
        path="/shop"
        products={products.slice(0, 2)}
      />,
    );

    await waitFor(() => expect(analytics.emitAnalyticsEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        event: "view_item_list",
        item_list_id: "nz:/shop",
        item_list_name: "Shop",
      }),
    ));

    const firstProductLink = screen.getAllByRole("link")
      .find((link) => link.getAttribute("href")?.includes("/configure"));
    expect(firstProductLink).toBeDefined();
    fireEvent.click(firstProductLink!);
    expect(analytics.emitAnalyticsEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        event: "select_item",
        item_list_id: "nz:/shop",
        item_list_name: "Shop",
      }),
    );
  });

  it("eager-loads only the first Shop product image", () => {
    render(
      <CataloguePage
        eyebrow="Products"
        title="Shop"
        description="Choose a format"
        products={products.slice(0, 4)}
      />,
    );

    const images = screen.getAllByRole("img");
    expect(images).toHaveLength(4);
    expect(images[0]).toHaveAttribute("fetchpriority", "high");
    expect(images[0]).toHaveAttribute("loading", "eager");
    for (const image of images.slice(1)) {
      expect(image).not.toHaveAttribute("fetchpriority", "high");
      expect(image).not.toHaveAttribute("loading", "eager");
    }
  });

  it("publishes a breadcrumb canonical for the current category", () => {
    const { container } = render(
      <CataloguePage
        eyebrow="Canvas"
        title="Custom canvas"
        description="Choose a format"
        path="/canvas"
        breadcrumbLabel="Canvas"
        products={products.slice(0, 2)}
      />,
    );

    expect(JSON.parse(container.querySelector("#rnr-catalogue-breadcrumbs")?.textContent ?? "{}"))
      .toMatchObject({
        "@type": "BreadcrumbList",
        itemListElement: [
          { position: 1, name: "Home", item: "https://rnrgallery.com/" },
          { position: 2, name: "Canvas", item: "https://rnrgallery.com/canvas" },
        ],
      });
  });

});
