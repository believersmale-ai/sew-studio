import {createDeviceSession} from "./device-session.js";
import {createSessionClient} from "./session-client.js";
const el = id => document.getElementById(id);
try {
  const storage = createDeviceSession();
  const client = createSessionClient(storage);
  storage.biometricAvailability().then(result=>{el('biometric-option').hidden=result.available!==true;}).catch(()=>{});
  const form = el("login"), status = el("auth-status"), resume = el("resume"), logout = el("logout");
  let busy = false;
  const toggle = el("password-toggle"), password = el("password");
  toggle.addEventListener("click",()=>{
    const visible = password.type === "password";
    password.type = visible ? "text" : "password";
    toggle.textContent = visible ? "Hide" : "Show";
    toggle.setAttribute("aria-pressed",String(visible));
  });
  async function run(action, success) {
    if(busy) return;
    busy = true;
    status.textContent = "Please wait…";
    el("auth").setAttribute("aria-busy","true");
    for(const button of el("auth").querySelectorAll("button")) button.disabled=true;
    try { await action(); status.textContent=success; }
    catch(error) { status.textContent = [404,503].includes(error.status) ? "Mobile sign-in is currently unavailable. Please use the Sewsiness website." : error.status === 429 ? "Too many attempts. Please try again later." : error.status === 401 ? "Sign-in unsuccessful. Check your credentials or sign in again." : "Unable to complete sign-in. Check your connection or use your password."; }
    finally {
      busy=false;
      el("auth").setAttribute("aria-busy","false");
      password.type="password"; toggle.textContent="Show"; toggle.setAttribute("aria-pressed","false");
      el("password").value="";
      for(const button of el("auth").querySelectorAll("button")) button.disabled=false;
    }
  }
  const workspace = document.createElement("section");
  workspace.hidden = true;
  workspace.setAttribute("aria-label","Studio workspace");
  logout.before(workspace);
  async function showMeasurement(id,customerId,search,offset){
    const response=await fetch("https://www.sewsiness.com/api/native/measurement-detail",{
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
    const response=await fetch("https://www.sewsiness.com/api/native/customer-profile",{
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
    workspace.replaceChildren(back,heading,details,measurements);
    if(Array.isArray(data.orders)) workspace.append(history("Order history",data.orders,row=>String(row.garment_design??"Garment")+" — "+String(row.order_date??"")));
  }
  async function showCustomers(search="",offset=0){
    const response=await fetch("https://www.sewsiness.com/api/native/customers",{
      method:"POST",credentials:"omit",cache:"no-store",redirect:"error",
      headers:{"Content-Type":"application/json",Authorization:"Bearer "+await client.access()},
      body:JSON.stringify({search,offset}),signal:AbortSignal.timeout(15000)
    });
    if(!response.ok){const error=new Error("Directory unavailable");error.status=response.status;throw error;}
    const data=await response.json();
    if(!Array.isArray(data.customers)) throw new Error("Invalid directory");
    const heading=document.createElement("h3");heading.textContent="Customers";
    const back=document.createElement("button");back.type="button";back.textContent="Back to dashboard";
    back.addEventListener("click",()=>run(signedIn,"Workspace loaded."));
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
    workspace.replaceChildren(back,heading,label,find,list,controls);
  }
  async function signedIn(){
    const access = await client.access();
    const response = await fetch("https://www.sewsiness.com/api/native/workspace", {
      method:"POST", credentials:"omit", cache:"no-store", redirect:"error",
      headers:{"Content-Type":"application/json",Authorization:"Bearer "+access},
      body:"{}",signal:AbortSignal.timeout(15000)
    });
    if(!response.ok){const error=new Error("Workspace unavailable");error.status=response.status;throw error;}
    const data=await response.json();
    if(!Array.isArray(data.navigation)) throw new Error("Invalid workspace");
    const heading=document.createElement("h3");
    heading.textContent="Your studio";
    const role=document.createElement("p");
    role.textContent="Signed in as "+({madam:"Studio owner",staff:"Staff",trainer:"Trainer",trainee:"Apprentice"}[data.role] || "Studio member");
    const list=document.createElement("ul");
    for(const item of data.navigation){
      if(typeof item.label!=="string") continue;
      const entry=document.createElement("li");
      if(item.key==="customers" && data.role==="madam"){
        const button=document.createElement("button");
        button.type="button";button.textContent="Customers";
        button.addEventListener("click",()=>run(()=>showCustomers(),"Customer directory loaded."));
        entry.append(button);
      } else entry.textContent=item.label;
      list.append(entry);
    }
    const note=document.createElement("p");
    note.textContent="Your permitted tools are listed above. Business screens are still being integrated.";
    const web=document.createElement("a");
    web.href="https://www.sewsiness.com/app";
    web.target="_blank";web.rel="noopener noreferrer";
    web.textContent="Open full studio in browser";
    const metrics=document.createElement("section");
    metrics.setAttribute("aria-label","Studio statistics");
    if(data.navigation.some(item=>item.key==="dashboard")){
      try {
        const result=await fetch("https://www.sewsiness.com/api/native/dashboard",{
          method:"POST",credentials:"omit",cache:"no-store",redirect:"error",
          headers:{"Content-Type":"application/json",Authorization:"Bearer "+await client.access()},
          body:"{}",signal:AbortSignal.timeout(15000)
        });
        if(!result.ok) throw new Error("Statistics unavailable");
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
      } catch {
        const message=document.createElement("p");
        message.textContent="Statistics unavailable. Sign in again to retry.";
        metrics.append(message);
      }
    }
    workspace.replaceChildren(heading,role,metrics,list,note,web);
    workspace.hidden=false;
    form.hidden=true;resume.hidden=true;logout.hidden=false;el("account-links").hidden=true;
  }
  form.addEventListener("submit",event=>{
    event.preventDefault();
    run(async()=>{await client.login(el("email").value,el("password").value, !el("biometric-option").hidden && el("biometric-consent").checked);await signedIn();},"Workspace loaded.");
  });
  resume.addEventListener("click",()=>run(async()=>{await client.access();await signedIn();},"Session authenticated."));
  logout.addEventListener("click",()=>run(async()=>{
    const result=await client.logout();
    workspace.hidden=true;workspace.replaceChildren();form.hidden=false;resume.hidden=false;logout.hidden=true;el("account-links").hidden=false;
    if(!result.remote) throw new Error("Remote revocation unconfirmed");
  },"Signed out."));
  el("auth").hidden=false;
} catch { el("auth").hidden=false; el("login").hidden=true; el("resume").hidden=true; el("auth-status").textContent="Secure mobile sign-in is unavailable on this device. Use the account options below."; }
