import type { MetadataRoute } from "next";
import { getMarketCompleteness } from "@/domain/catalogue/market-price-book";
import { getPublicDesignClassificationByPublicSlug } from "@/domain/gallery/public-classification";
import type { ProductRegistryDocument } from "@/domain/catalogue/product-registry";
import {
  getProductRegistryRuntime,
  getSafePublicProductRegistry,
} from "@/server/admin/product-registry-runtime";
import { getGalleryRuntime } from "@/server/gallery/gallery-runtime";
import { buildMarketAlternates } from "@/server/seo/metadata";
import { getSiteUrl } from "@/server/seo/site-url";
import { cachePublicData, PUBLIC_CACHE_TAGS } from "@/server/cache/public-cache-tags";
import { getPublicSuppliesCatalogue } from "@/server/supplies/catalogue";
import type { SuppliesCatalogue } from "@/domain/supplies/types";

export const dynamic = "force-dynamic";

export function buildSuppliesSitemap(catalogue: SuppliesCatalogue | null, siteUrl: URL): MetadataRoute.Sitemap {
  if (!catalogue?.settings.enabled) return [];
  const categories = catalogue.categories.filter((category) => category.visible && !category.archived);
  const categoryIds = new Set(categories.map((category) => category.id));
  const paths = ["/supplies", ...categories.map((category) => `/supplies/categories/${category.slug}`), ...catalogue.products.filter((product) => product.status === "published" && categoryIds.has(product.categoryId)).map((product) => `/supplies/products/${product.slug}`)];
  return paths.map((path) => ({ url: new URL(path, siteUrl).toString(), changeFrequency: "weekly", priority: .7 }));
}

// Record substantial page edits only. Cache refreshes and unrelated releases
// should leave lastmod unchanged. Omit it when we have no reliable edit date.
const contentUpdates = new Map([
  ["/au/canvas", "2026-12-13"],
  ["/au/shop", "2026-12-13"],
  ["/au/products/photo-print-canvas", "2026-12-13"],
]);

const pages = [
  ["/", 1, "weekly"],
  ["/shop", 0.9, "weekly"],
  ["/canvas", 0.8, "weekly"],
  ["/banners", 0.8, "weekly"],
  ["/design-gallery", 0.8, "weekly"],
  ["/birthday-banners", 0.8, "weekly"],
  ["/1st-birthday-banners", 0.8, "weekly"],
  ["/21st-birthday-banners", 0.8, "weekly"],
  ["/memorial-banners", 0.8, "weekly"],
  ["/graduation-banners", 0.8, "weekly"],
  ["/anniversary-designs", 0.8, "weekly"],
  ["/welcome-home-banners", 0.8, "weekly"],
  ["/polynesian-banners", 0.8, "weekly"],
  ["/how-it-works", 0.6, "monthly"],
  ["/about", 0.5, "monthly"],
  ["/contact", 0.5, "monthly"],
  ["/help", 0.5, "monthly"],
  ["/shipping-delivery", 0.5, "monthly"],
  ["/returns-refunds", 0.5, "monthly"],
  ["/custom-roll-up-banners-nz", 0.8, "weekly"],
  ["/custom-wall-banners-nz", 0.8, "weekly"],
  ["/custom-photo-canvas-nz", 0.8, "weekly"],
  ["/privacy", 0.2, "yearly"],
  ["/terms", 0.2, "yearly"],
] as const;

export function buildPublicSitemap(
  registry: ProductRegistryDocument,
  siteUrl: URL,
  designs: readonly Readonly<{ slug: string; createdAt: Date; imagePath: string }>[] = [],
): MetadataRoute.Sitemap {
  const australiaReady = registry.markets.AU.enabled &&
    getMarketCompleteness(registry, "AU").ready;
  const entry = (
    pathname: string,
    priority: number,
    changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"],
    imagePath?: string,
    lastModified = contentUpdates.get(pathname),
  ) => {
    const languages = australiaReady
      ? buildMarketAlternates(pathname, siteUrl)
      : undefined;
    return {
      url: new URL(pathname, siteUrl).toString(),
      priority,
      changeFrequency,
      ...(lastModified ? { lastModified } : {}),
      ...(imagePath ? { images: [new URL(imagePath, siteUrl).toString()] } : {}),
      ...(languages ? { alternates: { languages } } : {}),
    };
  };
  return [
    ...pages.map(([pathname, priority, frequency]) => entry(pathname, priority, frequency)),
    ...registry.products.filter((product) => product.active).map((product) =>
      entry(`/products/${product.slug}`, 0.9, "weekly", product.image.src),
    ),
    ...(australiaReady
      ? [
          entry("/au", 0.8, "weekly"),
          entry("/au/shop", 0.8, "weekly"),
          entry("/au/canvas", 0.8, "weekly"),
          entry("/au/banners", 0.8, "weekly"),
          ...registry.products.filter((product) => product.active).map((product) =>
            entry(`/au/products/${product.slug}`, 0.8, "weekly", product.image.src),
          ),
        ]
      : []),
    ...designs.map((design) =>
      entry(
        `/designs/${design.slug}`, 0.7, "monthly", design.imagePath,
        getPublicDesignClassificationByPublicSlug(design.slug)?.contentUpdated,
      ),
    ),
  ];
}

async function generatePublicSitemap(): Promise<MetadataRoute.Sitemap> {
  const { registry } = await getProductRegistryRuntime().current();
  const designs = await getGalleryRuntime().publicService.listSitemapDesigns();
  return buildPublicSitemap(registry, getSiteUrl(), designs);
}

const getCachedPublicSitemap = cachePublicData(
  generatePublicSitemap,
  "sitemap-content-dates-v4",
  [
    PUBLIC_CACHE_TAGS.sitemap,
    PUBLIC_CACHE_TAGS.products,
    PUBLIC_CACHE_TAGS.gallery,
  ],
  172_800,
);

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const supplies = await getPublicSuppliesCatalogue().catch(() => null);
  const suppliesEntries = buildSuppliesSitemap(supplies, getSiteUrl());
  try {
    const cached = await getCachedPublicSitemap();
    return suppliesEntries.length ? [...cached, ...suppliesEntries] : cached;
  } catch {
    const { registry } = await getSafePublicProductRegistry();
    return [...buildPublicSitemap(registry, getSiteUrl(), []), ...suppliesEntries];
  }
}
