import type {Pool} from "pg";
import { DAILY_NEURON_BUDGET,RESERVED_NEURONS,reservedNeurons } from "@/lib/cloud-speech-policy";
export type BudgetKind=keyof typeof RESERVED_NEURONS;
export async function sharedFreeBudget(db:Pick<Pool,"query">,day:string){
 // Include every same-day text/image attempt already counted, including before
 // cloud speech activation and failures. Speech platform counter survives shop deletion.
 const {rows}=await db.query(`select
 coalesce((select used from private.style_assist_platform_daily_usage where day=$1 and kind='text'),0)::int as text,
 coalesce((select used from private.style_assist_platform_daily_usage where day=$1 and kind='image'),0)::int as image,
 coalesce((select used from private.style_speech_platform_daily where day=$1),0)::int as speech`,[day]);
 const r=rows[0],remaining=Math.max(0,DAILY_NEURON_BUDGET-reservedNeurons(r.text,r.image,r.speech));
 return {speech:r.speech as number,remaining,canReserve:(kind:BudgetKind)=>remaining>=RESERVED_NEURONS[kind],attemptsLeft:(kind:BudgetKind)=>Math.floor(remaining/RESERVED_NEURONS[kind])};
}

// Once any audio attempt has reserved capacity, retain the combined account
// budget until UTC day rollover even if the cloud microphone is disabled.
// Missing table is acceptable ONLY for an unenabled migration-era deployment.
export async function sharedBudgetIfActive(db:Pick<Pool,"query">,day:string,enabled:boolean){
 if(enabled)return sharedFreeBudget(db,day);
 const probe=await db.query("select to_regclass('private.style_speech_platform_daily') is not null as present");
 if(!probe.rows[0]?.present)return null;
 const rows=await db.query("select used from private.style_speech_platform_daily where day=$1",[day]);
 if((rows.rows[0]?.used??0)>0)return sharedFreeBudget(db,day);
 const professional=await db.query("select to_regclass('private.professional_assistant_platform_daily') is not null as present");
 if(professional.rows[0]?.present){
  const used=await db.query("select used from private.professional_assistant_platform_daily where day=$1",[day]);
  if((used.rows[0]?.used??0)>0)return sharedFreeBudget(db,day);
 }
 return null;
}
