"use client";

import { useLinkStatus } from "next/link";
import styles from "@/components/storefront.module.css";

export function DesignNavigationStatus() {
  const { pending } = useLinkStatus();

  return (
    <span className={styles.configureRelatedNavigationStatus} role="status">
      {pending ? "Opening design…" : null}
    </span>
  );
}
