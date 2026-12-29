// Local mobile native client and synthetic desktop review share the actual studio renderer.
// Desktop production transport is intentionally absent until security and legal approval.
export function desktopReview(){ return globalThis.SewsinessDesktop?.reviewMode === true ? globalThis.SewsinessDesktop : null; }
export function desktopConnected(){return globalThis.SewsinessDesktop?.connectedMode===true ? globalThis.SewsinessDesktop:null;}
export function desktopBridge(){return desktopReview()||desktopConnected();}
export async function requestNative(url,options={}){
 const desktop=desktopBridge();
 if(!desktop)return globalThis.fetch(url,options);
 const parsed=new URL(url);
 if(parsed.origin!=="https://www.sewsiness.com"||!/^\/api\/native\/[a-z-]+$/.test(parsed.pathname)||parsed.search||parsed.hash)throw Error("Restricted native endpoint");
 if(options.signal?.aborted)throw Error("Request cancelled");
 const method=options.method||"GET";
 const body=JSON.parse(options.body||"{}");
 const token=options.headers?.Authorization?.replace(/^Bearer /,"");
 const response=await desktop.request({endpoint:parsed.pathname.split("/").pop(),method,body,...(token?{token}:{})});
 if(options.signal?.aborted)throw Error("Request cancelled");
 return {status:response.status,ok:response.status>=200&&response.status<300,json:async()=>response.data};
}
