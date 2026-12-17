import { studioAcademyAccess } from "@/lib/academy/studio-access";
import {getTenant} from "@/lib/db/session";
import {getPool} from "@/lib/db/pool";
export async function GET(){
 const c=await getTenant();
 if(!c||c.role!=="trainee")return Response.json({error:"Forbidden"},{status:403});
 if(!(await studioAcademyAccess(c)))return Response.json({error:"Academy access required"},{status:403});
 
 const {rows}=await getPool().query("select cert.id,cert.verification_code,cert.recipient_name,cert.programme_title,cert.issued_at,cert.revoked_at from private.academy_certificates cert join public.training_programs p on p.id=cert.program_id where cert.trainee_id=$1 and (p.shop_id is null or p.shop_id=$2) order by cert.issued_at desc",[c.userId,c.shopId]);
 return Response.json(rows,{headers:{"Cache-Control":"private, no-store"}});
}
