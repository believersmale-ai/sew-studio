import {getSystemAdminSession} from "@/lib/db/session";
import {adminHasArea} from "@/lib/admin-access";
import {getPool} from "@/lib/db/pool";
export async function GET(req:Request){
 const admin=await getSystemAdminSession();if(!admin||!adminHasArea(admin,"trainings"))return Response.json({error:"Forbidden"},{status:403});
 const page=Math.min(10000,Math.max(0,Math.floor(Number(new URL(req.url).searchParams.get("page"))||0)));
 const params=new URL(req.url).searchParams;
 const category=params.get("category")||"",status=params.get("status")||"",q=(params.get("q")||"").trim().slice(0,120);
 const {rows}=await getPool().query("select id,category,full_name,email,phone,location,created_at,status,updated_at::text as updated_at from private.training_interest where ($2='' or category=$2) and ($3='' or status=$3) and ($4='' or strpos(lower(full_name||' '||email||' '||phone),lower($4))>0) order by created_at desc,id desc limit 51 offset $1",[page*50,category,status,q]);
 const stats=await getPool().query("select category,status,count(*)::int as count from private.training_interest group by category,status");
 return Response.json({items:rows.slice(0,50),more:rows.length>50,stats:stats.rows},{headers:{"Cache-Control":"private, no-store"}});
}
export async function PATCH(req:Request){
 const admin=await getSystemAdminSession();if(!admin||!adminHasArea(admin,"trainings"))return Response.json({error:"Forbidden"},{status:403});
 if(req.headers.get("sec-fetch-site")==="cross-site"||!req.headers.get("content-type")?.startsWith("application/json"))return Response.json({error:"Invalid request"},{status:400});
 let b;try{b=await req.json()}catch{return Response.json({error:"Invalid request"},{status:400})}
 if(!b||typeof b.id!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(b.id)||!["new","contacted","shortlisted","admitted","declined"].includes(b.status)||typeof b.updatedAt!=="string"||!Number.isFinite(Date.parse(b.updatedAt)))return Response.json({error:"Invalid details"},{status:400});
 const result=await getPool().query("update private.training_interest set status=$2,updated_at=now() where id=$1 and updated_at=$3::timestamptz returning id",[b.id,b.status,b.updatedAt]);
 return result.rowCount?Response.json({ok:true}):Response.json({error:"Registration changed. Refresh and try again."},{status:409});
}