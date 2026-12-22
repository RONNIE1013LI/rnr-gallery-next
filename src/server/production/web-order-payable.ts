import { sql } from "drizzle-orm";
import { orders, productionFieldValues, productionJobs } from "@/server/db/schema";

// Reserved internal finance field. Web jobs must keep manual finance columns null.
export const webPayableFieldId = "b740f816-537e-43d6-ac8e-6af89bd6d2e0";
export const webPayableFieldKey = "web_order_payable_cents";

export const jobPayable = sql<number>`case
  when ${productionJobs.source} = 'manual' then coalesce(${productionJobs.amountPayableCents}, 0)
  when ${orders.paymentStatus} = 'paid' and ${orders.fulfilmentStatus} <> 'cancelled'
    then coalesce((
      select ${productionFieldValues.value}::bigint from ${productionFieldValues}
      where ${productionFieldValues.jobId} = ${productionJobs.id}
        and ${productionFieldValues.fieldId} = ${webPayableFieldId}
    ), ${orders.totalInclGstCents}, 0)
  else coalesce(${orders.totalInclGstCents}, 0)
end`.mapWith(Number);

export const jobOwing = sql<number>`case
  when ${productionJobs.source} = 'web' then case
    when ${orders.paymentStatus} = 'paid' then ${jobPayable} - ${orders.totalInclGstCents}
    when ${orders.paymentStatus} in ('awaiting_payment', 'processing', 'failed') then coalesce(${orders.totalInclGstCents}, 0)
    else 0
  end
  else coalesce(${productionJobs.amountPayableCents}, 0) - coalesce(${productionJobs.amountPaidCents}, 0)
end`;
