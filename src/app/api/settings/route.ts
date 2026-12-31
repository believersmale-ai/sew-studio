import { studioReferences } from "@/lib/reference-ids.server";
import { parseGarmentLabour, parseQuoteComplexities, validateQuotePricing } from "@/lib/quote-pricing";
import { studioDataAccess } from "@/lib/studio-data-access";
import { getTenant } from "@/lib/db/session";
import type { Database } from "@/lib/db/database.types";
import { serializeSettings } from "@/lib/db/serializers";

export async function GET() {
  try {
    const ctx = await getTenant();
    if (!ctx) return Response.json({ error: "Unauthorized" }, { status: 401 });

    const policy=await studioDataAccess(ctx);
    if(!policy) return Response.json({error:"Unauthorized"},{status:401});
    const full=policy.access("settings").view || (ctx.role==="trainer" && policy.orderMoney);
    const {data:settings,error}=await ctx.db.from("settings")
      .select(full?"*":"studio_name,currency,owner_gender,invoice_prefix,typical_active_orders_per_staff")
      .eq("shop_id",ctx.shopId).maybeSingle();
    if(error) throw error;
    if(!settings) return Response.json(null);
    const referenceId = ctx.role === "madam" && policy.access("settings").view
      ? (await studioReferences([ctx.shopId])).get(ctx.shopId) ?? null : null;
    return Response.json(full?{...serializeSettings(settings),referenceId}:{studioName:settings.studio_name,currency:settings.currency,ownerGender:settings.owner_gender,invoicePrefix:settings.invoice_prefix,typicalActiveOrdersPerStaff:settings.typical_active_orders_per_staff},{headers:{"Cache-Control":"private, no-store"}});
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    return Response.json({ error: msg }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const ctx = await getTenant();
    if (!ctx) return Response.json({ error: "Unauthorized" }, { status: 401 });

    const policy=await studioDataAccess(ctx);
    if(!policy?.access("settings").edit) return Response.json({error:"Settings editing is not enabled."},{status:403});
    const body: Record<string, any> = await req.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return Response.json({ error: "Invalid settings payload." }, { status: 400 });
    }
    if (("quoteGarmentLabour" in body || "quoteComplexityLevels" in body || "quoteItemPresets" in body || "quoteExtraPresets" in body) && ctx.role !== "madam") {
      return Response.json({ error: "Only the studio owner can change quote pricing defaults." }, { status: 403 });
    }

    let { data: settings, error: settingsReadError } = await ctx.db
      .from("settings")
      .select("id")
      .eq("shop_id", ctx.shopId)
      .maybeSingle();
    if (settingsReadError) throw settingsReadError;
    if (!settings) {
      const { data: created, error } = await ctx.db
        .from("settings")
        .insert({ shop_id: ctx.shopId, owner_gender: "Female", studio_name: "Madam Studio" })
        .select("id")
        .single();
      if (error) throw error;
      settings = created;
    }

    if ("studioName" in body && (typeof body.studioName !== "string" || !body.studioName.trim() || body.studioName.length > 200)) return Response.json({ error: "Enter a valid studio name (up to 200 characters)." }, { status: 400 });
    if ("ownerGender" in body && !["Male", "Female"].includes(body.ownerGender)) return Response.json({ error: "Select a valid owner gender." }, { status: 400 });
    if ("contactEmail" in body && (typeof body.contactEmail !== "string" || (body.contactEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.contactEmail.trim())))) return Response.json({ error: "Enter a valid contact email." }, { status: 400 });
    if ("fullBalanceBeforePickup" in body && typeof body.fullBalanceBeforePickup !== "boolean") return Response.json({ error: "Invalid balance policy." }, { status: 400 });
    if (("overheadAllocationMethod" in body || "overheadRevenueBasis" in body) && ctx.role !== "madam") return Response.json({error:"Owner access required"},{status:403});
    if ("overheadAllocationMethod" in body && !["material","revenue"].includes(body.overheadAllocationMethod)) return Response.json({error:"Invalid allocation method"},{status:400});
    const numericLimits: Record<string, [number, number]> = { overheadAmount:[0,100000000], overheadRecoveryBasis:[0,100000000], overheadRevenueBasis:[0,100000000], selfPayout:[0,100000000], defaultMarkupPercent:[0,1000], outstandingBalanceAlertThreshold:[0,100000000], typicalActiveOrdersPerStaff:[1,10000], depositPercent:[0,100], rushFeePercent:[0,100], quoteValidDays:[0,3650], fittingsIncluded:[0,1000], alterationsWindowDays:[0,3650] };
    for (const [key, [min,max]] of Object.entries(numericLimits)) {
      if (key in body && (typeof body[key] !== "number" || !Number.isFinite(body[key]) || body[key] < min || body[key] > max)) return Response.json({ error: `Invalid ${key}: expected a number between ${min} and ${max}.` }, { status: 400 });
    }
    if ("overheadItems" in body && (!Array.isArray(body.overheadItems) || body.overheadItems.some((item: any) => typeof item?.name !== "string" || !item.name.trim() || typeof item.amount !== "number" || !Number.isFinite(item.amount) || item.amount < 0))) return Response.json({ error: "Invalid overhead items." }, { status: 400 });
    const data: Database["public"]["Tables"]["settings"]["Update"] = {};
    const fieldMap: Record<string, string> = {
      overheadAllocationMethod: "overhead_allocation_method",
      ownerGender: "owner_gender",
      studioName: "studio_name",
      currency: "currency",
    };
    for (const [key, column] of Object.entries(fieldMap)) {
      if (key in body && body[key] != null) data[column] = String(body[key]);
    }
    if ("currency" in body) {
      const code = String(body.currency ?? "").trim().toUpperCase();
      if (!/^[A-Z]{3}$/.test(code)) {
        return Response.json({ error: "Currency must be a 3-letter ISO 4217 code." }, { status: 400 });
      }
      data.currency = code;
      body.currency = code;
    }
    const numericFieldMap: Record<string, string> = {
      overheadAmount: "overhead_amount",
      overheadRecoveryBasis: "overhead_recovery_basis",
      overheadRevenueBasis: "overhead_revenue_basis",
      selfPayout: "self_payout",
    };
    for (const [key, column] of Object.entries(numericFieldMap)) {
      if (key in body) data[column] = Number(body[key]) || 0;
    }

    if ("quoteGarmentLabour" in body || "quoteComplexityLevels" in body) {
      // A partial update must not silently fail because the other array was omitted.
      const { data: currentPricing, error: pricingReadError } = await ctx.db.from("settings")
        .select("quote_garment_labour, quote_complexity_levels").eq("id", settings.id).single();
      if (pricingReadError) throw pricingReadError;
      const garmentRaw = "quoteGarmentLabour" in body ? body.quoteGarmentLabour : parseGarmentLabour(currentPricing.quote_garment_labour);
      const levelRaw = "quoteComplexityLevels" in body ? body.quoteComplexityLevels : parseQuoteComplexities(currentPricing.quote_complexity_levels);
      if (!Array.isArray(garmentRaw) || !Array.isArray(levelRaw) ||
          garmentRaw.some((x: any) => typeof x?.name !== "string" || !x.name.trim() || x.name.trim().length > 80 || typeof x.baseLabour !== "number" || !Number.isFinite(x.baseLabour) || x.baseLabour < 0 || x.baseLabour > 10000000) ||
          levelRaw.some((x: any) => typeof x?.name !== "string" || !x.name.trim() || x.name.trim().length > 80 || typeof x.multiplier !== "number" || !Number.isFinite(x.multiplier) || x.multiplier <= 0 || x.multiplier > 100)) {
        return Response.json({ error: "Invalid garment price or complexity multiplier." }, { status: 400 });
      }
      const garments = parseGarmentLabour(garmentRaw);
      const levels = parseQuoteComplexities(levelRaw);
      const invalid = validateQuotePricing(garments, levels);
      if (invalid) return Response.json({ error: invalid }, { status: 400 });
      if ("quoteGarmentLabour" in body) data.quote_garment_labour = garments;
      if ("quoteComplexityLevels" in body) data.quote_complexity_levels = levels;
    }

    // Shared quote suggestions: validated, owner-managed and tenant-scoped.
    if ("quoteItemPresets" in body) {
      const entries = body.quoteItemPresets;
      if (!Array.isArray(entries) || entries.length > 100 ||
          entries.some((x: {name?: unknown;unitCost?: unknown}) =>
            typeof x?.name !== "string" || !x.name.trim() || x.name.length > 80 ||
            typeof x.unitCost !== "number" || !Number.isFinite(x.unitCost) || x.unitCost < 0 || x.unitCost > 10000000) ||
          new Set(entries.map((x: {name: string}) => x.name.trim().toLowerCase())).size !== entries.length)
        return Response.json({ error: "Invalid saved production item suggestions." }, { status: 400 });
      data.quote_item_presets = entries.map((x: {name:string;unitCost:number}) => ({name:x.name.trim(),unitCost:x.unitCost}));
    }
    if ("quoteExtraPresets" in body) {
      const entries = body.quoteExtraPresets;
      if (!Array.isArray(entries) || entries.length > 100 ||
          entries.some((x: {name?: unknown;price?: unknown;cost?: unknown}) =>
            typeof x?.name !== "string" || !x.name.trim() || x.name.length > 80 ||
            typeof x.price !== "number" || !Number.isFinite(x.price) || x.price < 0 || x.price > 10000000 ||
            typeof x.cost !== "number" || !Number.isFinite(x.cost) || x.cost < 0 || x.cost > 10000000) ||
          new Set(entries.map((x: {name: string}) => x.name.trim().toLowerCase())).size !== entries.length)
        return Response.json({ error: "Invalid saved optional extra suggestions." }, { status: 400 });
      data.quote_extra_presets = entries.map((x: {name:string;price:number;cost:number}) => ({name:x.name.trim(),price:x.price,cost:x.cost}));
    }

    // Business policies — clamped to sane ranges so a stray keystroke
    // can't quietly save a nonsensical term (e.g. a 400% deposit).
    const percentFieldMap: Record<string, string> = {
      depositPercent: "deposit_percent",
      rushFeePercent: "rush_fee_percent",
    };
    for (const [key, column] of Object.entries(percentFieldMap)) {
      if (key in body) data[column] = Math.min(100, Math.max(0, Number(body[key]) || 0));
    }
    if ("defaultMarkupPercent" in body) {
      data.default_markup_percent = Math.min(1000, Math.max(0, Number(body.defaultMarkupPercent) || 0));
    }
    const dayFieldMap: Record<string, string> = {
      quoteValidDays: "quote_valid_days",
      alterationsWindowDays: "alterations_window_days",
    };
    for (const [key, column] of Object.entries(dayFieldMap)) {
      if (key in body) data[column] = Math.max(0, Math.round(Number(body[key]) || 0));
    }
    if ("fittingsIncluded" in body) {
      data.fittings_included = Math.max(0, Math.round(Number(body.fittingsIncluded) || 0));
    }
    if ("fullBalanceBeforePickup" in body) {
      data.full_balance_before_pickup = Boolean(body.fullBalanceBeforePickup);
    }
    const policyTextFieldMap: Record<string, string> = {
      depositPolicyText: "deposit_policy_text",
      alterationsPolicyText: "alterations_policy_text",
      cancellationPolicyText: "cancellation_policy_text",
    };
    for (const [key, column] of Object.entries(policyTextFieldMap)) {
      if (key in body) data[column] = typeof body[key] === "string" ? body[key].slice(0, 2000) : "";
    }

    // Overhead breakdown — a list of {id, name, amount} line items. While
    // non-empty, its total stands in for the flat "overhead per order"
    // amount everywhere True Cost is computed.
    if ("overheadItems" in body) {
      const items = Array.isArray(body.overheadItems) ? body.overheadItems : [];
      data.overhead_items = items
        .map((it: any) => ({
          id: String(it?.id ?? ""),
          name: typeof it?.name === "string" ? it.name.trim().slice(0, 80) : "",
          amount: Math.max(0, Number(it?.amount) || 0),
        }))
        .filter((it: { name: string }) => it.name.length > 0);
    }

    // Capacity & alerts
    if ("outstandingBalanceAlertThreshold" in body) {
      data.outstanding_balance_alert_threshold = Math.max(
        0,
        Number(body.outstandingBalanceAlertThreshold) || 0
      );
    }
    if ("typicalActiveOrdersPerStaff" in body) {
      data.typical_active_orders_per_staff = Math.max(
        1,
        Math.round(Number(body.typicalActiveOrdersPerStaff) || 1)
      );
    }

    // Studio contact & registration details
    const contactFieldMap: Record<string, string> = {
      contactPhone: "contact_phone",
      contactEmail: "contact_email",
      address: "address",
      taxId: "tax_id",
      invoicePrefix: "invoice_prefix",
    };
    for (const [key, column] of Object.entries(contactFieldMap)) {
      if (key in body) data[column] = typeof body[key] === "string" ? body[key].trim().slice(0, 300) : "";
    }

    const { data: updated, error } = await ctx.db
      .from("settings")
      .update(data)
      .eq("id", settings.id)
      .eq("shop_id", ctx.shopId)
      .select("*")
      .single();
    if (error) throw error;

    // Currency also lives on `shops` (read into the auth session / JWT-free
    // client state via shop:shops(...) in /api/auth/me and /login) so the
    // rest of the app can format money without an extra settings fetch.
    // Keep the two in sync whenever the owner changes it here — otherwise
    // the session would keep reporting the shop's old currency forever.
    if ("currency" in body && body.currency != null) {
      const { error: shopCurrencyError } = await ctx.db
        .from("shops")
        .update({ currency: String(body.currency) })
        .eq("id", ctx.shopId);
      if (shopCurrencyError) {
        return Response.json({ error: "Settings were saved, but shop currency synchronization failed. Please retry.", details: shopCurrencyError.message }, { status: 500 });
      }
    }

    const referenceId = ctx.role === "madam" && policy.access("settings").view
      ? (await studioReferences([ctx.shopId])).get(ctx.shopId) ?? null : null;
    return Response.json({...serializeSettings(updated), referenceId}, {headers:{"Cache-Control":"private, no-store"}});
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    return Response.json({ error: msg }, { status: 500 });
  }
}
