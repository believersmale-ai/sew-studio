import {getPool} from "@/lib/db/pool";
import {materialIdentity,MATERIAL_ACCESS} from "@/lib/academy/material-access";
export async function GET(req:Request){
 const scope=new URL(req.url).searchParams.get("scope");
 if(!scope||!["studio","apprentice","session"].includes(scope))return Response.json({error:"Invalid library"},{status:400});
 const args=await materialIdentity();
 // A separate portal session must not grant access to another portal's listing.
 if(scope==="session"){args[0]=false;args[1]=null;args[2]=null;args[3]=null;}
 else{args[0]=false;args[4]=null;if(args[3]!== (scope==="studio"?"trainer":"trainee"))return Response.json({error:"Forbidden"},{status:403});}
 const {rows}=await getPool().query("select m.id,m.title,m.mime,m.program_id,m.training_id,m.audience,m.created_at,coalesce(p.name,t.title) as programme from private.academy_materials m left join public.training_programs p on p.id=m.program_id left join public.system_public_trainings t on t.id=m.training_id where "+MATERIAL_ACCESS+" and "+(scope==="session"?"m.training_id is not null":"m.program_id is not null")+" order by m.created_at desc,m.id",args);
 return Response.json(rows,{headers:{"Cache-Control":"private, no-store"}});
}