import { getStudioRelease } from "@/lib/studio-release.server";

export const dynamic = "force-dynamic";

export async function GET() {
  // Public build identifier only. No account, session or studio data is read.
  const release = await getStudioRelease();
  return Response.json({ release }, {
    status: release ? 200 : 503,
    headers: { "Cache-Control": "private, no-store" },
  });
}
