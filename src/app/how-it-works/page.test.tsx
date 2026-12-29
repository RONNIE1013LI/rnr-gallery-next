import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import HowItWorksPage from "./page";

describe("HowItWorksPage", () => {
  it("explains the real production, revision, delivery and support process", () => {
    render(<HowItWorksPage />);

    expect(screen.getByText(/3 business days from the date the order is placed/i)).toBeInTheDocument();
    expect(screen.getByText(/two free design revisions/i)).toBeInTheDocument();
    expect(screen.getByText(/rush order/i)).toBeInTheDocument();
    expect(screen.getByText(/secure payment/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Start Your Design" })).toHaveAttribute("href", "/shop");
    expect(screen.getByRole("link", { name: "Contact Us" })).toHaveAttribute(
      "href",
      "mailto:customerservice@rnrgallery.com",
    );
  });

  it("shows estimated delivery separately from production", () => {
    render(<HowItWorksPage />);

    expect(screen.getByText(/3 business days from the date the order is placed/i)).toBeVisible();
    expect(screen.getByText(/new zealand.*2–3 business days/i)).toBeInTheDocument();
    expect(screen.getByText(/DHL Express.*around 2 days/i)).toBeInTheDocument();
    expect(screen.getByText(/Standard delivery.*around one week after dispatch, excluding remote areas/i)).toBeInTheDocument();
    expect(screen.getByText(/Delivery to remote areas may take longer for both services/i)).toBeInTheDocument();
    expect(screen.queryByText(/two weeks|7–10 days/i)).not.toBeInTheDocument();
  });
});
