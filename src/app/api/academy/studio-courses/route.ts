import { getTenant } from "@/lib/db/session";
import { studioCourseCatalogueAvailable } from "@/lib/academy/studio-catalogue-access";

export const dynamic = "force-dynamic";

const HEADERS = { "Cache-Control": "private, no-store" };

/** Legacy studio catalogue route intentionally returns no official programmes. */
export async function GET(request: Request) {
  const ctx = await getTenant();
  if (!ctx) return Response.json({ error: "Unauthorized" }, { status: 401, headers: HEADERS });

  const source = new URL(request.url).searchParams.get("source") ?? "curriculum";
  if (source !== "curriculum" && source !== "webinars") {
    return Response.json({ error: "Invalid learning section." }, { status: 400, headers: HEADERS });
  }

  try {
    if (!(await studioCourseCatalogueAvailable(ctx.role, source))) {
      return Response.json({ error: "This learning section is unavailable." }, { status: 403, headers: HEADERS });
    }
    // Compatibility response to older clients; official courses belong to the Academy.
    return Response.json([], { headers: HEADERS });
  } catch (error) {
    console.error("[studio-courses] could not load published Academy courses", error);
    return Response.json({ error: "Could not load Academy courses." }, { status: 500, headers: HEADERS });
  }
}

