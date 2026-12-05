"use client";

import { useLinkStatus } from "next/link";
import styles from "./storefront.module.css";

export function ProductCardAction() {
  const { pending } = useLinkStatus();

  return (
    <span className={styles.primaryButton} aria-live="polite">
      {pending ? "Opening artwork options…" : "Create Your Artwork"}
    </span>
  );
}
