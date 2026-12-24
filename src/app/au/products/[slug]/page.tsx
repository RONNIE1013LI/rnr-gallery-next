import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AustraliaUnavailable } from "@/components/market-unavailable";
import { getMarketCompleteness } from "@/domain/catalogue/market-price-book";
import {
  getRegistryProductBySlug,
  schemaFromRegistry,
} from "@/domain/catalogue/product-registry";
import {
  quoteMarketConfiguration,
} from "@/domain/pricing/market-quote";
import { getSafePublicProductRegistry } from "@/server/admin/product-registry-runtime";
import { buildPublicMetadata } from "@/server/seo/metadata";
import {
  getProductPagePresentation,
  loadProductArtwork,
  ProductPageContent,
  resolveProductPageSearchSelection,
  resolveRequestedSizeKey,
  type ProductPageProps,
} from "@/app/products/[slug]/page-content";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: ProductPageProps): Promise<Metadata> {
  const { registry } = await getSafePublicProductRegistry();
  const product = getRegistryProductBySlug(registry, (await params).slug);
  if (!product) return { title: "Product not found", robots: { index: false, follow: false } };
  if (!registry.markets.AU.enabled || !getMarketCompleteness(registry, "AU").ready) {
    return {
      title: `${product.title} for Australia — not available yet`,
      robots: { index: false, follow: false },
    };
  }
  const presentation = getProductPagePresentation(product, "AU");
  const metadataOverride = product.key === "roll-up-banner" ? {
    title: "Personalised Roll-Up Banner Australia | Custom Design & Stand",
    description: "Custom roll-up (pull-up) banners with your photos and wording, including design, 85 × 200 cm print, stand and carry bag. Delivery to Australia; AUD pricing.",
  } : product.key === "custom-themed-wall-banner" ? {
    title: "Custom Wall Banners Australia | Fabric Photo Backdrops",
    description: "Personalised fabric wall banners and photo backdrops for Australian birthdays, memorials and events. Custom artwork, proof before printing and AUD pricing.",
  } : undefined;
  return buildPublicMetadata({
    title: metadataOverride?.title ?? (product.key === "photo-print-canvas"
      ? "Photo Canvas Prints Australia | Sizes & Prices"
      : `${presentation.title} Australia`),
    description: metadataOverride?.description ?? (product.key === "photo-print-canvas"
      ? "Order canvas prints online from your own photos. Compare sizes and AUD prices, check your proof before printing and choose delivery across Australia."
      : `${presentation.summary} Fixed Australian pricing in AUD.`),
    path: `/au/products/${product.slug}`,
    image: product.image.src,
    imageAlt: product.image.alt,
    includeMarketAlternates: true,
  });
}

export default async function AustraliaProductPage({ params, searchParams }: ProductPageProps) {
  const { registry } = await getSafePublicProductRegistry();
  const product = getRegistryProductBySlug(registry, (await params).slug);
  if (!product) notFound();
  if (!registry.markets.AU.enabled || !getMarketCompleteness(registry, "AU").ready) {
    return <AustraliaUnavailable />;
  }
  const [{ selection }, artwork] = await Promise.all([
    resolveProductPageSearchSelection(product.slug, searchParams),
    loadProductArtwork(product),
  ]);
  const resolvedSearchParams = await searchParams;
  const selectedSizeKey = resolveRequestedSizeKey(
    registry,
    product.key,
    resolvedSearchParams.size,
  );
  const schema = schemaFromRegistry(registry, product.key);
  if (!schema) notFound();
  const analyticsSizeKey = selectedSizeKey ?? schema.defaultSizeKey;
  const quote = quoteMarketConfiguration(registry, "AU", product.key, {
    sizeKey: analyticsSizeKey,
    peoplePets: schema.defaultPeoplePets,
  });
  return (
    <ProductPageContent
      product={product}
      selection={selection}
      market="AU"
      priceInclTaxCents={quote.totalInclGstCents}
      analyticsSubtotalExGstCents={quote.subtotalExGstCents}
      analyticsSizeKey={analyticsSizeKey}
      taxRegistered={registry.markets.AU.tax.registered}
      selectedSizeKey={selectedSizeKey}
      sizeOptions={schema.sizes.map((size) => {
        if (product.key !== "photo-print-canvas") return { label: size.label };
        const price = quoteMarketConfiguration(registry, "AU", product.key, {
          sizeKey: size.key,
          peoplePets: schema.defaultPeoplePets,
        });
        return { label: size.label, priceCents: price.totalInclGstCents };
      })}
      artwork={artwork}
    />
  );
}
