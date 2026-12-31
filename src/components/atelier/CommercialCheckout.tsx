"use client";
import {useState,useEffect} from "react";
import {useQuery} from "@tanstack/react-query";
import {useAuth} from "@/stores/auth";
type Choice={provider:"paystack"|"stripe";channel:"card"|"mobile_money"};
type Status={enabled:boolean;subscription:Choice[];freelancer:Choice[]};
type Quote={amountMinor:number;commissionMinor:number;currency:string;provider:Choice["provider"];channel:Choice["channel"];periodStart?:string;periodEnd?:string;plan?:string;cycle?:string};
const select="block min-h-11 border border-[#EEDFE3] rounded-md bg-white px-3 w-full mt-1";
const button="min-h-11 rounded-md px-3 py-2 bg-[#800020] text-white text-sm font-semibold disabled:opacity-50";
const money=(n:number)=>new Intl.NumberFormat("en-GH",{style:"currency",currency:"GHS"}).format(n/100);
async function status(){const r=await fetch("/api/commerce/status",{cache:"no-store",credentials:"same-origin"});return r.ok?await r.json() as Status:null;}
export function CommercialCheckout({jobId}:{jobId?:string}){
 const user=useAuth(s=>s.user),isOwner=user?.role==="madam",kind=jobId?"freelancer":"subscription";
 const {data}=useQuery({queryKey:["commercial-payment-status"],queryFn:status,enabled:isOwner,staleTime:10_000});
 const choices=data?.[kind]??[],[open,setOpen]=useState(false),[choice,setChoice]=useState(""),[plan,setPlan]=useState("pro"),[cycle,setCycle]=useState("monthly"),[quote,setQuote]=useState<Quote|null>(null),[confirm,setConfirm]=useState(false),[request,setRequest]=useState(""),[link,setLink]=useState(""),[message,setMessage]=useState(""),[busy,setBusy]=useState(false);
 const selected=choices.find(c=>c.provider+":"+c.channel===choice);
 const path=jobId?"/api/commerce/jobs/"+encodeURIComponent(jobId)+"/checkout":"/api/plan/checkout";
 useEffect(()=>{if(!choice&&choices.length)setChoice(choices[0].provider+":"+choices[0].channel)},[choices,choice]);
 if(!isOwner||!choices.length)return null;
 function change(){setQuote(null);setConfirm(false);setMessage("");setLink("");}
 async function load(){if(!selected)return;setBusy(true);change();try{const q=new URLSearchParams({...selected,...(jobId?{}:{plan,cycle})}),r=await fetch(path+"?"+q,{cache:"no-store",credentials:"same-origin"});const d=await r.json();if(!r.ok)throw Error(d.error??"Quote unavailable");setQuote(d);}catch(e){setMessage(e instanceof Error?e.message:"Quote unavailable");}finally{setBusy(false);}}
 async function pay(){if(!quote||!confirm||busy)return;setBusy(true);setMessage("");const id=request||crypto.randomUUID();setRequest(id);try{const r=await fetch(path,{method:"POST",headers:{"Content-Type":"application/json"},credentials:"same-origin",body:JSON.stringify({provider:quote.provider,channel:quote.channel,plan:quote.plan,cycle:quote.cycle,expectedAmountMinor:quote.amountMinor,requestKey:id,confirmation:"PAY_ONCE"})});const d=await r.json();if(d.reference)setMessage("Reference: "+d.reference+(r.ok?"":" · verify before trying another checkout."));if(!r.ok||typeof d.authorizationUrl!=="string")throw Error(d.error??"Verify the existing reference before another payment.");const u=new URL(d.authorizationUrl);if(u.protocol!=="https:"||u.username||u.password||u.port||u.hostname!==(quote.provider==="stripe"?"checkout.stripe.com":"checkout.paystack.com"))throw Error("Checkout unavailable");setLink(u.href);}catch(e){setMessage(old=>old+" "+(e instanceof Error?e.message:"Payment unavailable"));}finally{setBusy(false);}}
 return <div className={jobId?"w-full sm:min-w-[180px] border border-[#EEDFE3] rounded-lg p-3":"rounded-xl border border-[#EEDFE3] bg-white p-4 space-y-3"}>
 <button type="button" className="min-h-11 text-sm font-semibold text-[#800020] underline" onClick={()=>setOpen(!open)}>{open?"Hide payment":jobId?"Review online payment":"Review one-time online payment"}</button>
 {open&&<div className="space-y-3 mt-2 min-w-0">
 <p className="text-xs text-stone-600">Pay only after reviewing the approved amount. No automatic or recurring debits. {jobId?"Verified provider settlement requires finance reconciliation.":"A verified receipt requires finance review before activation."}</p>
 <label className="text-sm font-medium">Payment method<select className={select} value={choice} disabled={busy||!!request} onChange={e=>{setChoice(e.target.value);change()}}>{choices.map(c=><option key={c.provider+":"+c.channel} value={c.provider+":"+c.channel}>{c.provider==="paystack"?"Paystack":"Stripe"} · {c.channel==="card"?"Card":"Mobile Money"}</option>)}</select></label>
 {!jobId&&<div className="grid grid-cols-2 gap-2"><label className="text-sm font-medium">Plan<select className={select} value={plan} disabled={busy||!!request} onChange={e=>{setPlan(e.target.value);change()}}><option value="pro">Pro</option><option value="enterprise">Enterprise</option><option value="academy">Academy add-on</option></select></label><label className="text-sm font-medium">Coverage<select className={select} value={cycle} disabled={busy||!!request} onChange={e=>{setCycle(e.target.value);change()}}><option value="monthly">Monthly</option><option value="annual">Annual</option></select></label></div>}
 {!request&&<button type="button" className={button} disabled={busy||!selected} onClick={()=>void load()}>Review approved amount</button>}
 {quote&&<div className="rounded-md bg-[#FAF3E8] p-3 text-sm space-y-2"><p className="font-semibold">{money(quote.amountMinor)}</p>{jobId?<p>Recipient allocation {money(quote.amountMinor-quote.commissionMinor)}, company gross commission {money(quote.commissionMinor)}. Provider fees deducted from company share.</p>:<p>Coverage: {quote.periodStart} to {quote.periodEnd}</p>}<label className="flex gap-2 items-start"><input type="checkbox" checked={confirm} disabled={!!request} onChange={e=>setConfirm(e.target.checked)}/>I authorise only this one-time amount.</label><button type="button" className={button} disabled={!confirm||busy||!!link} onClick={()=>void pay()}>{request?"Check same payment":"Prepare secure checkout"}</button></div>}
 {link&&<a className={button+" inline-block"} href={link} target="_blank" rel="noopener noreferrer">Open provider checkout</a>}
 {message&&<p role="status" className="text-xs break-words">{message}</p>}
 </div>}
 </div>;
}
