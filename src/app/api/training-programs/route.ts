import { studioAcademyAccess } from "@/lib/academy/studio-access";
import { getTenant } from "@/lib/db/session";
import { getPool } from "@/lib/db/pool";
import { studioProgrammes } from "@/lib/academy/studio-programmes";
import { validateCurriculum } from "@/lib/academy/curriculum";
import { serializeTrainingProgram } from "@/lib/db/serializers";
const reply = (body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});

export async function GET() {
  try {
    const ctx=await getTenant();
    if(!ctx)return reply({error:"Unauthorized"},401);
    if(!await studioAcademyAccess(ctx))return reply({error:"Apprenticeship access is required."},403);
    return reply((await studioProgrammes(ctx)).map(({trainees,...p})=>p));
  }catch{return reply({error:"Unable to load apprenticeship programmes."},500);}
}

/** Managers may create their own studio programme; the authenticated scope cannot be overridden. */
export async function POST(req:Request) {
  const ctx=await getTenant();
  if(!ctx)return reply({error:"Unauthorized"},401);
  if(!["madam","trainer"].includes(ctx.role)||!await studioAcademyAccess(ctx,true))return reply({error:"Studio apprenticeship editing access is required."},403);
  if(!req||req.headers.get("sec-fetch-site")==="cross-site"||!req.headers.get("content-type")?.startsWith("application/json"))return reply({error:"Invalid request."},400);
  const b=await req.json().catch(()=>null);
  const input=b&&validateCurriculum({scope:"studio",shopId:ctx.shopId,name:b.name,level:b.level,weeks:b.durationWeeks,description:b.description??"",units:[]});
  if(!input||!input.level||!input.weeks)return reply({error:"Enter a name, level and valid duration."},400);
  try {
    const {rows}=await getPool().query("insert into public.training_programs(shop_id,name,level,duration_weeks,description,created_by_id) values($1,$2,$3,$4,$5,$6) returning *",[ctx.shopId,input.name,input.level,input.weeks,input.description,ctx.userId]);
    return reply(serializeTrainingProgram({...rows[0],units:[]}),201);
  }catch{return reply({error:"Could not create studio programme."},500);}
}
