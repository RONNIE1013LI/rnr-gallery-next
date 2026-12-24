import { priceText } from "@/test/price-text";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  defaultProductRegistry,
  parseProductRegistry,
  schemaFromRegistry,
} from "@/domain/catalogue/product-registry";
import { deliveryCopy } from "@/domain/content/delivery-copy";
import { getProductBySlug } from "@/domain/catalogue/products";
import AustraliaProductPage, {
  generateMetadata as generateAustraliaProductMetadata,
} from "@/app/au/products/[slug]/page";
import styles from "@/components/storefront.module.css";
import ProductPage, {
  generateMetadata as generateNewZealandProductMetadata,
  loadProductArtwork,
  ProductPageContent,
} from "./page-content";

const state = vi.hoisted(() => ({
  registry: undefined as unknown,
  selection: null as unknown,
  track: vi.fn(),
  artwork: [] as unknown[],
  artworkUnavailable: false,
}));

vi.mock("@/server/admin/product-registry-runtime", () => ({
  getSafePublicProductRegistry: async () => ({ registry: state.registry }),
}));
vi.mock("@/server/gallery/gallery-runtime", () => ({
  getGalleryRuntime: () => ({
    selectionService: { resolve: vi.fn().mockImplementation(async () => state.selection) },
    publicService: { list: async () => {
      if (state.artworkUnavailable) throw new Error("Gallery unavailable");
      return { items: state.artwork };
    } },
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
    for (const size of product.sizes) size.amountInclTaxCents ??= 40_000;
    for (const charge of product.charges) charge.amountInclTaxCents ??= 2_000;
  }
  for (const fee of registry.markets.AU.peoplePets.fees) {
    fee.amountInclTaxCents ??= 5_000;
  }
  registry.markets.AU.peoplePets.additionalEachInclTaxCents ??= 3_000;
  for (const fee of registry.markets.AU.urgentServiceFees) {
    fee.amountInclTaxCents ??= 9_000;
  }
  for (const shipping of registry.markets.AU.shippingMethods) {
    if (shipping.source === "fixed") shipping.amountInclTaxCents ??= 3_500;
  }
  const photo = registry.markets.AU.products.find((entry) => entry.productKey === "photo-print-canvas")!;
  photo.sizes.find((size) => size.sizeKey === "a4")!.amountInclTaxCents = 12_345;
  registry.markets.AU.enabled = true;
  return parseProductRegistry(registry);
}

const bundleProps = {
  params: Promise.resolve({ slug: "banner-bundle" }),
  searchParams: Promise.resolve({}),
};

describe("ProductPageContent", () => {
  beforeEach(() => {
    state.registry = defaultProductRegistry;
    state.selection = null;
    state.track.mockClear();
    state.artwork = [];
    state.artworkUnavailable = false;
  });

  it("makes the AU photo print page answer the observed purchase intent", async () => {
    state.registry = enabledAustraliaRegistry();
    const props = {
      params: Promise.resolve({ slug: "photo-print-canvas" }),
      searchParams: Promise.resolve({ size: "a2" }),
    };

    await expect(generateAustraliaProductMetadata(props)).resolves.toMatchObject({
      title: "Photo Canvas Prints Australia | Sizes & Prices",
      description: expect.stringContaining("Compare sizes and AUD prices"),
      alternates: {
        canonical: "https://rnrgallery.com/au/products/photo-print-canvas",
        languages: { "en-NZ": "https://rnrgallery.com/products/photo-print-canvas" },
      },
    });

    render(await AustraliaProductPage(props));
    expect(screen.getByRole("heading", { level: 1, name: "Photo Canvas Prints" })).toBeVisible();
    expect(screen.getByText("How do I choose a canvas size for my photo?")).toBeVisible();
    expect(screen.getByText("Compare print sizes on your wall")).toBeVisible();
    expect(screen.getByText("How do I plan delivery in Australia for a gift?")).toBeVisible();
    expect(screen.getByRole("heading", { name: "Canvas print sizes and prices" })).toBeVisible();
    expect(screen.getByText(/^A4 /).querySelector("bdi")).toHaveTextContent("$123.45 AUD");
    expect(screen.getByRole("link", { name: "Delivery estimates for Australia" }))
      .toHaveAttribute("href", "/shipping-delivery");
    expect(screen.getByRole("link", { name: "Start Your Design" }))
      .toHaveAttribute("href", "/au/products/photo-print-canvas/configure?size=a2");
  });

  it.each([
    ["custom-themed-canvas", "Can I make a canvas collage from several photos?"],
    ["roll-up-banner", "Is a pull-up banner the same as a roll-up banner?"],
    ["digital-oil-painting-banner", "What should I send for a funeral photo banner?"],
    ["banner-bundle", "Can the two banners have different photos or wording?"],
  ])("renders a product-specific buying answer for %s", (slug, question) => {
    const product = getProductBySlug(slug)!;
    render(<ProductPageContent product={product} selection={null} />);
    expect(screen.getByText(question)).toBeVisible();
    expect(screen.getByRole("link", { name: "Delivery estimates for New Zealand" }))
      .toHaveAttribute("href", "/shipping-delivery");
  });

  it("links the banner bundle to its two formats without fetching an unfiltered gallery", async () => {
    const product = getProductBySlug("banner-bundle")!;
    state.artwork = [{
      productSlug: "banner-bundle",
      seoIndex: true,
      hiddenFromListings: false,
      canonicalPublicSlug: null,
    }];
    await expect(loadProductArtwork(product)).resolves.toEqual([]);
    render(<ProductPageContent product={product} selection={null} />);
    expect(screen.getByRole("link", { name: "Browse designs for your event" })).toHaveAttribute(
      "href", "/design-gallery?design_type=roll-up-banner&design_type=wall-hanging-banners",
    );
  });

  it("links only matching, indexable public artwork from the product page", async () => {
    const artwork = {
      id: "c".repeat(64), productSlug: "digital-oil-painting-canvas",
      publicSlug: "family-portrait-example", displayTitle: "Family portrait example",
      altText: "A family portrait printed on canvas", width: 1200, height: 900,
      contentHash: "d".repeat(64), seoIndex: true, hiddenFromListings: false,
      canonicalPublicSlug: null,
    };
    state.artwork = [
      artwork,
      { ...artwork, id: "e".repeat(64), productSlug: "grave-cover", publicSlug: "wrong-product", displayTitle: "Wrong product" },
      { ...artwork, id: "f".repeat(64), seoIndex: false, publicSlug: "excluded-design", displayTitle: "Excluded design" },
      { ...artwork, id: "a".repeat(64), hiddenFromListings: true, publicSlug: "hidden-design", displayTitle: "Hidden design" },
      { ...artwork, id: "b".repeat(64), canonicalPublicSlug: "family-portrait-example", publicSlug: "duplicate-design", displayTitle: "Duplicate design" },
    ];
    render(await ProductPage({ params: Promise.resolve({ slug: "digital-oil-painting-canvas" }), searchParams: Promise.resolve({}) }));
    expect(screen.getByRole("link", { name: /Family portrait example/ })).toHaveAttribute("href", "/designs/family-portrait-example");
    expect(screen.queryByRole("link", { name: /Wrong product|Excluded design|Hidden design|Duplicate design/ })).not.toBeInTheDocument();
  });

  it("keeps ordering available when public artwork cannot be loaded", async () => {
    state.artworkUnavailable = true;
    render(await ProductPage({ params: Promise.resolve({ slug: "grave-cover" }), searchParams: Promise.resolve({}) }));
    expect(screen.getByRole("link", { name: "Start Your Design" })).toHaveAttribute("href", "/products/grave-cover/configure");
    expect(screen.getByRole("link", { name: /Browse grave cover designs/ })).toHaveAttribute("href", "/design-gallery?product=grave-cover");
  });

  it("tracks the default NZ product quote in NZD without selected-design details", async () => {
    const designId = "a".repeat(64);
    state.selection = {
      id: designId,
      title: "Private memorial wording",
      altText: "Private selected design alt text",
      imageUrl: `/gallery-images/${designId}?v=${"b".repeat(64)}`,
      contentHash: "b".repeat(64),
      productSlug: "digital-oil-painting-canvas",
      width: 1200,
      height: 1600,
    };

    render(await ProductPage({
      params: Promise.resolve({ slug: "digital-oil-painting-canvas" }),
      searchParams: Promise.resolve({ design: designId }),
    }));

    expect(state.track).toHaveBeenCalledWith({
      event: {
        event: "view_item",
        currency: "NZD",
        value: 105,
        items: [{
          item_id: "digital-oil-painting-canvas",
          item_name: "Digital Oil Painting Canvas",
          item_category: "canvas",
          item_variant: "a4",
          price: 105,
          quantity: 1,
        }],
      },
      scopeKey: "NZ:digital-oil-painting-canvas:a4",
    });
    const payload = JSON.stringify(state.track.mock.calls);
    expect(payload).not.toContain("Private memorial wording");
    expect(payload).not.toContain("gallery-images");
  });

  it("publishes registry sizes and NZ delivery details without incomplete optional product data", async () => {
    const product = getProductBySlug("digital-oil-painting-canvas")!;
    const sizes = schemaFromRegistry(defaultProductRegistry, product.key)!.sizes;
    const { container } = render(await ProductPage({
      params: Promise.resolve({ slug: product.slug }),
      searchParams: Promise.resolve({}),
    }));

    for (const size of sizes) {
      expect(screen.getByText(size.label)).toBeVisible();
    }
    expect(screen.getByText("In stock")).toBeVisible();
    expect(screen.getByText(deliveryCopy.production)).toBeVisible();
    expect(screen.getByText(deliveryCopy.newZealand)).toBeVisible();
    expect(screen.getByText("Proof before printing")).toBeVisible();
    expect(screen.getByText("Two revisions included")).toBeVisible();
    expect(screen.getByRole("link", { name: "Returns & refunds" }))
      .toHaveAttribute("href", "/returns-refunds");
    expect(screen.getByRole("link", { name: "Start Your Design" }))
      .toHaveAttribute("href", "/products/digital-oil-painting-canvas/configure");

    const data = JSON.parse(container.querySelector("#rnr-product-data")?.textContent ?? "{}");
    expect(data.offers.shippingDetails).toBeUndefined();
    expect(data.offers.hasMerchantReturnPolicy).toBeUndefined();
  });

  it("shows a validated inspiration and preserves it in the create link", () => {
    const product = getProductBySlug("digital-oil-painting-canvas")!;
    const designId = "a".repeat(64);
    render(<ProductPageContent product={product} selection={{
      id: designId,
      title: "In loving memory",
      altText: "Memorial floral canvas",
      imageUrl: `/gallery-images/${designId}?v=${"b".repeat(64)}`,
      contentHash: "b".repeat(64),
      productSlug: "digital-oil-painting-canvas",
      width: 1200,
      height: 1600,
    }} />);

    expect(screen.getByText("Selected design inspiration")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Memorial floral canvas" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Start Your Design" }))
      .toHaveAttribute("href", `/products/digital-oil-painting-canvas/configure?design=${designId}`);
  });

  it("leaves the published footer review summary as the sole product-page authority", () => {
    const product = getProductBySlug("digital-oil-painting-canvas")!;
    const { container } = render(<ProductPageContent product={product} selection={null} />);

    expect(screen.queryByRole("region", { name: "Facebook recommendations" }))
      .not.toBeInTheDocument();
    expect(screen.queryByText(/284 Facebook reviews/i)).not.toBeInTheDocument();
    const structuredData = container.querySelector("#rnr-product-data");
    const breadcrumbs = container.querySelector("#rnr-product-breadcrumbs");
    expect(structuredData).toHaveAttribute("type", "application/ld+json");
    const parsedProduct = JSON.parse(structuredData?.textContent ?? "{}");
    expect(parsedProduct).toMatchObject({
      "@type": "Product",
      name: "Digital Oil Painting Portrait Canvas",
      offers: {
        price: "120.75",
        priceCurrency: "NZD",
        availability: "https://schema.org/InStock",
      },
    });
    expect(screen.getByText(priceText("$120.75 NZD"), { selector: "bdi" }).closest("p")).toHaveTextContent(`From $120.75 NZD incl GST`);
    expect(screen.queryByText(/excl GST/i)).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Combine separate photos in one family portrait" })).toBeVisible();
    expect(screen.getByRole("link", { name: "portrait transformations" })).toHaveAttribute("href", "/#transformation");
    expect(JSON.parse(breadcrumbs?.textContent ?? "{}")).toMatchObject({
      "@type": "BreadcrumbList",
      itemListElement: [
        { position: 1, name: "Home", item: "https://rnrgallery.com/" },
        { position: 2, name: "Shop", item: "https://rnrgallery.com/shop" },
        {
          position: 3,
          name: "Digital Oil Painting Portrait Canvas",
          item: "https://rnrgallery.com/products/digital-oil-painting-canvas",
        },
      ],
    });

  });

  it("keeps Australian product links, prices and structured data in AUD", () => {
    const product = getProductBySlug("roll-up-banner")!;
    const { container } = render(
      <ProductPageContent
        product={product}
        selection={null}
        market="AU"
        priceInclTaxCents={32_000}
      />,
    );

    expect(screen.getByText(priceText("$320.00 AUD"), { selector: "bdi" }).closest("p")).toHaveTextContent("From $320.00 AUD");
    expect(screen.getByRole("link", { name: "Start Your Design" })).toHaveAttribute(
      "href",
      "/au/products/roll-up-banner/configure",
    );
    const data = JSON.parse(container.querySelector("#rnr-product-data")?.textContent ?? "{}");
    expect(data.offers).toMatchObject({
      price: "320.00",
      priceCurrency: "AUD",
      url: "https://rnrgallery.com/au/products/roll-up-banner",
    });
    expect(screen.queryByText(/\bNZD\b/)).not.toBeInTheDocument();
  });

  it("resolves the NZ Banner Bundle JSON-LD starting offer from the runtime registry", async () => {
    const { container } = render(await ProductPage(bundleProps));

    expect(JSON.parse(
      container.querySelector("#rnr-product-data")?.textContent ?? "{}",
    )).toMatchObject({
      "@type": "Product",
      name: "Banner Bundle",
      image: ["https://rnrgallery.com/media/products/banner-bundle.webp"],
      offers: {
        price: "359.99",
        priceCurrency: "NZD",
      },
    });
  });

  it("resolves the AU Banner Bundle JSON-LD starting offer from the runtime registry", async () => {
    state.registry = enabledAustraliaRegistry();

    const { container } = render(await AustraliaProductPage(bundleProps));

    expect(JSON.parse(
      container.querySelector("#rnr-product-data")?.textContent ?? "{}",
    )).toMatchObject({
      "@type": "Product",
      name: "Banner Bundle",
      image: ["https://rnrgallery.com/media/products/banner-bundle.webp"],
      offers: {
        price: "339.99",
        priceCurrency: "AUD",
      },
    });
  });

  it("preserves a selected size when opening the configurator", () => {
    const product = getProductBySlug("photo-print-canvas")!;
    const { container } = render(
      <ProductPageContent
        product={product}
        selection={null}
        market="AU"
        priceInclTaxCents={10_999}
        selectedSizeKey="a2"
      />,
    );

    expect(screen.getByText(priceText("$109.99 AUD"), { selector: "bdi" }).closest("p")).toHaveTextContent("From $109.99 AUD");
    expect(screen.getByRole("link", { name: "Start Your Design" })).toHaveAttribute(
      "href",
      "/au/products/photo-print-canvas/configure?size=a2",
    );
    const data = JSON.parse(container.querySelector("#rnr-product-data")?.textContent ?? "{}");
    expect(data.offers).toMatchObject({
      price: "109.99",
      priceCurrency: "AUD",
      url: "https://rnrgallery.com/au/products/photo-print-canvas?size=a2",
    });
  });

  it.each([
    {
      slug: "grave-cover",
      nzTitle: "Custom Grave Covers NZ",
      auTitle: "Custom Grave Covers",
    },
    {
      slug: "roll-up-banner",
      nzTitle: "Personalised Roll-Up Banner NZ",
      auTitle: "Personalised Roll-Up Banner",
    },
    {
      slug: "digital-oil-painting-canvas",
      nzTitle: "Digital Oil Painting Portrait Canvas",
      auTitle: "Digital Oil Painting Portrait Canvas",
    },
  ])("uses the correct market copy in metadata, headings and structured data for $slug", async ({
    slug, nzTitle, auTitle,
  }) => {
    state.registry = enabledAustraliaRegistry();
    const props = {
      params: Promise.resolve({ slug }),
      searchParams: Promise.resolve({}),
    };
    const nzMetadata = await generateNewZealandProductMetadata(props);
    const auMetadata = await generateAustraliaProductMetadata(props);
    expect(nzMetadata.title).toBe(slug === "roll-up-banner"
      ? "Personalised Roll-Up Banner NZ | Custom Design & Stand"
      : nzTitle);
    if (slug === "roll-up-banner") {
      expect(nzMetadata.description).toBe("Personalised roll-up (pull-up) banners for birthdays and events, with custom design, photos, an 85 × 200 cm print, stand, carry bag and proof before printing.");
    }
    expect(auMetadata.title).toBe(slug === "roll-up-banner"
      ? "Personalised Roll-Up Banner Australia | Custom Design & Stand"
      : `${auTitle} Australia`);
    expect(auMetadata.description).not.toMatch(/New Zealand|\bNZ\b/);
    if (slug === "digital-oil-painting-canvas") {
      expect(nzMetadata.description).toContain("in New Zealand.");
      expect(auMetadata.description).toContain("in Australia.");
    }

    const { container } = render(await AustraliaProductPage(props));
    expect(screen.getByRole("heading", { level: 1, name: auTitle })).toBeVisible();
    const data = JSON.parse(container.querySelector("#rnr-product-data")?.textContent ?? "{}");
    expect(data.name).toBe(auTitle);
    expect(data.description).not.toMatch(/New Zealand|\bNZ\b/);
    expect(auMetadata.description).toBe(slug === "roll-up-banner"
      ? "Custom roll-up (pull-up) banners with your photos and wording, including design, 85 × 200 cm print, stand and carry bag. Delivery to Australia; AUD pricing."
      : `${data.description} Fixed Australian pricing in AUD.`);
    expect(data.offers).toMatchObject({
      priceCurrency: "AUD",
      url: `https://rnrgallery.com/au/products/${slug}`,
    });
    expect(screen.getByRole("link", { name: "Start Your Design" })).toHaveAttribute(
      "href", `/au/products/${slug}/configure`,
    );
  });

  it.each([
    {
      slug: "custom-themed-wall-banner",
      heading: "Custom Birthday & Event Wall Banner",
      summary: /personalised birthday banner.*photos/i,
    },
    {
      slug: "digital-oil-painting-banner",
      heading: "Custom Memorial & Funeral Photo Banner",
      summary: /memorial or funeral photo banner.*remembrance wording/i,
    },
  ])("presents $slug for its commercial search intent without changing the product route", ({
    slug,
    heading,
    summary,
  }) => {
    const product = getProductBySlug(slug)!;
    const { container } = render(
      <ProductPageContent product={product} selection={null} />,
    );

    expect(screen.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    expect(screen.getByText(summary)).toBeVisible();
    expect(screen.getByRole("link", { name: "Start Your Design" }))
      .toHaveAttribute("href", `/products/${slug}/configure`);
    expect(JSON.parse(
      container.querySelector("#rnr-product-data")?.textContent ?? "{}",
    )).toMatchObject({
      name: heading,
      offers: { url: `https://rnrgallery.com/products/${slug}` },
    });
  });

  it("limits the mobile-first ad landing structure to the intended product pages", () => {
    const product = getProductBySlug("custom-themed-wall-banner")!;
    const { container } = render(
      <ProductPageContent product={product} selection={null} />,
    );

    const layout = container.querySelector(`.${styles.productDetailIntentPage}`);
    const summary = container.querySelector("[data-product-summary]");
    const media = container.querySelector("[data-product-media]");
    const details = container.querySelector("[data-product-details]");
    const callToAction = screen.getByRole("link", { name: "Start Your Design" });
    expect(layout).toBeTruthy();
    expect(summary).toBeTruthy();
    expect(media).toBeTruthy();
    expect(details).toBeTruthy();
    expect(summary?.compareDocumentPosition(media!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(summary?.parentElement?.contains(details)).toBe(true);
    expect(summary?.nextElementSibling).toBe(callToAction);
    expect(callToAction.nextElementSibling).toBe(details);
  });

  it("preserves the original media-first sticky-copy structure for unrelated products", () => {
    const product = getProductBySlug("photo-print-canvas")!;
    const { container } = render(
      <ProductPageContent product={product} selection={null} />,
    );

    const media = container.querySelector("[data-product-media]");
    const summary = container.querySelector("[data-product-summary]");
    const details = container.querySelector("[data-product-details]");
    const callToAction = screen.getByRole("link", { name: "Start Your Design" });
    expect(container.querySelector(`.${styles.productDetailIntentPage}`)).toBeNull();
    expect(media?.compareDocumentPosition(summary!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(summary?.parentElement?.contains(details)).toBe(true);
    expect(summary?.nextElementSibling).toBe(callToAction);
    expect(callToAction.nextElementSibling).toBe(details);
  });

  it.each([
    {
      slug: "custom-themed-wall-banner",
      nzTitle: "Custom Birthday & Event Wall Banner",
      auTitle: "Custom Wall Banners Australia | Fabric Photo Backdrops",
      description: /personalised birthday banner.*photos/i,
    },
    {
      slug: "digital-oil-painting-banner",
      nzTitle: "Custom Memorial & Funeral Photo Banner",
      auTitle: "Custom Memorial & Funeral Photo Banner Australia",
      description: /memorial or funeral photo banner/i,
    },
  ])("publishes intent-specific NZ and AU metadata for $slug", async ({
    slug,
    nzTitle,
    auTitle,
    description,
  }) => {
    state.registry = enabledAustraliaRegistry();
    const props = {
      params: Promise.resolve({ slug }),
      searchParams: Promise.resolve({}),
    };

    await expect(generateNewZealandProductMetadata(props)).resolves.toMatchObject({
      title: nzTitle,
      description: expect.stringMatching(description),
      alternates: {
        canonical: `https://rnrgallery.com/products/${slug}`,
        languages: {
          "en-NZ": `https://rnrgallery.com/products/${slug}`,
          "en-AU": `https://rnrgallery.com/au/products/${slug}`,
        },
      },
    });
    await expect(generateAustraliaProductMetadata(props)).resolves.toMatchObject({
      title: auTitle,
      description: slug === "custom-themed-wall-banner"
        ? "Personalised fabric wall banners and photo backdrops for Australian birthdays, memorials and events. Custom artwork, proof before printing and AUD pricing."
        : expect.stringMatching(new RegExp(`${description.source}.*AUD`, description.flags)),
      alternates: {
        canonical: `https://rnrgallery.com/au/products/${slug}`,
        languages: {
          "en-NZ": `https://rnrgallery.com/products/${slug}`,
          "en-AU": `https://rnrgallery.com/au/products/${slug}`,
        },
      },
    });
  });
});


describe("canvas advertising page promotion", () => {
  beforeEach(() => vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ enabled: true }) })));
  afterEach(() => vi.unstubAllGlobals());
  it.each(["NZ", "AU"] as const)("shows the shared promotion after four seconds on the %s canvas landing page", async (market) => {
    vi.useFakeTimers();
    try {
      render(<ProductPageContent product={getProductBySlug("digital-oil-painting-canvas")!} selection={null} market={market} />);
      await act(async () => vi.advanceTimersByTimeAsync(3999));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      await act(async () => vi.advanceTimersByTimeAsync(1));
      expect(screen.getByRole("dialog", {name:"Anniversary offer: 20% off No code needed"})).toBeInTheDocument();
      expect(screen.getByRole("link",{name:"Sign up"})).toHaveAttribute("href", market === "AU" ? "/account/register?next=%2Fau%2Fshop" : "/account/register?next=%2Fshop");
      fireEvent.click(screen.getByRole("button",{name:"Close promotion"}));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    } finally { vi.useRealTimers(); }
  });
  it("does not add the advertising popup to other product pages", () => {
    vi.useFakeTimers();
    try {
      render(<ProductPageContent product={getProductBySlug("photo-print-canvas")!} selection={null} />);
      act(() => vi.advanceTimersByTime(4000));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    } finally { vi.useRealTimers(); }
  });
});
