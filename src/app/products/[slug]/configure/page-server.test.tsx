import { beforeEach, expect, it, vi } from "vitest";
import { defaultProductRegistry } from "@/domain/catalogue/product-registry";
import { Suspense, type ReactElement } from "react";
import ConfigurePage from "./page";
import type { ProductDesignExample } from "./design-inspiration";

const mocks = vi.hoisted(() => ({ candidates: vi.fn(), available: vi.fn(), resolveForDisplay: vi.fn(), offerEnabled: vi.fn() }));
vi.mock("@/server/admin/product-registry-runtime", () => ({ getSafePublicProductRegistry: async () => ({ registry: defaultProductRegistry }) }));
vi.mock("@/server/gallery/gallery-runtime", () => ({ getGalleryRuntime: () => ({
  repository: { listActiveCandidates: mocks.candidates },
  store: { isAvailable: mocks.available },
  isPublicImageAvailable: mocks.available,
  selectionService: { resolve: async () => null },
  displaySelectionService: { resolve: mocks.resolveForDisplay },
}) }));
vi.mock("@/server/promotions/thank-you-offer-state", () => ({ getPublicThankYouOfferEnabled: mocks.offerEnabled }));
vi.mock("./page-content", () => ({ ConfigurePageContent: () => null }));

beforeEach(() => { vi.clearAllMocks(); mocks.available.mockResolvedValue(true); mocks.offerEnabled.mockResolvedValue(false); });

it("returns the themed canvas form while the inspiration query is pending", async () => {
  let finishGallery!: (rows: []) => void;
  const gallery = new Promise<[]>((resolve) => { finishGallery = resolve; });
  mocks.candidates.mockReturnValue(gallery);
  const page = ConfigurePage({
    params: Promise.resolve({ slug: "custom-themed-canvas" }),
    searchParams: Promise.resolve({ size: "a3" }),
  });
  const rendered = vi.fn();
  const ready = page.then(rendered);

  try {
    await vi.waitFor(() => expect(rendered).toHaveBeenCalledWith(expect.objectContaining({
      props: expect.objectContaining({
        product: expect.objectContaining({ slug: "custom-themed-canvas" }),
        initialSizeKey: "a3",
      }),
    })), { timeout: 250 });
  } finally {
    finishGallery([]);
    await ready;
  }
});

it("uses the public display lookup and carries the clicked design into the form", async () => {
  const id = "a".repeat(64);
  const design = { id, productSlug: "custom-themed-canvas" };
  mocks.resolveForDisplay.mockResolvedValue(design);

  const page = await ConfigurePage({
    params: Promise.resolve({ slug: design.productSlug }),
    searchParams: Promise.resolve({ design: id }),
  });

  expect(mocks.resolveForDisplay).toHaveBeenCalledWith(id, design.productSlug);
  expect(page.props.selectedDesign).toBe(design);
});

async function renderInspiration(page: Awaited<ReturnType<typeof ConfigurePage>>) {
  const boundary = page.props.children as ReactElement<{
    children: ReactElement<{ slug: string }, (props: { slug: string }) => Promise<ReactElement<{
      relatedDesigns: readonly ProductDesignExample[];
    }> | null>>;
  }>;
  expect(boundary.type).toBe(Suspense);
  const section = boundary.props.children;
  return (await section.type(section.props))?.props.relatedDesigns;
}

it("limits oil banner inspiration to eight available designs", async () => {
  const designs = Array.from({ length: 12 }, (_, index) => ({
    id: String(index).padStart(64, "0"), productSlug: "digital-oil-painting-banner", productTypeSlug: "wall-hanging-banners",
    storageKey: `managed/${index}.jpg`, contentHash: "b".repeat(64), width: 1600, height: 800,
    altText: "Oil banner example", subOccasion: null,
  }));
  mocks.candidates.mockResolvedValue([...designs, { ...designs[0], id: "other", productSlug: "custom-themed-wall-banner" }]);
  mocks.available.mockImplementation(async (key: string) => key !== "managed/2.jpg");
  const result = await ConfigurePage({ params: Promise.resolve({ slug: "digital-oil-painting-banner" }), searchParams: Promise.resolve({}) });
  const relatedDesigns = await renderInspiration(result);
  expect(relatedDesigns).toHaveLength(8);
  expect(relatedDesigns?.map((item) => item.id)).toEqual(designs.filter((_, i) => i !== 2).slice(0, 8).map((item) => item.id));
  expect(mocks.available).toHaveBeenCalledTimes(9);
});

it.each([
  ["digital-oil-painting-banner", "wall-hanging-banners", "custom-themed-wall-banner"],
  ["custom-themed-wall-banner", "wall-hanging-banners", "digital-oil-painting-banner"],
  ["roll-up-banner", "roll-up-banner", "roll-up-banner"],
  ["grave-cover", "grave-cover", "grave-cover"],
  ["digital-oil-painting-canvas", "canvas", "custom-themed-canvas"],
  ["custom-themed-canvas", "canvas", "digital-oil-painting-canvas"],
  ["photo-print-canvas", "canvas", "digital-oil-painting-canvas"],
])("shows available family designs for %s", async (slug, productTypeSlug, productSlug) => {
  const design = { id: "a".repeat(64), productSlug, productTypeSlug,
    storageKey: "managed/family.jpg", contentHash: "b".repeat(64),
    width: 1200, height: 1600, altText: "Family design", subOccasion: null };
  mocks.candidates.mockResolvedValue([design, { ...design, id: "wrong-family", productTypeSlug: "unrelated" }]);
  const result = await ConfigurePage({ params: Promise.resolve({ slug }), searchParams: Promise.resolve({}) });
  expect(await renderInspiration(result)).toEqual([expect.objectContaining({
    id: design.id, imageUrl: `/gallery-images/${design.id}?v=${design.contentHash}`, productSlug,
  })]);
});
it("falls back when exact style images are unavailable and prefers available exact styles", async () => {
  const family = { id: "family", productSlug: "custom-themed-wall-banner", productTypeSlug: "wall-hanging-banners",
    storageKey: "family.jpg", contentHash: "hash", width: 1200, height: 1600, altText: "Banner", subOccasion: null };
  const exact = { ...family, id: "exact", productSlug: "digital-oil-painting-banner", storageKey: "exact.jpg" };
  mocks.candidates.mockResolvedValue([family, exact]);
  const props = { params: Promise.resolve({ slug: "digital-oil-painting-banner" }), searchParams: Promise.resolve({}) };
  expect((await renderInspiration(await ConfigurePage(props)))?.map((d) => d.id)).toEqual(["exact", "family"]);
  mocks.available.mockImplementation(async (key: string) => key !== "exact.jpg");
  expect((await renderInspiration(await ConfigurePage(props)))?.map((d) => d.id)).toEqual(["family"]);
});

it.each([true, false])("forwards the saved promotion state %s to Configure", async enabled => {
  mocks.offerEnabled.mockResolvedValue(enabled); mocks.candidates.mockResolvedValue([]);
  const result = await ConfigurePage({params: Promise.resolve({slug: "digital-oil-painting-canvas"}), searchParams: Promise.resolve({})});
  expect(result.props.firstOrderOfferEnabled).toBe(enabled);
});
