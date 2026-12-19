import StudioEntry from "./StudioEntry";
import { getStudioRelease } from "@/lib/studio-release.server";

// The installed Android app loads this document from the live server.
export const dynamic = "force-dynamic";

export default async function StudioPage() {
  return <StudioEntry release={await getStudioRelease()} />;
}
