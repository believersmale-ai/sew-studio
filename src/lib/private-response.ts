// Shared response policy for bearer-credential and sensitive-download routes.
// This neither creates public CORS access nor permits storage in shared caches.
export const privateResponseHeaders = {
  "Cache-Control": "private, no-store, max-age=0",
  "Pragma":"no-cache",
  "Expires":"0",
  "Referrer-Policy":"no-referrer",
  "X-Content-Type-Options":"nosniff",
  "Cross-Origin-Resource-Policy":"same-origin",
} as const;
export function privateJson(data:unknown,status=200,headers?:HeadersInit){
  const all=new Headers(headers);
  for(const [key,value] of Object.entries(privateResponseHeaders)) all.set(key,value);
  return Response.json(data,{status,headers:all});
}
