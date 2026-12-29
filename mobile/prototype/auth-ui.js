import {createDeviceSession} from "./device-session.js";
import {createSessionClient} from "./session-client.js";
import {workspaceModel,nativeErrorMessage} from "./workspace-model.js";
import {desktopReview,desktopConnected,requestNative} from "./platform.js";
import {renderOffline} from "./offline-ui.js";
import {createIdleController,createActivityReporter} from "./session-idle.js";
import {renderBoard,renderFittings} from "./operational-ui.js";
const el = id => document.getElementById(id);
try {
  const storage = createDeviceSession();
  const client = createSessionClient(storage,requestNative);
  const desktop = desktopReview(),connectedDesktop=desktopConnected();
  if(connectedDesktop){el("account-links").hidden=true;document.querySelector(".recovery").hidden=true;}
  if (desktop) {
    document.body.classList.add("desktop-review");
    el("email").value="review@example.invalid";
    el("password").value="review-only";
    const notice=document.createElement("p");notice.className="review-label";notice.textContent="Design review · Fictional data only · No live connection";el("auth").prepend(notice);
    el("auth-heading").textContent="Open demo studio";
    document.querySelector(".intro").textContent="Use the sample atelier.";
    el("account-links").replaceChildren();
    el("account-links").hidden=true;
    document.querySelector(".recovery").hidden=true;
    el("resume").hidden=true;
    const reconnect=document.createElement("button");reconnect.type="button";reconnect.className="secondary";reconnect.id="demo-reconnect";reconnect.hidden=true;reconnect.textContent="Reconnect demo";reconnect.addEventListener("click",async()=>{await desktop.reconnectDemo?.();reconnect.hidden=true;el("auth-status").textContent="Demo connected. Sign in again.";});el("resume").after(reconnect);
  }
  storage.biometricAvailability().then(result=>{el('biometric-option').hidden=result.available!==true;}).catch(()=>{});
  const form = el("login"), status = el("auth-status"), resume = el("resume"), logout = el("logout");
  let busy = false;
  let idleLocked=false,locking=false;
  const toggle = el("password-toggle"), password = el("password"),mfa=el("mfa-code"),mfaOption=el("mfa-option");
  const showMfa=value=>{mfaOption.hidden=!value;mfa.required=value;mfa.value="";};
  toggle.addEventListener("click",()=>{
    const visible = password.type === "password";
    password.type = visible ? "text" : "password";
    toggle.textContent = visible ? "Hide" : "Show";
    toggle.setAttribute("aria-pressed",String(visible));
  });
  async function run(action, success) {
    if(busy||locking) return;
    busy = true;
    status.textContent = "Please wait…";
    el("auth").setAttribute("aria-busy","true");
    for(const button of el("auth").querySelectorAll("button")) button.disabled=true;
    try { await action(); if(idleLocked){clearWorkspace();resume.hidden=true;}else status.textContent=success; }
    catch(error) {
      if(error.status===401) { idle.stop(); activity.stop(); clearWorkspace(); if(idleLocked)resume.hidden=true; await storage.clear().catch(()=>{}); }
      else if(error.status===403) { workspace.replaceChildren(); }
      if(["mfa_required","mfa_invalid","mfa_throttled","mfa_unavailable"].includes(error.code)){
        showMfa(true);
        status.textContent=error.code==="mfa_required"?"Enter your authenticator or unused recovery code. Re-enter your password.":error.code==="mfa_invalid"?"Verification code not accepted. Try again.":error.code==="mfa_throttled"?"Too many verification attempts. Try again later.":"Verification unavailable. Please try again later.";
      }else if(!idleLocked)status.textContent=nativeErrorMessage(error);
    }
    finally {
      busy=false;
      el("auth").setAttribute("aria-busy","false");
      password.type="password"; toggle.textContent="Show"; toggle.setAttribute("aria-pressed","false");
      el("password").value="";mfa.value="";
      for(const button of el("auth").querySelectorAll("button")) button.disabled=button.dataset.planned==="true";
    }
  }
  const moreMenu=document.createElement("button");moreMenu.type="button";moreMenu.className="more-menu";moreMenu.setAttribute("aria-label","More tools");moreMenu.hidden=true;
  const menuIcon=document.createElementNS("http://www.w3.org/2000/svg","svg");menuIcon.setAttribute("viewBox","0 0 24 24");menuIcon.setAttribute("aria-hidden","true");menuIcon.setAttribute("stroke","currentColor");menuIcon.setAttribute("fill","none");menuIcon.setAttribute("stroke-width","2");menuIcon.setAttribute("stroke-linecap","round");
  const menuPath=document.createElementNS("http://www.w3.org/2000/svg","path");menuPath.setAttribute("d","M4 6h16M4 12h16M4 18h16");menuIcon.append(menuPath);moreMenu.append(menuIcon);document.querySelector(".brand").prepend(moreMenu);
  const workspace = document.createElement("section");
  workspace.id = "workspace";
  workspace.hidden = true;
  workspace.setAttribute("aria-label","Studio workspace");
  logout.before(workspace);
  const nav=document.createElement("nav");
  nav.setAttribute("aria-label","Main navigation");
  nav.className="workspace-nav";
  nav.hidden=true;
  logout.after(nav);
  function clearWorkspace(){
    nav.hidden=true;nav.replaceChildren();moreMenu.hidden=true;moreMenu.onclick=null;
    workspace.hidden=true;workspace.replaceChildren();
    form.hidden=false;resume.hidden=Boolean(desktop);logout.hidden=true;el("account-links").hidden=Boolean(desktop||connectedDesktop);
  }
  const warning=document.createElement("div");warning.className="idle-overlay";warning.hidden=true;
  warning.setAttribute("role","alertdialog");warning.setAttribute("aria-modal","true");warning.setAttribute("aria-labelledby","idle-title");
  const warningPanel=document.createElement("section");warningPanel.className="idle-dialog";
  const idleTitle=document.createElement("h3");idleTitle.id="idle-title";idleTitle.textContent="Still working?";
  const idleNote=document.createElement("p");idleNote.textContent="For your security, Sewsiness locks after 20 minutes of inactivity. Save any unfinished work.";
  const stay=document.createElement("button");stay.type="button";stay.textContent="Stay signed in";
  const exit=document.createElement("button");exit.type="button";exit.className="secondary";exit.textContent="Sign out now";
  warningPanel.append(idleTitle,idleNote,stay,exit);warning.append(warningPanel);document.body.append(warning);
  function hideWarning(){warning.hidden=true;el("auth").inert=false;document.querySelector(".brand").inert=false;}
  const idle=createIdleController({
    onWarn(){warning.hidden=false;el("auth").inert=true;document.querySelector(".brand").inert=true;stay.focus();},
    onContinue:hideWarning,
    onLock:()=>lockForInactivity()
  });
  async function lockForInactivity(){
    idleLocked=true;locking=true;idle.stop();activity.stop();hideWarning();showMfa(false);clearWorkspace();
    resume.hidden=true;status.textContent="Session locked after inactivity. Sign in again to continue.";
    if(desktop && el("demo-reconnect"))el("demo-reconnect").hidden=false;
    const inputs=form.querySelectorAll("button,input");for(const item of inputs)item.disabled=true;
    try{
      if(desktop?.prepareIdleLock)await desktop.prepareIdleLock();
      // Explicit local clear + request to revoke; when offline the local lock still
      // takes effect. No passive refresh counts as user activity.
      await client.logout();
    }catch{await storage.clear().catch(()=>{});}
    finally{locking=false;for(const item of inputs)item.disabled=false;}
  }
  const activity=createActivityReporter({send:async stillCurrent=>{
      if(!stillCurrent()||!idle.status().active||idleLocked||locking||!navigator.onLine)return;
      const response=await requestNative("https://www.sewsiness.com/api/native/activity",{method:"POST",credentials:"omit",cache:"no-store",redirect:"error",headers:{"Content-Type":"application/json",Authorization:"Bearer "+await client.access()},body:"{}",signal:AbortSignal.timeout(10000)});
      if(stillCurrent()&&[401,403].includes(response.status)&&idle.status().active&&!idleLocked)void lockForInactivity();
    }});
  for(const type of ["pointerdown","keydown","touchstart","wheel"])document.addEventListener(type,event=>{if(idle.activity(event))activity.deliberate();},{capture:true,passive:true});
  document.addEventListener("visibilitychange",()=>idle.check());window.addEventListener("focus",()=>idle.check());
  stay.addEventListener("click",event=>{if(idle.stay(event))activity.deliberate();});
  exit.addEventListener("click",()=>{idle.stop();activity.stop();hideWarning();run(async()=>{clearWorkspace();await client.logout();},"Signed out.");});
  function markActive(key){
    logout.hidden=key!=="more";
    if(key==="more")moreMenu.setAttribute("aria-current","page");else moreMenu.removeAttribute("aria-current");
    for(const button of nav.querySelectorAll("button")) {
      if(button.dataset.tab===key) button.setAttribute("aria-current","page");
      else button.removeAttribute("aria-current");
    }
  }
  function configureNavigation(data){
    const model=workspaceModel(data);
    const actions={dashboard:signedIn,customers:()=>showCustomers(),orders:()=>showOrders(),board:()=>showBoard(),fittings:()=>showFittings(),more:()=>showMore(data),offline:()=>renderOffline(workspace,desktop.offline)};
    const icons={dashboard:"M3 11l9-8 9 8M5.5 10v10h13V10M10 20v-6h4v6",customers:"M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 20v-1a7 7 0 0 1 7-5h2a7 7 0 0 1 7 5v1",orders:"M6 3h12l2 4v14H4V7l2-4ZM4 8h16M9 12h6M9 16h6",more:"M4 12h1M11.5 12h1M19 12h1",offline:"M4 12a8 8 0 0 1 16 0M7 15a5 5 0 0 1 10 0M10 18a2 2 0 0 1 4 0M12 21h.1",board:"M4 4h16v16H4zM9 4v16M15 4v16M4 10h5M15 10h5",fittings:"M4 7h16v13H4zM7 4v5M17 4v5M4 11h16M9 15h2M14 15h2"};
    nav.replaceChildren();
    const toggleSidebar=document.createElement("button");toggleSidebar.type="button";toggleSidebar.className="sidebar-toggle";toggleSidebar.setAttribute("aria-controls","native-sidebar-tools");
    const collapseIcon=document.createElementNS("http://www.w3.org/2000/svg","svg");collapseIcon.setAttribute("viewBox","0 0 24 24");collapseIcon.setAttribute("aria-hidden","true");collapseIcon.setAttribute("fill","none");collapseIcon.setAttribute("stroke","currentColor");collapseIcon.setAttribute("stroke-width","1.8");
    const collapsePath=document.createElementNS("http://www.w3.org/2000/svg","path");collapseIcon.append(collapsePath);const collapseLabel=document.createElement("span");toggleSidebar.append(collapseIcon,collapseLabel);
    function syncSidebar(){const collapsed=document.body.classList.contains("sidebar-collapsed");toggleSidebar.setAttribute("aria-expanded",String(!collapsed));toggleSidebar.setAttribute("aria-label",collapsed?"Expand menu":"Collapse menu");toggleSidebar.title=collapsed?"Expand menu":"Collapse menu";collapseLabel.textContent=collapsed?"Expand":"Collapse";collapsePath.setAttribute("d",collapsed?"M4 4h16v16H4zM9 4v16M13 8l4 4-4 4":"M4 4h16v16H4zM9 4v16M17 8l-4 4 4 4");}
    toggleSidebar.addEventListener("click",()=>{document.body.classList.toggle("sidebar-collapsed");syncSidebar();});syncSidebar();nav.append(toggleSidebar);
    const core=document.createElement("div");core.className="nav-core";nav.append(core);
    const tabs=model.tabs.filter(tab=>tab.key!=="more");

    if(desktop)tabs.push({key:"offline",label:"Offline work"});
    for(const {key,label,planned} of tabs){
      const button=document.createElement("button");
      button.type="button";button.dataset.tab=key;button.title=label;button.setAttribute("aria-label",label);
      const icon=document.createElementNS("http://www.w3.org/2000/svg","svg");icon.setAttribute("class","nav-symbol");icon.setAttribute("aria-hidden","true");icon.setAttribute("viewBox","0 0 24 24");icon.setAttribute("fill","none");icon.setAttribute("stroke","currentColor");icon.setAttribute("stroke-width","1.8");icon.setAttribute("stroke-linejoin","round");icon.setAttribute("stroke-linecap","round");
      const path=document.createElementNS("http://www.w3.org/2000/svg","path");path.setAttribute("d",icons[key]);icon.append(path);
      const text=document.createElement("span");text.textContent=label;
      button.append(icon,text);
      if(planned){button.disabled=true;button.dataset.planned="true";button.setAttribute("aria-label",label+" (planned)");const flag=document.createElement("small");flag.textContent="Planned";button.append(flag);}
      else button.addEventListener("click",()=>run(async()=>{await actions[key]();markActive(key);},""));
      core.append(button);
    }
    const extras=document.createElement("div");extras.id="native-sidebar-tools";extras.className="nav-extra";
    const groups=new Map();
    for(const item of model.unsupported){
      if(!groups.has(item.section))groups.set(item.section,[]);
      groups.get(item.section).push(item);
    }
    const groupIcons={Money:"M3 6h18v12H3zM3 10h18M15 14h3",Learning:"M4 5h7v15H4zM13 5h7v15h-7z",People:"M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 20v-1a7 7 0 0 1 7-5h2a7 7 0 0 1 7 5v1",Admin:"M4 5h16M4 12h16M4 19h16M8 3v4M16 10v4M10 17v4",Clients:"M4 4h16v16H4zM7 9h10M7 15h10",Studio:"M5 5h14v14H5zM9 9h6v6H9z",Work:"M4 8h16v12H4zM9 8V4h6v4"};
    for(const [section,items] of groups){
      const group=document.createElement("section");group.className="nav-group";
      const title=document.createElement("h4");title.textContent=section;group.append(title);
      for(const item of items){
        const button=document.createElement("button");button.type="button";button.disabled=true;button.dataset.planned="true";button.title=item.label+" (planned)";button.setAttribute("aria-label",item.label+" (planned)");
        const icon=document.createElementNS("http://www.w3.org/2000/svg","svg");icon.setAttribute("class","nav-symbol");icon.setAttribute("aria-hidden","true");icon.setAttribute("viewBox","0 0 24 24");icon.setAttribute("fill","none");icon.setAttribute("stroke","currentColor");icon.setAttribute("stroke-width","1.7");icon.setAttribute("stroke-linejoin","round");
        const path=document.createElementNS("http://www.w3.org/2000/svg","path");path.setAttribute("d",groupIcons[section]||groupIcons.Studio);icon.append(path);
        const text=document.createElement("span");text.textContent=item.label;const flag=document.createElement("small");flag.textContent="Planned";
        button.append(icon,text,flag);group.append(button);
      }
      extras.append(group);
    }
    nav.append(extras);
    nav.hidden=false;
    moreMenu.hidden=false;moreMenu.onclick=()=>run(()=>showMore(data),"");
    markActive("dashboard");
  }
  function showMore(data){
    const model=workspaceModel(data);
    const heading=document.createElement("h3");heading.textContent="Studio tools";
    const note=document.createElement("p");note.className="section-note";note.textContent="Additional studio tools not available in this native build.";
    const list=document.createElement("ul");list.className="tool-list";
    for(const item of model.unsupported){
      const li=document.createElement("li");
      const label=document.createElement("span");label.textContent=item.label;
      const badge=document.createElement("span");badge.className="pending-badge";badge.textContent="Planned";
      li.append(label,badge);list.append(li);
    }
    if(!model.unsupported.length)note.textContent="No additional tools are available for your role.";
    const role=document.createElement("p");role.className="section-note";role.textContent=model.name+" · "+model.role;
    const message=document.createElement("p");message.className="section-note";message.textContent="Studio switching is not yet supported on this device.";
    workspace.replaceChildren(heading,role,note,list,message);
    markActive("more");
  }
  function showCustomerEditor(customer,search,offset){
    if(busy)return;
    const editing=Boolean(customer?.id);
    const heading=document.createElement("h3");heading.textContent=editing?"Edit customer":"Add customer";
    const back=document.createElement("button");back.type="button";back.textContent="Cancel";
    back.addEventListener("click",()=>run(()=>editing?showCustomerProfile(customer.id,search,offset):showCustomers(search,offset),"Customers loaded."));
    const entry=document.createElement("form");
    const fields={};
    for(const [key,label,type,max] of [["name","Full name","text",200],["phone","Phone","tel",40],["email","Email","email",254],["whatsapp","WhatsApp","tel",40],["city","City","text",120],["country","Country","text",120]]){
      const wrapper=document.createElement("label");wrapper.textContent=label;
      const input=document.createElement("input");input.type=type;input.maxLength=max;input.required=key==="name";input.value=String(customer?.[key]??"");
      wrapper.append(input);entry.append(wrapper);fields[key]=input;
    }
    const feedback=document.createElement("p");feedback.setAttribute("role","status");
    const save=document.createElement("button");save.type="submit";save.textContent="Save customer";entry.append(save,feedback);
    let uncertain=false;
    entry.addEventListener("submit",event=>{
      event.preventDefault();if(busy||uncertain)return;
      const body=Object.fromEntries(Object.entries(fields).map(([key,input])=>[key,input.value.trim()]));
      feedback.textContent="";
      if(!body.name){feedback.textContent="Enter the customer name.";return;}
      if(editing)body.id=customer.id;
      run(async()=>{
        for(const control of entry.elements)control.disabled=true;
        let saved=false;
        try{
          const token=await client.access();
          uncertain=true;
          const response=await requestNative("https://www.sewsiness.com/api/native/customer-save",{
            method:"POST",credentials:"omit",cache:"no-store",redirect:"error",
            headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},
            body:JSON.stringify(body),signal:AbortSignal.timeout(15000)
          });
          if(response.status!==(editing?200:201)){
            if([400,401,403,404].includes(response.status))uncertain=false;
            feedback.textContent=response.status===403?"Your studio cannot save customers.":uncertain?"Save not confirmed. Return to the directory and check before retrying.":"Customer details could not be saved. Check your entries.";
            const error=new Error("Customer save failed");error.status=response.status;throw error;
          }
          saved=true;save.remove();feedback.textContent="Customer saved.";
          const result=await response.json();
          if(typeof result.customer?.id!=="string")throw new Error("Invalid response");
          await showCustomerProfile(result.customer.id,search,offset);
        }catch(error){
          if(!feedback.textContent)feedback.textContent=saved?"Customer saved. Return to the directory to view it.":uncertain?"Save not confirmed. Check the directory before retrying.":"Unable to authenticate. Try again.";
          throw error;
        }finally{
          if(!saved&&!uncertain)for(const control of entry.elements)control.disabled=false;
        }
      },"Customer saved.");
    });
    workspace.replaceChildren(back,heading,entry);
  }
  function showQuickMeasurements(customerId,search,offset){
    if(busy) return;
    const heading=document.createElement("h3");heading.textContent="Quick Measurements";
    const back=document.createElement("button");back.type="button";back.textContent="Cancel";
    back.addEventListener("click",()=>run(()=>showCustomerProfile(customerId,search,offset),"Customer profile loaded."));
    const entry=document.createElement("form");
    const unit=document.createElement("select");
    for(const [value,name] of [["cm","Centimetres"],["in","Inches"]]){
      const option=document.createElement("option");option.value=value;option.textContent=name;unit.append(option);
    }
    const unitLabel=document.createElement("label");unitLabel.textContent="Measurement unit";unitLabel.append(unit);entry.append(unitLabel);
    const fields={};
    for(const [key,name] of Object.entries({bust:"Bust",waist:"Waist",hip:"Hip",shoulder:"Shoulder",length:"Garment length",sleeve:"Sleeve",inseam:"Inseam",neck:"Neck",height:"Height",acrossBack:"Across back",upperArm:"Upper arm",wrist:"Wrist",thigh:"Thigh",outseam:"Outseam"})){
      const label=document.createElement("label");label.textContent=name;
      const input=document.createElement("input");input.type="number";input.inputMode="decimal";input.min="0.01";input.step="any";input.max="1000";label.append(input);entry.append(label);fields[key]=input;
    }
    unit.value="in";
    for(const input of Object.values(fields)) input.max="393.700787";
    let previousUnit="in";
    unit.addEventListener("change",()=>{
      for(const input of Object.values(fields)){
        if(input.value!=="" && Number.isFinite(input.valueAsNumber)) input.value=String(Math.round(input.valueAsNumber*(previousUnit==="cm"?1/2.54:2.54)*10000)/10000);
        input.max=unit.value==="cm"?"1000":"393.700787";
      }
      previousUnit=unit.value;
    });
    const notesLabel=document.createElement("label");notesLabel.textContent="Notes";
    const notes=document.createElement("textarea");notes.maxLength=1000;notesLabel.append(notes);entry.append(notesLabel);
    const save=document.createElement("button");save.type="submit";save.textContent="Save draft measurements";entry.append(save);
    const feedback=document.createElement("p");feedback.setAttribute("role","status");entry.append(feedback);
    entry.addEventListener("submit",event=>{
      event.preventDefault();if(busy)return;
      const body={customerId,unit:"cm",notes:notes.value};
      for(const [key,input] of Object.entries(fields)){
        if(input.value==="")continue;
        const value=input.valueAsNumber*(unit.value==="in"?2.54:1);
        if(!Number.isFinite(value)||value<=0||value>1000){feedback.textContent="Check "+key+" measurement.";return;}
        body[key]=Math.round(value*10000)/10000;
      }
      if(!Object.keys(fields).some(key=>key in body)){feedback.textContent="Enter at least one measurement.";return;}
      run(async()=>{
        for(const control of entry.elements)control.disabled=true;
        let saved=false;
        try{
          const response=await requestNative("https://www.sewsiness.com/api/native/measurement-create",{
            method:"POST",credentials:"omit",cache:"no-store",redirect:"error",
            headers:{"Content-Type":"application/json",Authorization:"Bearer "+await client.access()},
            body:JSON.stringify(body),signal:AbortSignal.timeout(15000)
          });
          if(response.status!==201){feedback.textContent=response.status===403?"Saving is not permitted for this studio.":"Save not confirmed. Check measurement history before retrying.";const error=new Error("Save not confirmed");error.status=response.status;throw error;}
          saved=true;
          feedback.textContent="Draft saved.";
          save.remove();
          await showCustomerProfile(customerId,search,offset);
        }catch(error){
          if(!saved)feedback.textContent=feedback.textContent||"Save not confirmed. Check history before retrying.";
          throw error;
        }finally{if(!saved)for(const control of entry.elements)control.disabled=false;}
      },"Draft measurement saved.");
    });
    workspace.replaceChildren(back,heading,entry);
  }
  async function showMeasurement(id,customerId,search,offset){
    const response=await requestNative("https://www.sewsiness.com/api/native/measurement-detail",{
      method:"POST",credentials:"omit",cache:"no-store",redirect:"error",
      headers:{"Content-Type":"application/json",Authorization:"Bearer "+await client.access()},
      body:JSON.stringify({id,customerId}),signal:AbortSignal.timeout(15000)
    });
    if(!response.ok){const error=new Error("Measurement unavailable");error.status=response.status;throw error;}
    const {measurement}=await response.json();
    if(!measurement || typeof measurement!=="object") throw new Error("Invalid measurement");
    const back=document.createElement("button");back.type="button";back.textContent="Back to customer";
    back.addEventListener("click",()=>run(()=>showCustomerProfile(customerId,search,offset),"Customer profile loaded."));
    const heading=document.createElement("h3");heading.textContent="Measurement details";
    const details=document.createElement("dl");
    for(const [key,label] of Object.entries({bust:"Bust",waist:"Waist",hip:"Hip",shoulder:"Shoulder",length:"Length",sleeve:"Sleeve",inseam:"Inseam",neck:"Neck",height:"Height",acrossBack:"Across back",upperArm:"Upper arm",wrist:"Wrist",thigh:"Thigh",outseam:"Outseam"})){
      const value=measurement[key];
      if(value===null || value===undefined || value==="") continue;
      const dt=document.createElement("dt");dt.textContent=label;
      const dd=document.createElement("dd");dd.textContent=String(value)+" "+(measurement.unit==="cm"?"cm":measurement.unit==="in"?"in":"");
      details.append(dt,dd);
    }
    if(!details.children.length){const empty=document.createElement("p");empty.textContent="No core measurements recorded.";workspace.replaceChildren(back,heading,empty);}
    else workspace.replaceChildren(back,heading,details);
  }
  async function showCustomerProfile(id,search,offset){
    const response=await requestNative("https://www.sewsiness.com/api/native/customer-profile",{
      method:"POST",credentials:"omit",cache:"no-store",redirect:"error",
      headers:{"Content-Type":"application/json",Authorization:"Bearer "+await client.access()},
      body:JSON.stringify({id}),signal:AbortSignal.timeout(15000)
    });
    if(!response.ok){const error=new Error("Profile unavailable");error.status=response.status;throw error;}
    const data=await response.json();
    if(!data.customer || !Array.isArray(data.measurements)) throw new Error("Invalid profile");
    const back=document.createElement("button");back.type="button";back.textContent="Back to customers";
    back.addEventListener("click",()=>run(()=>showCustomers(search,offset),"Customer directory loaded."));
    const heading=document.createElement("h3");heading.textContent=String(data.customer.name??"Customer");
    const details=document.createElement("dl");
    for(const [key,label] of Object.entries({phone:"Phone",email:"Email",whatsapp:"WhatsApp",city:"City",country:"Country",status:"Status"})){
      const dt=document.createElement("dt");dt.textContent=label;
      const dd=document.createElement("dd");dd.textContent=String(data.customer[key]??"Not recorded");
      details.append(dt,dd);
    }
    function history(title,rows,format){
      const section=document.createElement("section");
      const h=document.createElement("h4");h.textContent=title;section.append(h);
      const list=document.createElement("ul");
      for(const row of rows){const li=document.createElement("li");li.textContent=format(row);list.append(li);}
      if(!rows.length){const li=document.createElement("li");li.textContent="No records found.";list.append(li);}
      section.append(list);return section;
    }
    const measurements=history("Measurement history",[],()=> "");
    const measurementList=measurements.querySelector("ul");
    if(data.measurements.length) measurementList.replaceChildren();
    for(const row of data.measurements){
      const li=document.createElement("li");
      const button=document.createElement("button");button.type="button";
      button.textContent=String(row.date_taken??"Measurement");
      button.addEventListener("click",()=>run(()=>showMeasurement(row.id,id,search,offset),"Measurement loaded."));
      li.append(button);measurementList.append(li);
    }
    const add=document.createElement("button");add.type="button";add.textContent="Quick Measurements";
    add.addEventListener("click",()=>showQuickMeasurements(id,search,offset));
    const edit=document.createElement("button");edit.type="button";edit.textContent="Edit profile";
    edit.addEventListener("click",()=>showCustomerEditor(data.customer,search,offset));
    workspace.replaceChildren(back,heading,details,edit,add,measurements);
    if(Array.isArray(data.orders)) workspace.append(history("Order history",data.orders,row=>String(row.garment_design??"Garment")+" — "+String(row.order_date??"")));
  }
  async function showCustomers(search="",offset=0){
    const response=await requestNative("https://www.sewsiness.com/api/native/customers",{
      method:"POST",credentials:"omit",cache:"no-store",redirect:"error",
      headers:{"Content-Type":"application/json",Authorization:"Bearer "+await client.access()},
      body:JSON.stringify({search,offset}),signal:AbortSignal.timeout(15000)
    });
    if(!response.ok){const error=new Error("Directory unavailable");error.status=response.status;throw error;}
    const data=await response.json();
    if(!Array.isArray(data.customers)) throw new Error("Invalid directory");
    const heading=document.createElement("h3");heading.textContent="Customers";
    const label=document.createElement("label");label.textContent="Search customers";
    const input=document.createElement("input");input.type="search";input.maxLength=100;input.value=search;label.append(input);
    const find=document.createElement("button");find.type="button";find.textContent="Search";
    find.addEventListener("click",()=>run(()=>showCustomers(input.value,0),"Search complete."));
    const list=document.createElement("ul");
    for(const customer of data.customers){
      const row=document.createElement("li");
      const button=document.createElement("button");
      button.type="button";
      button.textContent=String(customer.name??"")+" — "+String(customer.status??"");
      button.addEventListener("click",()=>run(()=>showCustomerProfile(customer.id,search,offset),"Customer profile loaded."));
      row.append(button);
      list.append(row);
    }
    if(!data.customers.length){const empty=document.createElement("li");empty.textContent="No customers found.";list.append(empty);}
    const controls=document.createElement("div");
    if(offset>0){const previous=document.createElement("button");previous.textContent="Previous";previous.addEventListener("click",()=>run(()=>showCustomers(search,Math.max(0,offset-50)),"Page loaded."));controls.append(previous);}
    if(Number.isSafeInteger(data.nextOffset)&&data.nextOffset>offset){const next=document.createElement("button");next.textContent="Next";next.addEventListener("click",()=>run(()=>showCustomers(search,data.nextOffset),"Page loaded."));controls.append(next);}
    const add=document.createElement("button");add.type="button";add.textContent="Add customer";
    add.addEventListener("click",()=>showCustomerEditor(null,search,offset));
    list.className="directory-list";
    workspace.replaceChildren(heading,add,label,find,list,controls);
    markActive("customers");
  }
  async function showOrders(search="",offset=0){
    const response=await requestNative("https://www.sewsiness.com/api/native/orders",{
      method:"POST",credentials:"omit",cache:"no-store",redirect:"error",
      headers:{"Content-Type":"application/json",Authorization:"Bearer "+await client.access()},
      body:JSON.stringify({search,offset}),signal:AbortSignal.timeout(15000)
    });
    if(!response.ok){const error=new Error("Orders unavailable");error.status=response.status;throw error;}
    const data=await response.json();
    if(!Array.isArray(data.orders))throw new Error("Invalid order directory");
    const heading=document.createElement("h3");heading.textContent="Orders";
    const filter=document.createElement("form");
    const label=document.createElement("label");label.textContent="Search by customer or garment";
    const input=document.createElement("input");input.type="search";input.maxLength=100;input.value=search;label.append(input);
    const find=document.createElement("button");find.type="submit";find.textContent="Search";
    filter.append(label,find);filter.addEventListener("submit",event=>{event.preventDefault();run(()=>showOrders(input.value,0),"Orders loaded.");});
    const list=document.createElement("section");
    for(const order of data.orders){
      const card=document.createElement("article");card.className="order-card";
      const title=document.createElement("h4");title.textContent=String(order.garment_design??"Garment");
      const customer=document.createElement("p");customer.textContent=String(order.customer_name??"Customer");
      const details=document.createElement("dl");
      for(const [key,label] of Object.entries({status:"Status",priority:"Priority",order_date:"Order date",delivery_date:"Delivery date"})){
        const dt=document.createElement("dt");dt.textContent=label;
        const dd=document.createElement("dd");dd.textContent=String(order[key]??"Not set");details.append(dt,dd);
      }
      card.append(title,customer,details);list.append(card);
    }
    if(!data.orders.length){const empty=document.createElement("p");empty.textContent="No matching orders.";list.append(empty);}
    const controls=document.createElement("div");
    if(offset>0){const previous=document.createElement("button");previous.type="button";previous.textContent="Previous";previous.addEventListener("click",()=>run(()=>showOrders(search,Math.max(0,offset-50)),"Orders loaded."));controls.append(previous);}
    if(Number.isSafeInteger(data.nextOffset)&&data.nextOffset>offset){const next=document.createElement("button");next.type="button";next.textContent="Next";next.addEventListener("click",()=>run(()=>showOrders(search,data.nextOffset),"Orders loaded."));controls.append(next);}
    list.className="order-list";
    workspace.replaceChildren(heading,filter,list,controls);
    markActive("orders");
  }
  async function readStudio(endpoint,body){
    const response=await requestNative("https://www.sewsiness.com/api/native/"+endpoint,{
      method:"POST",credentials:"omit",cache:"no-store",redirect:"error",headers:{"Content-Type":"application/json",Authorization:"Bearer "+await client.access()},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)
    });
    if(!response.ok){const error=new Error("Studio view unavailable");error.status=response.status;throw error;}
    return response.json();
  }
  function showBoard(search="",offset=0){markActive("board");return renderBoard(workspace,{read:readStudio,run,search,offset});}
  function showFittings(range="upcoming",offset=0){markActive("fittings");return renderFittings(workspace,{read:readStudio,run,range,offset});}
  async function signedIn(){
    const access = await client.access();
    const response = await requestNative("https://www.sewsiness.com/api/native/workspace", {
      method:"POST", credentials:"omit", cache:"no-store", redirect:"error",
      headers:{"Content-Type":"application/json",Authorization:"Bearer "+access},
      body:"{}",signal:AbortSignal.timeout(15000)
    });
    if(!response.ok){const error=new Error("Workspace unavailable");error.status=response.status;throw error;}
    const data=await response.json();
    const model=workspaceModel(data);
    const hero=document.createElement("div");hero.className="workspace-heading";
    const kicker=document.createElement("p");kicker.className="workspace-kicker";kicker.textContent="STUDIO WORKSPACE";
    const heading=document.createElement("h3");heading.textContent=model.name;
    const role=document.createElement("p");role.className="section-note";role.textContent=model.role+" · Current studio";
    hero.append(kicker,heading,role);
    const shortcuts=document.createElement("section");shortcuts.className="quick-links";
    const quickHeading=document.createElement("h4");quickHeading.textContent="Quick access";
    shortcuts.append(quickHeading);
    const cardGrid=document.createElement("div");cardGrid.className="quick-grid";
    const actions={customers:()=>showCustomers(),orders:()=>showOrders()};
    for(const tab of model.tabs){
      if(!actions[tab.key]) continue;
      const button=document.createElement("button");button.type="button";button.textContent=tab.label;
      button.addEventListener("click",()=>run(actions[tab.key],""));
      cardGrid.append(button);
    }
    if(model.tabs.some(tab=>tab.key==="customers")){
      const add=document.createElement("button");add.type="button";add.textContent="Add customer";
      add.addEventListener("click",()=>{showCustomerEditor(null,"",0);markActive("customers");});cardGrid.append(add);
    }
    if(desktop){
      const drafts=document.createElement("button");drafts.type="button";drafts.textContent="Offline work";
      drafts.addEventListener("click",()=>run(async()=>{await renderOffline(workspace,desktop.offline);markActive("offline");},""));cardGrid.append(drafts);
    }
    if(!cardGrid.children.length){const note=document.createElement("p");note.className="section-note";note.textContent="No additional native tools are available for your role.";cardGrid.append(note);}
    shortcuts.append(cardGrid);
    const metrics=document.createElement("section");
    metrics.setAttribute("aria-label","Studio statistics");
    if(model.hasDashboard){
      try {
        const result=await requestNative("https://www.sewsiness.com/api/native/dashboard",{
          method:"POST",credentials:"omit",cache:"no-store",redirect:"error",
          headers:{"Content-Type":"application/json",Authorization:"Bearer "+await client.access()},
          body:"{}",signal:AbortSignal.timeout(15000)
        });
        if(!result.ok) {const error=new Error("Statistics unavailable");error.status=result.status;throw error;}
        const payload=await result.json();
        if(!Array.isArray(payload.metrics)) throw new Error("Invalid statistics");
        for(const metric of payload.metrics){
          if(typeof metric.label!=="string" || !Number.isSafeInteger(metric.value) || metric.value<0) continue;
          const card=document.createElement("article");
          card.className="metric-card";
          const label=document.createElement("p");
          label.textContent=metric.label;
          const value=document.createElement("strong");
          value.textContent=metric.value.toLocaleString();
          card.append(label,value);
          metrics.append(card);
        }
      } catch(error) {
        if([401,403].includes(error.status)) throw error;
        const message=document.createElement("p");
        message.textContent="Statistics unavailable. Refresh Home to retry.";
        metrics.append(message);
      }
    }
    if(!metrics.children.length){const note=document.createElement("p");note.className="section-note";note.textContent="No studio statistics available for your role.";metrics.append(note);}
    workspace.replaceChildren(hero,metrics,shortcuts);
    configureNavigation(data);
    workspace.hidden=false;
    if(desktop&&el("demo-reconnect"))el("demo-reconnect").hidden=true;
    form.hidden=true;resume.hidden=true;logout.hidden=true;el("account-links").hidden=true;
  }
  form.addEventListener("submit",event=>{
    event.preventDefault();
    if(busy||locking)return;idleLocked=false;
    run(async()=>{await client.login(el("email").value,el("password").value,!el("biometric-option").hidden&&el("biometric-consent").checked,mfaOption.hidden?undefined:mfa.value);showMfa(false);await signedIn();idle.start();activity.begin();},"");
  });
  resume.addEventListener("click",()=>run(async()=>{await client.access();await signedIn();idle.start();activity.begin();},"Session authenticated."));
  logout.addEventListener("click",()=>run(async()=>{
    idle.stop();activity.stop();hideWarning();showMfa(false);clearWorkspace();
    const result=await client.logout();
    if(!result.remote) throw new Error("Remote revocation unconfirmed");
  },"Signed out."));
  el("auth").hidden=false;
} catch { el("auth").hidden=false; el("login").hidden=true; el("resume").hidden=true; el("auth-status").textContent="Secure sign-in is unavailable on this device."; }
