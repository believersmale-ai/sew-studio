import { getPool } from "@/lib/db/pool";
import type { TenantContext } from "@/lib/db/session";
import { effectiveAccess } from "@/lib/role-access.server";

export type StudioLearningSource = "curriculum" | "webinars";

export async function studioCourseCatalogueAvailable(role: TenantContext["role"], source: StudioLearningSource): Promise<boolean> {
  const flag = await getPool().query("select enabled from public.system_menu_settings where menu_key=$1", [source]);
  return flag.rows[0]?.enabled !== false && (await effectiveAccess(role, source)).view;
}
