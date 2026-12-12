import Image from "next/image";
import Link from "next/link";
import { BrandMark } from "./brand-mark";
import { CookiePreferencesTrigger } from "./consent-preferences";
import type { Market } from "@/domain/markets/types";

export type SiteFooterContent = Readonly<{
  tagline: string;
  email: string;
  phone: string;
}>;

const defaultContent: SiteFooterContent = Object.freeze({
  tagline:
    "Custom canvas, banners and print solutions, crafted with care in New Zealand.",
  email: "customerservice@rnrgallery.com",
  phone: "+64 21 023 48948",
});

const paymentLogos = Object.freeze([
  { name: "Visa", className: "visa" },
  { name: "Mastercard", className: "mastercard" },
  { name: "Afterpay", className: "afterpay" },
  { name: "Google Pay", className: "google-pay" },
  { name: "Apple Pay", className: "apple-pay" },
] as const);

function phoneHref(phone: string) {
  const normalized = phone.trim().replace(/(?!^\+)\D/g, "");
  return `tel:${normalized}`;
}

export function SiteFooter({
  content = defaultContent,
  market = "NZ",
  suppliesEnabled = false,
}: Readonly<{ content?: SiteFooterContent; market?: Market; suppliesEnabled?: boolean }>) {
  const shopHref = market === "AU" ? "/au/shop" : "/shop";
  const canvasHref = market === "AU" ? "/au/canvas" : "/canvas";
  const bannersHref = market === "AU" ? "/au/banners" : "/banners";
  return (
    <footer className="site-footer">
      <div className="site-footer__grid">
        <div className="site-footer__intro-stack">
          <div className="site-footer__intro">
            <a className="site-footer__brand" href="#top" aria-label="R&R Gallery Custom Prints NZ">
              <BrandMark />
            </a>
            <p className="site-footer__tagline">{content.tagline}</p>
          </div>

          <section
            className="site-footer__payments"
            aria-labelledby="site-footer-payments-title"
          >
            <p id="site-footer-payments-title" className="site-footer__payments-title">
              Accepted payments
            </p>
            <ul className="site-footer__payment-list">
              {paymentLogos.map((logo) => (
                <li className="site-footer__payment-logo" key={logo.name}>
                  <span
                    role="img"
                    aria-label={logo.name}
                    className={`site-footer__payment-mark site-footer__payment-mark--${logo.className}`}
                  >
                    <Image
                      src="/media/payments/footer-payment-methods.jpg"
                      alt=""
                      aria-hidden="true"
                      className="site-footer__payment-sprite"
                      width={1171}
                      height={100}
                      sizes="(max-width: 560px) 64px, 90px"
                      unoptimized
                    />
                  </span>
                </li>
              ))}
              {market === "NZ" && <li className="site-footer__payment-logo">
                <span role="img" aria-label="Flik Pay" className="site-footer__payment-mark site-footer__payment-mark--flik">
                  <Image src="/media/payments/flik-logo-black.png" alt="" aria-hidden="true" width={829} height={341} sizes="40px" />
                </span>
              </li>}
              {market === "AU" && <li className="site-footer__payment-logo site-footer__payment-logo--payid">
                <span role="img" aria-label="PayID" className="site-footer__payment-mark site-footer__payment-mark--payid">
                  <Image src="/media/payments/payid-brandmark.svg" alt="" aria-hidden="true" width={842} height={595} />
                </span>
              </li>}
            </ul>
          </section>
        </div>

        <div className="site-footer__column site-footer__shop">
          <p className="site-footer__title">Shop</p>
          <ul>
            <li><Link prefetch={false} href={shopHref}>All products</Link></li>
            <li><Link prefetch={false} href={canvasHref}>Canvas</Link></li>
            <li><Link prefetch={false} href={bannersHref}>Banners</Link></li>
            {suppliesEnabled && market === "NZ" ? <li><Link prefetch={false} href="/supplies">Supplies &amp; Accessories</Link></li> : null}
            <li><Link prefetch={false} href="/cart">Cart</Link></li>
            <li><Link prefetch={false} href="/account">My account</Link></li>
          </ul>
        </div>

        <div className="site-footer__column site-footer__discover">
          <p className="site-footer__title">Discover</p>
          <ul>
            <li><Link prefetch={false} href="/design-gallery">Gallery</Link></li>
            <li><Link prefetch={false} href="/#gallery">Designs by Product</Link></li>
            <li><Link prefetch={false} href="/#transformation">Transformations</Link></li>
            <li><Link prefetch={false} href="/how-it-works">How It Works</Link></li>
            <li><Link prefetch={false} href="/about">About</Link></li>
          </ul>
        </div>

        <div className="site-footer__column site-footer__customer">
          <p className="site-footer__title">Customer</p>
          <ul>
            <li><CookiePreferencesTrigger /></li>
            <li><Link prefetch={false} href="/privacy">Privacy</Link></li>
            <li><Link prefetch={false} href="/terms">Terms</Link></li>
            <li><Link prefetch={false} href="/shipping-delivery">Shipping &amp; Delivery</Link></li>
            <li><Link prefetch={false} href="/returns-refunds">Cancellations &amp; Refunds</Link></li>
          </ul>
        </div>

        <div className="site-footer__column site-footer__help">
          <div className="site-footer__help-menu">
            <p className="site-footer__title">Need help?</p>
            <ul>
              <li><Link prefetch={false} href="/help">FAQ</Link></li>
              <li><Link prefetch={false} href="/contact">Contact</Link></li>
              <li>
                <a href="https://m.me/RandRgallery" rel="noopener noreferrer">
                  Message R&amp;R
                </a>
              </li>
            </ul>
            <address className="site-footer__contact">
              <a href={phoneHref(content.phone)}>{content.phone}</a>
              <a
                className="site-footer__email"
                href={`mailto:${content.email}`}
                aria-label={`Email ${content.email}`}
              >
                <span className="site-footer__email-desktop">{content.email}</span>
                <span className="site-footer__email-mobile" aria-hidden="true">EMAIL</span>
              </a>
            </address>
          </div>
        </div>
      </div>

      <div className="site-footer__legal">
        <address className="site-footer__business-line">
          11 Para Close, Fairview Heights, Auckland 0632, New Zealand
        </address>
        <span
          className="site-footer__copyright"
          style={{ width: "100%", display: "block", margin: "0 auto", textAlign: "center" }}
        >
          © 2026 R&amp;R Gallery
        </span>
      </div>
    </footer>
  );
}
