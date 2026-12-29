// Synthetic-only analytics contract: no free text, identity, metadata, dates,
// prompts, audio, tenant or customer references. Do not use for real telemetry.
import { z } from "zod";

export const MIN_VISIBLE_EVENTS=10;
export const SCREENS=["dashboard","style_assist","orders","customers","measurements","finance","academy","assistant"] as const;
export const COMMANDS=["navigation","concept_generation","image_generation","voice_turn","create_record","search","review","cost_calculation"] as const;
export const OUTCOMES=["completed","blocked","retry","permission_required","unavailable","abandoned"] as const;
export const syntheticEventSchema=z.object({
 screen:z.enum(SCREENS),command:z.enum(COMMANDS),outcome:z.enum(OUTCOMES),
}).strict();
export type SyntheticEvent=z.infer<typeof syntheticEventSchema>;

const rowLabels={
 dashboard:"Dashboard",style_assist:"Style Assist",orders:"Orders",customers:"Customers",
 measurements:"Measurements",finance:"Finance",academy:"Academy",assistant:"Ask Sewsiness",
} as const;
const commandLabels={
 navigation:"Navigation",concept_generation:"AI concepts",image_generation:"AI images",voice_turn:"Voice conversation",
 create_record:"Create record",search:"Search",review:"Review and confirm",cost_calculation:"Cost calculation",
} as const;
const outcomeLabels={
 blocked:"Blocked",retry:"Retry needed",permission_required:"Permission required",
 unavailable:"Unavailable",abandoned:"Not completed",completed:"Completed",
} as const;
const validByScreen:Record<SyntheticEvent["screen"],readonly SyntheticEvent["command"][]>={
 dashboard:["navigation","search"],style_assist:["concept_generation","image_generation","review","navigation"],
 orders:["create_record","search","review","navigation"],customers:["create_record","search","review","navigation"],
 measurements:["create_record","review","navigation"],finance:["cost_calculation","review","navigation"],
 academy:["navigation","review","search"],assistant:["voice_turn","search","review","navigation"],
};
export function parseSyntheticEvent(value:unknown):SyntheticEvent|null{
 const parsed=syntheticEventSchema.safeParse(value);
 return parsed.success&&validByScreen[parsed.data.screen].includes(parsed.data.command)?parsed.data:null;
}
function suggestion(event:SyntheticEvent):string{
 if(event.command==="voice_turn")return "Review microphone permissions, turn detection and clear hands-free status; test with fictional phrases and no real recordings.";
 if(event.command==="concept_generation"||event.command==="image_generation")return "Review free quota, provider failure messages, retry rules, and synthetic garment examples. Do not send customer data.";
 if(event.outcome==="permission_required")return "Review wording and accessibility of authorization controls; do not bypass permissions or optional consent.";
 if(event.command==="cost_calculation")return "Review costing labels, validation, and synthetic examples; preserve calculation rules.";
 if(event.command==="navigation"||event.command==="search")return "Review navigation labels, screen layout and synthetic task discovery on phone and desktop.";
 if(event.command==="create_record"||event.command==="review")return "Review form validation, required fields and confirmation steps with fictional records; never auto-submit business changes.";
 return "Review the workflow with a synthetic fixture and compare accessibility and error handling.";
}
export type FeedbackRow={
 screen:string;command:string;outcome:string;
 volume:"10–19"|"20–39"|"40–79"|"80+";
 suggestion:string;reviewStatus:"needs_review";
};
export type FeedbackSummary={
 mode:"synthetic_only";minVisibleEvents:number;rows:FeedbackRow[];
};
// Keep counts entirely internal. No totals, denominators, exact values,
// trends, timestamps or drilldowns from which a suppressed cell can be inferred.
// Threshold is a synthetic-event count, NOT distinct people or anonymity proof.
export function summarizeSyntheticEvents(events:readonly unknown[]):FeedbackSummary{
 if(events.length>5000)throw new Error("Synthetic fixture is too large.");
 const counts=new Map<string,{event:SyntheticEvent;count:number}>();
 for(const raw of events){
  const event=parseSyntheticEvent(raw);
  if(!event)throw new Error("Invalid synthetic fixture event.");
  if(event.outcome==="completed")continue;
  const key=[event.screen,event.command,event.outcome].join(":");
  const current=counts.get(key);
  if(current)current.count+=1;else counts.set(key,{event,count:1});
 }
 const rows=[...counts.values()].filter(x=>x.count>=MIN_VISIBLE_EVENTS)
  .sort((a,b)=>b.count-a.count||[a.event.screen,a.event.command,a.event.outcome].join(":").localeCompare([b.event.screen,b.event.command,b.event.outcome].join(":")))
  .slice(0,5).map(({event,count}):FeedbackRow=>({
   screen:rowLabels[event.screen],command:commandLabels[event.command],outcome:outcomeLabels[event.outcome],
   volume:count>=80?"80+":count>=40?"40–79":count>=20?"20–39":"10–19",
   suggestion:suggestion(event),reviewStatus:"needs_review",
  }));
 return {mode:"synthetic_only",minVisibleEvents:MIN_VISIBLE_EVENTS,rows};
}
// Entirely fabricated entries; repeated categories are not distinct human users.
export function sampleSyntheticEvents():SyntheticEvent[]{
 const fixtures:[SyntheticEvent,number][]=[
  [{screen:"assistant",command:"voice_turn",outcome:"permission_required"},32],
  [{screen:"style_assist",command:"concept_generation",outcome:"retry"},27],
  [{screen:"orders",command:"create_record",outcome:"blocked"},16],
  [{screen:"finance",command:"cost_calculation",outcome:"abandoned"},12],
  [{screen:"customers",command:"search",outcome:"retry"},10],
  [{screen:"style_assist",command:"image_generation",outcome:"unavailable"},6],
  [{screen:"academy",command:"navigation",outcome:"abandoned"},4],
  [{screen:"dashboard",command:"navigation",outcome:"completed"},79],
 ];
 return fixtures.flatMap(([event,count])=>Array.from({length:count},()=>({...event})));
}
