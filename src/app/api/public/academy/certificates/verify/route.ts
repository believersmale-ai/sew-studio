import {getPool} from "@/lib/db/pool";
export async function GET(req:Request){
 const code=new URL(req.url).searchParams.get("code");
 const headers={"Cache-Control":"no-store","X-Robots-Tag":"noindex, nofollow","Referrer-Policy":"no-referrer"};
 if(!code||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(code))return Response.json({status:"not_found"},{status:404,headers});
 const pool=getPool();
 const limit=await pool.query("insert into private.academy_verification_limits(bucket,requests) values(date_trunc('minute',now()),1) on conflict(bucket) do update set requests=private.academy_verification_limits.requests+1 where private.academy_verification_limits.requests<300 returning requests");
 if(!limit.rowCount)return Response.json({status:"rate_limited"},{status:429,headers:{...headers,"Retry-After":"60"}});
 await pool.query("delete from private.academy_verification_limits where bucket<now()-interval '1 day'");
 const {rows}=await pool.query("select recipient_name,programme_title,issued_at,revoked_at from private.academy_certificates where verification_code=$1",[code]);
 const cert=rows[0];
 if(!cert)return Response.json({status:"not_found"},{status:404,headers});
 if(cert.revoked_at)return Response.json({status:"revoked"},{headers});
 return Response.json({status:"valid",recipientName:cert.recipient_name,programmeTitle:cert.programme_title,issuedAt:cert.issued_at},{headers});
}
