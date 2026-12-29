"use client";

import { useState } from "react";
import { formatDate } from "@/lib/format";
import type { Order, Settings } from "@/lib/types";
import { formatReceiptAmount, receiptCurrency, receiptNumber, receiptPayments } from "@/lib/payment-receipt";
import { invoiceNumber } from "@/components/atelier/Invoice";
import { PremiumButton } from "@/components/atelier/PremiumButton";

export function PaymentReceipts({
  order,
  settings,
  selectedPaymentId,
  onSelectPayment,
  onViewInvoice,
}: {
  order: Order;
  settings: Settings;
  selectedPaymentId: string | null;
  onSelectPayment: (id: string) => void;
  onViewInvoice: () => void;
}) {
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState("");
  const payments = receiptPayments(order.payments, order.id);
  const payment = payments.find(p => p.id === selectedPaymentId) ?? payments[0];
  const studio = settings.studioName || "Madam Studio";
  const currency = payment ? receiptCurrency(payment, settings.currency) : settings.currency;

  if (!payment) return (
    <section className="rounded-lg border border-[#E4DEDD] bg-white p-5 text-center clean-surface">
      <h3 className="mt-2 text-base font-semibold text-[#351322]">No receipts yet</h3>
      <p className="mt-1 text-sm text-stone-600">Record a payment on this order to issue its receipt.</p>
      <PremiumButton className="mt-3" variant="outline" onClick={onViewInvoice}>View invoice</PremiumButton>
    </section>
  );

  if (!/^[A-Z]{3}$/.test(currency)) return (
    <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Set a valid studio currency in Settings before downloading a receipt.</p>
  );

  const amount = formatReceiptAmount(Number(payment.amount), currency);
  const reference = receiptNumber(payment);
  const details: Array<[string, string]> = [
    ["Received from", order.customer?.name || "Customer"],
    ["For", order.garmentDesign],
    ["Invoice reference", invoiceNumber(order, settings.invoicePrefix)],
    ["Payment method", payment.method || "Not recorded"],
  ];
  const note = "This receipt confirms the payment shown above. It does not confirm full settlement of the order." +
    (payment.receiptCurrency ? "" : " Currency reflects the current studio setting.");
  async function downloadReceipt() {
    if (downloading || !payment) return;
    setDownloadError("");
    setDownloading(true);
    try {
      const { makePaymentReceiptPdf } = await import("@/lib/payment-receipt-pdf");
      const bytes = await makePaymentReceiptPdf({
        studio,
        contact: [settings.address, settings.contactPhone, settings.contactEmail].filter((value): value is string => !!value),
        reference,
        paymentDate: formatDate(payment.date),
        amount,
        details,
        note,
      });
      const url = URL.createObjectURL(new Blob([Uint8Array.from(bytes)], { type: "application/pdf" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = reference.replace(/[^a-z0-9-]/gi, "-") + ".pdf";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch {
      setDownloadError("This receipt could not be downloaded directly. Use Print / save PDF to preserve all its details.");
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="grid gap-2 rounded-lg border border-[#E4DEDD] bg-white p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end print:hidden clean-surface">
        <label className="min-w-0 text-sm font-medium text-[#351322]">
          Select payment
          <select className="mt-1 block min-h-12 w-full min-w-0 rounded-lg border border-[#E4DEDD] bg-white px-3 text-sm" value={payment.id} onChange={e => { setDownloadError(""); onSelectPayment(e.target.value); }}>
            {payments.map(p => <option key={p.id} value={p.id}>{formatDate(p.date)} · {formatReceiptAmount(Number(p.amount), receiptCurrency(p, settings.currency))}{p.method ? ` · ${p.method}` : ""} · {receiptNumber(p)}</option>)}
          </select>
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <PremiumButton disabled={downloading} onClick={() => void downloadReceipt()}>{downloading ? "Preparing PDF…" : "Download PDF"}</PremiumButton>
          <button type="button" className="min-h-11 px-2 text-sm font-medium text-[#800020] underline" onClick={() => window.print()}>Print / save PDF</button>
        </div>
        {downloadError && <p role="alert" className="text-sm text-[#800020] sm:col-span-2">{downloadError}</p>}
        {!payment.receiptCurrency && <p className="text-xs text-stone-600 sm:col-span-2">This older receipt uses the current studio currency.</p>}
      </div>

      {/* Reuse the existing A4 invoice print scope, with only the selected receipt mounted. */}
      <article aria-label={`Payment receipt ${reference}`} className="invoice-sheet w-full overflow-hidden rounded-lg border border-[#E4DEDD] bg-white">
        <div className="h-1.5 bg-[#800020]"/>
        <div className="h-0.5 bg-[#C79A45]"/>
        <div className="p-4 sm:p-8">
          <header className="grid gap-4 border-b border-[#E4DEDD] pb-4 sm:grid-cols-2">
            <div className="min-w-0">
              <h2 className="break-words text-xl font-semibold text-[#351322] sm:text-2xl">{studio}</h2>
              <address className="mt-1 space-y-0.5 text-xs not-italic text-stone-600">
                {settings.address && <div className="whitespace-pre-line break-words">{settings.address}</div>}
                {settings.contactPhone && <div>Tel: {settings.contactPhone}</div>}
                {settings.contactEmail && <div className="break-all">{settings.contactEmail}</div>}
              </address>
            </div>
            <div className="min-w-0 sm:text-right">
              <h3 className="text-sm font-semibold text-[#800020]">Payment receipt</h3>
              <p className="mt-1 break-all text-sm font-semibold tabular-nums text-[#351322]">{reference}</p>
              <p className="mt-1 text-xs text-stone-600">Payment date: {formatDate(payment.date)}</p>
            </div>
          </header>

          <section className="mt-5 border-b border-[#E4DEDD] pb-4">
            <p className="text-sm font-medium text-[#580F2B]">Amount received</p>
            <p className="mt-1 break-words text-3xl font-semibold tabular-nums text-[#351322]">{amount}</p>
          </section>

          <dl className="mt-5 divide-y divide-[#E4DEDD] text-sm">
            {details.map(([label, value]) => (
              <div key={label} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] gap-3 py-3">
                <dt className="text-stone-600">{label}</dt>
                <dd className="break-words text-right font-medium text-[#351322]">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 border-t border-[#E4DEDD] pt-3 text-xs leading-relaxed text-stone-600">{note}</p>
        </div>
      </article>
    </div>
  );
}
