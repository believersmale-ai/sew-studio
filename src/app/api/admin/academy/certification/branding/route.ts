import {getSystemAdminSession} from "@/lib/db/session";
import {adminHasArea} from "@/lib/admin-access";
import {getPool} from "@/lib/db/pool";
import sharp from "sharp";
const uuid=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export async function GET(req:Request){
 const a=await getSystemAdminSession();if(!a||!adminHasArea(a,"academy"))return Response.json({error:"Forbidden"},{status:403});
 const id=new URL(req.url).searchParams.get("programId");if(!uuid(id))return Response.json({error:"Invalid programme"},{status:400});
 const {rows}=await getPool().query("select assets from private.academy_certificate_branding where program_id=$1",[id]);
 return Response.json(rows[0]?.assets??[],{headers:{"Cache-Control":"private, no-store"}});
}
export async function POST(req:Request){
 const a=await getSystemAdminSession();if(!a||!adminHasArea(a,"academy"))return Response.json({error:"Forbidden"},{status:403});
 if(req.headers.get("sec-fetch-site")==="cross-site"||!req.headers.get("content-type")?.startsWith("application/json"))return Response.json({error:"Invalid request"},{status:400});
 const length=Number(req.headers.get("content-length"));if(!Number.isFinite(length)||length<=0||length>4500000)return Response.json({error:"Invalid upload size"},{status:413});
 const b=await req.json().catch(()=>null);if(!b||!uuid(b.programId)||!Array.isArray(b.assets)||b.assets.length>6)return Response.json({error:"Invalid branding"},{status:400});
 const assets: Array<{ name: string; kind: string; image: string; authorized: boolean }> = [];
 const assets=[];
 for(const item of b.assets){
  if(!item||typeof item.name!=="string"||!item.name.trim()||item.name.length>150||!["academy","regulator","accreditor","affiliate","director_signature","authorized_signature","seal"].includes(item.kind)||item.authorized!==true||typeof item.image!=="string"||item.image.length>700000||!/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(item.image))return Response.json({error:"Invalid or unauthorized logo"},{status:400});
  try{const input=Buffer.from(item.image.split(",")[1],"base64");const img=sharp(input,{limitInputPixels:4000000});const meta=await img.metadata();if(!["png","jpeg"].includes(meta.format??""))throw Error("Invalid format");const png=await img.resize(400,240,{fit:"inside",withoutEnlargement:true}).png().toBuffer();assets.push({name:item.name.trim(),kind:item.kind,image:"data:image/png;base64,"+png.toString("base64"),authorized:true});}catch{return Response.json({error:"Invalid logo image"},{status:400});}
 }
 const {rowCount}=await getPool().query("insert into private.academy_certificate_branding(program_id,assets,updated_by) select id,$2::jsonb,$3 from public.training_programs where id=$1 on conflict(program_id) do update set assets=excluded.assets,updated_by=excluded.updated_by,updated_at=now()",[b.programId,JSON.stringify(assets),a.adminId]);
 return rowCount?Response.json({ok:true}):Response.json({error:"Programme not found"},{status:404});
}
