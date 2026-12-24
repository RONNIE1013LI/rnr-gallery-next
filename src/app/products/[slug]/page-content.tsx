import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { HomepagePromotion } from "@/components/homepage-promotion";
import { AnalyticsEventTracker } from "@/components/analytics-event-tracker";
import { hasProductBuyingGuide, ProductBuyingGuide } from "@/components/product-buying-guide";
import { StructuredData } from "@/components/structured-data";
import { CanvasProductPreview } from "@/components/canvas-product-preview";
import { canvasDemoSizeKeys } from "@/components/canvas-3d/profiles";
import { notFound } from "next/navigation";
import { StartingPrice } from "@/components/starting-price";
import { keepHeadingPhrasesTogether } from "@/components/public-heading-text";
import styles from "@/components/storefront.module.css";
import guideStyles from "@/components/catalogue-seo.module.css";
import { products } from "@/domain/catalogue/products";
import {
  getRegistryProductBySlug,
  schemaFromRegistry,
  type ProductRegistryDocument,
} from "@/domain/catalogue/product-registry";
import {
  quoteMarketConfiguration,
} from "@/domain/pricing/market-quote";
import { deliveryCopy } from "@/domain/content/delivery-copy";
import { getMarketCompleteness } from "@/domain/catalogue/market-price-book";
import { buildProductViewEvent } from "@/domain/analytics/events";
import { getSafePublicProductRegistry } from "@/server/admin/product-registry-runtime";
import { addNzdGst } from "@/domain/money";
import { renderPrice } from "@/components/storefront-price";
import { currencyForMarket } from "@/domain/markets/market";
import type { Market } from "@/domain/markets/types";
import type { Product } from "@/domain/catalogue/types";
import type { GalleryDesignSelection } from "@/server/gallery/design-selection-service";
import { getGalleryRuntime } from "@/server/gallery/gallery-runtime";
import type { PublicGalleryItem } from "@/server/gallery/public-gallery-service";
import { parseGalleryQuery } from "@/domain/gallery/query";
import { getSiteUrl } from "@/server/seo/site-url";
import { buildBreadcrumbData, buildPublicMetadata } from "@/server/seo/metadata";

export type ProductPageProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{
    [key: string]: string | string[] | undefined;
    design?: string | string[];
    rnr_design?: string | string[];
    size?: string | string[];
  }>;
};

export const dynamicParams = false;
export const dynamic = "force-dynamic";

type ProductPagePresentation = Readonly<{
  title: string;
  summary: string;
  eyebrow: string;
  prioritizeMobileAction: boolean;
}>;

export function getProductPagePresentation(product: Product, market: Market = "NZ"): ProductPagePresentation {
  if (product.key === "photo-print-canvas") {
    return {
      title: market === "AU" ? "Photo Canvas Prints" : "Photo Canvas Prints NZ",
      summary: market === "AU"
        ? "Turn your photo into a gallery-wrapped canvas print. Compare sizes and prices in AUD, then check the crop in your proof before we print and deliver to Australia."
        : "Order a gallery-wrapped canvas print from your own photo. Choose the size and orientation, review your proof and get delivery in New Zealand.",
      eyebrow: "Photo printing on canvas",
      prioritizeMobileAction: false,
    };
  }
  if (product.key === "custom-themed-canvas") {
    return {
      title: "Personalised Photo Collage Canvas",
      summary: "Bring family photos, names and meaningful wording together in a custom canvas collage. Review the layout and message in your proof before printing.",
      eyebrow: "Custom themed canvas",
      prioritizeMobileAction: false,
    };
  }
  if (product.key === "custom-themed-wall-banner") {
    return {
      title: "Custom Birthday & Event Wall Banner",
      summary: "Create a personalised birthday banner from your photos, names and wording, with custom artwork for parties, milestones and other celebrations.",
      eyebrow: "Birthday banners",
      prioritizeMobileAction: true,
    };
  }
  if (product.key === "digital-oil-painting-banner") {
    return {
      title: "Custom Memorial & Funeral Photo Banner",
      summary: "A personalised memorial or funeral photo banner created from your portraits, names, dates and remembrance wording, with a proof before printing.",
      eyebrow: "Memorial banners",
      prioritizeMobileAction: true,
    };
  }
  if (product.key === "digital-oil-painting-canvas") {
    return {
      title: "Digital Oil Painting Portrait Canvas",
      summary: `Turn your photos into a personalised digital oil painting portrait on canvas for family, memorial and keepsake artwork in ${market === "AU" ? "Australia" : "New Zealand"}.`,
      eyebrow: "Photo to painting canvas",
      prioritizeMobileAction: false,
    };
  }
  if (product.key === "grave-cover") {
    return {
      title: market === "AU" ? "Custom Grave Covers" : "Custom Grave Covers NZ",
      summary: "Create a personalised 100 × 200 cm grave cover with photos, names, dates and memorial artwork, finished with reinforced eyelets.",
      eyebrow: "Personalised grave covers",
      prioritizeMobileAction: false,
    };
  }
  if (product.key === "roll-up-banner") {
    return {
      title: market === "AU" ? "Personalised Roll-Up Banner" : "Personalised Roll-Up Banner NZ",
      summary: product.summary,
      eyebrow: "Custom roll-up banners",
      prioritizeMobileAction: false,
    };
  }
  return {
    title: product.title,
    summary: product.summary,
    eyebrow: product.category,
    prioritizeMobileAction: false,
  };
}

export function generateStaticParams() {
  return products.map((product) => ({ slug: product.slug }));
}

export async function generateMetadata({ params }: ProductPageProps): Promise<Metadata> {
  const { registry } = await getSafePublicProductRegistry();
  const product = getRegistryProductBySlug(registry, (await params).slug);
  const presentation = product ? getProductPagePresentation(product) : undefined;
  return product
    ? buildPublicMetadata({
        title: product.key === "roll-up-banner"
          ? "Personalised Roll-Up Banner NZ | Custom Design & Stand"
          : presentation!.title,
        description: product.key === "roll-up-banner"
          ? "Personalised roll-up (pull-up) banners for birthdays and events, with custom design, photos, an 85 × 200 cm print, stand, carry bag and proof before printing."
          : presentation!.summary,
        path: `/products/${product.slug}`,
        image: product.image.src,
        imageAlt: product.image.alt,
        includeMarketAlternates: registry.markets.AU.enabled && getMarketCompleteness(registry, "AU").ready,
      })
    : { title: "Product not found" };
}

export function ProductPageContent({
  product,
  selection,
  market = "NZ",
  priceInclTaxCents,
  analyticsSubtotalExGstCents,
  analyticsSizeKey,
  taxRegistered,
  selectedSizeKey,
  sizeOptions = [],
  artwork = [],
}: Readonly<{
  product: Product;
  selection: GalleryDesignSelection | null;
  market?: Market;
  priceInclTaxCents?: number;
  analyticsSubtotalExGstCents?: number;
  analyticsSizeKey?: string;
  taxRegistered?: boolean;
  selectedSizeKey?: string;
  sizeOptions?: readonly Readonly<{ label: string; priceCents?: number }>[];
  artwork?: readonly PublicGalleryItem[];
}>) {
  const presentation = getProductPagePresentation(product, market);
  const marketPrefix = market === "AU" ? "/au" : "";
  const configureParams = new URLSearchParams();
  if (selection) configureParams.set("design", selection.id);
  if (selectedSizeKey) configureParams.set("size", selectedSizeKey);
  const configureQuery = configureParams.toString();
  const configureHref = `${marketPrefix}/products/${product.slug}/configure${
    configureQuery ? `?${configureQuery}` : ""
  }`;
  const siteUrl = getSiteUrl();
  const productPath = `${marketPrefix}/products/${product.slug}`;
  const productUrl = new URL(productPath, siteUrl);
  if (selectedSizeKey) productUrl.searchParams.set("size", selectedSizeKey);
  const imageUrl = new URL(selection?.imageUrl ?? product.image.src, siteUrl).toString();
  const displayPrice = priceInclTaxCents ?? addNzdGst(product.startingPriceExGstCents);
  const currency = currencyForMarket(market);
  const deliverySummary = market === "NZ"
    ? [deliveryCopy.newZealand]
    : [
        deliveryCopy.australiaDhl,
        deliveryCopy.australiaStandard,
        deliveryCopy.australiaRemote,
      ];
  const hasCanvasPreview = product.key === "digital-oil-painting-canvas";
  const selectedArtwork = selection && selection.width > 0 && selection.height > 0
    ? selection
    : null;
  // Keep the same complete room photograph as the configurator in 2D.
  const image = (
    <div
      className={styles.productDetailMedia}
      data-product-media
      style={hasCanvasPreview ? {
        aspectRatio: selectedArtwork
          ? `${selectedArtwork.width} / ${selectedArtwork.height}`
          : "4 / 3",
      } : undefined}
    >
      <Image
        src={selection?.imageUrl ?? product.image.src}
        alt={selection?.altText ?? product.image.alt}
        fill
        loading="eager"
        priority
        sizes="(max-width: 820px) 100vw, 58vw"
        style={hasCanvasPreview ? { objectFit: "contain" } : undefined}
      />
    </div>
  );
  const media = hasCanvasPreview ? (
    <CanvasProductPreview
      imageSrc={selection?.imageUrl ?? "/canvas-3d/digital-oil-artwork.avif"}
      sizeKey="a0"
      sizes={canvasDemoSizeKeys}
      orientation="landscape"
    >
      {image}
    </CanvasProductPreview>
  ) : image;
  const callToAction = (
    <Link className={styles.primaryButton} href={configureHref}>
      Start Your Design
    </Link>
  );
  const summary = (
    <div className={styles.productDetailSummary} data-product-summary>
      <p className={styles.eyebrow}>{presentation.eyebrow}</p>
      <h1>{keepHeadingPhrasesTogether(presentation.title)}</h1>
      {selection && (
        <div className={styles.selectedDesignNote}>
          <strong>Selected design inspiration</strong>
          <span>{selection.title}</span>
        </div>
      )}
      <p className={styles.productDetailLead}>{presentation.summary}</p>
      <StartingPrice amount={renderPrice(displayPrice, currency)} includesGst={market === "NZ" || taxRegistered === true} />
    </div>
  );
  const details = (
    <div className={styles.productDetailDetails} data-product-details>
      <section className={styles.productPurchaseDetails} aria-label="Product details">
        <p className={styles.productAvailability}>In stock</p>
        <h2>{sizeOptions.some((size) => size.priceCents !== undefined) ? "Canvas print sizes and prices" : "Available sizes"}</h2>
        <ul className={styles.productSizeList}>
          {sizeOptions.map(({ label, priceCents }) => (
            <li key={label}>
              {label}{priceCents !== undefined && <> · {renderPrice(priceCents, currency)}</>}
            </li>
          ))}
        </ul>
        <h2>Production and delivery</h2>
        <p>{deliveryCopy.production}</p>
        <ul className={styles.productDeliveryList}>
          {deliverySummary.map((delivery) => <li key={delivery}>{delivery}</li>)}
        </ul>
        <ul className={styles.productAssurances}>
          <li>Proof before printing</li>
          <li>Two revisions included</li>
        </ul>
        <Link className={styles.productPolicyLink} href="/returns-refunds">
          Returns &amp; refunds
        </Link>
      </section>
      <ul className={styles.checkList}>
        <li>Choose the finished format and artwork details</li>
        <li>Upload now or provide your source photos after ordering</li>
        <li>Review a draft before production begins</li>
      </ul>
    </div>
  );
  const copy = (
    <div className={styles.productDetailCopy}>
      {summary}
      {callToAction}
      {details}
    </div>
  );
  return (
    <main id="main-content" className={styles.productDetail}>
      {product.key === "digital-oil-painting-canvas" ? <HomepagePromotion market={market} /> : null}
      {analyticsSubtotalExGstCents !== undefined && analyticsSizeKey ? (
        <AnalyticsEventTracker
          event={buildProductViewEvent({
            productKey: product.key,
            productName: product.title,
            category: product.category,
            sizeKey: analyticsSizeKey,
            currency,
            unitSubtotalExTaxCents: analyticsSubtotalExGstCents,
          })}
          scopeKey={`${market}:${product.key}:${analyticsSizeKey}`}
        />
      ) : null}
      <StructuredData id="rnr-product-data" data={{
        "@context": "https://schema.org",
        "@type": "Product",
        name: presentation.title,
        description: presentation.summary,
        image: [imageUrl],
        brand: { "@type": "Brand", name: "R&R Gallery" },
        offers: {
          "@type": "Offer",
          url: productUrl.toString(),
          priceCurrency: currency,
          price: (displayPrice / 100).toFixed(2),
          availability: "https://schema.org/InStock",
          itemCondition: "https://schema.org/NewCondition",
        },
      }} />
      <StructuredData id="rnr-product-breadcrumbs" data={buildBreadcrumbData([
        { name: "Home", path: marketPrefix || "/" },
        { name: "Shop", path: `${marketPrefix}/shop` },
        { name: presentation.title, path: productPath },
      ])} />
      <div className={`${styles.productDetailInner}${
        presentation.prioritizeMobileAction ? ` ${styles.productDetailIntentPage}` : ""
      }`}>
        {presentation.prioritizeMobileAction ? copy : media}
        {presentation.prioritizeMobileAction ? media : copy}
      </div>
      <ProductBuyingGuide product={product} artwork={artwork} market={market} />
      {hasCanvasPreview ? (
        <section className={guideStyles.section} aria-labelledby="combine-family-photos">
          <h2 id="combine-family-photos">Combine separate photos in one family portrait</h2>
          <p>
            You can ask us to include a loved one who has passed away in a new family portrait,
            using separate photographs. Send each original photo and tell us who to include.
            We assess the files before confirming what is possible, then send a proof for you to
            review before printing.
          </p>
          <p>
            {market === "AU" ? <>
              See the size and artwork options above for AUD pricing. If you are ordering for a
              specific date, check{" "}
              <Link href="/shipping-delivery">delivery estimates for Australia</Link>.
            </> : <>
              See how source photos become finished artwork in our{" "}
              <Link href="/#transformation">portrait transformations</Link>.
            </>}{" "}
            <Link href="/contact">Ask us about your source photos</Link> if you would like help before ordering.
          </p>
        </section>
      ) : null}
    </main>
  );
}

export async function resolveProductPageSearchSelection(productSlug: string, searchParams: ProductPageProps["searchParams"]) {
  const resolved = await searchParams;
  const rawDesign = resolved.design ?? resolved.rnr_design;
  const designId = Array.isArray(rawDesign) ? rawDesign[0] : rawDesign;
  let selection: GalleryDesignSelection | null = null;
  try {
    selection = await getGalleryRuntime().selectionService.resolve(designId, productSlug);
  } catch {
    selection = null;
  }
  return { selection, designId };
}

export async function loadProductArtwork(product: Product): Promise<readonly PublicGalleryItem[]> {
  if (!hasProductBuyingGuide(product)) return [];
  const query = parseGalleryQuery({ product: product.slug });
  if (!query.productSlug) return [];
  try {
    const result = await getGalleryRuntime().publicService.list(query, 6);
    return result.items.filter((item) => item.productSlug === product.slug && item.seoIndex
      && !item.hiddenFromListings && !item.canonicalPublicSlug).slice(0, 3);
  } catch {
    return [];
  }
}

export function resolveRequestedSizeKey(
  registry: ProductRegistryDocument,
  productKey: string,
  rawSize: string | string[] | undefined,
): string | undefined {
  const requested = Array.isArray(rawSize) ? rawSize[0] : rawSize;
  const schema = schemaFromRegistry(registry, productKey);
  return requested && schema?.sizes.some((size) => size.key === requested)
    ? requested
    : undefined;
}

export default async function ProductPage({ params, searchParams }: ProductPageProps) {
  const { registry } = await getSafePublicProductRegistry();
  const product = getRegistryProductBySlug(registry, (await params).slug);
  if (!product) notFound();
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
  const quote = quoteMarketConfiguration(registry, "NZ", product.key, {
    sizeKey: analyticsSizeKey,
    peoplePets: schema.defaultPeoplePets,
  });
  return (
    <ProductPageContent
      product={product}
      selection={selection}
      priceInclTaxCents={quote.totalInclGstCents}
      analyticsSubtotalExGstCents={quote.subtotalExGstCents}
      analyticsSizeKey={analyticsSizeKey}
      taxRegistered={registry.markets.NZ.tax.registered}
      selectedSizeKey={selectedSizeKey}
      sizeOptions={schema.sizes}
      artwork={artwork}
    />
  );
}
