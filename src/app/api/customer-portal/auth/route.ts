import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { getPool } from "@/lib/db/pool";
import { authenticateCustomer } from "@/lib/customer-portal/credentials";
import { beginCustomerRegistration, completeCustomerRegistration } from "@/lib/customer-portal/registration";
import { revokeCustomerSession } from "@/lib/customer-portal/session";

const COOKIE = "sew_customer_session";
const reply = (status: number, message: string) => NextResponse.json({message},{status,headers:{"Cache-Control":"no-store"}});
export async function POST(req: NextRequest) {
  if(process.env.SEW_CUSTOMER_PORTAL_ENABLED!=="1") return reply(404,"Not available");
  const origin = process.env.SEW_PUBLIC_URL;
  if(!origin || req.headers.get("origin")!==new URL(origin).origin) return reply(403,"Forbidden");
  if(req.headers.get("content-type")?.split(";")[0].trim()!=="application/json") return reply(415,"Invalid content type");
  // Ingress must overwrite this header; do not enable until verified.
  const ip=req.headers.get("x-real-ip")?.trim();
  if(!ip || ip.length>128 || ip.includes(",")) return reply(503,"Authentication unavailable");
  try {
    const reader=req.body?.getReader();
    if(!reader) return reply(400,"Invalid request");
    const chunks: Uint8Array[]=[]; let length=0;
    while(true){const part=await reader.read();if(part.done)break;length+=part.value.length;if(length>4096){await reader.cancel();return reply(413,"Request too large");}chunks.push(part.value);}
    let body;
    try{body=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks)));}catch{return reply(400,"Invalid request");}
    if(!body || typeof body!=="object") return reply(400,"Invalid request");
    if(body.action==="logout"){
      await revokeCustomerSession(req.cookies.get(COOKIE)?.value??null);
      const res=reply(200,"Signed out");res.cookies.set(COOKIE,"",{path:"/",httpOnly:true,secure:true,sameSite:"strict",maxAge:0});return res;
    }
    if(body.action==="login" && typeof body.email==="string" && typeof body.password==="string"){
      const result=await authenticateCustomer(body.email,body.password,ip);
      if(result.status!==200 || !result.session) return reply(result.status,result.status===429?"Try again later":"Invalid credentials");
      const res=reply(200,"Signed in");
      res.cookies.set(COOKIE,result.session.token,{httpOnly:true,secure:true,sameSite:"strict",path:"/",maxAge:86400});return res;
    }
    if(!["register","verify"].includes(body.action)) return reply(400,"Invalid request");
    const key="customer:registration:"+createHash("sha256").update(ip).digest("hex");
    const limit=await getPool().query(`insert into private.login_attempts(key,failures,reset_at) values($1,1,now()+interval '15 minutes')
      on conflict(key) do update set failures=case when private.login_attempts.reset_at<=now() then 1 else private.login_attempts.failures+1 end,
      reset_at=case when private.login_attempts.reset_at<=now() then now()+interval '15 minutes' else private.login_attempts.reset_at end
      where private.login_attempts.reset_at<=now() or private.login_attempts.failures<10 returning key`,[key]);
    if(limit.rowCount!==1)return reply(429,"Try again later");
    if(body.action==="register" && typeof body.email==="string"){
      await beginCustomerRegistration(body.email);return reply(202,"If eligible, a verification code will be sent.");
    }
    if(body.action==="verify" && typeof body.token==="string" && typeof body.password==="string"){
      return await completeCustomerRegistration(body.token,body.password)?reply(200,"Account verified"):reply(400,"Invalid or expired code, or invalid password");
    }
    return reply(400,"Invalid request");
  }catch{return reply(503,"Authentication unavailable");}
}
