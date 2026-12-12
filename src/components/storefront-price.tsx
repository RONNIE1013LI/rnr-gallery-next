import type { MarketCurrency } from "@/domain/markets/types";
import { formatMoneyAmount } from "@/domain/money";
import styles from "./storefront-price.module.css";

export function renderPrice(cents: number, currency: MarketCurrency) {
  return (
    <bdi className={styles.price}>
      ${formatMoneyAmount(cents, currency)} <span>{currency}</span>
    </bdi>
  );
}
