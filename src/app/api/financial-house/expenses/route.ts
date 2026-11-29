import { getTenant } from "@/lib/db/session";
import { getPool } from "@/lib/db/pool";
const categories=["Materials","Labour","Rent","Utilities","Transport","Equipment","Other"];
export async function GET(req:Request){
 const ctx=await getTenant();
 if(!ctx||ctx.role!=="madam")return Response.json({error:"Owner access required"},{status:403});
 const month=new URL(req.url).searchParams.get("month")||"";
 if(!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month))return Response.json({error:"Invalid month"},{status:400});
 const {rows}=await getPool().query("select id,spent_on::text,category,description,amount::text,currency from private.studio_cash_expenses where shop_id=$1 and spent_on >= $2::date and spent_on < $2::date + interval '1 month' order by spent_on desc,created_at desc",[ctx.shopId,month+"-01"]);
 return Response.json(rows,{headers:{"Cache-Control":"no-store"}});
}
export async function POST(req:Request){
 if(req.headers.get("sec-fetch-site")==="cross-site" || !req.headers.get("content-type")?.startsWith("application/json"))return Response.json({error:"Invalid request"},{status:403});
 const ctx=await getTenant();
 if(!ctx||ctx.role!=="madam")return Response.json({error:"Owner access required"},{status:403});
 const b=await req.json().catch(()=>null);
 if(!b||typeof b.id!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(b.id)||typeof b.date!=="string"||!/^20\d{2}-\d{2}-\d{2}$/.test(b.date)||!categories.includes(b.category)||typeof b.description!=="string"||!b.description.trim()||b.description.length>500||typeof b.amount!=="number"||!Number.isFinite(b.amount)||b.amount<=0||b.amount>100000000||Math.abs(b.amount*100-Math.round(b.amount*100))>0.00001||typeof b.currency!=="string"||!/^[A-Z]{3}$/.test(b.currency))return Response.json({error:"Invalid expense details"},{status:400});
 const d=new Date(b.date+"T00:00:00Z");
 if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==b.date||b.date>new Date().toISOString().slice(0,10))return Response.json({error:"Enter a valid past or current payment date"},{status:400});
 const {rowCount}=await getPool().query("insert into private.studio_cash_expenses(id,shop_id,created_by,spent_on,category,description,amount,currency) values($1,$2,$3,$4,$5,$6,$7,$8) on conflict(id) do nothing",[b.id,ctx.shopId,ctx.userId,b.date,b.category,b.description.trim(),b.amount,b.currency]);
 return rowCount?Response.json({ok:true},{status:201}):Response.json({error:"Entry already exists; refresh before retrying"},{status:409});
}
