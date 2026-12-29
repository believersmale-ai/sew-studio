"use client";
import { isUpcomingFitting } from "@/lib/fitting-status";
import {useCallback,useEffect,useState} from "react";
import {Bell,X,ChevronRight} from "lucide-react";
import {useAuth} from "@/stores/auth";
import {useRole} from "@/stores/role";
import {useNav} from "@/stores/nav";
import {useMenuSettings} from "@/stores/menu-settings";
import {apiGet} from "@/lib/api";
import {isOverdue,isWithinDays} from "@/lib/format";
import type {Order,Fitting,Task,Payment,Settings} from "@/lib/types";
function BusinessAlerts({close}:{close:()=>void}){
 const {go}=useNav();const enabled=useMenuSettings(s=>s.enabled);
 const [data,setData]=useState<{orders:Order[];fittings:Fitting[];tasks:Task[];payments:Payment[];settings:Settings|null}|null>(null);
 const [failed,setFailed]=useState(false);
 useEffect(()=>{let active=true;apiGet<NonNullable<typeof data>>("/api/dashboard").then(d=>{if(active)setData(d)}).catch(()=>{if(active)setFailed(true)});return()=>{active=false}},[]);
 if(failed)return <p role="alert" className="text-xs text-stone-600">Business alerts unavailable. Reopen to retry.</p>;
 if(!data)return <p role="status" className="text-xs text-stone-500">Loading business alerts…</p>;
 const active=data.orders.filter(o=>o.status!=="Completed"&&o.status!=="Collected/Delivered");
 const balance=data.orders.reduce((sum,o)=>sum+Math.max(0,Number(o.sellingPrice||0)-data.payments.filter(p=>p.orderId===o.id).reduce((n,p)=>n+Number(p.amount||0),0)),0);
 const alerts=[
 {menu:"orders",count:active.filter(o=>isOverdue(o.deliveryDate)).length,label:"Overdue deliveries"},
 {menu:"orders",count:active.filter(o=>!!o.deliveryDate&&!isOverdue(o.deliveryDate)&&isWithinDays(o.deliveryDate,7)).length,label:"Deliveries due within seven days"},
 {menu:"orders",count:active.filter(o=>o.status==="Ready").length,label:"Ready for collection"},
 {menu:"fittings",count:data.fittings.filter(f=>isUpcomingFitting(f)&&(isWithinDays(f.date,7)||!isOverdue(f.date)&&Date.parse(f.date)<=Date.now())).length,label:"Upcoming fittings within seven days"},
 {menu:"tasks",count:data.tasks.filter(t=>t.status!=="Done"&&isOverdue(t.dueDate)).length,label:"Overdue tasks"},
 {menu:"payments",count:balance>Number(data.settings?.outstandingBalanceAlertThreshold??2000)?1:0,label:"Outstanding balance above alert threshold"}
 ] as const;
 const shown=alerts.filter(a=>a.count>0&&enabled?.[a.menu]!==false&&(a.menu!=="payments"||enabled?.orders!==false));
 return <section className="border-b pb-3"><h3 className="mb-2 text-sm font-semibold text-[#800020]">Business alerts</h3>{shown.length?shown.map(a=><button type="button" key={a.label} onClick={()=>{go(a.menu);close()}} className="flex min-h-11 w-full items-center gap-2 border-t py-2 text-left text-sm"><span className="flex-1">{a.menu==="payments"?"":a.count+" "}{a.label}</span><ChevronRight className="size-4 shrink-0"/></button>):<p className="text-xs text-stone-500">No current business alerts.</p>}</section>;
}
type SubscriptionNotice = {plan:string;trialExpired:boolean;daysRemaining:number|null;trialEndsAt:string|null;latestRequest:{requestedPlan:string;status:string}|null};
function SubscriptionAlerts({notice,failed,close}:{notice:SubscriptionNotice|null;failed:boolean;close:()=>void}){
 const {go}=useNav();
 if(failed)return <p className="text-xs text-stone-600">Subscription status unavailable. Reopen to retry.</p>;
 if(!notice)return null;
 const pending=notice.latestRequest?.status==="pending";
 const due=notice.plan==="trial"&&(notice.trialExpired||(notice.daysRemaining!==null&&notice.daysRemaining<=14));
 if(!due&&!pending)return null;
 return <section className="space-y-2 border-b pb-3"><h3 className="text-sm font-semibold text-[#800020]">Subscription</h3>{due&&<div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm"><p className="font-semibold">{notice.trialExpired?"Trial ended":notice.daysRemaining===1?"1 day left in your trial":notice.daysRemaining+" days left in your trial"}</p>{notice.trialEndsAt&&<p className="mt-1 text-xs">Expiry: {new Date(notice.trialEndsAt).toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric"})}</p>}<p className="mt-1 text-xs">{notice.trialExpired?"Your records remain available to view.":"Choose a plan to continue without interruption."}</p></div>}{pending&&<p className="rounded-lg bg-stone-100 p-3 text-sm">Your {notice.latestRequest?.requestedPlan} upgrade request is awaiting review.</p>}<button type="button" onClick={()=>{go("settings");close()}} className="flex min-h-11 w-full items-center justify-between rounded-md border px-3 text-sm font-semibold text-[#800020]">{pending?"View upgrade request":"View subscription plans"}<ChevronRight className="size-4"/></button></section>;
}
type Invitation={id:string;role:string;status:string;studio_name:string};
async function api(method:string,body?:object){
 const res=await fetch("/api/studio-invitations",{method,cache:"no-store",headers:{"Content-Type":"application/json"},...(body?{body:JSON.stringify(body)}:{})});
 const data=await res.json();if(!res.ok)throw new Error(data.error||"Invitation request failed");return data;
}
export function InviteExistingAccount(){
 const [email,setEmail]=useState("");const [role,setRole]=useState("staff");const [busy,setBusy]=useState(false);const [message,setMessage]=useState("");
 return <section className="pb-3 space-y-3"><h2 className="font-semibold">Invite existing Sewsiness account</h2><p className="text-sm text-stone-600">An invitation appears in their Notification Centre. No email delivery or new password is needed.</p><form className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(7rem,auto)_auto] sm:items-end" onSubmit={async e=>{e.preventDefault();setBusy(true);setMessage("");try{await api("POST",{email,role});setEmail("");setMessage("Invitation sent to their Notification Centre.");}catch(e){setMessage(e instanceof Error?e.message:"Unable to invite");}finally{setBusy(false);}}}><label className="min-w-0 text-sm">Existing account email<input required type="email" maxLength={254} className="block w-full rounded-md border p-2" value={email} onChange={e=>setEmail(e.target.value)}/></label><label className="text-sm">Role<select className="block w-full rounded-md border p-2 min-h-11" value={role} onChange={e=>setRole(e.target.value)}><option value="staff">Staff</option><option value="trainer">Trainer</option><option value="trainee">Trainee</option></select></label><button disabled={busy} className="rounded-md bg-[#800020] text-white px-4 py-2 min-h-11">{busy?"Sending…":"Send invitation"}</button></form><p role="status" className="text-sm">{message}</p></section>;
}
type StudioWelcome = {title:string;body:string;created_at:string};
function StudioWelcomeNotice(){
 const [notice,setNotice]=useState<StudioWelcome|null>(null);
 const [failed,setFailed]=useState(false);
 useEffect(()=>{
  let active=true;
  apiGet<{items:StudioWelcome[]}>("/api/studio-notifications")
    .then(data=>{if(active)setNotice(data.items[0]??null)})
    .catch(()=>{if(active)setFailed(true)});
  return()=>{active=false};
 },[]);
 if(failed)return <p className="text-xs text-stone-600">Studio notifications unavailable. Reopen to retry.</p>;
 if(!notice)return null;
 const [heading,...paragraphs]=notice.body.split("\n\n");
 return <article aria-label="Studio welcome" className="space-y-2 border-b pb-3"><h3 className="text-sm font-semibold text-[#800020]">{notice.title}</h3>{(heading===notice.title?paragraphs:[heading,...paragraphs]).map((part,i)=>part==="https://www.sewsiness.com/app"?<a key={i} href={part} className="block text-sm font-medium underline">Open Sewsiness Studio</a>:<p key={i} className="whitespace-pre-line break-words text-sm">{part}</p>)}</article>;
}
export function StudioNotificationCentre(){
 const {isOwner}=useRole();
 const owner=isOwner();
 const welcomeScope=useAuth(s=>s.user?`${s.user.shopId}:${s.user.id}`:null);
 const [subscription,setSubscription]=useState<SubscriptionNotice|null>(null);
 const [subscriptionFailed,setSubscriptionFailed]=useState(false);

 const [items,setItems]=useState<Invitation[]>([]);const [open,setOpen]=useState(false);const [error,setError]=useState("");const [busy,setBusy]=useState(false);
 const load=useCallback(async()=>{try{setItems(await api("GET"));setError("");}catch{setError("Could not load invitations.");}},[]);
 useEffect(()=>{void load();const timer=window.setInterval(load,30000);window.addEventListener("focus",load);return()=>{window.clearInterval(timer);window.removeEventListener("focus",load);};},[load]);
 useEffect(()=>{if(!owner||!open)return;let active=true;setSubscription(null);setSubscriptionFailed(false);apiGet<SubscriptionNotice>("/api/plan").then(data=>{if(active)setSubscription(data)}).catch(()=>{if(active)setSubscriptionFailed(true)});return()=>{active=false};},[owner,open]);
 const count=items.filter(i=>i.status==="pending").length;
 useEffect(()=>{if(!open)return;const close=(e:KeyboardEvent)=>{if(e.key==="Escape")setOpen(false);};window.addEventListener("keydown",close);return()=>window.removeEventListener("keydown",close);},[open]);
 return <section className="relative shrink-0"><button type="button" data-workspace-notifications aria-label={`Notifications${count?`, ${count} pending invitations`:""}`} aria-expanded={open} onClick={()=>{setOpen(!open);if(!open)void load();}} className="relative grid size-11 place-items-center rounded-full border border-[#EEDFE3] bg-white text-[#800020] focus-visible:ring-2 focus-visible:ring-[#C79A45]"><Bell className="size-5" aria-hidden="true"/>{count>0&&<span className="absolute -right-1 -top-1 min-w-5 rounded-full bg-[#800020] px-1 text-center text-xs leading-5 text-white">{count>99?"99+":count}</span>}</button>{open&&<div className="fixed inset-x-3 top-[calc(var(--workspace-masthead-height,84px)+env(safe-area-inset-top)+0.5rem)] md:top-[72px] z-50 max-h-[70dvh] overflow-y-auto rounded-xl border bg-white p-4 text-[#30272A] shadow-xl space-y-3 lg:absolute lg:inset-x-auto lg:right-0 lg:top-full lg:mt-2 lg:w-96"><div className="flex items-center justify-between gap-2"><h2 className="font-semibold">Notifications</h2><button type="button" aria-label="Close notifications" onClick={()=>setOpen(false)} className="grid size-9 place-items-center rounded-md"><X className="size-4"/></button></div>{owner&&<>{welcomeScope&&<StudioWelcomeNotice key={welcomeScope}/>}<SubscriptionAlerts notice={subscription} failed={subscriptionFailed} close={()=>setOpen(false)}/><BusinessAlerts close={()=>setOpen(false)}/></>}<h3 className="text-sm font-semibold">Studio invitations</h3>{error&&<p role="alert">{error} <button onClick={load} className="underline">Retry</button></p>}{!items.length&&!error&&<p className="text-sm text-stone-500">No studio invitations.</p>}{items.map(i=><div key={i.id} className="border-t pt-3"><p className="font-medium">{i.studio_name}</p><p className="text-sm capitalize">Invited role: {i.role}</p>{i.status==="pending"?<div className="flex gap-2 mt-2">{["accept","decline"].map(action=><button key={action} disabled={busy} className="rounded-md border px-3 py-2 capitalize" onClick={async()=>{setBusy(true);try{await api("PATCH",{id:i.id,action});await load();}catch(e){setError(e instanceof Error?e.message:"Unable to respond");}finally{setBusy(false);}}}>{action}</button>)}</div>:<p className="text-sm">Accepted — awaiting membership activation. Access has not yet been granted.</p>}</div>)}</div>}</section>;
}
