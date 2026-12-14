import { NextResponse } from "next/server";
import { MENU_DEFINITIONS, ACADEMY_MENU_KEYS } from "@/lib/menu-config";
import { getTenant } from "@/lib/db/session";
import { getPool } from "@/lib/db/pool";

// Which tools are switched on by the platform administrator. A studio's plan does
// not hide tools: tools outside the plan stay open to view and only pause new entries.
export async function GET() {
  const tenant = await getTenant();
  if (!tenant) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { rows } = await getPool().query(
      "select menu_key, enabled from public.system_menu_settings"
    );
    const enabled = new Map<string, boolean>(rows.map((row) => [row.menu_key, row.enabled]));
    const academy = await getPool().query("select coalesce(academy_enabled, exists(select 1 from public.profiles p where p.shop_id=shops.id and p.role in ('trainee','trainer') and p.is_active=true)) as enabled from public.shops where id=$1",[tenant.shopId]);
    return NextResponse.json(
      Object.fromEntries(MENU_DEFINITIONS.map(({ key }) => [key, (enabled.get(key) ?? true) && (!ACADEMY_MENU_KEYS.includes(key) || academy.rows[0]?.enabled === true)]))
    );
  } catch (error) {
    console.error("[menu-settings] failed to load menu settings", error);
    return NextResponse.json({ error: "Could not load menu settings." }, { status: 500 });
  }
}
