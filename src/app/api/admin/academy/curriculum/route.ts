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
 const units=Array.isArray(b.units)?b.units:[];if(units.length>100||units.some((u: any)=>!u||typeof u.title!=="string"||!u.title.trim()||u.title.length>150))return Response.json({error:"Invalid units"},{status:400});
 const client=await getPool().connect();try{await client.query("begin");const result=await client.query("insert into public.training_programs(shop_id,name,level,duration_weeks,description,created_by_id) select id,$2,$3,$4,$5,null from public.shops where id=$1 and suspended_at is null returning id",[b.shopId,name,level,weeks,String(b.description??"").slice(0,3000)]);
 if(!result.rowCount){await client.query("rollback");return Response.json({error:"Studio unavailable"},{status:409});}
 const id=result.rows[0].id;for(const [i,u] of units.entries())await client.query("insert into public.competency_units(shop_id,program_id,title,learning_outcomes,assessment_criteria,order_index) values($1,$2,$3,$4,$5,$6)",[b.shopId,id,u.title.trim(),String(u.outcomes??"").slice(0,3000),String(u.criteria??"").slice(0,3000),i]);
 await client.query("insert into public.system_platform_audit_log(admin_id,action,entity,details) values($1,'curriculum.created','training_program',$2::jsonb)",[a.adminId,JSON.stringify({id,shopId:b.shopId})]);await client.query("commit");return Response.json({ok:true,id});
 }catch{await client.query("rollback");return Response.json({error:"Unable to create programme"},{status:500});}finally{client.release();}
}