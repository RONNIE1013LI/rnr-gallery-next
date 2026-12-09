import Image from "next/image";
import Link from "next/link";
import type { GalleryProductTypeSlug } from "@/domain/gallery/types";
import styles from "@/components/storefront.module.css";
import { DesignNavigationStatus } from "./design-navigation-status";

export type ProductDesignExample = Readonly<{
  id: string;
  altText: string;
  imageUrl: string;
  width: number;
  height: number;
  productSlug: string;
}>;

export function ProductDesignInspiration({ designType, relatedDesigns }: Readonly<{
  designType: GalleryProductTypeSlug;
  relatedDesigns: readonly ProductDesignExample[];
}>) {
  if (!relatedDesigns.length) return null;
  return (
    <section className={styles.configureRelatedDesigns} aria-label="Related designs">
      <header className={styles.configureRelatedHeader}>
        <div>
          <p className={styles.eyebrow}>Made by R&amp;R</p>
          <h2>Design inspiration</h2>
        </div>
        <Link className={styles.configureRelatedMore} href={`/design-gallery?design_type=${designType}`}>
          View all designs
        </Link>
      </header>
      <div className={styles.configureRelatedGrid}>
        {relatedDesigns.map((design) => (
          <Link
            className={styles.configureRelatedImageLink}
            href={`/products/${design.productSlug}/configure?design=${design.id}`}
            aria-label={design.altText}
            key={design.id}
          >
            <Image
              src={design.imageUrl}
              alt={design.altText}
              width={design.width}
              height={design.height}
              sizes="(max-width: 340px) calc((100vw - 2.45rem) / 2), (max-width: 500px) calc(46vw - 0.375rem), (max-width: 650px) calc((100vw - 3.25rem) / 2), (max-width: 767px) calc(46vw - 0.375rem), (max-width: 1020px) 29.74vw, (max-width: 1565px) 21.95vw, 345px"
            />
            <DesignNavigationStatus />
          </Link>
        ))}
      </div>
    </section>
  );
}
