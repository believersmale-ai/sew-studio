import { getTenant } from "@/lib/db/session";
import { periods,topics,type Topic,type Period } from "@/lib/studio-assistant-dialogue";
import { prepareAssistant,studioFact,StudioSummaryDenied,type PrepareAction } from "@/lib/studio-assistant-summary.server";
export const dynamic="force-dynamic";
const out=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
export async function GET(req:Request){
 try{
  if(req.headers.get("sec-fetch-site")==="cross-site")return out({error:"Unavailable"},403);
  const ctx=await getTenant();if(!ctx)return out({error:"Unauthorized"},401);
  const env=process.env;if((env.STUDIO_VOICE_NAV_ENABLED??env.NEXT_PUBLIC_STUDIO_VOICE_NAV_ENABLED)!=="true")return out({error:"Unavailable"},503);
  const q=new URL(req.url).searchParams,action=q.get("prepare"),topic=q.get("topic"),period=q.get("period");
  const scope={userId:ctx.userId,shopId:ctx.shopId,role:ctx.role};
  if(action&&q.size===1&&["new-order","new-task","new-customer","measurement"].includes(action))return out({...await prepareAssistant(ctx,action as PrepareAction),scope});
  if(q.size!==2||!topics.includes(topic as Topic)||!periods.includes(period as Period)||(topic==="receipts"&&period!=="today"&&period!=="month"))return out({error:"Invalid request"},400);
  return out({...await studioFact(ctx,{topic:topic as Topic,period:period as Period}),scope});
 }catch(e){return out({error:e instanceof StudioSummaryDenied?"You do not have access to this information or form.":"Could not check the studio right now."},e instanceof StudioSummaryDenied?403:503);}
}
