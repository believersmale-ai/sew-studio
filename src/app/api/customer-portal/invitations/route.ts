import { NextRequest, NextResponse } from "next/server";
import { getTenant } from "@/lib/db/session";
import { getPool } from "@/lib/db/pool";
import { inviteStudioCustomer, acceptStudioInvitation } from "@/lib/customer-portal/invitations";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const reply=(status:number,message:string)=>NextResponse.json({message},{status,headers:{"Cache-Control":"no-store"}});
async function reserve(key:string,max:number){
  const result=await getPool().query(`insert into private.login_attempts(key,failures,reset_at) values($1,1,now()+interval '15 minutes')
  on conflict(key) do update set failures=case when private.login_attempts.reset_at<=now() then 1 else private.login_attempts.failures+1 end,
  reset_at=case when private.login_attempts.reset_at<=now() then now()+interval '15 minutes' else private.login_attempts.reset_at end
  where private.login_attempts.reset_at<=now() or private.login_attempts.failures<$2 returning key`,[key,max]);
  return result.rowCount===1;
}
export async function POST(req:NextRequest){
  if(process.env.SEW_CUSTOMER_PORTAL_ENABLED!=="1")return reply(404,"Not available");
  try{
    const base=process.env.SEW_PUBLIC_URL;
    if(!base||req.headers.get("origin")!==new URL(base).origin)return reply(403,"Forbidden");
    if(req.headers.get("content-type")?.split(";")[0].trim()!=="application/json")return reply(415,"Invalid content type");
    const reader=req.body?.getReader();if(!reader)return reply(400,"Invalid request");
    const chunks:Uint8Array[]=[];let size=0;
    while(true){const part=await reader.read();if(part.done)break;size+=part.value.length;if(size>2048){await reader.cancel();return reply(413,"Request too large");}chunks.push(part.value);}
    let body;try{body=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks)));}catch{return reply(400,"Invalid request");}
    if(body?.action==="accept"){
      const token=req.cookies.get("sew_customer_session")?.value;
      if(!token||!/^scp_[A-Za-z0-9_-]{43}$/.test(token))return reply(401,"Sign in required");
      if(typeof body.code!=="string"||! /^[A-Za-z0-9_-]{43}$/.test(body.code))return reply(400,"Invalid invitation");
      const {createHash}=await import("node:crypto");
      if(!await reserve("customer:invite-accept:"+createHash("sha256").update(token).digest("hex"),10))return reply(429,"Try again later");
      return await acceptStudioInvitation(token,body.code)?reply(200,"Studio linked"):reply(400,"Invalid or expired invitation");
    }
    if(body?.action!=="invite"||typeof body.customerId!=="string"||!UUID.test(body.customerId))return reply(400,"Invalid request");
    const ctx=await getTenant();
    if(!ctx)return reply(401,"Sign in required");
    if(ctx.role!=="madam")return reply(403,"Studio owner access required");
    if(!await reserve("customer:invite-shop:"+ctx.shopId,20)||!await reserve("customer:invite-record:"+ctx.shopId+":"+body.customerId,2))return reply(429,"Try again later");
    return await inviteStudioCustomer(ctx.shopId,body.customerId)?reply(200,"Invitation sent"):reply(400,"Unable to send invitation");
  }catch{return reply(503,"Invitation service unavailable");}
}
