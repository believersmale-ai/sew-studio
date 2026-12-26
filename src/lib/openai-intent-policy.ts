// Only known generic operational vocabulary may be sent to external intent classification.
// This is not a PII detector for arbitrary natural language: unknown words, digits,
// free-text references, identifiers, URLs and compound/unsafe requests are rejected.
const vocabulary = new Set(("a an the that these those still yet i me you your we us our it them those they their can could would will should may might do does did have has had be been being is are was were to for of about on in at with from by any some all my please kindly tell show give check find see look how many much what which whether count list number numbers there need want like help take go open view display access review examine status summary total totals today tomorrow later next this following coming current now week weeks month monthly day days seven first start prepare draft create make new add setup set order orders garment garments delivery deliveries due overdue late pending unfinished finished completed collected waiting outstanding schedule scheduled schedules appointment appointments fitting fittings task tasks assignment assignments work production board customers customer measurement measurements measure costing cost quote quotes pricing finance receipt receipts recorded payment payments received receive receiving money sales inventory stock materials academy course courses training progress style assist dashboard home tasklist up out going ahead over past tomorrow's today's week's month's what's what's what’s what's forms form page record records blank quickly just instead again same also or if then now office studio business what's up behind checkup upcoming ready open up directly details overview planning understand help").split(/\s+/));
// Explicitly exclude multi-action connectors, dangerous verbs and sensitive intent.
const denied = /\b(?:then|all studios|other studio|another studio|send|pay|refund|transfer|delete|remove|cancel|approve|publish|export|password|token|secret|address|phone|number of customer|customer name|personal|amount paid|balance|bank)\b/;
export function validateGenericIntentText(raw:unknown){
 if(typeof raw!=="string"||raw.length>240||!/^[A-Za-z ,.!?'’–-]+$/.test(raw))return null;
 const value=raw.trim().toLowerCase().replace(/’/g,"'").replace(/[,.!?–-]/g," ").replace(/\s+/g," ").trim();
 if(!value||denied.test(value))return null;
 const terms=value.split(" ");
 if(terms.length>38||terms.some(word=>!vocabulary.has(word)))return null;
 if(!/\b(?:order|orders|delivery|deliveries|garment|garments|task|tasks|fitting|fittings|appointment|appointments|assignment|assignments|payment|payments|receipt|receipts|finance|inventory|stock|customers|customer|measurement|measurements|costing|cost|quote|quotes|academy|course|courses|training|dashboard|home|board|style|today|tomorrow|week|month|them|those)\b/.test(value))return null;
 // Do not transform or transmit user's original casing or punctuation.
 return value;
}
type IntentOption={label:string;command:string};
const options:Record<string,IntentOption> = Object.create(null);
const topicLabels={orders:"orders",tasks:"tasks",fittings:"fittings",receipts:"recorded payments"} as const;
const periods={today:"today",tomorrow:"tomorrow",overdue:"overdue",week:"this week","next-week":"next week",next7:"in the next 7 days",month:"this month"} as const;
for(const topic of Object.keys(topicLabels) as (keyof typeof topicLabels)[]){
 for(const period of Object.keys(periods) as (keyof typeof periods)[]){
  if(topic==="receipts"&&period!=="today"&&period!=="month")continue;
  const label=topicLabels[topic],when=periods[period];
  const command=topic==="receipts"?`How much money received ${when}?`:period==="overdue"?`How many ${label} are overdue?`:`How many ${label} are due ${when}?`;
  options[`fact_${topic}_${period}`]={label:period==="overdue"?`Check overdue ${label}`:`Check ${label} ${when}`,command};
 }
}
for(const [id,label,command] of [
 ["open_dashboard","Open dashboard","Open dashboard"],["open_orders","Open orders","Open orders"],["open_overdue","Open overdue orders","Show overdue orders"],["open_tasks","Open tasks","Open tasks"],["open_fittings","Open fittings","Open fittings"],["open_customers","Open customers","Open customers"],["open_measurements","Open customer measurements","Open measurements"],["open_board","Open production board","Open production board"],["open_costing","Open costing","Open costing"],["open_finance","Open finance","Open finance"],["open_inventory","Open inventory","Open inventory"],["open_academy","Open Academy","Open academy"],["open_style","Open Style Assist","Open style assist"],["open_followup","Open relevant list","Show them"],
 ["prepare_order","Prepare blank order form","Prepare a new order"],["prepare_order_today","Prepare an order for today","Prepare a new order for today"],["prepare_order_tomorrow","Prepare an order for tomorrow","Prepare a new order for tomorrow"],
 ["prepare_task","Prepare blank task form","Make a task"],["prepare_task_today","Prepare a task for today","Make a task due today"],["prepare_task_tomorrow","Prepare a task for tomorrow","Make a task due tomorrow"],["prepare_fitting","Prepare fitting task","Make a task for a fitting"],["prepare_fitting_today","Prepare fitting task for today","Make a task for a fitting due today"],["prepare_fitting_tomorrow","Prepare fitting task for tomorrow","Make a task for a fitting due tomorrow"],
 ["follow_today","Follow up about today","What about today?"],["follow_tomorrow","Follow up about tomorrow","What about tomorrow?"],["follow_week","Follow up about this week","What about this week?"],["follow_next_week","Follow up about next week","What about next week?"],["follow_month","Follow up about this month","What about this month?"]
]) options[id]={label,command};
export const intentOptions:Readonly<Record<string,IntentOption>>=Object.freeze(options);
export const intentIds=Object.freeze([...Object.keys(intentOptions),"clarify"]);
export function parseIntentId(value:unknown){
 if(value===null||typeof value!=="object"||Array.isArray(value))return null;
 const record=value as {intent?:unknown};
 return Object.keys(record).length===1&&typeof record.intent==="string"&&(record.intent==="clarify"||Object.hasOwn(intentOptions,record.intent))?record.intent:null;
}
export const OPENAI_INTENT_MODEL="gpt-6-luna";
export const PILOT_MAX_CENTS=500;
export const RESERVED_INTENT_CENTS=1; // conservative allowance, not actual invoice amount
export const PLATFORM_INTENT_DAY=50;
export const STUDIO_INTENT_DAY=10;
