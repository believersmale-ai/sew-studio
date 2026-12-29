import {nativeErrorMessage} from "./workspace-model.js";
const node=(tag,text,cls)=>{const result=document.createElement(tag);if(text!==undefined)result.textContent=text;if(cls)result.className=cls;return result;};
const heading=(title,description)=>{const div=node("div",undefined,"workspace-heading");div.append(node("h3",title),node("p",description,"section-note"));return div;};
const btn=(label,fn,cls)=>{const b=node("button",label,cls);b.type="button";b.addEventListener("click",fn);return b;};
function loading(workspace,title){const status=node("p","Loading…","section-note");status.setAttribute("role","status");workspace.replaceChildren(heading(title,"Read-only"),status);}
function errorView(workspace,title,error,run,retry){if(error.status===401)throw error;const status=node("p",nativeErrorMessage(error),"section-note");status.setAttribute("role","alert");workspace.replaceChildren(heading(title,"Read-only"),status,btn("Retry",()=>run(retry,""),"secondary"));}
function controls(data,offset,load,run){const div=node("div",undefined,"page-controls");if(offset>0)div.append(btn("Previous",()=>run(()=>load(Math.max(0,offset-50)),""),"secondary"));if(Number.isSafeInteger(data.nextOffset)&&data.nextOffset>offset)div.append(btn("Next",()=>run(()=>load(data.nextOffset),""),"secondary"));return div;}
function dateLabel(value,withTime=false){if(!value)return "Not scheduled";const dt=new Date(value);if(!Number.isFinite(dt.getTime()))return String(value);
 return new Intl.DateTimeFormat("en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"Africa/Accra",...(withTime?{hour:"2-digit",minute:"2-digit"}:{})}).format(dt);}
export async function renderBoard(workspace,{read,run,search="",offset=0}){
 const title="Production board";loading(workspace,title);
 const again=(query,index)=>renderBoard(workspace,{read,run,search:query,offset:index});
 try{
  const data=await read("board",{search,offset});if(!Array.isArray(data.orders))throw Error("Invalid board response");
  const filter=node("form",undefined,"studio-view-filter"),label=node("label","Find garment or customer"),input=node("input");input.type="search";input.maxLength=100;input.value=search;label.append(input);const find=node("button","Search");find.type="submit";filter.append(label,find);filter.addEventListener("submit",ev=>{ev.preventDefault();run(()=>again(input.value,0),"");});
  const board=node("div",undefined,"native-board");
  for(const [key,name] of [["waiting","Waiting"],["garment","Garment production"],["quality","Quality control"],["done","Done"],["collected","Collected"]]){
   const col=node("section",undefined,"native-board-column"),rows=data.orders.filter(o=>o.board_stage===key),h=node("h4",name);h.append(node("span",String(rows.length),"native-board-count"));col.append(h);
   for(const order of rows){const card=node("article",undefined,"native-board-card");card.append(node("strong",String(order.garment_design||"Garment")),node("p",String(order.customer_name||"Customer")),node("p",String(order.production_stage||order.status||"Not started"),"section-note"),node("span",dateLabel(order.delivery_date),"stage-pill"));col.append(card);}
   if(!rows.length)col.append(node("p","No orders","section-note"));board.append(col);
  }
  workspace.replaceChildren(heading(title,"Read-only · Current page of studio orders"),filter,board,controls(data,offset,next=>again(search,next),run));
 }catch(error){errorView(workspace,title,error,run,()=>again(search,offset));}
}
export async function renderFittings(workspace,{read,run,range="upcoming",offset=0}){
 const title="Fittings";loading(workspace,title);const again=(nextRange,index)=>renderFittings(workspace,{read,run,range:nextRange,offset:index});
 try{
  const data=await read("fittings",{range,offset});if(!Array.isArray(data.fittings))throw Error("Invalid fitting response");
  const filter=node("div",undefined,"fitting-filter");filter.setAttribute("role","group");filter.setAttribute("aria-label","Fitting date range");
  for(const [key,label] of [["upcoming","Upcoming"],["past","Past"]]){const b=btn(label,()=>run(()=>again(key,0),""),key===range?"":"secondary");b.setAttribute("aria-pressed",String(key===range));filter.append(b);}
  const list=node("section",undefined,"native-fittings-list");
  for(const f of data.fittings){const card=node("article",undefined,"native-fitting-card");card.append(node("strong",dateLabel(f.date,true)),node("h4",String(f.garment_design||"Fitting")),node("p",String(f.customer_name||"Customer")),node("span",String(f.status||"Scheduled"),"stage-pill"));list.append(card);}
  if(!data.fittings.length)list.append(node("p",range==="past"?"No past fittings":"No upcoming fittings","section-note"));
  workspace.replaceChildren(heading(title,"Read-only · Times in Ghana"),filter,list,controls(data,offset,next=>again(range,next),run));
 }catch(error){errorView(workspace,title,error,run,()=>again(range,offset));}
}
