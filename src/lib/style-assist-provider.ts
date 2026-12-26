import { getSettings } from "@/lib/integration-settings";
import { conceptsSchema, makeImagePrompt, makeStylePrompt, providers, type Brief, type ImageBrief } from "@/lib/style-assist-policy";

export class StyleProviderError extends Error {
  constructor(public readonly status: number, message: string) { super(message); }
}

export async function styleConfiguration() {
  const cfg = await getSettings(["style_ai_enabled","style_text_provider","style_image_provider","style_cloudflare_account",
    "style_cloudflare_token","style_cloudflare_free_confirmed","openai_api_key","anthropic_api_key",
    "style_trial_text_limit","style_trial_image_limit","style_paid_text_limit","style_paid_image_limit",
    "style_platform_text_limit","style_platform_image_limit","openai_style_model","openai_image_model","anthropic_model"]);
  // The free path is independent. Paid models can never be selected simply
  // by an administrator adding a key; require separate server spend approval.
  const paidApproved=process.env.STYLE_PAID_PROVIDER_APPROVED==="true";
  const freeReady=cfg.style_cloudflare_free_confirmed==="true" &&
    /^[a-f0-9]{32}$/i.test(cfg.style_cloudflare_account) &&
    process.env.STYLE_CLOUDFLARE_FREE_APPROVED_ACCOUNT===cfg.style_cloudflare_account &&
    Boolean(cfg.style_cloudflare_token);
  const provider = cfg.style_text_provider === "cloudflare" ? "cloudflare" : cfg.style_text_provider === "anthropic" ? "anthropic" : cfg.style_text_provider === "openai" ? "openai" : null;
  const imageProvider = cfg.style_image_provider === "cloudflare" ? "cloudflare" : cfg.style_image_provider==="openai" ? "openai" : null;
  const enabled = cfg.style_ai_enabled === "true";
  const textModel = provider === "cloudflare" ? providers.cloudflareText : provider === "anthropic" ? cfg.anthropic_model : cfg.openai_style_model;
  return { cfg, provider, imageProvider, enabled, textModel, textReady: enabled && (
    provider==="cloudflare" ? freeReady :
    provider === "openai" ? paidApproved && Boolean(cfg.openai_api_key) && textModel === providers.openaiText :
    provider === "anthropic" && paidApproved && Boolean(cfg.anthropic_api_key) && textModel === providers.anthropicText
  ), imageReady: enabled && (imageProvider==="cloudflare" ? freeReady : imageProvider==="openai" && paidApproved &&
    Boolean(cfg.openai_api_key) && cfg.openai_image_model === providers.openaiImage) };
}

type Config = Awaited<ReturnType<typeof styleConfiguration>>;
const endpoint = {
  openai: "https://api.openai.com/v1/responses",
  anthropic: "https://api.anthropic.com/v1/messages",
  image: "https://api.openai.com/v1/images/generations",
};
async function post(url: string, headers: Record<string,string>, body: unknown, timeout = 45_000) {
  let res: Response;
  try {
    res = await fetch(url,{method:"POST",redirect:"error",headers:body instanceof FormData?headers:{"content-type":"application/json",...headers},body:body instanceof FormData?body:JSON.stringify(body),signal:AbortSignal.timeout(timeout)});
  } catch { throw new StyleProviderError(502,"The AI service could not respond. Try again later."); }
  if (!res.ok) throw new StyleProviderError(502,"The AI service is unavailable. Contact the platform administrator if it continues.");
  try { return await res.json(); } catch { throw new StyleProviderError(502,"The AI service returned an invalid response."); }
}
export async function generateStyleText(config: Config, brief: Brief) {
  if (!config.textReady) throw new StyleProviderError(503,"AI concepts are not connected yet. The free style guide remains available.");
  const prompt = makeStylePrompt(brief);
  let raw: unknown;
  if(config.provider==="cloudflare"){
    const data=await post("https://api.cloudflare.com/client/v4/accounts/"+config.cfg.style_cloudflare_account+"/ai/run/"+providers.cloudflareText,
      {authorization:`Bearer ${config.cfg.style_cloudflare_token}`},{
        messages:[{role:"user",content:prompt}],max_completion_tokens:2400,temperature:0.2,store:false,n:1,
      });
    if(data?.success!==true) throw new StyleProviderError(502,"The free AI service is unavailable.");
    raw=data.result?.response ?? data.result?.choices?.[0]?.message?.content;
  } else if (config.provider === "openai") {
    const data = await post(endpoint.openai,{authorization:`Bearer ${config.cfg.openai_api_key}`},{
      model:config.textModel,input:prompt,store:false,reasoning:{effort:"none"},max_output_tokens:2400,
      text:{format:{type:"json_object"}},
    });
    raw = (data.output ?? []).flatMap((item: {type:string;content?:{type:string;text?:string}[]}) =>
      item.type === "message" ? item.content ?? [] : []).filter((c: {type:string})=>c.type==="output_text").map((c: {text?:string})=>c.text??"").join("");
  } else {
    const data = await post(endpoint.anthropic,{"x-api-key":config.cfg.anthropic_api_key,"anthropic-version":"2023-06-01"},{
      model:config.textModel,max_tokens:2400,messages:[{role:"user",content:prompt}],
    });
    raw = (data.content??[]).filter((x:{type:string})=>x.type==="text").map((x:{text?:string})=>x.text??"").join("\n");
  }
  try {
    if (typeof raw !== "string") throw Error();
    const parsed = conceptsSchema.parse(JSON.parse(raw.trim().replace(/^```(?:json)?\s*/i,"").replace(/```\s*$/,"")));
    // AI never saw a measurement or past order; avoid false precision.
    return {...parsed,dataConfidence:"Limited" as const,confidenceNote:"AI used only the garment brief, not the customer's identity, measurements or history. Confirm locally.",concepts:parsed.concepts.map(c=>({...c,matchPercent:null}))};
  } catch { throw new StyleProviderError(502,"The AI service could not produce usable concepts. Try the style guide."); }
}

export async function generateStyleImage(config: Config, concept: ImageBrief) {
  if (!config.imageReady) throw new StyleProviderError(503,"AI sketches are not connected yet.");
  if(config.imageProvider==="cloudflare"){
    const form=new FormData();
    form.append("prompt",makeImagePrompt(concept));
    form.append("width","1024");form.append("height","1536");
    const data=await post("https://api.cloudflare.com/client/v4/accounts/"+config.cfg.style_cloudflare_account+"/ai/run/"+providers.cloudflareImage,
      {authorization:`Bearer ${config.cfg.style_cloudflare_token}`},form,55_000);
    if(data?.success!==true) throw new StyleProviderError(502,"The free AI service is unavailable.");
    const b64=data.result?.image;
    return validatedImage(b64);
  }
  const data = await post(endpoint.image,{authorization:`Bearer ${config.cfg.openai_api_key}`},{
    model:config.cfg.openai_image_model,prompt:makeImagePrompt(concept),size:"1024x1024",quality:"low",n:1,output_format:"png",
  },55_000);
  const b64 = data?.data?.[0]?.b64_json;
  return validatedImage(b64);
}
function validatedImage(b64:unknown){
  if (typeof b64 !== "string" || b64.length>8_000_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64) || !(b64.startsWith("iVBORw0KGgo") || b64.startsWith("/9j/"))) {
    throw new StyleProviderError(502,"The AI service returned no usable sketch.");
  }
  return (b64.startsWith("/9j/")?"data:image/jpeg;base64,":"data:image/png;base64,")+b64;
}
