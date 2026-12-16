import type { Payment } from "./types";

/** Use the stored payment identifier, not the payment's position or timestamp. */
export function receiptNumber(payment: Pick<Payment, "id">): string {
  return `RCPT-${payment.id}`;
}

/** A receipt must identify a positive, dated payment belonging to this order. */
export function receiptPayments(payments: readonly Payment[] | undefined, orderId: string): Payment[] {
  return (payments ?? [])
    .filter(p => p.orderId === orderId && !!p.id && Number.isFinite(Number(p.amount)) && Number(p.amount) > 0 && Number.isFinite(Date.parse(p.date)))
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date) || a.id.localeCompare(b.id));
}

/** The payment API stores amounts to two decimal places. Never round them to whole cedis. */
export function formatReceiptAmount(amount: number, currency: string): string {
  return new Intl.NumberFormat("en-GB", {
    style: "currency",
    currency,
    currencyDisplay: "code",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}
