import {z} from "zod";
import {defaultPreferences,preferenceSchema,savePreferencesSchema,type AssistantPreferences,type PreferenceState} from "./assistant-preferences-policy";
import {factReply,type Fact} from "./studio-assistant-dialogue";

type Field=keyof AssistantPreferences;
export type PreferenceChange={ [K in Field]:{field:K;value:AssistantPreferences[K]} }[Field];
export type PreferenceProposal={change:PreferenceChange;state:PreferenceState};
export const preferenceChoices={
 language:[["neutral","Neutral English"],["en-GH","Ghanaian English"],["en-GB","British English"],["en-US","American English"]],
 tone:[["professional","Professional"],["friendly","Friendly"],["concise","Concise"],["detailed","Detailed"]],
 garmentAudience:[["unspecified","No preference"],["menswear","Menswear"],["womenswear","Womenswear"],["unisex","Unisex"]],
 designStyle:[["unspecified","No preference"],["classic","Classic"],["minimal","Minimal"],["bold","Bold"],["traditional","Traditional"],["contemporary","Contemporary"]],
 workHabit:[["unspecified","No preference"],["step-by-step","Step by step"],["quick-options","Quick options"],["explain-choices","Explain the choices"]],
} as const satisfies {[K in Field]:readonly (readonly [AssistantPreferences[K],string])[]};
export function choicesForPreference(field:Field):readonly (readonly [string,string])[]{return preferenceChoices[field];}
export const preferenceLabels:Record<Field,string>={language:"Language",tone:"Reply tone",garmentAudience:"Garment collection",designStyle:"Design look",workHabit:"Guidance style"};

// Full, isolated, explicit phrases only. No free text extraction, names,
// customer attributes, business facts, implicit inference or multiple actions.
export function recognizePreference(text:string):PreferenceChange|null{
 if(text.length>120||/[\n\r;<>\/\\]/.test(text))return null;
 const t=text.trim().toLowerCase().replace(/[’']/g,"").replace(/[.!?]+$/,"").replace(/\s+/g," ").replace(/^please /,"").replace(/^remember that /,"");
 if(/^(keep|make) (your )?(replies|answers|responses) (brief|short|concise)$|^be concise$|^i prefer (brief|short|concise) (replies|answers|responses)$/.test(t))return {field:"tone",value:"concise"};
 if(/^(use|give me) detailed (guidance|replies|answers|responses)$|^i prefer detailed (guidance|replies|answers|responses)$/.test(t))return {field:"tone",value:"detailed"};
 if(/^(use|keep) (a )?friendly (reply )?tone$|^i prefer (a )?friendly tone$/.test(t))return {field:"tone",value:"friendly"};
 if(/^(use|keep) (a )?professional (reply )?tone$|^i prefer (a )?professional tone$/.test(t))return {field:"tone",value:"professional"};
 const language=t.match(/^(?:use|i prefer|reply in) (ghanaian|british|american|neutral) english$/);
 if(language)return {field:"language",value:({"ghanaian":"en-GH","british":"en-GB","american":"en-US","neutral":"neutral"} as const)[language[1] as "ghanaian"|"british"|"american"|"neutral"]};
 const audience=t.match(/^(?:i prefer|my preferred garment collection is|my garment collection preference is|prefer) (menswear|womenswear|unisex)(?: designs| garments)?$/);
 if(audience)return {field:"garmentAudience",value:audience[1] as AssistantPreferences["garmentAudience"]};
 const style=t.match(/^(?:i prefer|my design style preference is) (classic|minimal|bold|traditional|contemporary) (?:designs|design style|style)$/);
 if(style)return {field:"designStyle",value:style[1] as AssistantPreferences["designStyle"]};
 if(/^(?:guide me|explain|work) step[ -]by[ -]step$|^(?:use|i prefer) step[ -]by[ -]step (?:guidance|instructions)$/.test(t))return {field:"workHabit",value:"step-by-step"};
 if(/^(?:give me|use|i prefer) quick options$/.test(t))return {field:"workHabit",value:"quick-options"};
 if(/^(?:explain your choices|explain the choices|i prefer explanations of choices)$/.test(t))return {field:"workHabit",value:"explain-choices"};
 return null;
}
const stateSchema=z.object({scope:z.string().regex(/^[a-f0-9]{64}$/),available:z.boolean(),memory:z.object({revision:z.string().uuid(),preferences:preferenceSchema}).strict().nullable()}).strict();
export async function validatedPreferenceState(value:unknown,userId:string,shopId:string):Promise<PreferenceState|null>{
 const state=stateSchema.safeParse(value);
 if(!state.success||!userId||!shopId||!globalThis.crypto?.subtle)return null;
 try{
   const digest=await globalThis.crypto.subtle.digest("SHA-256",new TextEncoder().encode(`${userId}:${shopId}`));
   const expected=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
   return expected===state.data.scope?state.data:null;
 }catch{return null;}
}
export function preferenceSavePayload(proposal:PreferenceProposal,value:string,consent:boolean){
 if(!consent||!proposal.state.available)return null;
 const {field}=proposal.change;
 if(!choicesForPreference(field).some(([allowed])=>allowed===value))return null;
 const parsed=savePreferencesSchema.safeParse({scope:proposal.state.scope,expectedRevision:proposal.state.memory?.revision??null,consent:true,preferences:{...(proposal.state.memory?.preferences??defaultPreferences),[field]:value}});
 return parsed.success?parsed.data:null;
}
export function savedPreferenceForReply(state:PreferenceState|null){return state?.available?state.memory?.preferences??null:null;}

type FactResult=Parameters<typeof factReply>[1];
// Keep the verified counts, time periods, currency and financial caveat
// identical. Only presentation/navigation guidance changes locally.
export function personalizedFactReply(fact:Fact,result:FactResult,prefs:AssistantPreferences|null){
 const original=factReply(fact,result);
 if(!prefs)return original;
 const instruction=' Say “show them” to open the relevant list.';
 const core=original.endsWith(instruction)?original.slice(0,-instruction.length):original;
 const finance=fact.topic==="receipts";
 const next=finance?"Open Finance to review the payment records.":"Say “show them” to open the relevant list.";
 let suffix=finance?"":instruction;
 if(prefs.tone==="concise")suffix="";
 if(prefs.tone==="detailed")suffix=" "+next+" Review the records there before making changes.";
 if(prefs.tone==="friendly")suffix=" "+next;
 if(prefs.workHabit==="step-by-step")return "1. "+core+" 2. "+next;
 if(prefs.workHabit==="quick-options")suffix=finance?" Options: open Finance or ask about today.":" Options: say “show them” or ask about another period.";
 if(prefs.workHabit==="explain-choices")suffix=" "+next+" The list lets you review the underlying records before acting.";
 return core+suffix;
}
