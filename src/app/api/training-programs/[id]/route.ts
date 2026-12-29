import { studioAcademyAccess } from "@/lib/academy/studio-access";
import { getTenant } from "@/lib/db/session";
import { studioProgrammes } from "@/lib/academy/studio-programmes";
import { curriculumUuid } from "@/lib/academy/curriculum";

export async function GET(_req:Request,{params}:{params:Promise<{id:string}>}) {
  const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
  try {
    const ctx=await getTenant();
    if(!ctx)return reply({error:"Unauthorized"},401);
    if(!await studioAcademyAccess(ctx))return reply({error:"Apprenticeship access is required."},403);
    const {id}=await params;
    if(!curriculumUuid(id))return reply({error:"Programme not found."},404);
    const [program]=await studioProgrammes(ctx,id);
    return program?reply(program):reply({error:"Programme not found."},404);
  }catch{return reply({error:"Unable to load apprenticeship programme."},500);}
}

export async function PATCH() { return Response.json({error:"Use the studio curriculum editor; official programmes are managed in the Academy."},{status:403}); }
export async function DELETE() { return Response.json({error:"Programme deletion is disabled to preserve training records."},{status:403}); }
