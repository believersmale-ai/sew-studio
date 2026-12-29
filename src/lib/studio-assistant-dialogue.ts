import { resolveStudioCommand, type StudioCommand } from "./studio-assistant-commands";
import type { MenuKey } from "./menu-config";
import type { NavigationItem } from "./workspace-navigation";

export const topics = ["orders", "tasks", "fittings", "receipts"] as const;
export const periods = ["today", "tomorrow", "overdue", "week", "next-week", "next7", "month"] as const;
export type Topic = typeof topics[number];
export type Period = typeof periods[number];
export type Fact = {topic:Topic;period:Period};
export type Intent = {kind:"fact";fact:Fact}|{kind:"open";command:StudioCommand;review?:string}|{kind:"clarify";reply:string;context?:Fact};
const labels:Record<Topic,string>={orders:"orders",tasks:"tasks",fittings:"fittings",receipts:"recorded payments"};
const menus:Record<Topic,MenuKey>={orders:"orders",tasks:"tasks",fittings:"fittings",receipts:"payments"};
export const factMenu=(topic:Topic)=>menus[topic];
export const periodLabel:Record<Period,string>={today:"today",tomorrow:"tomorrow",overdue:"overdue",week:"this week (Monday–Sunday)","next-week":"next week (Monday–Sunday)",next7:"in the next 7 days",month:"this month"};
export function ghanaDay(now:Date,offset=0) {const d=new Date(now.getTime()+offset*86400000);return d.toISOString().slice(0,10);}
export function validAssistantDay(value:string|undefined,now=new Date()){return value===ghanaDay(now)||value===ghanaDay(now,1)?value:"";}
export function windowFor(period:Period,now=new Date()) {
 const start=ghanaDay(now),tomorrow=ghanaDay(now,1);
 if(period==="today")return {from:start,to:tomorrow};
 if(period==="tomorrow")return {from:tomorrow,to:ghanaDay(now,2)};
 if(period==="overdue")return {from:null,to:start};
 if(period==="next7")return {from:tomorrow,to:ghanaDay(now,8)};
 if(period==="week"||period==="next-week"){
   const sinceMonday=(now.getUTCDay()+6)%7,offset=period==="next-week"?7:0;
   return {from:ghanaDay(now,offset-sinceMonday),to:ghanaDay(now,offset-sinceMonday+7)};
 }
 const month=start.slice(0,7)+"-01";
 const d=new Date(month+"T00:00:00Z");d.setUTCMonth(d.getUTCMonth()+1);
 return {from:month,to:d.toISOString().slice(0,10)};
}
const clean=(t:string)=>t.toLowerCase().trim().replace(/[’']/g,"").replace(/[?.!]+$/,"").replace(/\s+/g," ");
export function interpretStudio(text:string,last:Fact|null,visible:readonly NavigationItem[],mayWrite:(key:MenuKey)=>boolean,now=new Date()):Intent {
 const message=clean(text);
 const clarify=(reply:string):Intent=>({kind:"clarify",reply});
 // Explicit, bounded local grammar. Never execute text produced by a model, infer a person,
 // navigate arbitrary URLs, or extract a permitted command from a multi-action request.
 if(!message||message.length>240||/[;<>\/\\\n\r]/.test(message)||/\b(delete|remove|cancel|refund|transfer|send|pay|approve|publish|export|password|token|secret|another studio|all studios|then|and then)\b/.test(message))return clarify("I can check your work or open a form for review, but I cannot make that change.");
 if(/^(?:please )?(?:show (?:me )?(?:them|those)|open (?:them|those|the list))$/.test(message)){
   if(!last)return clarify("Which records would you like to open: orders, tasks or fittings?");
   const target=last.topic==="receipts"?"finance":last.topic==="orders"&&last.period==="overdue"?"overdue orders":last.topic==="tasks"&&last.period==="overdue"?"tasks":last.topic;
   const command=resolveStudioCommand(target,visible,mayWrite);
   return command?{kind:"open",command:{...command,...(last.topic==="tasks"&&last.period==="overdue"?{params:{deadline:"overdue"}}:{})},review:"Open the relevant page. You can review its records and filters there."}:clarify("That page is not available to your role.");
 }
 const newOrder=message.match(/^(?:please )?(?:can you |could you )?(?:prepare|start|create|make|open) (?:a |an |the )?(?:new )?order(?: (?:for|due) (today|tomorrow))?$/);
 if(newOrder){const command=resolveStudioCommand("new order",visible,mayWrite);if(!command)return clarify("You do not have permission to prepare a new order.");const date=newOrder[1]?ghanaDay(now,newOrder[1]==="tomorrow"?1:0):undefined;return {kind:"open",command:{...command,params:date?{assistantDeliveryDate:date}:{}},review:date?`Prepare a new order with delivery date ${date}. Choose the customer, garment and price yourself. Nothing will be saved.`:"Open a blank new order form. Nothing will be saved."};}
 const task=message.match(/^(?:please )?(?:can you |could you )?(?:prepare|start|create|make|add) (?:a |the )?(?:new )?task(?: for (?:a |the )?fitting)?(?: (?:for|due) (today|tomorrow))?$/);
 if(task){if(!visible.some(v=>v.to==="tasks"&&!v.params)||!mayWrite("tasks"))return clarify("You do not have permission to prepare a task.");const date=task[1]?ghanaDay(now,task[1]==="tomorrow"?1:0):undefined;const fitting=/for (?:a |the )?fitting/.test(message);return {kind:"open",command:{destination:"tasks",menu:"tasks",label:"New task form",requireWrite:"tasks",params:{assistantNewTask:"1",...(fitting?{assistantTaskTitle:"Fitting"}:{}),...(date?{assistantTaskDueDate:date}:{})}},review:`Prepare ${fitting?"a fitting task":"a new task"}${date?" due "+date:""}. Choose the order and assignee in the form. Nothing will be saved.`};}
 // Existing exact shortcuts remain supported.
 const exact=resolveStudioCommand(text,visible,mayWrite);
 if(exact)return {kind:"open",command:exact};
 // Read-only natural questions. Follow-up period is bounded to one known topic.
 const follow=message.match(/^(?:and |what about |how about |what of )?(today|tomorrow|this month|this week|next week|next 7 days|overdue)$/);
 const period:Period|undefined=/\boverdue\b|\blate\b|\bpast due\b/.test(message)?"overdue":/\btomorrow\b/.test(message)?"tomorrow":/\btoday\b/.test(message)?"today":/\bthis week\b/.test(message)?"week":/\bnext week\b/.test(message)?"next-week":/\bnext 7 days\b/.test(message)?"next7":/\bthis month\b|\bmonthly\b/.test(message)?"month":undefined;
 const words:Topic[]=[];
 if(/\borders?\b|\bdeliveries\b/.test(message))words.push("orders");
 if(/\btasks?\b|\bassignments?\b/.test(message))words.push("tasks");
 if(/\bfittings?\b|\bappointments?\b/.test(message))words.push("fittings");
 if(/\breceipts?\b|\bpayments? received\b|\bmoney (?:did we|have we) receive\b|\bmoney received\b/.test(message))words.push("receipts");
 const topic=follow?last?.topic:words.length===1?words[0]:undefined;
 if(topic&&(follow||/^(?:please )?(?:how many|how much|what|which|are there|do (?:i|we) have|check|count|tell me|can you check|is there)/.test(message))){
   if(!period)return {kind:"clarify",reply:`For ${labels[topic]}, would you like to check today, tomorrow, overdue items or the next 7 days?`,context:{topic,period:"today"}};
   if(topic==="receipts"&&period!=="today"&&period!=="month")return clarify("I can check recorded payments today or this month.");
   if(!visible.some(v=>v.to===menus[topic]&&!v.params))return clarify("You do not have access to that information.");
   return {kind:"fact",fact:{topic,period}};
 }
 if(/^(hi|hello|hey|help|what can you do)$/.test(message))return clarify("Hello. I can check upcoming work, overdue orders, tasks, fittings and authorized receipts, or prepare a form. What would you like to do?");
 return clarify("Try asking how many orders are overdue, what fittings are due tomorrow, or to prepare a new order. For garment advice, open Style Assist and talk to your stylist.");
}
export function factReply(fact:Fact,result:{count:number;amount?:number;currency?:string;asOf:string}) {
 const label=periodLabel[fact.period];
 if(fact.topic==="receipts")return `${result.currency} ${new Intl.NumberFormat("en-GH",{minimumFractionDigits:2,maximumFractionDigits:2}).format(result.amount??0)} in recorded payments ${label} (${result.count} payment records). This is receipts, not profit or booked sales.`;
 const noun=result.count===1?labels[fact.topic].slice(0,-1):labels[fact.topic];
 return fact.period==="overdue"?`You have ${result.count} overdue ${noun} (Ghana time). Say “show them” to open the relevant list.`:`You have ${result.count} ${noun} due ${label} (Ghana time). Say “show them” to open the relevant list.`;
}
