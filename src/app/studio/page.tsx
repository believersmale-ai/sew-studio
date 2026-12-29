import StudioEntry from "./StudioEntry";
import { getStudioRelease } from "@/lib/studio-release.server";

// The installed Android app loads this document from the live server.
export const dynamic = "force-dynamic";

export default async function StudioPage() {
  // Read the server's runtime environment, not a public client build-time constant.
  // Keep the existing approved setting compatible with already configured deployments.
  const runtimeEnv = process.env;
  const voiceNavigationEnabled = (runtimeEnv.STUDIO_VOICE_NAV_ENABLED ?? runtimeEnv.NEXT_PUBLIC_STUDIO_VOICE_NAV_ENABLED) === "true";
  return <StudioEntry release={await getStudioRelease()} voiceNavigationEnabled={voiceNavigationEnabled} />;
}
