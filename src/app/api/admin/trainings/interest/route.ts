import {getSystemAdminSession} from "@/lib/db/session";
import {adminHasArea} from "@/lib/admin-access";
import {getPool} from "@/lib/db/pool";
export async function GET(req:Request){
 const admin=await getSystemAdminSession();if(!admin||!adminHasArea(admin,"trainings"))return Response.json({error:"Forbidden"},{status:403});
 const page=Math.min(10000,Math.max(0,Math.floor(Number(new URL(req.url).searchParams.get("page"))||0)));
 const {rows}=await getPool().query("select id,category,full_name,email,phone,location,created_at from private.training_interest order by created_at desc,id desc limit 51 offset $1",[page*50]);
 return Response.json({items:rows.slice(0,50),more:rows.length>50},{headers:{"Cache-Control":"private, no-store"}});
}