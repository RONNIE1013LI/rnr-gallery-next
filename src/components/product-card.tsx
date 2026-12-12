import Image from "next/image";
import { ROLL_UP_BANNER_PACKAGE_SUMMARY, ROLL_UP_BANNER_CARD_SUMMARY } from "@/domain/catalogue/products";
import { StartingPrice } from "./starting-price";
import type { Product } from "@/domain/catalogue/types";
import type { AnalyticsEvent } from "@/domain/analytics/events";
import type { Market } from "@/domain/markets/types";
import { currencyForMarket } from "@/domain/markets/market";
import { addNzdGst } from "@/domain/money";
import { renderPrice } from "@/components/storefront-price";
import { keepHeadingPhrasesTogether } from "./public-heading-text";
import styles from "./storefront.module.css";
import { AnalyticsLink } from "./analytics-link";
import { ProductCardAction } from "./product-card-action";

export function ProductCard({
  product,
  priority = false,
  market = "NZ",
  priceInclTaxCents,
  selectionEvent,
}: Readonly<{
  product: Product;
  priority?: boolean;
  market?: Market;
  priceInclTaxCents?: number;
  selectionEvent?: AnalyticsEvent;
}>) {
  const destination = market === "AU"
    ? `/au/products/${product.slug}/configure`
    : `/products/${product.slug}/configure`;
  const displayPrice = priceInclTaxCents ?? addNzdGst(product.startingPriceExGstCents);
  const summary = product.key === "roll-up-banner" && product.summary === ROLL_UP_BANNER_PACKAGE_SUMMARY
    ? ROLL_UP_BANNER_CARD_SUMMARY
    : product.summary;

  return (
    <article className={styles.productCard}>
      <AnalyticsLink prefetch={false} className={styles.productCardLink} href={destination} events={selectionEvent}>
        <div className={styles.productCardMedia}>
          <Image
            src={product.image.src}
            alt={product.image.alt}
            fill
            priority={priority}
            loading={priority ? "eager" : undefined}
            fetchPriority={priority ? "high" : undefined}
            sizes="(max-width: 560px) calc(100vw - 2.5rem - 2px), (max-width: 650px) calc(92vw - 2px), (max-width: 1100px) calc(44.75vw - 2px), (max-width: 1363px) calc(29vw - 2px), (max-width: 1567px) calc(21.125vw - 2px), 328px"
          />
        </div>
        <div className={styles.productCardBody}>
          <p className={styles.productCategory}>{product.category}</p>
          <h2>{keepHeadingPhrasesTogether(product.title)}</h2>
          <p>{summary}</p>
          <div className={styles.productCardFooter}>
            <StartingPrice amount={renderPrice(displayPrice, currencyForMarket(market))} includesGst={market === "NZ"} />
            <ProductCardAction />
          </div>
        </div>
      </AnalyticsLink>
    </article>
  );
}
