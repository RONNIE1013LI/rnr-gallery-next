import { readFileSync } from "node:fs";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import AboutPage, { metadata as aboutMetadata } from "./about/page";
import ContactPage, { metadata as contactMetadata } from "./contact/page";
import HelpPage, { metadata as helpMetadata } from "./help/page";
import ShippingDeliveryPage, { metadata as shippingMetadata } from "./shipping-delivery/page";

describe("public help pages", () => {
  it("centres shared public-page action groups on mobile", () => {
    const css = readFileSync("src/components/storefront.module.css", "utf8");

    expect(css).toMatch(
      /@media \(max-width: 520px\) \{[\s\S]*?\.legalPage:has\(\.authPage\)[\s\S]*?\.legalActions \{\s*justify-content:\s*center;/,
    );
  });

  it("publishes confirmed business and contact information", () => {
    render(<><AboutPage /><ContactPage /></>);

    expect(screen.getAllByText(/R&R Gallery Ltd/i)).toHaveLength(2);
    expect(screen.getByRole("link", { name: "customerservice@rnrgallery.com" }))
      .toHaveAttribute("href", "mailto:customerservice@rnrgallery.com");
    expect(screen.getByRole("link", { name: "+64 21 023 48948" }))
      .toHaveAttribute("href", "tel:+642102348948");
    expect(screen.getByRole("link", { name: "WhatsApp" }))
      .toHaveAttribute("href", "https://wa.me/642102348948");
    expect(screen.getByRole("link", { name: "Messenger" }))
      .toHaveAttribute("href", "https://m.me/RandRgallery");
  });

  it("explains where guests can find eligible wallets before starting checkout", () => {
    render(<HelpPage />);

    expect(screen.getByRole("heading", { name: "How do I use Apple Pay or Google Pay?" })).toBeVisible();
    expect(screen.getByText(/guest checkout in New Zealand or Australia, select Card and continue to secure payment/i))
      .toHaveTextContent(/may appear there if your device, browser and wallet are eligible/i);
  });

  it("publishes only confirmed ordering, proof and delivery guidance", () => {
    render(<><HelpPage /><ShippingDeliveryPage /></>);

    expect(screen.getAllByText(/proof before printing/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/two revision/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/3 business days/i).length).toBeGreaterThan(0);
    expect(screen.queryByText(/refund|guaranteed delivery|damage compensation/i)).not.toBeInTheDocument();
  });

  it("shows Australian and New Zealand delivery estimates on Shipping & Delivery", () => {
    render(<ShippingDeliveryPage />);

    expect(screen.getByText(/standard production time is 3 business days/i)).toBeVisible();
    expect(screen.getByText(/New Zealand.*2–3 business days/i)).toBeVisible();
    expect(screen.getByText(/DHL Express.*around 2 days/i)).toBeVisible();
    expect(screen.getByText(/Standard delivery.*around one week after dispatch, excluding remote areas/i)).toBeVisible();
    expect(screen.getByText(/Delivery to remote areas may take longer for both services/i)).toBeVisible();
    expect(screen.queryByText(/two weeks|7–10 days/i)).not.toBeInTheDocument();
  });

  it.each([
    [aboutMetadata, "https://rnrgallery.com/about"],
    [contactMetadata, "https://rnrgallery.com/contact"],
    [helpMetadata, "https://rnrgallery.com/help"],
    [shippingMetadata, "https://rnrgallery.com/shipping-delivery"],
  ])("has unique indexable metadata for %s", (metadata, canonical) => {
    expect(metadata.alternates).toMatchObject({ canonical });
    expect(metadata.robots).toMatchObject({ index: true, follow: true });
  });
});
