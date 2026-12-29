import {getSystemAdminSession} from "@/lib/db/session";
import {adminHasArea} from "@/lib/admin-access";
import {getPool} from "@/lib/db/pool";
export const runtime="nodejs";
export async function GET(){
 const a=await getSystemAdminSession();if(!a||!adminHasArea(a,"academy"))return Response.json({error:"Forbidden"},{status:403});
 const p=getPool();const [programmes,sessions,materials]=await Promise.all([p.query("select p.id,p.name,coalesce(s.name,'Sewsiness Academy') as studio from public.training_programs p left join public.shops s on s.id=p.shop_id where p.withdrawn_at is null or exists(select 1 from public.profiles u where u.program_id=p.id) order by p.name"),p.query("select id,title from public.system_public_trainings order by starts_at desc"),p.query("select id,title,mime,program_id,training_id,audience,withdrawn_at,revision from private.academy_materials order by created_at desc limit 200")]);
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
export async function PATCH(req:Request){
 const a=await getSystemAdminSession();if(!a||!adminHasArea(a,"academy"))return Response.json({error:"Forbidden"},{status:403});
 if(req.headers.get("sec-fetch-site")==="cross-site"||!req.headers.get("content-type")?.startsWith("application/json"))return Response.json({error:"Invalid request"},{status:400});
 const b=await req.json().catch(()=>null);
 if(!b||typeof b.id!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(b.id)||!Number.isInteger(b.revision)||typeof b.title!=="string"||!b.title.trim()||b.title.length>150||typeof b.withdrawn!=="boolean"||!["trainer","training","assignment","pattern","booklet","session"].includes(b.audience))return Response.json({error:"Invalid material details"},{status:400});
 const c=await getPool().connect();try{await c.query("begin");
 const result=await c.query("update private.academy_materials set title=$2,audience=$3,withdrawn_at=case when $4 then coalesce(withdrawn_at,now()) else null end,revision=revision+1 where id=$1 and revision=$5 and ((program_id is not null and $3<>'session') or (training_id is not null and $3='session')) returning id",[b.id,b.title.trim(),b.audience,b.withdrawn,b.revision]);
 if(!result.rowCount){await c.query("rollback");return Response.json({error:"Material changed or category invalid. Refresh and retry."},{status:409});}
 await c.query("insert into public.system_platform_audit_log(admin_id,action,entity,details) values($1,'academy.material.updated','academy',$2::jsonb)",[a.adminId,JSON.stringify({id:b.id,audience:b.audience,withdrawn:b.withdrawn,revision:b.revision+1})]);await c.query("commit");return Response.json({ok:true});
 }catch{await c.query("rollback");return Response.json({error:"Unable to update material"},{status:500});}finally{c.release();}
}
