import { renderPrice } from "@/components/storefront-price";
import type { Metadata } from "next";
import styles from "@/components/storefront.module.css";
import { deliveryCopy } from "@/domain/content/delivery-copy";

export const metadata: Metadata = {
  title: "Terms of service",
  alternates: { canonical: "/terms" },
};

export default function TermsPage() {
  return (
    <main id="main-content" className={styles.legalPage}>
      <article>
        <h1>Terms of service</h1>
        <p>Last updated: 21 August 2026</p>
        <nav className={styles.legalToc} aria-label="Terms contents">
          <strong>On this page</strong>
          <ul>
            <li><a href="#custom-orders">Custom orders</a></li>
            <li><a href="#drafts-and-revisions">Drafts and revisions</a></li>
            <li><a href="#cancellations-and-refunds">Cancellations and refunds</a></li>
            <li><a href="#consumer-remedies">Consumer remedies</a></li>
            <li><a href="#timing-and-urgent-service">Timing and urgent service</a></li>
            <li><a href="#printing-and-files">Printing, colour and supplied files</a></li>
            <li><a href="#contact">Contact</a></li>
          </ul>
        </nav>
        <h2 id="custom-orders">Custom orders</h2>
        <p>
          Product dimensions are shown as width × height. Customers must provide
          source material they are authorised to use and check names, dates,
          wording, size and delivery details before approving a draft.
        </p>
        <h2 id="drafts-and-revisions">Drafts and revisions</h2>
        <p>
          Up to two revision rounds are included. Requested changes should be
          listed together. Further revision rounds may cost {renderPrice(3000, "NZD")}. Changing to a
          different source photo after work begins may cost {renderPrice(2500, "NZD")}; minor wording
          changes remain free unless otherwise agreed.
        </p>
        <h2 id="cancellations-and-refunds">Cancellations and refunds</h2>
        <p>
          For custom orders, your price includes paid design work. If you change your mind before design work begins, we will refund your payment in full.
        </p>
        <p>
          If work has started but you have not received the first proof, please contact us promptly. We will review the work completed and explain any proposed deduction before processing your cancellation.
        </p>
        <p>
          Once we deliver the first proof, the design fee is non-refundable for a change of mind. If you paid in full, the remaining amount may be refunded and will generally equal 50% of the total order value.
        </p>
        <p>
          Your deposit counts towards the design fee. For example, if the agreed design fee is $100 on a $200 order and you paid only $100, there is no deposit left to refund after proof delivery. If you paid $200, the remaining $100 is generally refundable at that stage, before printing.
        </p>
        <p>
          If the design does not match the agreed brief or there is a problem with our work, please tell us so we can investigate. This change-of-mind policy does not limit your statutory rights.
        </p>
        <h2 id="consumer-remedies">Consumer remedies: damaged delivery, faulty print, wrong item and approved-proof mismatch</h2>
        <p>
          If an item is damaged in delivery, faulty, the wrong item, or materially
          different from the approved proof, please contact us with your order details
          and reasonable evidence, such as photographs of the item, packaging or
          approved proof where relevant. We may ask reasonable follow-up questions.
        </p>
        <p>
          Depending on the circumstances, an appropriate remedy may be a repair,
          reprint, replacement or refund. If an item is faulty or incorrect and a
          return is reasonably required, R&amp;R Gallery will meet reasonable return
          shipping costs. We will process an approved refund using the appropriate
          payment method; the time it takes to appear depends on the payment provider
          and bank.
        </p>
        <p>
          Nothing in these terms limits your rights for a faulty, damaged, wrong item
          or approved-proof mismatch, or any statutory remedy under the New Zealand
          Consumer Guarantees Act or Australian Consumer Law.
        </p>
        <h2 id="timing-and-urgent-service">Timing and urgent service</h2>
        <p>
          Please note that, by default, all orders have a production time of 3
          business days from the date the order is placed.
        </p>
        <p>Estimated delivery times after production are:</p>
        <p>{deliveryCopy.newZealand}</p>
        <p>{deliveryCopy.australiaDhl}</p>
        <p>{deliveryCopy.australiaStandard}</p>
        <p>{deliveryCopy.australiaRemote}</p>
        <p>
          If your order is <strong>urgent</strong>, please make sure to clearly let
          us know when placing your order so that we can arrange it accordingly
          and avoid any delays.
        </p>
        <h2 id="printing-and-files">Printing, colour and supplied files</h2>
        <p>
          Screen colour and printed colour can differ. Low-resolution or heavily
          compressed files may limit the result. We may enhance supplied photos
          for print quality unless the customer asks us to preserve the original
          look.
        </p>
        <h2 id="contact">Contact</h2>
        <p>
          Questions should be sent to customerservice@rnrgallery.com or
          +64 21 023 48948 before ordering.
        </p>
      </article>
    </main>
  );
}
