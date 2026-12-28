import "server-only";
import {getPool} from "@/lib/db/pool";
import type {TenantContext} from "@/lib/db/session";
import {studioDataAccess} from "@/lib/studio-data-access";
import {getPlanEntitlements} from "@/lib/plans";
export const QUALITY_UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export type QualityIdentity=Pick<TenantContext,"shopId"|"userId"|"role">;
export async function qualityPolicy(ctx:QualityIdentity){
 const policy=await studioDataAccess(ctx);
 const [shop]=(await getPool().query("select plan,trial_ends_at from public.shops where id=$1 and suspended_at is null",[ctx.shopId])).rows;
 if(!shop||!policy||!policy.access("orders").view)return null;
 const canWrite=policy.access("board").view&&policy.access("board").edit&&getPlanEntitlements(shop.plan,shop.trial_ends_at).canWrite("board");
 return {allOrders:policy.allOrders,canWrite,owner:ctx.role==="madam"};
}
