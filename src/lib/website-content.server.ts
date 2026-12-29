import { cache } from "react";
import { SEWSINESS_PUBLIC_ORIGIN } from "@/lib/public-links";
import { getPool } from "@/lib/db/pool";
import { DEFAULT_WEBSITE_CONTENT, resolveWebsiteContent, type WebsiteContent } from "@/lib/website-content";

/** React deduplicates within a render; a fresh request reads the published row. */
export const loadWebsiteContent = cache(async (): Promise<WebsiteContent> => {
  try {
    const { rows } = await getPool().query(
      "select content from public.system_website_content where singleton = true"
    );
    return resolveWebsiteContent(rows[0]?.content);
  } catch (error) {
    console.error("[website] could not load content, using defaults", error);
    return DEFAULT_WEBSITE_CONTENT;
  }
});

/** Canonical public origin for outbound links, not request headers or an
 *  editable website URL. The optional argument remains for existing callers. */
export async function getAppBaseUrl(_req?: Request): Promise<string> {
  return SEWSINESS_PUBLIC_ORIGIN;
}
