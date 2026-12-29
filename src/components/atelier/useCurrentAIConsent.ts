"use client";
import {useQuery} from "@tanstack/react-query";
import {useAuth} from "@/stores/auth";
import {validateAccountConsentState,type AccountConsentState,type ConsentPurpose} from "@/lib/account-consent-policy";
export function useCurrentAIConsent(){
 const user=useAuth(s=>s.user);
 const current=async(signal?:AbortSignal)=>{
  if(!user||signal?.aborted)return null;
  try{const r=await fetch("/api/auth/account-consent",{cache:"no-store",signal});if(!r.ok)return null;const validated=await validateAccountConsentState(await r.json(),user.id,user.shopId,user.role);const auth=useAuth.getState();if(signal?.aborted||auth.status!=="authenticated"||auth.user?.id!==user.id||auth.user?.shopId!==user.shopId||auth.user?.role!==user.role)return null;return validated;}catch{return null;}
 };
 const q=useQuery<AccountConsentState|null>({queryKey:["account-consent",user?.id??"none",user?.shopId??"none",user?.role??"none"],enabled:!!user,queryFn:({signal})=>current(signal),staleTime:0,gcTime:0,retry:false,refetchOnWindowFocus:true});
 const revision=(...purposes:ConsentPurpose[])=>q.data?.adultEligible&&purposes.every(p=>q.data!.choices[p])?q.data.record?.revision??null:null;
 return {state:q.data,revision,current};
}
export async function confirmStandingConsent(current:(signal?:AbortSignal)=>Promise<AccountConsentState|null>,revision:string,purposes:ConsentPurpose[],signal?:AbortSignal){
 const fresh=await current(signal);return !!fresh?.adultEligible&&fresh.record?.revision===revision&&purposes.every(p=>fresh.choices[p])&&!signal?.aborted;
}
