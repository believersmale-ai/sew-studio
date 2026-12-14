import {NextResponse} from "next/server";
import {getSystemAdminSession} from "@/lib/db/session";
import {getPool} from "@/lib/db/pool";
export async function POST(req:Request){
 const admin=await getSystemAdminSession();
 if(!admin?.isSuper)return NextResponse.json({error:"Forbidden"},{status:403});
 const b=await req.json().catch(()=>null);
 const reason=typeof b?.reason==="string"?b.reason.trim():"";
 if(!b||b.confirm!==true||!Number.isInteger(b.days)||b.days<1||b.days>365||!reason||reason.length>500||!Number.isInteger(b.expectedCount))return NextResponse.json({error:"Confirm the trial count, days and reason."},{status:400});
 const c=await getPool().connect();
 try{
 await c.query("begin");
 const {rows}=await c.query("select id,trial_ends_at from public.shops where plan='trial' order by id for update");
 if(rows.length!==b.expectedCount||!rows.length){await c.query("rollback");return NextResponse.json({error:"Trial count changed. Refresh and confirm again."},{status:409});}
 for(const row of rows){
 const result=await c.query("update public.shops set trial_ends_at=greatest(coalesce(trial_ends_at,now()),now())+($2::integer*interval '1 day') where id=$1 returning trial_ends_at",[row.id,b.days]);
 await c.query("insert into private.trial_extension_history(shop_id,admin_id,admin_email,previous_expiry,new_expiry,days,reason) values($1,$2,$3,$4,$5,$6,$7)",[row.id,admin.adminId,admin.email,row.trial_ends_at,result.rows[0].trial_ends_at,b.days,reason]);
 }
 await c.query("commit");return NextResponse.json({count:rows.length});
 }catch(e){await c.query("rollback").catch(()=>{});console.error("[bulk-trials]",e);return NextResponse.json({error:"Bulk extension failed."},{status:500});}finally{c.release();}
}
