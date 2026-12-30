import { getPool } from "@/lib/db/pool";

// References are deliberately served only to already-authorized callers.
// The default is off. A malformed or absent preview studio fails closed,
// and broader visibility requires an independent, explicit all-studios flag.
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
export function referenceIdsVisible(shopId: string): boolean {
  if (process.env.SEW_REFERENCE_IDS_ENABLED !== "1" || !UUID.test(shopId)) return false;
  if (process.env.SEW_REFERENCE_IDS_ALL_STUDIOS === "1") return true;
  return process.env.SEW_REFERENCE_IDS_PREVIEW_STUDIO_ID === shopId;
}

export function readableReference(prefix: "ST" | "US", n: string): string {
  // pg int8 is returned as text; never coerce to a JS Number or truncate.
  if (!/^[1-9][0-9]*$/.test(n)) throw new Error("Invalid reference number");
  return "SEW-" + prefix + "-" + n.padStart(4, "0");
}

/** Server-only; shop IDs must come from the authorized tenant/admin query. */
export async function studioReferences(shopIds: string[]): Promise<Map<string, string>> {
  const ids = [...new Set(shopIds.filter(referenceIdsVisible))];
  if (!ids.length) return new Map();
  try {
    const { rows } = await getPool().query<{ shop_id: string; reference_no: string }>(
      "select shop_id::text, reference_no::text from private.studio_reference_ids where shop_id=any($1::uuid[])",
      [ids],
    );
    return new Map(rows.map(r => [r.shop_id, readableReference("ST", r.reference_no)]));
  } catch {
    console.warn("[reference-ids] Studio references temporarily unavailable.");
    return new Map();
  }
}

/**
 * Server-only; callers first authorize the studio and profile IDs using their
 * existing route-specific rules. Resolve through auth_user_id, never a name,
 * mutable email, role, or whichever studio a multi-studio user opened last.
 * A second tenant constraint prevents an unrelated profile ID from escaping.
 * Removed profiles are visible only where the system admin already sees them.
 */
export async function profileReferences(
  shopId: string,
  profileIds: string[],
  includeInactive = false,
): Promise<Map<string, string>> {
  if (!referenceIdsVisible(shopId)) return new Map();
  const ids = [...new Set(profileIds.filter(id => UUID.test(id)))];
  if (!ids.length) return new Map();
  try {
    const { rows } = await getPool().query<{ profile_id: string; reference_no: string }>(
      `select p.id::text as profile_id,r.reference_no::text
         from public.profiles p
         join private.user_reference_ids r on r.user_id=p.auth_user_id
        where p.shop_id=$1::uuid and p.id=any($2::uuid[])
          and ($3::boolean or p.is_active=true)`,
      [shopId, ids, includeInactive],
    );
    return new Map(rows.map(r => [r.profile_id, readableReference("US", r.reference_no)]));
  } catch {
    console.warn("[reference-ids] User references temporarily unavailable.");
    return new Map();
  }
}
