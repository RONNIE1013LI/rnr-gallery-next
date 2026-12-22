import type { OrderPaymentStatus } from "@/server/db/schema";

export function projectWebOrderFinance(
  totalInclGstCents: number,
  paymentStatus: OrderPaymentStatus,
  payableCents = totalInclGstCents,
) {
  const wasPaid = paymentStatus === "paid" || paymentStatus === "refunded";
  const remainsPayable = paymentStatus === "awaiting_payment" ||
    paymentStatus === "processing" || paymentStatus === "failed";
  return Object.freeze({
    amountPayableCents: paymentStatus === "paid" ? payableCents : totalInclGstCents,
    amountPaidCents: wasPaid ? totalInclGstCents : 0,
    amountOwingCents: paymentStatus === "paid" ? payableCents - totalInclGstCents
      : remainsPayable ? totalInclGstCents : 0,
    artistFeeCents: null,
    materialCostCents: null,
    actualProfitCents: null,
  });
}
