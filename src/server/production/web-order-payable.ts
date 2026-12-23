import { sql } from "drizzle-orm";
import { orders, productionFieldValues, productionJobs } from "@/server/db/schema";

// Reserved internal finance field. Web jobs must keep manual finance columns null.
export const webPayableFieldId = "b740f816-537e-43d6-ac8e-6af89bd6d2e0";
export const webPayableFieldKey = "web_order_payable_cents";

export const webPaidFieldId = "c8bbfab6-4863-4893-a556-366bb16e6f7b";
export const webPaidFieldKey = "web_order_paid_cents";

function adjustedAmount(fieldId: string) {
  return sql<number>`coalesce((
    select ${productionFieldValues.value}::bigint from ${productionFieldValues}
    where ${productionFieldValues.jobId} = ${productionJobs.id}
      and ${productionFieldValues.fieldId} = ${fieldId}
  ), ${orders.totalInclGstCents}, 0)`;
}

const adjustable = sql`${orders.paymentStatus} = 'paid' and ${orders.fulfilmentStatus} <> 'cancelled'`;

export const jobPayable = sql<number>`case
  when ${productionJobs.source} = 'manual' then coalesce(${productionJobs.amountPayableCents}, 0)
  when ${adjustable} then ${adjustedAmount(webPayableFieldId)}
  else coalesce(${orders.totalInclGstCents}, 0)
end`.mapWith(Number);

export const jobPaid = sql<number>`case
  when ${productionJobs.source} = 'manual' then coalesce(${productionJobs.amountPaidCents}, 0)
  when ${adjustable} then ${adjustedAmount(webPaidFieldId)}
  when ${orders.paymentStatus} in ('paid', 'refunded') then coalesce(${orders.totalInclGstCents}, 0)
  else 0
end`.mapWith(Number);

export const jobOwing = sql<number>`case
  when ${productionJobs.source} = 'web' then case
    when ${orders.paymentStatus} = 'paid' then ${jobPayable} - ${jobPaid}
    when ${orders.paymentStatus} in ('awaiting_payment', 'processing', 'failed') then coalesce(${orders.totalInclGstCents}, 0)
    else 0
  end
  else coalesce(${productionJobs.amountPayableCents}, 0) - coalesce(${productionJobs.amountPaidCents}, 0)
end`;
