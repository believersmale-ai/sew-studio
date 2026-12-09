import {getSystemAdminSession} from "@/lib/db/session";
import {adminHasArea} from "@/lib/admin-access";
import {getPool} from "@/lib/db/pool";
export const runtime="nodejs";
export async function GET(){
 const a=await getSystemAdminSession();if(!a||!adminHasArea(a,"academy"))return Response.json({error:"Forbidden"},{status:403});
 const p=getPool();const [programmes,sessions,materials]=await Promise.all([p.query("select p.id,p.name,s.name as studio from public.training_programs p join public.shops s on s.id=p.shop_id order by p.name"),p.query("select id,title from public.system_public_trainings order by starts_at desc"),p.query("select id,title,mime,program_id,training_id,audience from private.academy_materials order by created_at desc limit 200")]);
 return Response.json({programmes:programmes.rows,sessions:sessions.rows,materials:materials.rows},{headers:{"Cache-Control":"private, no-store"}});
}
export async function POST(req:Request){
 const a=await getSystemAdminSession();if(!a||!adminHasArea(a,"academy"))return Response.json({error:"Forbidden"},{status:403});
 if(req.headers.get("sec-fetch-site")==="cross-site")return Response.json({error:"Invalid origin"},{status:403});
 const length=Number(req.headers.get("content-length"));if(!length||length>22000000)return Response.json({error:"Upload limit is 20 MB"},{status:413});
 const d=await req.formData().catch(()=>null);const file=d?.get("file"),title=String(d?.get("title")??"").trim(),target=String(d?.get("target")??"");
 const [kind,id]=target.split(":");if(!(file instanceof File)||!title||title.length>150||!["programme","session"].includes(kind)||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)||file.size<12||file.size>20971520)return Response.json({error:"Invalid upload"},{status:400});
 const audience=kind==="session"?"session":String(d?.get("audience")??"");
 if(kind==="programme"&&!["trainer","training","assignment","pattern","booklet"].includes(audience))return Response.json({error:"Choose a material audience"},{status:400});
 const bytes=Buffer.from(await file.arrayBuffer());const pdf=bytes.subarray(0,5).toString()==="%PDF-",mp4=bytes.subarray(4,8).toString()==="ftyp";
 if(!pdf&&!(kind==="session"&&mp4))return Response.json({error:"Upload PDF or session MP4 only"},{status:400});
 const p=getPool();const result=await p.query("insert into private.academy_materials(title,mime,bytes,program_id,training_id,audience) values($1,$2,$3,$4,$5,$6) returning id",[title,pdf?"application/pdf":"video/mp4",bytes,kind==="programme"?id:null,kind==="session"?id:null,audience]);return Response.json({id:result.rows[0].id},{status:201});
}