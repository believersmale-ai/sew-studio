import {getTenant} from "@/lib/db/session";
import {getPool} from "@/lib/db/pool";
type Params={params:Promise<{id:string}>};
export async function GET(_req:Request,{params}:Params){
 const ctx=await getTenant();if(!ctx||ctx.role!=="madam")return Response.json({error:"Owner access required"},{status:403});
 const {id}=await params;
 const {rows}=await getPool().query("select p.* from public.customers c left join private.remote_client_preferences p on p.customer_id=c.id where c.id::text=$1 and c.shop_id=$2",[id,ctx.shopId]);
 if(!rows.length)return Response.json({error:"Customer not found"},{status:404});
 return Response.json(rows[0].customer_id?rows[0]:null,{headers:{"Cache-Control":"no-store"}});
}
export async function POST(req:Request,{params}:Params){
 if(req.headers.get("sec-fetch-site")==="cross-site"||!req.headers.get("content-type")?.startsWith("application/json"))return Response.json({error:"Invalid request"},{status:403});
 const ctx=await getTenant();if(!ctx||ctx.role!=="madam")return Response.json({error:"Owner access required"},{status:403});
 const {id}=await params;const b=await req.json().catch(()=>null);
 if(!b||typeof b.timezone!=="string"||b.timezone.length>100||!["local","remote","hybrid"].includes(b.service_mode)||!["email","whatsapp","phone","none"].includes(b.contact_channel)||!["cm","in"].includes(b.measurement_unit)||typeof b.preferred_currency!=="string"||!/^[A-Z]{3}$/.test(b.preferred_currency))return Response.json({error:"Invalid preferences"},{status:400});
 try{new Intl.DateTimeFormat("en",{timeZone:b.timezone});}catch{return Response.json({error:"Invalid time zone"},{status:400});}
 const {rowCount}=await getPool().query("insert into private.remote_client_preferences(customer_id,timezone,service_mode,contact_channel,measurement_unit,preferred_currency) select id,$3,$4,$5,$6,$7 from public.customers where id::text=$1 and shop_id=$2 on conflict(customer_id) do update set timezone=excluded.timezone,service_mode=excluded.service_mode,contact_channel=excluded.contact_channel,measurement_unit=excluded.measurement_unit,preferred_currency=excluded.preferred_currency,updated_at=now()",[id,ctx.shopId,b.timezone,b.service_mode,b.contact_channel,b.measurement_unit,b.preferred_currency]);
 return rowCount?Response.json({ok:true}):Response.json({error:"Customer not found"},{status:404});
}
