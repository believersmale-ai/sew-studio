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
  function signedIn(){form.hidden=true;resume.hidden=true;logout.hidden=false;el("account-links").hidden=true;}
  form.addEventListener("submit",event=>{
    event.preventDefault();
    run(async()=>{await client.login(el("email").value,el("password").value, !el("biometric-option").hidden && el("biometric-consent").checked);signedIn();},"Session authenticated. Studio features are not enabled in this preview.");
  });
  resume.addEventListener("click",()=>run(async()=>{await client.access();signedIn();},"Session authenticated."));
  logout.addEventListener("click",()=>run(async()=>{
    const result=await client.logout();
    form.hidden=false;resume.hidden=false;logout.hidden=true;el("account-links").hidden=false;
    if(!result.remote) throw new Error("Remote revocation unconfirmed");
  },"Signed out."));
  el("auth").hidden=false;
} catch { el("auth").hidden=false; el("login").hidden=true; el("resume").hidden=true; el("auth-status").textContent="Secure mobile sign-in is unavailable on this device. Use the account options below."; }
