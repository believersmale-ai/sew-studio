import {getPool} from "@/lib/db/pool";
import {PLANS,normalizePlan} from "@/lib/plans";
import type {PoolClient} from "pg";
export async function effectiveMemberLimit(shopId:string,client?:PoolClient):Promise<number|null>{
 const {rows}=await (client??getPool()).query("select s.plan,s.member_limit_override,l.plan as configured_plan,l.max_members from public.shops s left join private.plan_member_limits l on l.plan=s.plan where s.id=$1",[shopId]);
 const r=rows[0];if(!r)throw new Error("Studio not found");
 return r.member_limit_override??(r.configured_plan?r.max_members:PLANS[normalizePlan(r.plan)].maxMembers);
}
