// Bundled native shell only. The server remains the authorization authority.
const roles = Object.freeze({madam:"Studio owner",staff:"Staff",trainer:"Trainer",trainee:"Apprentice"});
const labels = Object.freeze({dashboard:"Home",customers:"Customers",orders:"Orders",board:"Board",fittings:"Fittings",more:"More"});
export function workspaceModel(payload) {
  if (!payload || typeof payload.userId !== "string" || typeof payload.shopId !== "string" ||
      !Object.hasOwn(roles,payload.role) || !Array.isArray(payload.navigation)) throw new Error("Invalid workspace");
  const options = payload.navigation.filter(item => item && typeof item.key === "string" && typeof item.label === "string");
  const allowed = new Set(options.map(item => item.key));
  const supported = new Set(["dashboard"]);
  if (allowed.has("orders")) supported.add("orders");
 for(const key of ["board","fittings"])if(allowed.has(key))supported.add(key);
  if (allowed.has("customers") && payload.role === "madam") supported.add("customers");
  const tabs = ["dashboard","customers","orders","board","fittings"].filter(key=>supported.has(key)).concat("more").map(key=>({key,label:labels[key]}));
  return {
    name: typeof payload.studioName === "string" && payload.studioName.trim() ? payload.studioName.trim().slice(0,200) : "Your studio",
    role: roles[payload.role],
    hasDashboard: allowed.has("dashboard"),
    tabs,
    unsupported: options.filter(item => !supported.has(item.key)).map(item => ({key:item.key,label:item.label,section:typeof item.section==="string"?item.section:"Studio"}))
  };
}
export function nativeErrorMessage(error) {
  switch(error?.status) {
    case 401: return "Session expired or sign-in unsuccessful. Sign in again.";
    case 403: return "This feature is not permitted for your studio role.";
    case 404: return "This mobile feature is not available yet.";
    case 429: return "Too many requests. Please try again later.";
    case 503: return "Studio service is temporarily unavailable. Try again.";
    default: return "Unable to complete the request. Check your connection.";
  }
}
