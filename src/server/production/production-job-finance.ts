import type { OrderPaymentStatus } from "@/server/db/schema";

export function projectWebOrderFinance(
  totalInclGstCents: number,
  paymentStatus: OrderPaymentStatus,
  payableCents = totalInclGstCents,
  paidCents = totalInclGstCents,
) {
  const remainsPayable = paymentStatus === "awaiting_payment" ||
    paymentStatus === "processing" || paymentStatus === "failed";
  return Object.freeze({
    amountPayableCents: paymentStatus === "paid" ? payableCents : totalInclGstCents,
    amountPaidCents: paymentStatus === "paid" ? paidCents : paymentStatus === "refunded" ? totalInclGstCents : 0,
    amountOwingCents: paymentStatus === "paid" ? payableCents - paidCents
      : remainsPayable ? totalInclGstCents : 0,
    artistFeeCents: null,
    materialCostCents: null,
    actualProfitCents: null,
  });
}
