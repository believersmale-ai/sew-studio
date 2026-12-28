"use client";
import {useEffect,useState,useRef} from "react";
import {ArrowUp, CalendarDays, ClipboardList, Clock3, Plus, Sparkles, AudioLines} from "lucide-react";
import styles from "./StudioAssistantDialog.module.css";
import {useWorkspaceNavigation} from "@/components/atelier/clean/WorkspaceNavigationContext";
import {useAuth} from "@/stores/auth";
import {useMenuSettings} from "@/stores/menu-settings";
import {useRoleAccess} from "@/stores/role-access";
import {useNav} from "@/stores/nav";
import {getPlanEntitlements} from "@/lib/plans";
import {type StudioCommand} from "@/lib/studio-assistant-commands";
import {interpretStudio,type Fact} from "@/lib/studio-assistant-dialogue";
import {menuForView,type MenuKey} from "@/lib/menu-config";
import {useLocalStudioSpeech} from "@/components/atelier/useLocalStudioSpeech";
import {AssistantMemoryPanel} from "@/components/atelier/AssistantMemoryPanel";
import {CloudSpeechInput} from "@/components/atelier/CloudSpeechInput";
import {VoiceSessionControls} from "@/components/atelier/VoiceSessionControls";
import {StudioPreferenceSuggestion} from "@/components/atelier/StudioPreferenceSuggestion";
import {recognizePreference,validatedPreferenceState,savedPreferenceForReply,personalizedFactReply,type PreferenceProposal} from "@/lib/studio-preference-learning";
import {api} from "@/lib/api";
import {ProfessionalAssistantPanel} from "@/components/atelier/ProfessionalAssistantPanel";
import {useCurrentAIConsent,confirmStandingConsent} from "@/components/atelier/useCurrentAIConsent";
import {validateProfessionalQuestion,parseProfessionalReply,intentOptions} from "@/lib/professional-assistant-policy";
import {HandsFreeStudio} from "@/components/atelier/HandsFreeStudio";
import {StudioAssistantDialog} from "@/components/atelier/StudioAssistantDialog";
type Message={side:"you"|"assistant";text:string;alert?:boolean};
type Candidate={command:StudioCommand;review:string;source:string;last:Fact|null};
export function StudioVoiceNavigation(){
 const user=useAuth(s=>s.user);
 if(!user?.shop)return null;
 // Never render another account's previous dialogue, even before effects run.
 return <StudioConversation key={user.id+":"+user.shopId+":"+user.role}/>;
}
function StudioConversation(){
 const sections=useWorkspaceNavigation(),user=useAuth(s=>s.user),enabled=useMenuSettings(s=>s.enabled),menuError=useMenuSettings(s=>s.error),roleAccess=useRoleAccess(s=>s.data),academyPaidUntil=useMenuSettings(s=>s.academyPaidUntil),go=useNav(s=>s.go);
 const privacy=useCurrentAIConsent();
 const [open,setOpen]=useState(false),[text,setText]=useState(""),[micConsent,setMicConsent]=useState(false),[error,setError]=useState(""),[candidate,setCandidate]=useState<Candidate|null>(null),[call,setCall]=useState(false),[readAloud,setReadAloud]=useState(false),[waiting,setWaiting]=useState(false),[cloudBusy,setCloudBusy]=useState(false),[handsBusy,setHandsBusy]=useState(false),[professionalBusy,setProfessionalBusy]=useState(false),[messages,setMessages]=useState<Message[]>([]),[last,setLast]=useState<Fact|null>(null);
 const [mode,setMode]=useState<"chat"|"voice"|"settings">("chat");
 const [proposal,setProposal]=useState<PreferenceProposal|null>(null),[preferenceBusy,setPreferenceBusy]=useState(false);
 const proposalRef=useRef<PreferenceProposal|null>(null);
 const clearProposal=()=>{proposalRef.current=null;setProposal(null);setPreferenceBusy(false);};
 const callRef=useRef(false),request=useRef<AbortController|null>(null),pending=useRef(false);
 const logRef=useRef<HTMLDivElement>(null),candidateRef=useRef<HTMLDivElement>(null);
 const speech=useLocalStudioSpeech(t=>{if(callRef.current){setText(t.slice(0,240));setCandidate(null);}},setError);
 const end=()=>{clearProposal();request.current?.abort();request.current=null;pending.current=false;callRef.current=false;setCall(false);setMode("chat");setText("");setCandidate(null);setError("");setMicConsent(false);setReadAloud(false);setWaiting(false);setCloudBusy(false);setHandsBusy(false);setProfessionalBusy(false);setMessages([]);setLast(null);speech.cancel();speech.stopAudio();};
 useEffect(()=>{const hide=()=>{if(document.hidden)end();};document.addEventListener("visibilitychange",hide);return()=>{request.current?.abort();document.removeEventListener("visibilitychange",hide);};},[]);
 useEffect(()=>{if(open&&logRef.current)logRef.current.scrollTop=logRef.current.scrollHeight;},[open,messages,waiting]);
 useEffect(()=>{if(open&&candidate)candidateRef.current?.scrollIntoView({block:"nearest"});},[open,candidate]);
 if(!user||!enabled||menuError||!roleAccess||!user.shop)return null;
 const visible=sections.flatMap(s=>s.items).filter(item=>{const key=menuForView(item.to);return key&&enabled[key]===true&&roleAccess.access[key]?.view===true;}),entitlements=getPlanEntitlements(user.shop.plan,user.shop.trial_ends_at,new Date(),academyPaidUntil);
 const mayWrite=(key:MenuKey)=>user.role==="madam"&&enabled[key]===true&&roleAccess.access[key]?.edit===true&&entitlements.canWrite(key);
 const sameScope=()=>{const s=useAuth.getState();return s.status==="authenticated"&&s.user?.id===user.id&&s.user.shopId===user.shopId&&s.user.role===user.role;};
 const readPreference=async(signal:AbortSignal)=>{
   const controller=new AbortController(),abort=()=>controller.abort();
   if(signal.aborted)return null;
   signal.addEventListener("abort",abort,{once:true});
   const timer=setTimeout(abort,5000);
   try{const raw=await api<unknown>("/api/auth/assistant-preferences",{cache:"no-store",signal:controller.signal});return await validatedPreferenceState(raw,user.id,user.shopId);}catch{return null;}
   finally{clearTimeout(timer);signal.removeEventListener("abort",abort);}
 };
 const reply=(value:string,alert=false)=>{setMessages(m=>[...m,{side:"assistant" as const,text:value,alert}].slice(-12));if(speech.localVoice&&callRef.current&&readAloud)speech.speak(value);};
 const send=async()=>{
  if(!text.trim()||pending.current||speech.recording||speech.speaking||cloudBusy||handsBusy||professionalBusy||preferenceBusy)return;
  const source=text.trim(),context=last;
  clearProposal();setCandidate(null);setError("");setMessages(m=>[...m,{side:"you" as const,text:source}].slice(-12));
  const change=recognizePreference(source);
  if(change){
    const ctrl=new AbortController();request.current=ctrl;pending.current=true;setWaiting(true);setText("");
    try{
      const state=await readPreference(ctrl.signal);
      if(ctrl.signal.aborted||request.current!==ctrl||!sameScope())return;
      if(!state?.available){reply("Preference remembering is unavailable. I won't save this. Review Personalize your assistant to manage your preferences.");return;}
      const next={change,state};proposalRef.current=next;setProposal(next);
      reply("I can remember this if you review and save the preference below.");
    }finally{if(request.current===ctrl){pending.current=false;request.current=null;setWaiting(false);}}
    return;
  }
  const intent=interpretStudio(source,context,visible,mayWrite);
  if(intent.kind==="clarify"){if(intent.context)setLast(intent.context);reply(intent.reply,true);setText("");return;}
  if(intent.kind==="open"){const review=intent.review??`I can open ${intent.command.label}. No record will be created or saved.`;setCandidate({command:intent.command,review,source,last:context});reply(review);return;}
  const ctrl=new AbortController();request.current=ctrl;pending.current=true;setWaiting(true);setText("");
  try{
   const query=new URLSearchParams({topic:intent.fact.topic,period:intent.fact.period});
   const [response,preferenceState]=await Promise.all([fetch("/api/studio-assistant/summary?"+query,{cache:"no-store",signal:ctrl.signal}),readPreference(ctrl.signal)]);
   const data=await response.json();
   if(ctrl.signal.aborted||!sameScope()||request.current!==ctrl)return;
   if(!response.ok||data.scope?.userId!==user.id||data.scope.shopId!==user.shopId||data.scope.role!==user.role||!Number.isSafeInteger(data.count)||data.count<0||(intent.fact.topic==="receipts"&&(!Number.isFinite(data.amount)||typeof data.currency!=="string")))throw Error();
   setLast(intent.fact);reply(personalizedFactReply(intent.fact,data,savedPreferenceForReply(preferenceState)));
  }catch{if(!ctrl.signal.aborted&&sameScope())reply("I couldn't check your authorized records. Try again, or open the relevant page.");}
  finally{if(request.current===ctrl){pending.current=false;request.current=null;setWaiting(false);}}
 };
 // Hands-free uses the existing deterministic studio interpreter only. A voice
 // navigation or form request becomes a review card, never an automatic action.
 const autoTurn=async(source:string,signal:AbortSignal,professionalOptIn:boolean,professionalRevision:string|null)=>{
  if(signal.aborted||!sameScope())return {reply:"",stop:true};
  clearProposal();setCandidate(null);setError("");setText("");setMessages(m=>[...m,{side:"you" as const,text:source}].slice(-12));
  const context=last,intent=interpretStudio(source,context,visible,mayWrite);
  const answer=(value:string,stop=false,stopMessage?:string)=>{if(!signal.aborted&&sameScope())setMessages(m=>[...m,{side:"assistant" as const,text:value}].slice(-12));return {reply:value,stop,stopMessage};};
  const change=recognizePreference(source);
  if(change){const state=await readPreference(signal);if(signal.aborted||!sameScope())return {reply:"",stop:true};if(!state?.available)return answer("Preference remembering is unavailable. Nothing was saved.",true,"Review Personalize your assistant.");
   const next={change,state};proposalRef.current=next;setProposal(next);return answer("Review and save the preference if you want me to remember it.",true,"Review the preference on screen. Nothing was saved.");}
  if(intent.kind==="clarify"){
   if(intent.context)setLast(intent.context);
   // Only the local interpreter's general-advice fallback may reach the model.
   // Known facts, authorization denials and action requests stay local.
   const generic=professionalOptIn&&intent.reply.startsWith("Try asking how many orders")?validateProfessionalQuestion(source):null;
   if(generic&&/^(?:how (?:do|can|should|to)|what (?:fabric|style|material|method|is|are)|which (?:fabric|style|material)|explain|compare|recommend|suggest|give me (?:advice|guidance)|why )\b/.test(generic)&&! /\b(?:my|our|customer|customers|client|name|names|actual|records|measurements|finance|receipts|payments|salary|salaries|order number|open|create|prepare|add|show|send|delete|save|pay|approve)\b/.test(generic)){
    try{if(professionalRevision?!await confirmStandingConsent(privacy.current,professionalRevision,["aiText","automaticTurns"],signal):!(await privacy.current(signal))?.adultEligible)return answer("Your saved AI privacy choice changed. Nothing was sent.",true,"Review your privacy choices.");if(signal.aborted||!sameScope())return {reply:"",stop:true};
     const r=await fetch("/api/studio-assistant/professional",{method:"POST",headers:{"Content-Type":"application/json","X-Sewsiness-Automatic-Turn":"yes",...(professionalRevision?{"X-Sewsiness-Standing-Revision":professionalRevision}:{})},body:JSON.stringify({text:generic,consent:true}),cache:"no-store",signal});
     const raw=await r.json();if(signal.aborted||!sameScope())return {reply:"",stop:true};
     if(!r.ok)return answer("Professional advice is unavailable. Use the local assistant or try again later.",true,"No automatic retry was made.");
     const model=parseProfessionalReply(raw);if(!model)throw Error();
     if(model.intent!=="clarify"){setText(intentOptions[model.intent].command);return answer(model.reply,true,"Review the suggested local request. Nothing was opened or checked.");}
     return answer(model.reply);
    }catch{return answer("Professional advice could not complete. Use the local assistant.",true,"No automatic retry was made.");}
   }
   return answer(intent.reply);
  }
  if(intent.kind==="open"){const review=intent.review??`I can open ${intent.command.label}. No record will be created or saved.`;setCandidate({command:intent.command,review,source,last:context});return answer(review,true);}
  try{
   const query=new URLSearchParams({topic:intent.fact.topic,period:intent.fact.period});
   const [response,preferenceState]=await Promise.all([fetch("/api/studio-assistant/summary?"+query,{cache:"no-store",signal}),readPreference(signal)]);const data=await response.json();
   if(signal.aborted||!sameScope())return {reply:"",stop:true};
   if(!response.ok||data.scope?.userId!==user.id||data.scope.shopId!==user.shopId||data.scope.role!==user.role||!Number.isSafeInteger(data.count)||data.count<0||(intent.fact.topic==="receipts"&&(!Number.isFinite(data.amount)||typeof data.currency!=="string")))throw Error();
   setLast(intent.fact);return answer(personalizedFactReply(intent.fact,data,savedPreferenceForReply(preferenceState)));
  }catch{return answer("I couldn't check your authorized studio records. Review the relevant page.",true);}
 };
 const confirm=async()=>{
  if(!candidate||pending.current||handsBusy||professionalBusy||preferenceBusy||!sameScope())return;
  if(candidate.command.destination==="new-order"&&useNav.getState().view==="new-order"){setCandidate(null);reply("A new order form is already open. Review or close it first so your current entries stay intact.");return;}
  const next=interpretStudio(candidate.source,candidate.last,visible,mayWrite);
  if(next.kind!=="open"||JSON.stringify(next.command)!==JSON.stringify(candidate.command)){setCandidate(null);setError("Access or date changed. Review your request again.");return;}
  // Refresh write authorization server-side immediately before showing a blank/prepared form.
  const action=next.command.destination==="new-order"?"new-order":next.command.params?.assistantNewTask==="1"?"new-task":next.command.params?.add==="1"?"new-customer":next.command.params?.measure==="1"?"measurement":null;
  if(next.command.requireWrite){
    if(!action)return;
    const ctrl=new AbortController();request.current=ctrl;pending.current=true;setWaiting(true);
    try{const r=await fetch("/api/studio-assistant/summary?prepare="+action,{cache:"no-store",signal:ctrl.signal});const d=await r.json();
      if(ctrl.signal.aborted||request.current!==ctrl||!sameScope())return;
      if(!r.ok||d.allowed!==true||d.scope?.userId!==user.id||d.scope.shopId!==user.shopId||d.scope.role!==user.role)throw Error();
    }catch{if(!ctrl.signal.aborted&&sameScope()){setCandidate(null);reply("This form is no longer available to your account or plan.");}return;}
    finally{if(request.current===ctrl){pending.current=false;request.current=null;setWaiting(false);}}
  }
  if(!sameScope())return;
  end();setOpen(false);go(next.command.destination,{params:next.command.params});
 };
 const prompts=[{label:"Overdue orders",text:"How many orders are overdue?",icon:Clock3},{label:"Tomorrow’s fittings",text:"What fittings are due tomorrow?",icon:CalendarDays},{label:"Today’s tasks",text:"How many tasks are due today?",icon:ClipboardList},{label:"New order",text:"Prepare a new order for tomorrow",icon:Plus}];
 const busy=waiting||speech.recording||speech.speaking||cloudBusy||handsBusy||professionalBusy||preferenceBusy;
 // Returning to chat stops all capture/audio and cancels in-flight voice work.
 // A reviewed draft and same-scope conversation remain available until the entire assistant closes.
 const backToChat=()=>{
  if(mode==="voice") {callRef.current=false;setCall(false);setMicConsent(false);setReadAloud(false);speech.cancel();speech.stopAudio();request.current?.abort();request.current=null;pending.current=false;setWaiting(false);setCloudBusy(false);setHandsBusy(false);}
  setMode("chat");
 };
 const voiceStatus=speech.recording?"Listening locally…":speech.speaking?"Reading reply aloud…":handsBusy?"Hands-free session in progress":cloudBusy?"Voice input in progress":waiting?"Checking your studio…":"Microphone off";

 return <StudioAssistantDialog open={open} mode={mode} onBack={backToChat} onSettings={()=>setMode("settings")} settingsDisabled={busy} onOpenChange={next=>{if(!next&&open)end();setOpen(next);}} composer={
   <div className="text-sm">
    <label className="sr-only" htmlFor="studio-assistant-command">Review your command</label>
    <div className={styles.composer}>
      <textarea rows={1} id="studio-assistant-command" placeholder={mode==="voice"?"Review or type…":"Ask Sewsiness…"} value={text} maxLength={240} disabled={waiting||speech.recording||cloudBusy||handsBusy||professionalBusy||preferenceBusy} onChange={e=>{setText(e.target.value);setCandidate(null);setError("");}} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();void send();}}}/>
      {mode==="chat"&&<button type="button" aria-label="Open voice conversation" title="Voice conversation" className={styles.voiceButton} disabled={busy} onClick={()=>setMode("voice")}><AudioLines size={22} aria-hidden="true"/></button>}
      <button type="button" aria-label="Review action" title="Send" className={styles.sendButton} disabled={!text.trim()||busy} onClick={()=>void send()}><ArrowUp size={23} aria-hidden="true"/></button>
    </div>
    {mode==="voice"&&<p className={styles.helper}>Review voice text before sending. Automatic turns require separate permission.</p>}
    {error&&<p role="alert" className="text-red-700 mt-1">{error}</p>}
   </div>
  }>
  <div className="space-y-3 text-sm">
   {mode==="voice"&&<>
    <div className={styles.voiceStage}>
      <div className={styles.voiceOrb} data-active={String(call||handsBusy)} aria-hidden="true"><AudioLines size={46} strokeWidth={1.8}/></div>
      <p className={styles.voiceTitle}>Talk to Sewsiness</p><p className={styles.voiceStatus} role="status">{voiceStatus}</p>
      <p className={styles.voiceStatus}>Voice controls depend on your device and saved permissions.</p>
    </div>
    <div className={styles.voiceControls}>
      {!call&&<HandsFreeStudio disabled={waiting||speech.recording||speech.speaking||cloudBusy||professionalBusy||preferenceBusy} stopSignal={call} onBusy={setHandsBusy} onTurn={autoTurn}/>}
      {!handsBusy&&<VoiceSessionControls active={call} compact onStart={()=>{callRef.current=true;setCall(true);}} onEnd={backToChat} onListen={()=>{if(callRef.current)void speech.start(micConsent);}} onStopListening={speech.stop} recording={speech.recording} speaking={speech.speaking} waiting={waiting||professionalBusy||preferenceBusy} localMic={!!speech.language} localVoice={speech.localVoice} micConsent={micConsent} onMicConsent={b=>{setMicConsent(b);if(!b)speech.cancel();}} readAloud={readAloud} onReadAloud={b=>{setReadAloud(b);if(!b)speech.stopAudio();}} onStopAudio={speech.stopAudio} cloudInput={<CloudSpeechInput disabled={waiting||speech.speaking||professionalBusy||preferenceBusy} onBusy={setCloudBusy} onText={value=>{if(callRef.current){setText(value.slice(0,240));setCandidate(null);}}}/>}/>}
    </div>
   </>}
   {mode==="settings"&&<div className="space-y-3"><p className={styles.settingsTitle}>Make it yours</p><p className="text-xs text-stone-600">Choose private preferences or optional professional advice. You remain in control of actions.</p><AssistantMemoryPanel/><ProfessionalAssistantPanel text={text} disabled={waiting||speech.recording||speech.speaking||cloudBusy||preferenceBusy||Boolean(candidate)||Boolean(proposal)} onBusy={setProfessionalBusy} onUse={command=>{clearProposal();setCandidate(null);setText(command);setMode("chat");}} onAnswer={(question,answer)=>{setMessages(m=>[...m,{side:"you" as const,text:question}].slice(-12));reply(answer);}}/></div>}
   <div ref={logRef} aria-label="Conversation" role="log" aria-live="polite" className={styles.chatLog}>
    {!messages.length?(mode==="chat"?<div className={styles.welcome}><div className={styles.welcomeMark} aria-hidden="true"><Sparkles size={21}/></div><p className={styles.welcomeTitle}>How can I help with your studio?</p><p className={styles.welcomeSub}>Ask a question or get a task ready.</p></div>:null):messages.map((m,i)=><div key={i} role={m.alert?"alert":undefined} className={m.side==="you"?styles.userBubble:styles.assistantBubble}>{m.text}</div>)}
    {waiting&&<p role="status" className="text-stone-600 text-xs">Checking your studio…</p>}
   </div>
   {mode==="chat"&&!messages.length&&<div className={styles.suggestions}>{prompts.map(p=><button key={p.label} type="button" className={styles.suggestion} onClick={()=>{setText(p.text);setCandidate(null);}}><p.icon size={16} aria-hidden="true"/>{p.label}</button>)}</div>}
   {privacy.state&&!privacy.state.adultEligible&&<p className="text-xs text-stone-600">Optional AI and voice: manage permissions in Profile → Privacy and AI. Local studio questions remain available.</p>}
   {candidate&&<div ref={candidateRef} className="rounded-xl border border-[#800020]/20 bg-[#f8f0f1] p-3"><p>{candidate.review}</p><div className="flex gap-2 flex-wrap"><button type="button" className="mt-2 min-h-11 rounded-xl bg-[#800020] px-4 text-white disabled:opacity-50" disabled={waiting||handsBusy||professionalBusy||preferenceBusy} onClick={()=>void confirm()}>Open page</button><button type="button" className="mt-2 min-h-11 rounded-xl border px-4" disabled={waiting||handsBusy||professionalBusy||preferenceBusy} onClick={()=>{setCandidate(null);setText("");}}>Cancel</button></div></div>}
   {!handsBusy&&proposal&&<StudioPreferenceSuggestion key={proposal.state.scope+":"+(proposal.state.memory?.revision??"empty")+":"+proposal.change.field} proposal={proposal} userId={user.id} shopId={user.shopId} isCurrent={()=>sameScope()&&proposalRef.current===proposal} onDone={()=>{clearProposal();reply("Preference saved for your account in this studio. You can review or delete it in Personalize your assistant.");}} onCancel={clearProposal} onBusy={setPreferenceBusy}/>}
  </div>
 </StudioAssistantDialog>;
}
