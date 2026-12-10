import {createDeviceSession} from "./device-session.js";
import {createSessionClient} from "./session-client.js";
const el = id => document.getElementById(id);
try {
  const storage = createDeviceSession();
  const client = createSessionClient(storage);
  storage.biometricAvailability().then(result=>{el('biometric-option').hidden=result.available!==true;}).catch(()=>{});
  const form = el("login"), status = el("auth-status"), resume = el("resume"), logout = el("logout");
  let busy = false;
  async function run(action, success) {
    if(busy) return;
    busy = true;
    for(const button of el("auth").querySelectorAll("button")) button.disabled=true;
    try { await action(); status.textContent=success; }
    catch { status.textContent="Unable to complete authentication. Please sign in again or check your connection."; }
    finally {
      busy=false;
      el("password").value="";
      for(const button of el("auth").querySelectorAll("button")) button.disabled=false;
    }
  }
  function signedIn(){form.hidden=true;resume.hidden=true;logout.hidden=false;}
  form.addEventListener("submit",event=>{
    event.preventDefault();
    run(async()=>{await client.login(el("email").value,el("password").value, !el("biometric-option").hidden && el("biometric-consent").checked);signedIn();},"Session authenticated. Studio features are not enabled in this preview.");
  });
  resume.addEventListener("click",()=>run(async()=>{await client.access();signedIn();},"Session authenticated."));
  logout.addEventListener("click",()=>run(async()=>{
    const result=await client.logout();
    form.hidden=false;resume.hidden=false;logout.hidden=true;
    if(!result.remote) throw new Error("Remote revocation unconfirmed");
  },"Signed out."));
  el("auth").hidden=false;
} catch { /* Native storage is required; never fall back to web storage. */ }
