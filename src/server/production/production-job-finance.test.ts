import { describe, expect, it } from "vitest";
import { projectWebOrderFinance } from "./production-job-finance";

describe("web production finance", () => {
  it("uses adjusted receipts only for paid orders", () => {
    expect(projectWebOrderFinance(20870, "paid", 23870, 23870)).toMatchObject({ amountPaidCents: 23870, amountOwingCents: 0 });
    expect(projectWebOrderFinance(20870, "paid", 23870, 0)).toMatchObject({ amountPaidCents: 0, amountOwingCents: 23870 });
    expect(projectWebOrderFinance(20870, "refunded", 23870, 23870)).toEqual(projectWebOrderFinance(20870, "refunded"));
  });

  it.each([[15000, 3000], [10000, -2000], [0, -12000]])("keeps the original payment for a revised total of %i", (total, balance) => {
    expect(projectWebOrderFinance(12000, "paid", total)).toMatchObject({
      amountPayableCents: total, amountPaidCents: 12000, amountOwingCents: balance,
    });
    expect(projectWebOrderFinance(12000, "refunded", total)).toEqual(projectWebOrderFinance(12000, "refunded"));
  });

  it.each([
    ["awaiting_payment", { amountPaidCents: 0, amountOwingCents: 12_000 }],
    ["processing", { amountPaidCents: 0, amountOwingCents: 12_000 }],
    ["failed", { amountPaidCents: 0, amountOwingCents: 12_000 }],
    ["paid", { amountPaidCents: 12_000, amountOwingCents: 0 }],
    ["refunded", { amountPaidCents: 12_000, amountOwingCents: 0 }],
    ["cancelled", { amountPaidCents: 0, amountOwingCents: 0 }],
  ] as const)("projects %s without turning terminal orders into debt", (paymentStatus, expected) => {
    expect(projectWebOrderFinance(12_000, paymentStatus)).toMatchObject({
      amountPayableCents: 12_000,
      ...expected,
    });
  });
});
