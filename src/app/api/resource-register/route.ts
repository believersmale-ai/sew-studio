import {getTenant} from "@/lib/db/session";
import {getPool} from "@/lib/db/pool";
const kinds=["remnant","supplier","wage"];
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function GET(req:Request){
 const ctx=await getTenant();if(!ctx||ctx.role!=="madam")return Response.json({error:"Owner access required"},{status:403});
 const kind=new URL(req.url).searchParams.get("kind")||"";
 if(!kinds.includes(kind))return Response.json({error:"Invalid register"},{status:400});
 const {rows}=await getPool().query("select r.id,r.description,r.quantity::text,r.unit,r.recorded_on::text,r.state,(r.quantity-coalesce(m.total,0))::text as remaining,coalesce(m.history,'[]'::jsonb) as history from private.studio_resource_register r left join lateral (select sum(quantity) as total,jsonb_agg(jsonb_build_object('id',id,'action',action,'quantity',quantity::text,'note',note,'created_at',created_at,'cash_expense_id',cash_expense_id) order by created_at desc) as history from private.studio_resource_movements where resource_id=r.id) m on true where r.shop_id=$1 and r.kind=$2 order by r.recorded_on desc,r.created_at desc",[ctx.shopId,kind]);
 return Response.json(rows,{headers:{"Cache-Control":"no-store"}});
}
export async function POST(req:Request){
 if(req.headers.get("sec-fetch-site")==="cross-site"||!req.headers.get("content-type")?.startsWith("application/json"))return Response.json({error:"Invalid request"},{status:403});
 const ctx=await getTenant();if(!ctx||ctx.role!=="madam")return Response.json({error:"Owner access required"},{status:403});
 const b=await req.json().catch(()=>null);
 if(!b||typeof b.id!=="string"||!uuid.test(b.id)||!kinds.includes(b.kind)||typeof b.description!=="string"||!b.description.trim()||b.description.length>500||typeof b.quantity!=="number"||!Number.isFinite(b.quantity)||b.quantity<=0||b.quantity>100000000||typeof b.unit!=="string"||!(b.kind==="remnant"?["kg","metres","yards","pieces"].includes(b.unit):/^[A-Z]{3}$/.test(b.unit)))return Response.json({error:"Invalid entry"},{status:400});
 const scale=b.kind==="remnant"?1000:100;if(Math.abs(b.quantity*scale-Math.round(b.quantity*scale))>0.0001)return Response.json({error:"Too many decimal places"},{status:400});
 const {rowCount}=await getPool().query("insert into private.studio_resource_register(id,shop_id,kind,description,quantity,unit,recorded_on) values($1,$2,$3,$4,$5,$6,(now() at time zone 'UTC')::date) on conflict(id) do nothing",[b.id,ctx.shopId,b.kind,b.description.trim(),b.quantity,b.unit]);
 return rowCount?Response.json({ok:true},{status:201}):Response.json({error:"Entry already exists; refresh before retrying"},{status:409});
}
