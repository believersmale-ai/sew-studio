import { studioAcademyAccess } from "@/lib/academy/studio-access";
import {getTenant} from "@/lib/db/session";
import {getPool} from "@/lib/db/pool";
const uuid=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export async function GET(req:Request){
 const c=await getTenant();if(!c||!["trainer","trainee"].includes(c.role))return new Response(null,{status:403});
 if(!(await studioAcademyAccess(c)))return Response.json({error:"Academy access required"},{status:403});
 
 const q=new URL(req.url).searchParams,id=q.get("id"),trainee=q.get("traineeId");if(!uuid(id)||!uuid(trainee))return new Response(null,{status:404});
 const {rows}=await getPool().query("select e.mime,e.bytes from private.academy_assessment_evidence e join private.academy_assessments a on a.id=e.assessment_id join public.training_programs p on p.id=a.program_id join public.profiles u on u.id=e.trainee_id and u.program_id=p.id and (p.shop_id is null or u.shop_id=p.shop_id) and u.role='trainee' where e.assessment_id=$1 and e.trainee_id=$2 and u.shop_id=$3 and (p.shop_id is null or p.shop_id=$3) and "+(c.role==="trainer"?"u.mentor_id=$4":"u.id=$4"),[id,trainee,c.shopId,c.userId]);
 if(!rows[0])return new Response(null,{status:404});return new Response(new Uint8Array(rows[0].bytes),{headers:{"Content-Type":rows[0].mime,"Content-Disposition":"attachment","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Content-Security-Policy":"sandbox"}});
}
export async function POST(req:Request){
 const c=await getTenant();if(!c||c.role!=="trainee")return Response.json({error:"Forbidden"},{status:403});
 if(!(await studioAcademyAccess(c,true)))return Response.json({error:"Academy access required"},{status:403});
 
 if(req.headers.get("sec-fetch-site")==="cross-site")return Response.json({error:"Invalid origin"},{status:403});
 const n=Number(req.headers.get("content-length"));if(!n||n>5500000)return Response.json({error:"Maximum file size is 5 MB"},{status:413});
 const d=await req.formData().catch(()=>null),id=d?.get("id"),file=d?.get("file"),note=String(d?.get("submission")??"").trim();
 if(!uuid(id)||!(file instanceof File)||file.size<12||file.size>5242880||note.length>10000)return Response.json({error:"Invalid evidence"}, {status:400});
 const bytes=Buffer.from(await file.arrayBuffer());const mime=bytes.subarray(0,5).toString()==="%PDF-"?"application/pdf":bytes.subarray(0,3).equals(Buffer.from([255,216,255]))?"image/jpeg":bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))?"image/png":null;
 if(!mime)return Response.json({error:"Use PDF, JPEG or PNG"}, {status:400});
 const db=await getPool().connect();try{await db.query("begin");const result=await db.query("insert into private.academy_assessment_results(assessment_id,trainee_id,submission) select a.id,u.id,$4 from private.academy_assessments a join public.training_programs p on p.id=a.program_id join public.profiles u on u.program_id=p.id and (p.shop_id is null or u.shop_id=p.shop_id) where a.id=$1 and u.shop_id=$2 and (p.shop_id is null or p.shop_id=$2) and u.id=$3 and u.role='trainee' and (a.opens_at is null or a.opens_at <= statement_timestamp()) and (a.closes_at is null or a.closes_at > statement_timestamp()) on conflict do nothing returning assessment_id",[id,c.shopId,c.userId,note||"Practical evidence attached"]);if(!result.rowCount){await db.query("rollback");return Response.json({error:"Already submitted, outside assessment window or unavailable"},{status:409});}await db.query("insert into private.academy_assessment_evidence(assessment_id,trainee_id,mime,bytes) values($1,$2,$3,$4)",[id,c.userId,mime,bytes]);await db.query("commit");return Response.json({ok:true});}catch{await db.query("rollback");return Response.json({error:"Unable to save evidence"},{status:500});}finally{db.release();}
}