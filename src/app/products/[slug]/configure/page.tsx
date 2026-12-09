import { getPublicThankYouOfferEnabled } from "@/server/promotions/thank-you-offer-state";
import { galleryDesignTypeForProduct } from "@/domain/gallery/taxonomy";
import type { GalleryProductTypeSlug } from "@/domain/gallery/types";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import {
  getRegistryProductBySlug,
  schemaFromRegistry,
} from "@/domain/catalogue/product-registry";
import { getSafePublicProductRegistry } from "@/server/admin/product-registry-runtime";
import { buildPublicMetadata } from "@/server/seo/metadata";
import type { GalleryDesignSelection } from "@/server/gallery/design-selection-service";
import { getGalleryRuntime } from "@/server/gallery/gallery-runtime";
import { ConfigurePageContent } from "./page-content";
import { ProductDesignInspiration, type ProductDesignExample } from "./design-inspiration";

type ConfigurePageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{
    design?: string | string[];
    size?: string | string[];
  }>;
};

export const dynamic = "force-dynamic";

function getAucklandOrderDate(): string {
  const parts = new Intl.DateTimeFormat("en-NZ", {
    timeZone: "Pacific/Auckland",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${value.year}-${value.month}-${value.day}`;
}

async function getProductDesigns(slug: string, designType: GalleryProductTypeSlug): Promise<readonly ProductDesignExample[]> {
  const runtime = getGalleryRuntime();
  const candidates = (await runtime.repository.listActiveCandidates())
    .filter((candidate) => candidate.productTypeSlug === designType)
    // Product classification is the available style metadata; retain family fallback.
    .sort((a, b) => Number(b.productSlug === slug) - Number(a.productSlug === slug));
  const designs: ProductDesignExample[] = [];
  const limit = 8;
  for (let index = 0; index < candidates.length && designs.length < limit;) {
    const batch = candidates.slice(index, index + limit - designs.length);
    const available = await Promise.all(batch.map((candidate) => runtime.isPublicImageAvailable(candidate.storageKey)));
    batch.forEach((candidate, position) => {
      if (available[position]) {
        designs.push({
          id: candidate.id,
          altText: candidate.altText,
          imageUrl: `/gallery-images/${candidate.id}?v=${candidate.contentHash}`,
          width: candidate.width,
          height: candidate.height,
          productSlug: candidate.productSlug,
        });
      }
    });
    index += batch.length;
  }
  return Object.freeze(designs);
}

async function ConfigureDesignInspiration({ slug }: Readonly<{ slug: string }>) {
  const designType = galleryDesignTypeForProduct(slug);
  if (!designType) return null;
  const relatedDesigns = await getProductDesigns(slug, designType).catch(() => []);
  return <ProductDesignInspiration designType={designType} relatedDesigns={relatedDesigns} />;
}

export async function generateMetadata({ params }: ConfigurePageProps): Promise<Metadata> {
  const { registry } = await getSafePublicProductRegistry();
  const product = getRegistryProductBySlug(registry, (await params).slug);
  if (!product) {
    return { title: "Product not found", robots: { index: false, follow: false } };
  }
  return {
    ...buildPublicMetadata({
      title: `Create ${product.title}`,
      description: product.summary,
      path: `/products/${product.slug}/configure`,
      image: `/social-images/${product.slug}.jpg`,
      imageAlt: product.image.alt,
      imageWidth: 1200,
      imageHeight: 630,
      imageType: "image/jpeg",
    }),
    // Keep configurators out of search while allowing preview crawlers to fetch the social image.
    robots: { index: false, follow: true },
  };
}

export default async function ConfigurePage({ params, searchParams }: ConfigurePageProps) {
  const { registry } = await getSafePublicProductRegistry();
  const product = getRegistryProductBySlug(registry, (await params).slug);
  if (!product) notFound();
  const schema = schemaFromRegistry(registry, product.key);
  if (!schema) notFound();
  const resolvedSearchParams = await searchParams;
  const rawDesign = resolvedSearchParams.design;
  const designId = Array.isArray(rawDesign) ? rawDesign[0] : rawDesign;
  const [selectedDesign, firstOrderOfferEnabled] = await Promise.all([
    (async (): Promise<GalleryDesignSelection | null> => {
      if (!designId) return null;
      try {
        return await getGalleryRuntime().displaySelectionService.resolve(designId, product.slug);
      } catch {
        return null;
      }
    })(),
    getPublicThankYouOfferEnabled(),
  ]);

  return <ConfigurePageContent
    product={product}
    firstOrderOfferEnabled={firstOrderOfferEnabled}
    schema={schema}
    pricing={registry.pricing}
    registry={registry}
    market="NZ"
    orderDate={getAucklandOrderDate()}
    selectedDesign={selectedDesign}
    initialSizeKey={(() => {
      const requested = Array.isArray(resolvedSearchParams.size)
        ? resolvedSearchParams.size[0]
        : resolvedSearchParams.size;
      return requested && schema.sizes.some((size) => size.key === requested)
        ? requested
        : undefined;
    })()}
  >
    <Suspense fallback={null}>
      <ConfigureDesignInspiration slug={product.slug} />
    </Suspense>
  </ConfigurePageContent>;
}
