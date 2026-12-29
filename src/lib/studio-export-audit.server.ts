import { getPool } from "@/lib/db/pool";
import type { TenantContext } from "@/lib/db/session";
export type SensitiveExportKind="customers"|"orders";

// Re-check the effective owner against fresh DB state immediately before
// releasing a prepared export. No service-role data read or caller-controlled
// actor/shop identifier. A prepared-export event does not imply receipt.
export async function recordPreparedExport(ctx:TenantContext,kind:SensitiveExportKind,rows:number):Promise<boolean>{
  if(ctx.role!=="madam" || !Number.isSafeInteger(rows) || rows<0 || rows>2_147_483_647) return false;
  const result=await getPool().query(
    `insert into private.studio_export_audit(shop_id,actor_id,kind,row_count)
     select sh.id,p.id,$3,$4 from public.shops sh
     join public.profiles p on p.shop_id=sh.id and p.id=$2
     join public.studio_memberships m on m.shop_id=sh.id and m.user_id=p.id
     where sh.id=$1 and sh.suspended_at is null and p.is_active=true and p.role='madam'
     and m.status='active' and m.role='madam'`,[ctx.shopId,ctx.userId,kind,rows]);
  return result.rowCount===1;
}
