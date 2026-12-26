// A credential/model read-only check; never generates an image or text.
import { getSystemAdminSession } from "@/lib/db/session";
import { adminHasArea } from "@/lib/admin-access";
import { getSettings } from "@/lib/integration-settings";
import { providers } from "@/lib/style-assist-policy";

export const dynamic="force-dynamic";
export async function POST(req:Request) {
  const session=await getSystemAdminSession();
  if(!session) return Response.json({error:"Unauthorized"},{status:401});
  if(!adminHasArea(session,"integrations")) return Response.json({error:"Forbidden"},{status:403});
  const target=(await req.json().catch(()=>null))?.target;
  if(target==="cloudflare"){
    const cfg=await getSettings(["style_cloudflare_account","style_cloudflare_token","style_cloudflare_free_confirmed"]);
    if(!cfg.style_cloudflare_token || !/^[a-f0-9]{32}$/i.test(cfg.style_cloudflare_account)) return Response.json({ok:false,message:"Save the Workers AI account ID and scoped API token first."});
    try {
      const res=await fetch("https://api.cloudflare.com/client/v4/accounts/"+cfg.style_cloudflare_account+"/ai/models/search",{headers:{authorization:`Bearer ${cfg.style_cloudflare_token}`},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(8000)});
      if(!res.ok) return Response.json({ok:false,message:"Cloudflare key check failed."});
      const data=await res.json();
      if(data?.success!==true) return Response.json({ok:false,message:"Cloudflare key check failed."});
      return Response.json({ok:true,message:"Workers AI key can read the catalogue. Verify Workers Free in your dashboard before enabling; this does not check billing."});
    }catch{return Response.json({ok:false,message:"Cloudflare could not be reached."});}
  }
  if(target!=="openai" && target!=="anthropic") return Response.json({ok:false,message:"This check only verifies AI credentials."},{status:400});
  const cfg=await getSettings(["openai_api_key","anthropic_api_key","openai_style_model","openai_image_model","anthropic_model"]);
  try {
    const openai=target==="openai", key=openai?cfg.openai_api_key:cfg.anthropic_api_key;
    if(!key) return Response.json({ok:false,message:"Save the provider key first."});
    const models=openai?[cfg.openai_style_model,cfg.openai_image_model]:[cfg.anthropic_model];
    const supported=openai?[providers.openaiText,providers.openaiImage]:[providers.anthropicText];
    if(models.some((m,i)=>m!==supported[i])) return Response.json({ok:false,message:"Set the supported model IDs first."});
    for(const model of models){
      const endpoint=openai?"https://api.openai.com/v1/models/":"https://api.anthropic.com/v1/models/";
      const headers:Record<string,string>=openai?{authorization:`Bearer ${key}`}:{"x-api-key":key,"anthropic-version":"2023-06-01"};
      const res=await fetch(endpoint+encodeURIComponent(model),{headers,redirect:"error",cache:"no-store",signal:AbortSignal.timeout(8000)});
      if(!res.ok) return Response.json({ok:false,message:"The model/key check failed. Confirm provider credentials and model access."});
    }
    return Response.json({ok:true,message:"The provider reports model access. This does not confirm billing or successful generation."});
  } catch {return Response.json({ok:false,message:"The provider could not be reached."});}
}
