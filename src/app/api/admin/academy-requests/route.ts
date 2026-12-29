import {NextResponse} from "next/server";
import {getSystemAdminSession} from "@/lib/db/session";
import {getPool} from "@/lib/db/pool";
export async function GET(){
 const a=await getSystemAdminSession();if(!a?.isSuper)return NextResponse.json({error:"Forbidden"},{status:403});
 const {rows}=await getPool().query("select r.id::text,s.name,r.created_at as \"createdAt\",s.plan from private.academy_access_requests r join public.shops s on s.id::text=r.shop_id where r.status='pending' order by r.created_at");
 return NextResponse.json(rows);
}
export async function POST(req:Request){
 const a=await getSystemAdminSession();if(!a?.isSuper)return NextResponse.json({error:"Forbidden"},{status:403});
 const b=await req.json().catch(()=>null);if(!b||typeof b.id!=="string"||!["approve","decline"].includes(b.action))return NextResponse.json({error:"Invalid review"},{status:400});
 const c=await getPool().connect();try{await c.query("begin");
 const {rows}=await c.query("select shop_id from private.academy_access_requests where id::text=$1 and status='pending' for update",[b.id]);
 if(!rows.length){await c.query("rollback");return NextResponse.json({error:"Request already reviewed"},{status:409});}
 if(b.action==="approve"){const updated=await c.query("update public.shops set academy_enabled=true where id::text=$1 returning id",[rows[0].shop_id]);if(!updated.rows.length){await c.query("rollback");return NextResponse.json({error:"Studio not found"},{status:404});}}
 await c.query("update private.academy_access_requests set status=$2,reviewed_by=$3,reviewed_at=now() where id::text=$1",[b.id,b.action==="approve"?"approved":"declined",a.adminId]);await c.query("commit");return NextResponse.json({ok:true});
 }catch(e){await c.query("rollback").catch(()=>{});console.error("[academy-review]",e);return NextResponse.json({error:"Review failed"},{status:500});}finally{c.release();}
}
