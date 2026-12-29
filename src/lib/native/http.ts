const allowed = new Set(["capacitor://localhost", "https://localhost"]);
export function nativeHeaders(request: Request): Headers {
  const headers = new Headers({"Cache-Control":"no-store","Vary":"Origin"});
  const origin = request.headers.get("origin");
  if (origin && allowed.has(origin)) headers.set("Access-Control-Allow-Origin",origin);
  return headers;
}
export function nativeOriginAllowed(request: Request): boolean {
  const origin = request.headers.get("origin");
  return origin === null || allowed.has(origin);
}
export function nativePreflight(request: Request): Response {
  const headers = nativeHeaders(request);
  if (process.env.SEW_NATIVE_AUTH_ENABLED !== "1") return new Response(null,{status:404,headers});
  if (!nativeOriginAllowed(request)) return new Response(null,{status:403,headers});
  headers.set("Access-Control-Allow-Methods","POST, OPTIONS");
  headers.set("Access-Control-Allow-Headers","Content-Type, Authorization");
  return new Response(null,{status:204,headers});
}

export async function readNativeJson(request: Request, limit = 8192): Promise<{ok:true;body:Record<string,unknown>}|{ok:false;status:number}> {
  if (request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json") return {ok:false,status:415};
  const length = request.headers.get("content-length");
  if (length !== null && (!/^\d+$/.test(length) || Number(length)>limit)) return {ok:false,status:413};
  if (!request.body) return {ok:false,status:400};
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8",{fatal:true});
  let size = 0;
  let value = "";
  try {
    while (true) {
      const {done,value:chunk} = await reader.read();
      if (done) break;
      size += chunk.byteLength;
      if (size > limit) {
        void reader.cancel().catch(()=>{});
        return {ok:false,status:413};
      }
      value += decoder.decode(chunk,{stream:true});
    }
    value += decoder.decode();
    const body = JSON.parse(value);
    if (!body || typeof body !== "object" || Array.isArray(body)) return {ok:false,status:400};
    return {ok:true,body};
  } catch { return {ok:false,status:400}; }
  finally { reader.releaseLock(); }
}
