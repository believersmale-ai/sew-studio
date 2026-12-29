const registerPath = "/studio/register";

export function getStudioEntry(pathname: string, search: string) {
  const path = pathname.replace(/\/$/, "");
  const params = new URLSearchParams(search);
  const mode: "login" | "register" = path === registerPath ||
    (["/app", "/studio"].includes(path) && params.get("mode") === "register") ? "register" : "login";
  return { mode, showIntro: mode === "login" && path === "/app" && !params.has("activation") };
}

/** Canonical registration route; preserve trusted deployment origin and other campaign details. */
export function studioRegistrationHref(studioHref: string) {
  const origin = "https://studio-entry.invalid";
  try {
    const url = new URL(studioHref, origin);
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password || studioHref.startsWith("#")) return registerPath;
    // Preserve a configured external deployment path; known app paths have a dedicated registration page.
    if (["/", "/app", "/studio", registerPath].includes(url.pathname.replace(/\/$/, "") || "/")) {
      url.pathname = registerPath;
      url.searchParams.delete("mode");
    } else {
      url.searchParams.set("mode", "register");
    }
    return url.origin === origin ? url.pathname + url.search + url.hash : url.href;
  } catch { return registerPath; }
}
