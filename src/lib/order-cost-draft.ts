// Local costing only. Never serialize the order form, query cache, or submission.
export const ORDER_COST_DRAFT_PREFIX = "sewsiness:order-cost-draft:v1:";
const MAX_AGE = 24 * 60 * 60 * 1000;
type CostDraftStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;
type DraftScope = { userId: string; studioId: string };
export type OrderCostDraft = {
  fabric: string;
  labour: string;
  other: string;
  markup: string | null;
  manualPrice: string | null;
};
const decimal = /^(?:\d{1,12}(?:\.\d{0,4})?|\.\d{1,4})$/;
const isInput = (value: unknown): value is string => typeof value === "string" && (value === "" || decimal.test(value));
const isOptionalInput = (value: unknown): value is string | null => value === null || isInput(value);
const isCurrency = (value: string) => /^[A-Z]{3}$/.test(value);
const key = ({userId, studioId}: DraftScope) => ORDER_COST_DRAFT_PREFIX + encodeURIComponent(userId) + ":" + encodeURIComponent(studioId);

function allowedValues(value: Partial<OrderCostDraft>): OrderCostDraft | null {
  const { fabric, labour, other, markup, manualPrice } = value;
  if (!isInput(fabric) || !isInput(labour) || !isInput(other) || !isOptionalInput(markup) || !isOptionalInput(manualPrice)) return null;
  return { fabric, labour, other, markup, manualPrice };
}

export function getOrderCostDraft(storage: CostDraftStorage, scope: DraftScope, currency: string, now = Date.now()) {
  const draftKey = key(scope);
  try {
    const raw = storage.getItem(draftKey);
    if (!raw) return { status: "empty" } as const;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || !Number.isFinite(parsed.savedAt) || parsed.savedAt > now
      || now - parsed.savedAt >= MAX_AGE || !allowedValues(parsed)) {
      storage.removeItem(draftKey);
      return { status: "empty" } as const;
    }
    if (parsed.currency !== currency) return { status: "currency-changed" } as const;
    return { status: "available", values: allowedValues(parsed)! } as const;
  } catch {
    try { storage.removeItem(draftKey); } catch { /* Storage may be blocked. */ }
    return { status: "unavailable" } as const;
  }
}

export function saveOrderCostDraft(storage: CostDraftStorage, scope: DraftScope, currency: string, values: OrderCostDraft, now = Date.now()) {
  const allowed = allowedValues(values);
  if (!allowed || !isCurrency(currency)) return "invalid";
  if (!Object.values(allowed).some(value => value !== null && value !== "")) return "empty";
  try {
    storage.setItem(key(scope), JSON.stringify({ currency, savedAt: now, ...allowed }));
    return "saved";
  } catch {
    return "unavailable";
  }
}
export function removeOrderCostDraft(storage: CostDraftStorage, scope: DraftScope) {
  try { storage.removeItem(key(scope)); return true; } catch { return false; }
}

export function clearTabOrderCostDrafts(storage: Pick<Storage, "length" | "key" | "removeItem">) {
  try {
    for (let index = storage.length - 1; index >= 0; index--) {
      const name = storage.key(index);
      if (name?.startsWith(ORDER_COST_DRAFT_PREFIX)) storage.removeItem(name);
    }
  } catch { /* Signing out must still work if browser storage is blocked. */ }
}
