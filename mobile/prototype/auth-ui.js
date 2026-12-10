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
    status.textContent = "";
    for(const button of el("auth").querySelectorAll("button")) button.disabled=true;
    try { await action(); status.textContent=success; }
    catch(error) { status.textContent = [404,503].includes(error.status) ? "Mobile sign-in is currently unavailable. Please use the Sewsiness website." : error.status === 429 ? "Too many attempts. Please try again later." : error.status === 401 ? "Sign-in unsuccessful. Check your credentials or sign in again." : "Unable to complete sign-in. Check your connection or use your password."; }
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
