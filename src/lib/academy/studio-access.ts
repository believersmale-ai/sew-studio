import { getPool } from "@/lib/db/pool";
import type { TenantContext } from "@/lib/db/session";
import { getPlanEntitlements } from "@/lib/plans";
import { effectiveAccess } from "@/lib/role-access.server";

/** Explicitly enforce training eligibility on APIs that don't share the curriculum proxy path.
 * Read access for an already enabled Academy workspace is retained after plan expiry,
 * matching the existing plan's read-only behaviour. */
export async function studioAcademyAccess(ctx: TenantContext, write = false): Promise<boolean> {
  const { rows } = await getPool().query(`
    select s.plan,s.trial_ends_at,s.subscription_ends_at,s.academy_paid_until,
      coalesce(s.academy_enabled, exists(select 1 from public.profiles p
        where p.shop_id=s.id and p.role in ('trainee','trainer') and p.is_active=true)) as enabled,
      coalesce((select enabled from public.system_menu_settings where menu_key='curriculum'),true) as platform_enabled
    from public.shops s where s.id=$1`, [ctx.shopId]);
  const shop = rows[0];
  if (!shop?.enabled || !shop.platform_enabled) return false;
  const role = await effectiveAccess(ctx.role, "curriculum");
  if (!role.view) return false;
  if (write && !role.edit) return false;
  return !write || getPlanEntitlements(shop.plan, shop.trial_ends_at, new Date(), shop.academy_paid_until, shop.subscription_ends_at).canWrite("curriculum");
}
