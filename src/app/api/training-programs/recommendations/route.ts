import { studioAcademyAccess } from "@/lib/academy/studio-access";
import {getTenant} from "@/lib/db/session";
import {getPool} from "@/lib/db/pool";
export async function POST(req:Request){
 const ctx=await getTenant();if(!ctx||ctx.role!=="trainer")return Response.json({error:"Trainer access required"},{status:403});
 if(!(await studioAcademyAccess(ctx,true)))return Response.json({error:"Academy access required"},{status:403});
 if(req.headers.get("sec-fetch-site")==="cross-site"||!req.headers.get("content-type")?.startsWith("application/json"))return Response.json({error:"Invalid request"},{status:400});
 const b=await req.json().catch(()=>null);const note=typeof b?.recommendation==="string"?b.recommendation.trim():"";
 if(note.length<10||note.length>3000||typeof b?.programId!=="string"||!/^[0-9a-f-]{36}$/i.test(b.programId))return Response.json({error:"Invalid recommendation"},{status:400});
 const result=await getPool().query("insert into private.curriculum_recommendations(shop_id,program_id,trainer_id,recommendation) select $2,id,$3,$4 from public.training_programs where id=$1 and (shop_id=$2 or shop_id is null) and ((shop_id=$2 and withdrawn_at is null) or exists(select 1 from public.profiles u where u.shop_id=$2 and u.program_id=training_programs.id and u.role='trainee' and u.is_active)) returning id",[b.programId,ctx.shopId,ctx.userId,note]);
 return result.rowCount?Response.json({ok:true}):Response.json({error:"Programme not found"},{status:404});
}
