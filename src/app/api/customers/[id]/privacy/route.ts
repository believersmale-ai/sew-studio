import {getTenant} from "@/lib/db/session";
import {isInvitationOriginAllowed} from "@/lib/invitation-origin";
import {customerPrivacySubmission} from "@/lib/customer-privacy-policy";
import {getCustomerPrivacy,recordCustomerPrivacy} from "@/lib/customer-privacy.server";
export const dynamic="force-dynamic";
const out=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
async function bounded(req:Request){
  if(!req.body)return null;
  const reader=req.body.getReader(),decoder=new TextDecoder();
  let size=0,raw="";
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>2048){await reader.cancel();return null;}raw+=decoder.decode(value,{stream:true});}return JSON.parse(raw+decoder.decode());}catch{return null;}finally{reader.releaseLock();}
}
type Ctx={params:Promise<{id:string}>};
export async function GET(req:Request,{params}:Ctx){
  try{
    if(req.headers.get("sec-fetch-site")==="cross-site")return out({error:"Invalid request origin."},403);
    const ctx=await getTenant();
    if(!ctx)return out({error:"Unauthorized"},401);if(ctx.role!=="madam")return out({error:"Studio owner access required."},403);
    const {id}=await params;if(!uuid.test(id))return out({error:"Customer not found."},404);
    const result=await getCustomerPrivacy(ctx,id);
    return result?out(result):out({error:"Customer not found."},404);
  }catch{return out({error:"Could not load customer privacy records."},503);}
}
async function write(req:Request,{params}:Ctx,withdrawalOnly:boolean){
  try{
    if(!isInvitationOriginAllowed(req)||req.headers.get("sec-fetch-site")==="cross-site"||req.headers.get("content-type")?.split(";")[0].trim()!=="application/json")return out({error:"Invalid request origin."},403);
    const ctx=await getTenant();
    if(!ctx)return out({error:"Unauthorized"},401);if(ctx.role!=="madam")return out({error:"Studio owner access required."},403);
    const {id}=await params;if(!uuid.test(id))return out({error:"Customer not found."},404);
    const body=customerPrivacySubmission.safeParse(await bounded(req));if(!body.success||(body.data.action==="withdraw-marketing")!==withdrawalOnly)return out({error:"Confirm the customer’s actual choice and current notice."},400);
    const result=await recordCustomerPrivacy(ctx,id,body.data);
    if(result==="missing")return out({error:"Customer not found."},404);
    if(result==="conflict")return out({error:"Privacy record changed. Review the latest choices before retrying."},409);
    if(result==="ineligible")return out({error:"A current customer notice and contact are required, and promotions must be for a confirmed adult."},409);
    return out(result);
  }catch{return out({error:"Could not record customer privacy choice."},503);}
}

export async function POST(req:Request,ctx:Ctx){return write(req,ctx,false);}
export async function DELETE(req:Request,ctx:Ctx){return write(req,ctx,true);}
