const modeParam = "mode";
const register = "register";

export function getStudioEntry(pathname: string, search: string) {
  const mode: "login" | "register" = new URLSearchParams(search).get(modeParam) === register ? register : "login";
  return { mode, showIntro: mode === "login" && pathname.replace(/\/$/, "") === "/app" };
}

/** Keep deployment configuration, campaign parameters and fragments intact. */
export function studioRegistrationHref(studioHref: string) {
  const origin = "https://studio-entry.invalid";
  try {
    const url = new URL(studioHref, origin);
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password || studioHref.startsWith("#")) {
      return "/app?mode=register";
    }
    url.searchParams.set(modeParam, register);
    return url.origin === origin ? url.pathname + url.search + url.hash : url.href;
  } catch {
    return "/app?mode=register";
  }
}
