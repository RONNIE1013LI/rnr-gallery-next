"use client";

import { RETURNING_CUSTOMER_VOUCHER_KEY, RETURNING_CUSTOMER_VOUCHER_PERCENTAGE } from "@/domain/promotions/thank-you-offer";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AnalyticsEventTracker } from "@/components/analytics-event-tracker";
import { emitAnalyticsEvent } from "@/domain/analytics/client";
import { buildCartEvent, buildCartItemEvent } from "@/domain/analytics/events";
import {
  createBrowserCartRepository,
  parseStoredCart,
} from "@/domain/cart/browser-cart-repository";
import {
  EMPTY_CART_JSON,
  getCartSnapshot,
  notifyCartChanged,
  subscribeToCart,
} from "@/domain/cart/browser-cart-events";
import {
  cartMatchesMarket,
  applyAuthoritativeRepricing,
  removeCartItem,
  setCartItemQuantity,
} from "@/domain/cart/cart";
import { cartToCheckoutInput } from "@/domain/cart/checkout-input";
import { readActiveVoucherCode, writeActiveVoucherCode, clearActiveVoucherCode } from "@/domain/cart/checkout-promotion";
import type { RepricedCheckoutCart } from "@/domain/checkout/types";
import type { Cart } from "@/domain/cart/types";
import {
  clearIdentityCheckoutState,
  getActiveCartStorageKey,
  getActiveCustomerId,
} from "@/domain/cart/browser-cart-scope";
import { marketSwitchDestination } from "@/domain/markets/market";
import { requestMarketSwitch } from "@/domain/markets/browser-market-switch";
import type { Market } from "@/domain/markets/types";
import { renderPrice } from "@/components/storefront-price";
import {
  hasStaleUrgentDate,
  MarketSwitchDialog,
  type MarketSwitchDialogState,
} from "./market-switch-dialog";
import styles from "./storefront.module.css";

function updateCart(update: (cart: Cart) => Cart) {
  const repository = createBrowserCartRepository(window.localStorage);
  repository.save(update(repository.load()));
  notifyCartChanged();
}

function removeItemFromCart(itemId: string) {
  const repository = createBrowserCartRepository(window.localStorage);
  const current = repository.load();
  const item = current.items.find((candidate) => candidate.id === itemId);
  repository.save(removeCartItem(current, itemId));
  notifyCartChanged();
  if (item) {
    try {
      emitAnalyticsEvent(buildCartItemEvent("remove_from_cart", item));
    } catch {
      // Analytics must never change a successfully persisted cart action.
    }
  }
}

function labelFor(value: string): string {
  const labels: Record<string, string> = {
    upload: "Upload Photos Now",
    later: "Send Photos After Ordering",
    landscape: "Landscape",
    portrait: "Portrait",
    post: "Post",
    pickup: "Pickup",
  };
  return labels[value] ?? value;
}

export function CartView({ market = "NZ" }: Readonly<{ market?: Market }>) {
  const snapshot = useSyncExternalStore(
    subscribeToCart,
    getCartSnapshot,
    () => EMPTY_CART_JSON,
  );
  const cart = parseStoredCart(snapshot);
  const needsMarketReconciliation = cart.items.length > 0 && !cartMatchesMarket(cart, market);
  const reconciliationRef = useRef<string | null>(null);
  const [reconciliationError, setReconciliationError] = useState<string | null>(null);
  const activeMarket = useRef<Market | null>(market);
  useEffect(() => {
    activeMarket.current = market;
    const handleSwitch = () => { activeMarket.current = null; };
    window.addEventListener("rnr:market-changed", handleSwitch);
    return () => {
      activeMarket.current = null;
      window.removeEventListener("rnr:market-changed", handleSwitch);
    };
  }, [market]);
  const [reconciliationPending, setReconciliationPending] = useState(false);
  const [marketDialog, setMarketDialog] = useState<MarketSwitchDialogState | null>(null);
  const customerId = useSyncExternalStore(subscribeToCart, getActiveCustomerId, () => null);
  const [voucherRequest, setVoucherRequest] = useState(() => ({
    customerId, code: readActiveVoucherCode(), persist: false, revision: 0,
  }));
  const [voucherInput, setVoucherInput] = useState(() => ({ customerId, value: readActiveVoucherCode() }));
  const voucherCode = voucherRequest.customerId === customerId ? voucherRequest.code : readActiveVoucherCode();
  const inputValue = voucherInput.customerId === customerId ? voucherInput.value : readActiveVoucherCode();
  const quoteKey = JSON.stringify([snapshot, market, customerId, voucherCode, voucherRequest.revision]);
  const [quoteResult, setQuoteResult] = useState<{
    key: string; cart?: RepricedCheckoutCart; signedIn?: boolean; error?: string;
  } | null>(null);
  const currentResult = quoteResult?.key === quoteKey ? quoteResult : null;
  const quote = currentResult?.cart;
  const quotePending = !currentResult;
  const voucherApplied = quote?.promotion?.key === RETURNING_CUSTOMER_VOUCHER_KEY;

  useEffect(() => {
    if (needsMarketReconciliation || !parseStoredCart(snapshot).items.length) return;
    const controller = new AbortController();
    const initiatingCustomerId = customerId;
    const initiatingSnapshot = snapshot;
    const isCurrent = () => !controller.signal.aborted
      && getActiveCustomerId() === initiatingCustomerId
      && getCartSnapshot() === initiatingSnapshot;
    void (async () => {
      try {
        const response = await fetch("/api/cart/quote", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ cart: cartToCheckoutInput(parseStoredCart(snapshot)), market, ...(voucherCode ? { voucherCode } : {}) }),
          signal: controller.signal,
        });
        const payload = await response.json();
        if (!isCurrent()) return;
        if (!response.ok || !payload.cart) {
          throw new Error(payload.error?.message || "Your cart total could not be confirmed. Please try again.");
        }
        if (voucherCode && payload.cart.promotion?.key !== RETURNING_CUSTOMER_VOUCHER_KEY) {
          throw new Error("This voucher could not be applied to your account.");
        }
        if (voucherCode && voucherRequest.customerId === initiatingCustomerId && voucherRequest.persist) {
          try {
            writeActiveVoucherCode(voucherCode);
          } catch {
            throw new Error("Your voucher could not be saved for checkout. Please try again.");
          }
        }
        setQuoteResult({ key: quoteKey, cart: payload.cart, signedIn: payload.signedIn === true });
      } catch (error) {
        if (isCurrent()) setQuoteResult({ key: quoteKey, error: error instanceof Error ? error.message : "Your cart total could not be confirmed. Please try again." });
      }
    })();
    return () => controller.abort();
  }, [customerId, market, needsMarketReconciliation, quoteKey, snapshot, voucherCode, voucherRequest.customerId, voucherRequest.persist]);

  function applyVoucher() {
    const code = inputValue.trim();
    if (!code) return;
    // The server must validate the code before it is saved for checkout.
    setVoucherRequest({ customerId, code, persist: true, revision: voucherRequest.revision + 1 });
  }

  function removeVoucher() {
    try {
      clearActiveVoucherCode();
    } catch {
      setQuoteResult({ key: quoteKey, error: "Your voucher could not be removed. Please try again." });
      return;
    }
    setVoucherInput({ customerId, value: "" });
    setVoucherRequest({ customerId, code: "", persist: false, revision: voucherRequest.revision + 1 });
  }


  const reconcileMarket = useCallback(async (candidateCart: Cart) => {
    const initiatingCustomerId = getActiveCustomerId();
    const initiatingSnapshot = getCartSnapshot();
    const isCurrent = () => activeMarket.current === market && getCartSnapshot() === initiatingSnapshot
      && getActiveCustomerId() === initiatingCustomerId;
    setReconciliationPending(true);
    setReconciliationError(null);
    try {
      const result = await requestMarketSwitch({
        market,
        candidateCart,
        persistPreference: false,
      });
      if (!isCurrent()) return;
      if (!result.ok) {
        if (
          "code" in result.payload &&
          result.payload.code === "urgent_confirmation_required" &&
          result.payload.issues?.length
        ) {
          setMarketDialog({
            targetMarket: market,
            cart: candidateCart,
            issues: result.payload.issues,
            message: result.payload.error,
          });
          return;
        }
        setReconciliationError(
          "error" in result.payload
            ? result.payload.error
            : "The cart could not be repriced for this market.",
        );
        return;
      }
      if (!("cart" in result.payload) || !result.payload.cart) {
        setReconciliationError("The cart could not be repriced for this market.");
        return;
      }
      const repository = createBrowserCartRepository(window.localStorage);
      repository.save(applyAuthoritativeRepricing(candidateCart, result.payload.cart));
      clearIdentityCheckoutState(
        window.localStorage,
        window.sessionStorage,
        initiatingCustomerId,
      );
      setMarketDialog(null);
      notifyCartChanged();
    } catch {
      if (isCurrent()) {
        setReconciliationError("The cart could not be repriced for this market.");
      }
    } finally {
      setReconciliationPending(false);
    }
  }, [market]);

  useEffect(() => {
    if (!needsMarketReconciliation) {
      reconciliationRef.current = null;
      return;
    }
    if (activeMarket.current !== market) return;
    const reconciliationKey = `${market}:${snapshot}`;
    if (reconciliationRef.current === reconciliationKey) return;
    reconciliationRef.current = reconciliationKey;
    const candidateCart = createBrowserCartRepository(window.localStorage).load();
    void reconcileMarket(candidateCart);
  }, [market, needsMarketReconciliation, reconcileMarket, snapshot]);

  function changeMarketDialogDate(clientItemId: string, neededDate: string) {
    setMarketDialog((current) => current ? {
      ...current,
      cart: {
        version: 1,
        items: current.cart.items.map((item) => item.id === clientItemId && item.kind !== "supply"
          ? { ...item, neededDate, urgentServiceConfirmed: false }
          : item),
      },
    } : null);
  }

  function confirmMarketDialogUrgent() {
    if (!marketDialog || reconciliationPending || hasStaleUrgentDate(marketDialog)) return;
    const urgentIds = new Set(marketDialog.issues.map((issue) => issue.clientItemId));
    void reconcileMarket({
      version: 1,
      items: marketDialog.cart.items.map((item) => urgentIds.has(item.id) && item.kind !== "supply"
        ? { ...item, urgentServiceConfirmed: true }
        : item),
    });
  }

  if (cart.items.length === 0) {
    return (
      <section className={styles.cartEmpty} aria-labelledby="empty-cart-title">
        <h2 id="empty-cart-title">Your cart is empty</h2>
        <p>Choose a custom product to begin creating your artwork.</p>
        <div className={styles.emptyStateActions}>
          <Link className={styles.primaryButton} href={marketSwitchDestination("/canvas", market)}>Browse Canvas</Link>
          <Link className={styles.secondaryButton} href={marketSwitchDestination("/banners", market)}>Browse Banners</Link>
          <Link className={styles.secondaryButton} href="/design-gallery">Design Gallery</Link>
        </div>
      </section>
    );
  }

  if (needsMarketReconciliation) {
    return (
      <>
        <section className={styles.cartEmpty} aria-live="polite">
          <h2>{reconciliationError ? "Review your cart" : "Updating your cart"}</h2>
          {reconciliationError ? (
            <>
              <p role="alert">{reconciliationError}</p>
              <form className={styles.cartRecovery} onSubmit={(event) => {
                event.preventDefault();
                const dates = new FormData(event.currentTarget);
                void reconcileMarket({
                  version: 1,
                  items: cart.items.map((item) => {
                    const date = dates.get(item.id);
                    return item.kind !== "supply" && typeof date === "string" && date !== item.neededDate
                      ? { ...item, neededDate: date, urgentServiceConfirmed: false }
                      : item;
                  }),
                });
              }}>
                {cart.items.map((item) => (
                  <div key={item.id}>
                    <strong>{item.productTitle} · {item.sizeLabel}</strong>
                    {item.kind !== "supply" && <label>
                      Completion date
                      <input type="date" name={item.id} defaultValue={item.neededDate} required
                        aria-label={`Completion date for ${item.productTitle}`} />
                    </label>}
                    <button className={styles.secondaryButton} type="button"
                      aria-label={`Remove ${item.productTitle}`} onClick={() => removeItemFromCart(item.id)}>Remove</button>
                  </div>
                ))}
                <button className={styles.primaryButton} type="submit">Try again</button>
              </form>
            </>
          ) : (
            <p>Updating cart prices for {market === "AU" ? "Australia" : "New Zealand"}…</p>
          )}
        </section>
        {marketDialog ? <MarketSwitchDialog state={marketDialog} pending={reconciliationPending} confirmDisabled={hasStaleUrgentDate(marketDialog)} onDateChange={changeMarketDialogDate} onConfirmUrgent={confirmMarketDialogUrgent} onTryDates={() => void reconcileMarket(marketDialog.cart)} onCancel={() => { if (!reconciliationPending) { setMarketDialog(null); setReconciliationError("Review urgent service before checking out in this market."); } }} /> : null}
      </>
    );
  }

  return (
    <div className={styles.cartLayout}>
      <AnalyticsEventTracker
        event={buildCartEvent("view_cart", cart)}
        scopeKey={getActiveCartStorageKey()}
      />
      <section className={styles.cartItems} aria-label="Cart items">
        {cart.items.map((item) => (
          <article className={styles.cartItem} key={item.id}>
            <button
              className={styles.removeItem}
              type="button"
              aria-label={`Remove ${item.productTitle}`}
              onClick={() => removeItemFromCart(item.id)}
            >×</button>
            <div className={styles.cartItemMedia}>
              <Image src={item.imageSrc} alt="" width={96} height={96} unoptimized={item.kind === "supply"} />
            </div>
            <div className={styles.cartItemDetails}>
              <h2>{item.productTitle}</h2>
              {item.galleryDesignId && (
                <div className={styles.gallerySnapshotText}>
                  <strong>Selected design inspiration</strong>
                  <Link href={`${marketSwitchDestination(`/products/${item.productSlug}/configure`, market)}?design=${item.galleryDesignId}`}>
                    View selected design
                  </Link>
                </div>
              )}
              <dl>
                <div><dt>Size</dt><dd>{item.sizeLabel}</dd></div>
                {item.orientation && <div><dt>Orientation</dt><dd>{labelFor(item.orientation)}</dd></div>}
                {item.kind !== "supply" && item.peoplePets > 0 && <div><dt>Face or Pets</dt><dd>{item.peoplePets}</dd></div>}
                {item.kind === "supply" ? <div><dt>Supply SKU</dt><dd>{item.sku}</dd></div> : <>
                  <div><dt>Photo submission</dt><dd>{labelFor(item.photoSubmissionMethod)}</dd></div>
                  <div><dt>Production completion date</dt><dd>{item.neededDate}</dd></div>
                </>}
                {Boolean(item.urgentFeeInclGstCents) && (
                  <div>
                    <dt>Urgent service</dt>
                    <dd>{renderPrice(item.urgentFeeInclGstCents!, ("currency" in item.price ? item.price.currency : "NZD"))}{("taxJurisdiction" in item.price && item.price.taxJurisdiction === "NONE") ? "" : " incl GST"}</dd>
                  </div>
                )}
                <div><dt>Delivery</dt><dd>{labelFor(item.deliveryPreference)}</dd></div>
              </dl>
              {item.bundleComponents?.map((component) => {
                const componentLabel = component.componentKey === "roll-up"
                  ? "Roll-Up Banner"
                  : "Wall Banner";
                const photoCount = component.uploadReferences.length;
                return <dl
                  aria-label={`${componentLabel} customisation summary`}
                  key={component.componentKey}
                >
                  <div><dt>Component</dt><dd>{componentLabel}</dd></div>
                  <div><dt>Photo method</dt><dd>{component.photoSubmissionMethod === "upload" ? "Upload Now" : "Send Later"}</dd></div>
                  <div><dt>Photos</dt><dd>{photoCount} {photoCount === 1 ? "photo" : "photos"}</dd></div>
                  <div><dt>Additional background removal: </dt><dd>{component.extraBackgroundRemovalUploadIds?.length ? "Yes" : "No"}</dd></div>
                </dl>;
              })}
            </div>
            <div className={styles.cartItemActions}>
              <label>
                <span>Quantity</span>
                {item.kind === "supply" ? <input
                  type="number" min={1} max={999} step={1}
                  aria-label={`Quantity for ${item.productTitle}`} value={item.quantity}
                  onChange={(event) => { const quantity = Number(event.target.value); if (Number.isInteger(quantity) && quantity >= 1 && quantity <= 999) updateCart((current) => setCartItemQuantity(current, item.id, quantity)); }}
                /> : <select
                  aria-label={`Quantity for ${item.productTitle}`}
                  value={item.quantity}
                  onChange={(event) =>
                    updateCart((current) =>
                      setCartItemQuantity(current, item.id, Number(event.target.value)))
                  }
                >
                  {[1, 2, 3, 4, 5].map((quantity) => (
                    <option key={quantity} value={quantity}>{quantity}</option>
                  ))}
                </select>}
              </label>
            </div>
          </article>
        ))}
      </section>

      <aside className={styles.cartTotals} aria-label="Cart totals">
        <p className={styles.eyebrow}>Order total</p>
        <h2>Cart summary</h2>
        <form className={styles.cartVoucherForm} onSubmit={(event) => { event.preventDefault(); applyVoucher(); }}>
          <label htmlFor="cart-returning-voucher">Returning customer voucher</label>
          <div className={styles.cartVoucherControls}>
            <input id="cart-returning-voucher" value={inputValue} autoComplete="off" spellCheck={false} maxLength={2048}
              onChange={(event) => setVoucherInput({ customerId, value: event.target.value })} />
            <button className={styles.secondaryButton} type="submit" disabled={!inputValue.trim()}>Apply voucher</button>
          </div>
          {voucherCode ? <button className={styles.secondaryButton} type="button" onClick={removeVoucher}>Remove voucher</button> : null}
          {voucherApplied ? <p role="status">Voucher applied. Your account offer is included below.</p> : null}
        </form>
        {quotePending ? <p role="status">Confirming your cart total and account offers…</p> : null}
        {currentResult?.error ? <div><p role="alert">{currentResult.error}</p><button className={styles.secondaryButton} type="button"
          onClick={() => setVoucherRequest({ customerId, code: voucherCode, persist: voucherRequest.persist, revision: voucherRequest.revision + 1 })}>Retry quote</button></div> : null}
        {(customerId === null || currentResult?.signedIn === false) ? <p className={styles.cartAssurance}><Link href="/account/sign-in?next=%2Fcart">Sign in for account offers</Link> to use your account-bound returning customer voucher for {RETURNING_CUSTOMER_VOUCHER_PERCENTAGE}% off eligible items.</p> : null}
        {quote ? <>
          <dl className={styles.priceLines}>
            <div><dt>{quote.taxJurisdiction === "NONE" ? "Subtotal" : "Subtotal incl GST"}</dt><dd>{renderPrice(quote.totalInclGstCents + quote.discountCents, quote.currency)}</dd></div>
            {quote.promotion?.key === "first-order-20-v1" ? <div><dt>Promotion discount (20%)</dt><dd className={styles.cartOfferAmount}>−{renderPrice(quote.discountCents, quote.currency)}</dd></div> : null}
            {quote.promotion?.key === RETURNING_CUSTOMER_VOUCHER_KEY ? <div><dt>Returning customer discount ({quote.promotion.percentage}%)</dt><dd className={styles.cartOfferAmount}>−{renderPrice(quote.discountCents, quote.currency)}</dd></div> : null}
            {quote.taxJurisdiction !== "NONE" ? <div><dt>{quote.taxJurisdiction === "NZ_GST" ? "Includes GST (15%)" : "Includes Australian GST"}</dt><dd>{renderPrice(quote.gstCents, quote.currency)}</dd></div> : null}
            <div className={styles.priceTotal}><dt>{quote.taxJurisdiction === "NONE" ? "Total" : "Total incl GST"}</dt><dd className={quote.discountCents > 0 ? styles.cartOfferAmount : undefined}>{renderPrice(quote.totalInclGstCents, quote.currency)}</dd></div>
          </dl>
          {quote.discountCents > 0 ? <p className={styles.cartAssurance}>Discount applies to eligible products. Urgent service and shipping are excluded.</p> : null}
          <Link className={styles.primaryButton} href="/checkout/start">Continue to checkout</Link>
        </> : null}
        {cart.items.some((item) => item.kind !== "supply") ? <p className={styles.cartAssurance}>Draft approval comes before custom artwork production.</p> : null}
      </aside>
      <Link className={`${styles.secondaryButton} ${styles.cartContinueShopping}`} href={marketSwitchDestination("/shop", market)}>Continue shopping</Link>
    </div>
  );
}
