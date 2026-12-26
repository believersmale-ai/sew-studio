"use client";
import {useEffect,useRef,useState} from "react";
import {useQuery} from "@tanstack/react-query";
import {Mic,Square,Volume2,Send,MessageCircle} from "lucide-react";
import {api,apiGet,apiErrorMessage} from "@/lib/api";
import {safeGarmentText,type StylistTurn,type GarmentAudience} from "@/lib/style-conversation-policy";
import {useLocalStudioSpeech} from "@/components/atelier/useLocalStudioSpeech";

const timeout=60_000;
export function StylistConversation({customerId,onUsageChanged}:{customerId:string,onUsageChanged:()=>void}){
  const status=useQuery<{enabled:boolean;textRemaining?:number}>({queryKey:["stylist-conversation",customerId],queryFn:()=>apiGet("/api/style-assist/conversation"),retry:false,staleTime:0});
  const [garmentAudience,setGarmentAudience]=useState<GarmentAudience>("unspecified"),[open,setOpen]=useState(false),[turns,setTurns]=useState<StylistTurn[]>([]),[draft,setDraft]=useState(""),[consent,setConsent]=useState(false),[recordConsent,setRecordConsent]=useState(false),[sending,setSending]=useState(false),[error,setError]=useState(""),[autoRead,setAutoRead]=useState(false);
  const request=useRef<AbortController|null>(null),requestTimer=useRef<ReturnType<typeof setTimeout>|null>(null),mounted=useRef(true),openRef=useRef(false),autoReadRef=useRef(false);
  const speech=useLocalStudioSpeech(text=>{setDraft(x=>[x,text].filter(Boolean).join(" ").slice(0,400));setConsent(false);},setError);
  const {language:localMic,localVoice,recording,cancel:cancelMic,stopAudio:cancelSpeech,speak:play}=speech;
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;request.current?.abort();if(requestTimer.current)clearTimeout(requestTimer.current);};},[customerId]);
  function toggleOpen(){if(open){cancelMic();cancelSpeech();}openRef.current=!open;setOpen(!open);if(!open)void status.refetch();}
  async function send(){const text=draft.trim();if(!text||!consent||recording||request.current||!status.data?.textRemaining)return;if(!safeGarmentText(text)){setError("Remove contact details, names and measurements before sending.");return;}
    cancelMic();cancelSpeech();setError("");setSending(true);setConsent(false);
    const context=[...turns.slice(-4),{role:"user" as const,text}];const controller=new AbortController();request.current=controller;requestTimer.current=setTimeout(()=>controller.abort(),timeout);
    try{const {reply}=await api<{reply:string}>("/api/style-assist/conversation",{method:"POST",body:JSON.stringify({customerId,consent:true,garmentAudience,turns:context}),signal:controller.signal});
      if(!mounted.current||request.current!==controller)return;
      setTurns(previous=>[...previous,{role:"user",text},{role:"assistant",text:reply}]);setDraft("");if(openRef.current&&autoReadRef.current&&localVoice&&!document.hidden)play(reply);
    }catch(e){if(mounted.current)setError(apiErrorMessage(e,"The AI could not respond. Your draft was kept; the attempt may count toward your allowance."));}
    finally{if(requestTimer.current)clearTimeout(requestTimer.current);requestTimer.current=null;request.current=null;if(mounted.current){setSending(false);void status.refetch();onUsageChanged();}}
  }
  if(!status.data?.enabled)return null;
  const button="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#800020]/25 px-3 py-2 text-sm font-semibold text-[#800020] disabled:opacity-40";
  return <section className="mb-5 rounded-2xl border border-[#800020]/15 bg-white p-4 md:p-5 text-stone-800" aria-label="Talk to the stylist">
    <button type="button" aria-expanded={open} onClick={toggleOpen} className="w-full text-left flex items-center gap-3 min-h-11"><MessageCircle className="shrink-0 text-[#800020]"/><span className="flex-1"><strong className="block text-[#800020]">Talk to your stylist</strong><span className="block text-sm text-stone-600">Explore your design in a conversation</span></span><span className="text-sm text-[#800020]">{open?"Close":"Open"}</span></button>
    {open&&<div className="mt-4 space-y-3">
      <p className="text-sm text-stone-600">{status.data.textRemaining??0} shared AI text requests remaining. One send uses one request; no sketches are generated automatically. The last two exchanges accompany your next message.</p>
      <label htmlFor="stylist-audience" className="block text-sm font-medium">Garment style</label><select id="stylist-audience" className="w-full min-h-11 rounded-xl border border-stone-300 p-2 text-sm" value={garmentAudience} disabled={sending||recording} onChange={e=>{const style=e.target.value as GarmentAudience;if(style!==garmentAudience){setGarmentAudience(style);setConsent(false);cancelSpeech();}}}><option value="unspecified">Not specified</option><option value="menswear">Menswear</option><option value="womenswear">Womenswear</option><option value="unisex">Unisex</option></select>
      <div className="space-y-3 max-h-[32rem] overflow-y-auto" aria-live="polite" role="log">{turns.length===0?<div className="rounded-xl bg-[#fbf4f2] p-3 text-sm">Ask me about fabrics, silhouettes or colours. Tell me what kind of garment you are designing.</div>:turns.map((t,i)=><div key={i} className={"max-w-[95%] break-words whitespace-pre-wrap rounded-2xl p-3 text-sm "+(t.role==="user"?"ml-auto bg-[#800020] text-white":"bg-stone-100 text-stone-800")}><span className="sr-only">{t.role==="user"?"You":"Stylist"}: </span>{t.text}{t.role==="assistant"&&localVoice&&<button type="button" onClick={()=>play(t.text)} className="mt-2 flex min-h-11 gap-2 items-center text-[#800020] font-medium"><Volume2 size={17}/>Listen</button>}</div>)}</div>
      {localMic?<label className="flex gap-2 text-sm"><input className="size-5 shrink-0 accent-[#800020]" type="checkbox" checked={recordConsent} onChange={e=>{setRecordConsent(e.target.checked);if(!e.target.checked)cancelMic();}}/>Allow short microphone input on this device; review the transcript before sending.</label>:<p className="text-xs text-stone-600">Local speech recognition is not supported or ready on this device. You can still type your message.</p>}
      <label className="block text-sm font-medium" htmlFor="stylist-message">Your garment-only message</label>
      <textarea id="stylist-message" rows={3} maxLength={400} value={draft} disabled={sending||recording} onChange={e=>{setDraft(e.target.value);setConsent(false);}} placeholder="Can we make the neckline more modest?" className="w-full rounded-xl border border-stone-300 p-3 text-sm focus:ring-2 focus:ring-[#800020]"/>
      {localMic&&<button type="button" className={button} disabled={!recordConsent||sending} onClick={()=>recording?speech.stop():void speech.start(recordConsent)}>{recording?<Square size={17}/>:<Mic size={17}/>} {recording?"Stop listening":"Speak (up to 15 seconds)"}</button>}
      {localVoice&&<div className="flex gap-3 flex-wrap"><label className="flex items-center gap-2 text-sm"><input className="size-5 shrink-0 accent-[#800020]" type="checkbox" checked={autoRead} onChange={e=>{setAutoRead(e.target.checked);autoReadRef.current=e.target.checked;if(!e.target.checked)cancelSpeech();}}/>Read replies aloud on device</label><button type="button" className={button} onClick={cancelSpeech}>Stop audio</button></div>}
      <label className="flex items-start gap-2 text-sm"><input className="size-5 shrink-0 accent-[#800020]" type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)} disabled={sending||recording}/>I reviewed the text and recent context, removed all names, contact details and measurements, and have permission to send garment descriptions to Cloudflare.</label>
      {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="flex gap-2 flex-wrap"><button type="button" disabled={!consent||!draft.trim()||sending||recording||!status.data.textRemaining} onClick={()=>void send()} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#800020] px-4 py-2 text-white text-sm font-semibold disabled:opacity-40"><Send size={17}/>{sending?"Thinking…":"Send to stylist"}</button><button type="button" className={button} disabled={sending} onClick={()=>{cancelMic();cancelSpeech();setTurns([]);setDraft("");setGarmentAudience("unspecified");setConsent(false);setRecordConsent(false);setError("");}}>Clear conversation</button></div>
    </div>}
  </section>;
}
