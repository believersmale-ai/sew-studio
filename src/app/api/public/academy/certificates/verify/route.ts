import {getPool} from "@/lib/db/pool";
export async function GET(req:Request){
 const code=new URL(req.url).searchParams.get("code");
 const headers={"Cache-Control":"no-store","X-Robots-Tag":"noindex, nofollow","Referrer-Policy":"no-referrer"};
 if(!code||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(code))return Response.json({status:"not_found"},{status:404,headers});
 const {rows}=await getPool().query("select recipient_name,programme_title,issued_at,revoked_at from private.academy_certificates where verification_code=$1",[code]);
 const cert=rows[0];
 if(!cert)return Response.json({status:"not_found"},{status:404,headers});
 if(cert.revoked_at)return Response.json({status:"revoked"},{headers});
 return Response.json({status:"valid",recipientName:cert.recipient_name,programmeTitle:cert.programme_title,issuedAt:cert.issued_at},{headers});
}
