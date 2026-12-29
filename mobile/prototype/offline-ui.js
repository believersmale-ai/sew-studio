// Synthetic desktop review only. All records remain in fixture process memory.
const labels={measurement:"Measurement draft",costing:"Costing draft",checklist:"Studio checklist"};
const fields={measurement:{bust:"Bust (in)",waist:"Waist (in)",hip:"Hip (in)",sleeve:"Sleeve (in)"},costing:{material:"Materials (GHS)",labour:"Labour (GHS)",running:"Running costs (GHS)",other:"Other costs (GHS)"},checklist:{measurements:"Measurements checked",fabric:"Fabric prepared",fitting:"Fitting planned",quality:"Quality checklist checked"}};
const create=(tag,text,cls)=>{const node=document.createElement(tag);if(text)node.textContent=text;if(cls)node.className=cls;return node;};
export async function renderOffline(workspace,api){
 if(!api)throw Error("Offline review unavailable");
 const online=await api.online(),rows=await api.list();
 const hero=create("div",null,"workspace-heading");
 hero.append(create("p","LOCAL STUDIO WORK","workspace-kicker"),create("h3","Offline work"),create("p","Routine drafts and sync.","section-note"));
 const connection=create("section",null,"offline-status");
 const badge=create("strong",online?"Connected · demo":"Offline · demo",online?"online-badge":"offline-badge");
 const pending=rows.filter(r=>r.state!=="synced").length;
 const summary=create("p",pending?pending+" draft"+(pending===1?"":"s")+" waiting for review":"All drafts up to date","section-note");
 const toggle=create("button",online?"Simulate offline":"Simulate reconnection","secondary");
 toggle.type="button";toggle.addEventListener("click",()=>action(async()=>api.setOnline(!online)));
 connection.append(badge,summary,toggle);
 const note=create("p","Demo only · Drafts clear on exit · Sync is simulated.","review-label");
 const editor=create("section",null,"offline-editor");
 editor.append(create("h4","New routine draft"));
 const form=create("form");
 const label=create("label","Draft type"),kind=create("select");
 for(const [key,title] of Object.entries(labels)){const o=create("option",title);o.value=key;kind.append(o);}
 label.append(kind);form.append(label);
 const fieldset=create("div",null,"offline-fields");form.append(fieldset);
 function renderFields(){
  fieldset.replaceChildren();
  for(const [key,title] of Object.entries(fields[kind.value])){
   const l=create("label",title),i=create("input");i.name=key;
   if(kind.value==="checklist"){i.type="checkbox";l.className="offline-check";l.prepend(i);}
   else{i.type="number";i.min="0";i.step="0.01";i.max=kind.value==="measurement"?"400":"100000";i.inputMode="decimal";l.append(i);}
   fieldset.append(l);
  }
 }
 kind.addEventListener("change",renderFields);renderFields();
 const save=create("button", "Save draft");save.type="submit";
 form.append(save);editor.append(form);
 const feedback=create("p",null,"review-feedback");feedback.setAttribute("role","status");
 let busy=false;
 async function action(fn){
  if(busy)return;busy=true;
  try{await fn();await renderOffline(workspace,api);}
  catch(error){feedback.textContent=error?.message||"Unable to complete this preview action.";}
  finally{busy=false;}
 }
 form.addEventListener("submit",event=>{
  event.preventDefault();
  const values={};
  for(const input of fieldset.querySelectorAll("input")){
   if(input.type==="checkbox")values[input.name]=input.checked;
   else if(input.value!=="")values[input.name]=input.valueAsNumber;
  }
  action(()=>api.add({kind:kind.value,values}));
 });
 const queue=create("section",null,"offline-queue");
 queue.append(create("h4","Draft queue"));
 if(!rows.length)queue.append(create("p","Your routine drafts will appear here.","section-note"));
 for(const d of rows){
  const card=create("article",null,"draft-card");
  const head=create("div",null,"draft-heading");
  const tag=create("span",d.state==="synced"?"Synced":d.state==="conflict"?"Needs review":"Waiting to sync","draft-tag "+d.state);
  head.append(create("h4",labels[d.kind]),tag);card.append(head);
  const detail=create("p",Object.entries(d.values).map(([k,v])=>fields[d.kind][k]+": "+(typeof v==="boolean"?(v?"Yes":"No"):v)).join(" · "),"section-note");card.append(detail);
  const actions=create("div",null,"draft-actions");
  function button(title,fn,disabled=false){const b=create("button",title,"secondary");b.type="button";b.disabled=disabled;b.addEventListener("click",()=>action(fn));actions.append(b);}
  if(d.state==="pending"){
   button("Sync draft",()=>api.sync({id:d.id}),!online);
   button("Simulate revision conflict",()=>api.stageConflict(d.id),!online);
  }else if(d.state==="conflict"){
   card.append(create("p","Newer server revision. Choose which version to keep.","conflict-note"));
   card.append(create("p","Server: "+Object.entries(d.serverValues).map(([k,v])=>fields[d.kind][k]+": "+(typeof v==="boolean"?(v?"Yes":"No"):v)).join(" · "),"section-note"));
   button("Keep local as separate draft",()=>api.resolve({id:d.id,choice:"keep-copy"}));
   button("Use server revision",()=>api.resolve({id:d.id,choice:"use-server"}));
  }
  if(actions.children.length)card.append(actions);
  queue.append(card);
 }
 workspace.replaceChildren(hero,connection,note,editor,queue,feedback);
}
