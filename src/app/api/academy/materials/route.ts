import {getPool} from "@/lib/db/pool";
import {materialIdentity,MATERIAL_ACCESS} from "@/lib/academy/material-access";
export async function GET(){
 const args=await materialIdentity();const {rows}=await getPool().query("select m.id,m.title,m.mime,m.program_id,m.training_id,m.audience from private.academy_materials m where "+MATERIAL_ACCESS+" order by m.created_at desc",args);
 return Response.json(rows,{headers:{"Cache-Control":"private, no-store"}});
}