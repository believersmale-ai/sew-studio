import {getSystemAdminSession} from "@/lib/db/session";
import {adminHasArea} from "@/lib/admin-access";
import {getPool} from "@/lib/db/pool";
export async function GET(){
 const a=await getSystemAdminSession();if(!a||!adminHasArea(a,"academy"))return Response.json({error:"Forbidden"},{status:403});
 const pool=getPool();
 const shops=await pool.query("select id,name from public.shops where suspended_at is null order by name");
 const recommendations=await pool.query("select r.id,r.recommendation,r.created_at,p.name as programme,s.name as studio from private.curriculum_recommendations r join public.training_programs p on p.id=r.program_id join public.shops s on s.id=r.shop_id order by r.created_at desc limit 100");
 return Response.json({shops:shops.rows,recommendations:recommendations.rows},{headers:{"Cache-Control":"private, no-store"}});
}
export async function POST(req:Request){
 const a=await getSystemAdminSession();if(!a||!adminHasArea(a,"academy"))return Response.json({error:"Forbidden"},{status:403});
 if(req.headers.get("sec-fetch-site")==="cross-site"||!req.headers.get("content-type")?.startsWith("application/json"))return Response.json({error:"Invalid request"},{status:400});
 const b=await req.json().catch(()=>null);const name=typeof b?.name==="string"?b.name.trim():"",level=typeof b?.level==="string"?b.level.trim():"",weeks=Number(b?.weeks);
 if(!name||name.length>150||!level||level.length>80||!Number.isInteger(weeks)||weeks<1||weeks>520||typeof b?.shopId!=="string"||!/^[0-9a-f-]{36}$/i.test(b.shopId))return Response.json({error:"Invalid programme"},{status:400});
 const result=await getPool().query("insert into public.training_programs(shop_id,name,level,duration_weeks,description,created_by_id) select s.id,$2,$3,$4,$5,p.id from public.shops s join lateral (select id from public.profiles where shop_id=s.id and role='madam' and is_active=true order by id limit 1) p on true where s.id=$1 and s.suspended_at is null returning id",[b.shopId,name,level,weeks,String(b.description??"").slice(0,3000)]);
 return result.rowCount?Response.json({ok:true}):Response.json({error:"Eligible studio owner profile required"},{status:409});
}