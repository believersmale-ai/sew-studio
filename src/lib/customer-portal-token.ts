// Existing secure legacy links remain valid; newly issued tokens are 43
// URL-safe characters (256 random bits). Never accept path separators or
// whitespace as part of a credential.
export const isPortalToken=(value:unknown):value is string=>typeof value==="string" && /^[A-Za-z0-9_-]{40,128}$/.test(value);
export const PORTAL_FILE=/^\/api\/files\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function bearerPortalToken(req:Request):string|null{
 const header=req.headers.get("authorization");
 const token=header?.match(/^Bearer ([A-Za-z0-9_-]+)$/i)?.[1];
 return isPortalToken(token)?token:null;
}
export function routePortalToken(req:Request,segment:string):string|null {
 // The new URL never contains the bearer. Legacy direct API paths remain
 // available to old clients; malformed or conflicting credentials fail closed.
 if(segment==="access") return bearerPortalToken(req);
 if(req.headers.has("authorization")) return null;
 return isPortalToken(segment)?segment:null;
}
export function portalLink(token:string) {return "/portal#token="+encodeURIComponent(token);}
