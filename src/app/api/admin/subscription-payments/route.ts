import { NextResponse } from "next/server";
import { getSystemAdminSession } from "@/lib/db/session";
import { getPool } from "@/lib/db/pool";
export async function GET(request: Request) {
 const admin=await getSystemAdminSession();
 if(!admin?.isSuper)return NextResponse.json({error:"Forbidden"},{status:403});
 const shopId=new URL(request.url).searchParams.get("shopId");
 if(!shopId)return NextResponse.json({error:"Studio required"},{status:400});
 const {rows}=await getPool().query("select id::text, plan, amount_minor::text as \"amountMinor\", currency, reference, paid_at as \"paidAt\", period_start::text as \"periodStart\", period_end::text as \"periodEnd\" from private.subscription_payments where shop_id=$1 order by paid_at desc,id desc limit 100",[shopId]);
 return NextResponse.json(rows);
}
export async function POST(request: Request) {
 const admin=await getSystemAdminSession();
 if(!admin?.isSuper)return NextResponse.json({error:"Forbidden"},{status:403});
 const b=await request.json().catch(()=>null);
 const date=(v:unknown):v is string=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
 if(!b||typeof b.shopId!=="string"||!["starter","pro","enterprise","academy"].includes(b.plan)||!Number.isSafeInteger(b.amountMinor)||b.amountMinor<=0||b.amountMinor>100000000000||typeof b.reference!=="string"||!b.reference.trim()||b.reference.length>150||!date(b.paidAt)||b.paidAt>new Date().toISOString().slice(0,10)||!date(b.periodStart)||!date(b.periodEnd)||b.periodEnd<=b.periodStart)return NextResponse.json({error:"Enter valid payment details and coverage dates."},{status:400});
 try {
 const {rows}=await getPool().query("insert into private.subscription_payments(shop_id,plan,amount_minor,currency,reference,paid_at,period_start,period_end,recorded_by) select id::text,$2,$3,'GHS',$4,$5::date,$6::date,$7::date,$8 from public.shops where id::text=$1 returning id::text",[b.shopId,b.plan,b.amountMinor,b.reference.trim(),b.paidAt,b.periodStart,b.periodEnd,admin.adminId]);
 if(!rows.length)return NextResponse.json({error:"Studio not found"},{status:404});
 return NextResponse.json(rows[0],{status:201});
 }catch(error){if((error as {code?:string}).code==="23505")return NextResponse.json({error:"Payment reference already recorded."},{status:409});console.error("[subscription-payments]",error);return NextResponse.json({error:"Could not record payment."},{status:500});}
}
