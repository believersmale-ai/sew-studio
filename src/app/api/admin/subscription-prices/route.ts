import {NextResponse} from "next/server";
import {getSystemAdminSession} from "@/lib/db/session";
import {getPool} from "@/lib/db/pool";
export async function GET(){
 const admin=await getSystemAdminSession();
 if(!admin?.isSuper)return NextResponse.json({error:"Forbidden"},{status:403});
 const {rows}=await getPool().query('select plan,cycle,amount_minor::text as "amountMinor",enabled from private.subscription_prices order by plan,cycle');
 const academy=await getPool().query(`select 'academy' as plan,cycle,amount_minor::text as "amountMinor",enabled from private.academy_addon_prices order by cycle`);
 return NextResponse.json([...rows,...academy.rows]);
}
export async function POST(request:Request){
 const admin=await getSystemAdminSession();
 if(!admin?.isSuper)return NextResponse.json({error:"Forbidden"},{status:403});
 const b=await request.json().catch(()=>null);
 if(!b||!["pro","enterprise","academy"].includes(b.plan)||!["monthly","annual"].includes(b.cycle)||!Number.isSafeInteger(b.amountMinor)||b.amountMinor<1||b.amountMinor>100000000000||typeof b.enabled!=="boolean")return NextResponse.json({error:"Invalid price configuration."},{status:400});
 if(b.plan==="academy"){
 await getPool().query("insert into private.academy_addon_prices(cycle,amount_minor,enabled,updated_by) values($1,$2,$3,$4) on conflict(cycle) do update set amount_minor=excluded.amount_minor,enabled=excluded.enabled,updated_by=excluded.updated_by,updated_at=now()",[b.cycle,b.amountMinor,b.enabled,admin.adminId]);
 return NextResponse.json({ok:true});
 }
 await getPool().query("insert into private.subscription_prices(plan,cycle,amount_minor,enabled,updated_by) values($1,$2,$3,$4,$5) on conflict(plan,cycle) do update set amount_minor=excluded.amount_minor,enabled=excluded.enabled,updated_by=excluded.updated_by,updated_at=now()",[b.plan,b.cycle,b.amountMinor,b.enabled,admin.adminId]);
 return NextResponse.json({ok:true});
}
