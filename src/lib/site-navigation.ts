/** External links open in a new tab; site paths and anchors do not. */
export const isExternalHref = (href: string) => /^https?:\/\//i.test(href);

/** Use native fragment navigation and fix homepage-relative menu anchors. */
export function resolveSiteNavHref(href: string): string {
  const fragments: Record<string, string> = { app: "app", platform: "app", products: "products", resources: "products", contact: "contact" };
  const match = /^\/?#(app|platform|products|resources|contact)$/i.exec(href);
  return match ? `/#${fragments[match[1].toLowerCase()]}` : href;
}
