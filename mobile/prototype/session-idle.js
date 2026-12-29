// Local protection foundation, not server-enforced session policy.
// Use wall-clock deadlines to include background/sleep time.
export function createIdleController({now=Date.now, schedule=setTimeout, cancel=clearTimeout,onWarn=()=>{},onLock=()=>{},onContinue=()=>{}}={}){
 const warnAfter=19*60_000,lockAfter=20*60_000;
 let active=false,deadline=0,timer,warning=false;
 function arm(){
  cancel(timer);
  if(!active)return;
  const remaining=(warning?deadline:deadline-lockAfter+warnAfter)-now();
  timer=schedule(check,Math.max(0,remaining));
 }
 function check(){
  if(!active)return;
  if(now()>=deadline){active=false;cancel(timer);onLock();return;}
  if(!warning&&now()>=deadline-lockAfter+warnAfter){warning=true;onWarn();}
  arm();
 }
 function renew(){
  if(!active)return false;
  if(now()>=deadline){check();return false;}
  const wasWarning=warning;warning=false;deadline=now()+lockAfter;
  if(wasWarning)onContinue();
  arm();return true;
 }
 return Object.freeze({
  start(){active=true;warning=false;deadline=now()+lockAfter;arm();},
  stop(){active=false;warning=false;cancel(timer);},
  check,
  activity(event){if(!active||!event?.isTrusted||!["pointerdown","keydown","touchstart","wheel"].includes(event.type)||warning)return false;return renew();},
  stay(event){if(!active||!warning||!event?.isTrusted)return false;return renew();},
  status:()=>({active,warning,deadline})
 });
}

// No timer/poll-based heartbeat. The caller invokes this only on accepted
// genuine input. 15-second throttle fits server's 35-second activity grace.
export function createActivityReporter({now=Date.now,send=async()=>{}}={}){
 let last=0,inFlight=false,epoch=0;
 return Object.freeze({
  begin(){epoch++;last=now();},
  stop(){epoch++;},
  deliberate(){
   if(inFlight||now()-last<15000)return false;
   last=now();inFlight=true;const current=epoch;
   Promise.resolve().then(()=>{if(current===epoch)return send(()=>current===epoch);}).catch(()=>{}).finally(()=>{inFlight=false;});
   return true;
  }
 });
}
