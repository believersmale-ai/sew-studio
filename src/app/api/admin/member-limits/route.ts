import {getSystemAdminSession} from "@/lib/db/session";
import {getPool} from "@/lib/db/pool";
import {PLANS} from "@/lib/plans";
export async function GET(){
 const a=await getSystemAdminSession();if(!a?.isSuper)return Response.json({error:"Forbidden"},{status:403});
 const {rows}=await getPool().query("select plan,max_members from private.plan_member_limits");
 return Response.json(Object.values(PLANS).map(p=>({plan:p.key,maxMembers:rows.find(r=>r.plan===p.key)?rows.find(r=>r.plan===p.key).max_members:p.maxMembers})));
}
export async function POST(req:Request){
 const a=await getSystemAdminSession();if(!a?.isSuper)return Response.json({error:"Forbidden"},{status:403});
 const b=await req.json().catch(()=>null);
 if(!b||!(b.maxMembers===null||Number.isInteger(b.maxMembers)&&b.maxMembers>=1&&b.maxMembers<=100000))return Response.json({error:"Invalid capacity"},{status:400});
 if(typeof b.shopId==="string"){const r=await getPool().query("update public.shops set member_limit_override=$2 where id::text=$1 returning id",[b.shopId,b.maxMembers]);return r.rows.length?Response.json({ok:true}):Response.json({error:"Studio not found"},{status:404});}
 if(!["trial","pro","enterprise"].includes(b.plan))return Response.json({error:"Invalid plan"},{status:400});
 await getPool().query("insert into private.plan_member_limits(plan,max_members,updated_by) values($1,$2,$3) on conflict(plan) do update set max_members=excluded.max_members,updated_by=excluded.updated_by,updated_at=now()",[b.plan,b.maxMembers,a.adminId]);return Response.json({ok:true});
}
