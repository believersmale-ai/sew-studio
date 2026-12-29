// Prototype only. No browser storage or cookie authentication.
export function createSessionClient(storage, request = globalThis.fetch) {
  let epoch = 0, expiry = 0, pending = Promise.resolve(), controller;
  const serial = fn => {
    const result = pending.then(fn);
    pending = result.catch(()=>{});
    return result;
  };
  async function post(path, body, signal, access) {
    const response = await request("https://www.sewsiness.com/api/native/"+path,{
      method:"POST", credentials:"omit", cache:"no-store", redirect:"error",
      headers:{"Content-Type":"application/json", ...(access ? {Authorization:"Bearer "+access}: {})},
      body:JSON.stringify(body), signal
    });
    if (!response.ok) {
      const error = new Error("Authentication request failed"); error.status=response.status;
      if(path==="login"&&[401,428,429,503].includes(response.status)){
        try{const data=await response.json();if(["mfa_required","mfa_invalid","mfa_throttled","mfa_unavailable"].includes(data?.code))error.code=data.code;}catch{}
      }
      throw error;
    }
    return response.json();
  }
  async function exchange(path, body, current, enableBiometrics = false) {
    if (current !== epoch) throw new Error("Session cancelled");
    controller = new AbortController();
    const timer = setTimeout(()=>controller.abort(),15000);
    try {
      const tokens = await post(path,body,controller.signal);
      const deadline = Date.parse(tokens.accessExpiresAt);
      const refreshDeadline = Date.parse(tokens.refreshExpiresAt);
      if (current !== epoch || !Number.isFinite(deadline) || deadline <= Date.now() ||
          !Number.isFinite(refreshDeadline) || refreshDeadline < deadline) throw new Error("Invalid session");
      await storage.accept(tokens, enableBiometrics);
      if (current !== epoch) throw new Error("Session cancelled");
      expiry = deadline;
      return storage.getAccess();
    } catch(error) {
      expiry = 0;
      await storage.clear();
      throw error;
    } finally { clearTimeout(timer); controller = undefined; }
  }
  return Object.freeze({
    login(email,password,enableBiometrics = false,mfaCode) {
      const current = epoch;
      return serial(async()=>{
        if(current !== epoch) throw new Error("Session cancelled");
        expiry = 0;
        await storage.clear();
        if(mfaCode!==undefined&&(typeof mfaCode!=="string"||!mfaCode.trim()||mfaCode.length>80))throw Error("Invalid verification code");
        return exchange("login",{email,password,...(mfaCode===undefined?{}:{mfaCode:mfaCode.trim()})},current,enableBiometrics);
      });
    },
    access() {
      const current = epoch;
      return serial(async()=>{
        if(current !== epoch) throw new Error("Session cancelled");
        const access = storage.getAccess();
        if(access && expiry > Date.now()+30000) return access;
        const refreshToken = await storage.readRefresh();
        if(!refreshToken || current !== epoch) throw new Error("Sign in required");
        return exchange("refresh",{refreshToken},current);
      });
    },
    logout() {
      epoch++;
      const access = storage.getAccess();
      expiry = 0;
      controller?.abort();
      return serial(async()=>{
        let refreshToken;
        try { refreshToken = await storage.readRefresh(); }
        finally { await storage.clear(); }
        if (!refreshToken && !access) return {local:true,remote:false};
        try {
          const signal = AbortSignal.timeout(10000);
          await post("logout",refreshToken ? {refreshToken} : {},signal,refreshToken ? undefined : access);
          return {local:true,remote:true};
        } catch { return {local:true,remote:false}; }
      });
    }
  });
}
