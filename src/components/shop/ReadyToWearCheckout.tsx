"use client";

import { useRef, useState, type FormEvent, type RefObject } from "react";
import { X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

export type CheckoutVariant = { id: string; size: string; color: string; stock: number };
export type CheckoutProduct = {
  id: string; title: string; description: string; category: string; collection_name?: string;
  price: number; regular_price?: number; image_url: string | null; gallery_images?: string[];
  variants: CheckoutVariant[];
};
export type DeliveryDetails = { name: string; phone: string; email: string; address: string; city: string; notes: string };
export type CheckoutMethod = "manual" | "paystack";

const field = "mt-1 min-h-11 w-full min-w-0 rounded-md border border-[#BBA5AA] bg-white px-3 py-2 text-base focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#800020] sm:text-sm";
const label = "block min-w-0 text-sm font-medium text-[#35121D]";
const legend = "pb-2 text-base font-semibold text-[#35121D]";
const money = (value: number) => `GHS ${value.toFixed(2)}`;

export function ReadyToWearCheckout({
  product, atelier, checkoutEnabled, busy, error, variant, quantity, method, details, onVariant, onQuantity,
  onMethod, onField, onSubmit, onClose, onRefresh, returnFocus,
}: {
  product: CheckoutProduct; atelier: string; checkoutEnabled: boolean; busy: boolean; error: string;
  variant: string; quantity: number; method: CheckoutMethod; details: DeliveryDetails;
  onVariant: (value: string) => void; onQuantity: (value: number) => void;
  onMethod: (value: CheckoutMethod) => void; onField: (key: keyof DeliveryDetails, value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void; onClose: () => void; onRefresh: () => void;
  returnFocus: RefObject<HTMLElement | null>;
}) {
  const title = useRef<HTMLHeadingElement>(null);
  const [photo, setPhoto] = useState(0);
  const [large, setLarge] = useState(false);
  const photos = Array.from(new Set([product.image_url, ...(product.gallery_images ?? [])].filter((p): p is string => !!p)));
  const chosen = product.variants.find(v => v.id === variant && v.stock > 0);
  const maxQuantity = Math.min(20, chosen?.stock ?? 1);
  const input = (key: keyof DeliveryDetails) => ({
    id: `rtw-${key}`, name: key, className: field,
    value: details[key], onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onField(key, event.currentTarget.value),
  });
  return (
    <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
      <DialogContent showCloseButton={false} className="block gap-0 rounded-xl border-[#E4D5D9] bg-[#FFFCFA] p-0! sm:max-w-[760px]"
        onOpenAutoFocus={event => { event.preventDefault(); title.current?.focus(); }}
        onCloseAutoFocus={event => { if (returnFocus.current?.isConnected) { event.preventDefault(); returnFocus.current.focus(); } }}
        onEscapeKeyDown={event => { if (busy) event.preventDefault(); }}
        onInteractOutside={event => event.preventDefault()}>
        <div className="flex items-start justify-between gap-2 border-b border-[#E4D5D9] px-4 py-3 sm:px-6">
          <div className="min-w-0">
            <DialogTitle ref={title} tabIndex={-1} className="text-xl text-[#35121D] outline-none">Order ready to wear</DialogTitle>
            <DialogDescription className="text-sm text-[#654D56]">Choose your size, then add delivery details.</DialogDescription>
          </div>
          <button type="button" disabled={busy} onClick={onClose} aria-label="Close checkout" className="grid size-11 shrink-0 place-items-center rounded-md border border-[#CBB8BC] text-[#35121D] focus-visible:outline-2 focus-visible:outline-[#800020] disabled:opacity-50"><X aria-hidden="true" className="size-5" /></button>
        </div>
        <form onSubmit={onSubmit} aria-busy={busy} className="min-w-0">
          <div className="grid min-w-0 gap-5 px-4 py-4 sm:px-6 md:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] md:gap-7">
            <aside aria-label="Your item" className="min-w-0 border-b border-[#E4D5D9] pb-3 md:col-start-2 md:row-start-1 md:border-b-0 md:border-l md:pb-0 md:pl-5">
              <div className="flex items-start gap-3 md:block">
                {photos[0] && <img src={photos[0]} alt="" className="size-16 shrink-0 rounded-md object-cover md:mb-3 md:aspect-[4/3] md:h-auto md:w-full" />}
                <div className="min-w-0 break-words">
                  {atelier && <p className="text-xs font-medium text-[#6E535E]">{atelier}</p>}
                  <h3 className="text-base font-semibold text-[#35121D]">{product.title}</h3>
                  <p className="mt-1 text-sm font-semibold tabular-nums text-[#800020]">{money(Number(product.price))} <span className="font-normal text-[#654D56]">each</span></p>
                </div>
              </div>
              {(photos.length > 0 || product.description) && (
                <details className="mt-1">
                  <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-[#800020] underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-[#800020]">Photos &amp; item details</summary>
                  {photos.length > 0 && <>
                    <button type="button" className="w-full rounded-md border border-[#E4D5D9] bg-white" aria-label={large ? "Reduce image" : "Enlarge image"} aria-pressed={large} onClick={() => setLarge(v => !v)}>
                      <img src={photos[photo]} alt={product.title + " view " + (photo + 1)} className={`mx-auto w-full object-contain ${large ? "max-h-96" : "max-h-48"}`} />
                      <span className="block min-h-11 p-2 text-xs font-semibold text-[#800020]">{large ? "Reduce image" : "Enlarge image"}</span>
                    </button>
                    {photos.length > 1 && <div className="mt-2 flex flex-wrap gap-2">{photos.map((url, index) => (
                      <button type="button" key={url} aria-label={`View photograph ${index + 1}`} aria-pressed={photo === index} onClick={() => {setPhoto(index); setLarge(false);}} className="size-12 overflow-hidden rounded-md border-2 border-transparent aria-pressed:border-[#800020]">
                        <img src={url} alt="" loading="lazy" className="size-full object-cover" />
                      </button>
                    ))}</div>}
                  </>}
                  {product.description && <p className="mt-2 break-words text-sm leading-6 text-[#654D56]">{product.description}</p>}
                </details>
              )}
            </aside>
            <div className="min-w-0 space-y-4 md:col-start-1 md:row-start-1">
              {error && <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error} <button type="button" disabled={busy} onClick={onRefresh} className="min-h-11 font-semibold underline">Refresh collection</button></p>}
              <fieldset disabled={busy} className="min-w-0">
                <legend className={legend}>1. Size &amp; quantity</legend>
                <div className="grid grid-cols-[minmax(0,1fr)_76px] gap-2 sm:gap-3">
                  <label className={label}>Size and colour<select required value={variant} onChange={e => onVariant(e.target.value)} className={field}>
                    <option value="">Select an option</option>
                    {product.variants.filter(v => v.stock > 0).map(v => <option key={v.id} value={v.id}>{v.size} · {v.color} ({v.stock} left)</option>)}
                  </select></label>
                  <label className={label}>Quantity<input required type="number" min={1} max={maxQuantity} value={Number.isNaN(quantity) ? "" : quantity} disabled={!chosen} onChange={e => onQuantity(e.currentTarget.valueAsNumber)} className={field} /></label>
                </div>
              </fieldset>
              <fieldset disabled={busy} className="min-w-0">
                <legend className={legend}>2. Delivery details</legend>
                <div className="grid gap-2 sm:grid-cols-2 sm:gap-3">
                  <label className={label} htmlFor="rtw-name">Full name<input {...input("name")} autoComplete="name" minLength={2} maxLength={150} required /></label>
                  <label className={label} htmlFor="rtw-phone">Phone / WhatsApp<input {...input("phone")} autoComplete="tel" type="tel" minLength={7} maxLength={30} required /></label>
                  <label className={`${label} sm:col-span-2`} htmlFor="rtw-email">Email {method === "manual" && <span className="font-normal text-[#654D56]">(optional)</span>}<input {...input("email")} autoComplete="email" type="email" maxLength={200} required={method === "paystack"} /></label>
                  <label className={`${label} sm:col-span-2`} htmlFor="rtw-address">Delivery address<input {...input("address")} autoComplete="street-address" minLength={8} maxLength={500} required /></label>
                  <label className={`${label} sm:col-span-2`} htmlFor="rtw-city">City / town<input {...input("city")} autoComplete="address-level2" maxLength={120} required /></label>
                  <details className="sm:col-span-2">
                    <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-[#800020] underline underline-offset-4">Delivery notes (optional){details.notes && <span className="ml-2 text-xs font-normal text-[#654D56]">• Added</span>}</summary>
                    <textarea {...input("notes")} aria-label="Delivery notes" maxLength={1000} rows={2} />
                  </details>
                </div>
              </fieldset>
              <fieldset disabled={busy} className="min-w-0">
                <legend className={legend}>3. Payment method</legend>
                <div className="space-y-2">
                  <label className="flex min-h-11 items-center gap-2 rounded-md border border-[#BBA5AA] px-3 py-2 text-sm has-[:checked]:border-[#800020] has-[:checked]:bg-[#FCF0F2]">
                    <input type="radio" name="payment-method" value="manual" checked={method === "manual"} onChange={() => onMethod("manual")} className="accent-[#800020]" /> Mobile Money or bank transfer
                  </label>
                  {checkoutEnabled && <label className="flex min-h-11 items-center gap-2 rounded-md border border-[#BBA5AA] px-3 py-2 text-sm has-[:checked]:border-[#800020] has-[:checked]:bg-[#FCF0F2]">
                    <input type="radio" name="payment-method" value="paystack" checked={method === "paystack"} onChange={() => onMethod("paystack")} className="accent-[#800020]" /> Pay securely with Paystack
                  </label>}
                </div>
                <p className="mt-2 text-xs leading-5 text-[#654D56]">{method === "manual" ? "Get verified payment details from the atelier after placing your order. The atelier will confirm receipt." : "You’ll continue to Paystack to pay. Enter an email address above."}</p>
              </fieldset>
              <aside className="rounded-md border border-[#EADDE0] p-3 text-xs leading-5 text-[#654D56]">
                Confirm delivery timing, any delivery charge, and the return policy with the atelier before ordering.
                {" "}<a href="/terms#ready-to-wear" target="_blank" rel="noopener noreferrer" className="font-semibold underline">Order terms</a>
                {" · "}<a href="/privacy#ready-to-wear" target="_blank" rel="noopener noreferrer" className="font-semibold underline">Order privacy</a>
              </aside>
            </div>
          </div>
          <div className="sticky bottom-0 z-10 flex flex-col gap-2 border-t border-[#DCC9CE] bg-[#FFFCFA] px-4 pt-2 pb-[max(.65rem,env(safe-area-inset-bottom))] sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-3">
            <div className="flex flex-wrap items-baseline gap-x-2 text-sm text-[#35121D]">
              <span>Garment subtotal</span>
              <output aria-live="polite" className="text-lg font-semibold tabular-nums">{money(Number(product.price) * (quantity || 1))}</output>
            </div>
            <button type="submit" disabled={busy || !chosen || !Number.isInteger(quantity) || quantity < 1 || quantity > maxQuantity} className="min-h-11 rounded-md bg-[#800020] px-4 py-2 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#800020] disabled:opacity-55">
              {busy ? "Submitting…" : method === "manual" ? "Place order" : "Continue to Paystack"}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
