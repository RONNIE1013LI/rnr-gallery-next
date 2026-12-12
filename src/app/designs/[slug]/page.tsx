import { fabricBannerDefaults } from "@/components/fabric-banner-3d/defaults";
import { FabricBannerPreview } from "@/components/fabric-banner-preview";
import type { Metadata } from "next";
import { ROLL_UP_BANNER_SPECIFICATIONS } from "@/domain/catalogue/products";
import Image from "next/image";
import Link from "next/link";
import { cookies, headers } from "next/headers";
import { notFound, permanentRedirect } from "next/navigation";
import { CanvasProductPreview } from "@/components/canvas-product-preview";
import { RollUpBannerPreview } from "@/components/roll-up-banner-preview";
import { StructuredData } from "@/components/structured-data";
import { StartingPrice } from "@/components/starting-price";
import { keepHeadingPhrasesTogether } from "@/components/public-heading-text";
import styles from "@/components/storefront.module.css";
import { getMarketCompleteness } from "@/domain/catalogue/market-price-book";
import {
  getRegistryProductBySlug,
} from "@/domain/catalogue/product-registry";
import {
  getPublicDesignClassificationByPublicSlug,
  publicSecondaryOccasionLabel,
} from "@/domain/gallery/public-classification";
import {
  publicGalleryOccasionLabels,
} from "@/domain/gallery/public-taxonomy";
import { renderPrice } from "@/components/storefront-price";
import { getMarketStartingPriceInclTaxCents } from "@/domain/pricing/market-quote";
import { getSafePublicProductRegistry } from "@/server/admin/product-registry-runtime";
import { getGalleryRuntime } from "@/server/gallery/gallery-runtime";
import type { PublicGalleryItem } from "@/server/gallery/public-gallery-service";
import { MARKET_COOKIE_NAME, parseMarketCookie } from "@/server/markets/market-cookie";
import {
  buildBreadcrumbData,
  buildPublicMetadata,
} from "@/server/seo/metadata";
import { getSiteUrl } from "@/server/seo/site-url";

export const revalidate = 3600;

type Props = Readonly<{
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ from?: string | string[] }>;
}>;

const productTypeLabels = {
  canvas: "Canvas",
  "grave-cover": "Grave cover",
  "roll-up-banner": "Roll-up banner",
  "wall-hanging-banners": "Wall banner",
} as const;

function scalar(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function safeGalleryReturnPath(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const base = getSiteUrl();
    const parsed = new URL(value, base);
    if (parsed.origin !== base.origin || parsed.pathname !== "/design-gallery") return null;
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return null;
  }
}

async function getDesign(slug: string): Promise<PublicGalleryItem | null> {
  try {
    return await getGalleryRuntime().publicService.findByPublicSlug(slug);
  } catch {
    return null;
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const design = await getDesign((await params).slug);
  if (!design) return { title: "Design not found", robots: { index: false, follow: false } };

  const canonicalSlug = design.canonicalPublicSlug ?? design.publicSlug;
  const metadata = buildPublicMetadata({
    title: design.seoTitle,
    description: design.seoDescription,
    path: `/designs/${canonicalSlug}`,
    image: `/gallery-images/${design.id}?v=${design.contentHash}`,
    imageAlt: design.altText,
  });

  if (design.seoIndex && !design.canonicalPublicSlug) return metadata;
  return {
    ...metadata,
    robots: { index: false, follow: true },
  };
}

export default async function DesignDetailPage({ params, searchParams }: Props) {
  const [{ slug }, query, { registry }, cookieStore, requestHeaders] = await Promise.all([
    params,
    searchParams,
    getSafePublicProductRegistry(),
    cookies(),
    headers(),
  ]);
  const design = await getDesign(slug);
  if (!design) {
    const historical = getPublicDesignClassificationByPublicSlug(slug);
    if (historical?.canonicalPublicSlug) {
      permanentRedirect(`/designs/${historical.canonicalPublicSlug}`);
    }
    notFound();
  }

  if (design.canonicalPublicSlug) {
    permanentRedirect(`/designs/${design.canonicalPublicSlug}`);
  }
  if (slug !== design.publicSlug) {
    permanentRedirect(`/designs/${design.publicSlug}`);
  }

  const product = getRegistryProductBySlug(registry, design.productSlug);
  const registryProduct = registry.products.find((candidate) => candidate.slug === design.productSlug);
  if (!product?.active || !registryProduct?.active) notFound();

  const title = design.displayTitle;
  const productType = productTypeLabels[design.productTypeSlug];
  const occasion = publicGalleryOccasionLabels[design.occasionSlug];
  const savedMarket = parseMarketCookie(requestHeaders.get("x-rnr-resolved-market"))
    ?? parseMarketCookie(cookieStore.get(MARKET_COOKIE_NAME)?.value);
  const market = savedMarket === "AU" && registry.markets.AU.enabled
    && getMarketCompleteness(registry, "AU").ready
    ? "AU"
    : "NZ";
  const marketBook = registry.markets[market];
  const priceInclTaxCents = getMarketStartingPriceInclTaxCents(
    registry,
    market,
    product.key,
  );
  const productPath = `${market === "AU" ? "/au" : ""}/products/${product.slug}`;
  const configurePath = `${productPath}/configure`;
  const returnTo = safeGalleryReturnPath(scalar(query.from))
    ?? `/design-gallery?occasion=${encodeURIComponent(design.occasionSlug)}&design_type=${encodeURIComponent(design.productTypeSlug)}`;

  let related: readonly PublicGalleryItem[] = [];
  try {
    related = await getGalleryRuntime().publicService.listRelated(design.id, 4);
  } catch {
    related = [];
  }

  const ProductPreview = design.productTypeSlug === "roll-up-banner"
    ? RollUpBannerPreview
    : fabricBannerDefaults[registryProduct.slug]
      ? FabricBannerPreview
      : CanvasProductPreview;

  return (
    <main id="main-content" className={styles.designDetailPage}>
      <StructuredData id="rnr-design-breadcrumbs" data={buildBreadcrumbData([
        { name: "Home", path: market === "AU" ? "/au" : "/" },
        { name: "Design Gallery", path: "/design-gallery" },
        { name: title, path: `/designs/${design.publicSlug}` },
      ])} />
      <section className={styles.designDetailHero}>
        <div className={styles.designDetailMedia}>
          <ProductPreview
            productSlug={registryProduct.slug}
            imageSrc={`/gallery-images/${design.id}?v=${design.contentHash}`}
            sizeKey={design.productTypeSlug === "canvas"
              ? (registryProduct.configuration.sizes.some((size) => size.key === "a0")
                  ? "a0"
                  : registryProduct.configuration.sizes[0]?.key ?? "")
              : ""}
            sizes={registryProduct.configuration.sizes.map((size) => size.key)}
            orientation={design.width >= design.height ? "landscape" : "portrait"}
          >
            <Image
              src={`/gallery-images/${design.id}?v=${design.contentHash}`}
              alt={design.altText}
              width={design.width}
              height={design.height}
              priority
              sizes="(max-width: 560px) calc(100vw - 2.5rem), (max-width: 820px) 92vw, (max-width: 1103px) calc(87vw - 20rem), (max-width: 1565px) 58vw, 907px"
            />
          </ProductPreview>
        </div>
        <div className={styles.designDetailCopy}>
          <p className={styles.eyebrow}>{productType} · {occasion}</p>
          <h1>{keepHeadingPhrasesTogether(title)}</h1>
          <p className={styles.productDetailLead}>{design.intro}</p>
          {product.key === "roll-up-banner" ? (
            <p className={styles.productDetailLead}>{ROLL_UP_BANNER_SPECIFICATIONS}</p>
          ) : null}
          <dl className={styles.designDetailFacts}>
            <div><dt>Product type</dt><dd><Link href={productPath} prefetch={false}>{productType}</Link></dd></div>
            <div><dt>Occasion</dt><dd>{occasion}</dd></div>
            {design.palette.length ? (
              <div><dt>Colour palette</dt><dd>{design.palette.join(" · ")}</dd></div>
            ) : null}
            {design.secondaryOccasions.length ? (
              <div>
                <dt>Also features</dt>
                <dd>{design.secondaryOccasions.map(publicSecondaryOccasionLabel).join(" · ")}</dd>
              </div>
            ) : null}
            <div>
              <dt>Available sizes</dt>
              <dd>
                <ul className={styles.designDetailSizeList} aria-label="Available sizes">
                  {registryProduct.configuration.sizes.map((size) => (
                    <li key={size.key}>{size.label}</li>
                  ))}
                </ul>
              </dd>
            </div>
          </dl>
          <StartingPrice amount={renderPrice(priceInclTaxCents, marketBook.currency)} includesGst={marketBook.tax.registered} />
          <div className={styles.designDetailActions}>
            <Link className={styles.primaryButton} href={`${configurePath}?design=${design.id}`}>
              Customise This Design
            </Link>
            <Link className={styles.secondaryButton} href={returnTo}>View Similar Designs</Link>
          </div>
        </div>
      </section>

      {related.length ? (
        <section className={styles.designRelated} aria-label="Related designs">
          <div className={styles.sectionHeading}><h2>Related designs</h2></div>
          <div className={styles.galleryGrid}>
            {related.map((item) => (
              <article className={styles.galleryCard} key={item.id}>
                <Link className={styles.galleryCardLink} href={`/designs/${item.publicSlug}`}>
                  <div className={styles.galleryCardMedia}>
                    <Image
                      src={`/gallery-images/${item.id}?v=${item.contentHash}`}
                      alt={item.altText}
                      width={item.width}
                      height={item.height}
                      loading="lazy"
                      sizes="(max-width: 560px) calc((100vw - 3.25rem) / 2), (max-width: 767px) calc(46vw - 0.375rem), (max-width: 1179px) 45vw, (max-width: 1567px) 29.34vw, 459px"
                    />
                  </div>
                  <div className={styles.galleryCardBody}><h3>{item.displayTitle}</h3></div>
                </Link>
              </article>
            ))}
          </div>
        </section>
      ) : null}
    </main>
  );
}
