"use client";
import {useEffect,useState,useRef} from "react";
import {MessageCircle} from "lucide-react";
import {useWorkspaceNavigation} from "@/components/atelier/clean/WorkspaceNavigationContext";
import {useAuth} from "@/stores/auth";
import {useMenuSettings} from "@/stores/menu-settings";
import {useRoleAccess} from "@/stores/role-access";
import {useNav} from "@/stores/nav";
import {getPlanEntitlements} from "@/lib/plans";
import {resolveStudioCommand,type StudioCommand} from "@/lib/studio-assistant-commands";
import {menuForView,type MenuKey} from "@/lib/menu-config";
import {useLocalStudioSpeech} from "@/components/atelier/useLocalStudioSpeech";
import {AssistantMemoryPanel} from "@/components/atelier/AssistantMemoryPanel";
import {VoiceSessionControls} from "@/components/atelier/VoiceSessionControls";
export function StudioVoiceNavigation(){
  const sections=useWorkspaceNavigation(),user=useAuth(s=>s.user),enabled=useMenuSettings(s=>s.enabled),menuError=useMenuSettings(s=>s.error),roleAccess=useRoleAccess(s=>s.data),academyPaidUntil=useMenuSettings(s=>s.academyPaidUntil),go=useNav(s=>s.go);
  const [open,setOpen]=useState(false),[text,setText]=useState(""),[micConsent,setMicConsent]=useState(false),[error,setError]=useState(""),[candidate,setCandidate]=useState<StudioCommand|null>(null),[call,setCall]=useState(false),[readAloud,setReadAloud]=useState(false);
  const callRef=useRef(false);
  const speech=useLocalStudioSpeech(t=>{if(callRef.current){setText(t.slice(0,160));setCandidate(null);}},setError);
  const end=()=>{callRef.current=false;setCall(false);setText("");setCandidate(null);setError("");setMicConsent(false);setReadAloud(false);speech.cancel();speech.stopAudio();};
  useEffect(()=>{end();setOpen(false);},[user?.id,user?.shopId,user?.role]);
  useEffect(()=>{const hide=()=>{if(document.hidden&&callRef.current)end();};document.addEventListener("visibilitychange",hide);return()=>document.removeEventListener("visibilitychange",hide);},[]);
  if(process.env.NEXT_PUBLIC_STUDIO_VOICE_NAV_ENABLED!=="true"||!user||!enabled||menuError||!roleAccess||!user.shop)return null;
  const visible=sections.flatMap(s=>s.items).filter(item=>{const key=menuForView(item.to);return key&&enabled[key]===true&&roleAccess.access[key]?.view===true;}),entitlements=getPlanEntitlements(user.shop.plan,user.shop.trial_ends_at,new Date(),academyPaidUntil,user.shop.subscription_ends_at);
  // Initially only owner can open write forms; all roles get precisely their
  // visible menu routes. Existing downstream forms/API permissions still apply.
  const mayWrite=(key:MenuKey)=>user.role==="madam"&&enabled[key]===true&&roleAccess.access[key]?.edit===true&&entitlements.canWrite(key);
  const resolve=()=>{const next=resolveStudioCommand(text,visible,mayWrite);setCandidate(next);setError(next?"":"That command isn't available in your studio. Try opening a page you have access to.");if(next&&speech.localVoice&&callRef.current&&readAloud)speech.speak(`Ready to open ${next.label}. Please confirm.`);};
  const confirm=()=>{const next=resolveStudioCommand(text,visible,mayWrite);if(!candidate||!next||next.destination!==candidate.destination||next.label!==candidate.label){setCandidate(null);setError("Access changed. Review the command again.");return;}end();setOpen(false);go(next.destination,{params:next.params});};
  return <section aria-label="Studio voice navigation" className="mx-4 mt-3 rounded-2xl border border-[#800020]/15 bg-white p-3 md:mx-8">
    <button type="button" className="flex min-h-11 w-full items-center gap-2 text-left font-semibold text-[#800020]" aria-expanded={open} onClick={()=>{if(open)end();setOpen(!open);}}><MessageCircle size={20}/>Ask Sewsiness <span className="ml-auto text-sm font-normal">{open?"Close":"Open"}</span></button>
    {open&&<div className="space-y-3 text-sm"><p>Navigation preview: speak or type a command to open a studio page. Navigation commands are not sent to AI or stored.</p><p>Try “show overdue orders”, “open inventory”, or “open finance”.</p>
    <VoiceSessionControls active={call} onStart={()=>{callRef.current=true;setCall(true);}} onEnd={end} onListen={()=>{if(callRef.current)void speech.start(micConsent);}} onStopListening={speech.stop} recording={speech.recording} speaking={speech.speaking} waiting={false} localMic={!!speech.language} localVoice={speech.localVoice} micConsent={micConsent} onMicConsent={b=>{setMicConsent(b);if(!b)speech.cancel();}} readAloud={readAloud} onReadAloud={b=>{setReadAloud(b);if(!b)speech.stopAudio();}} onStopAudio={speech.stopAudio}/>
    <AssistantMemoryPanel/>
    <label className="block" htmlFor="studio-assistant-command">Review your command</label><input className="w-full min-h-11 rounded-lg border px-3" id="studio-assistant-command" value={text} maxLength={160} disabled={speech.recording} onChange={e=>{setText(e.target.value);setCandidate(null);}}/>
    <div className="flex flex-wrap gap-2"><button type="button" className="min-h-11 rounded-xl border px-3 disabled:opacity-40" disabled={!text.trim()||speech.recording||speech.speaking} onClick={resolve}>Review action</button></div>
    {error&&<p role="alert" className="text-red-700">{error}</p>}{candidate&&<div className="rounded-lg bg-[#f8f0f1] p-2"><p>Open {candidate.label}? No record will be created or saved.</p><button type="button" className="mt-2 min-h-11 rounded-xl bg-[#800020] px-4 text-white" onClick={confirm}>Open page</button></div>}</div>}
  </section>;
}
