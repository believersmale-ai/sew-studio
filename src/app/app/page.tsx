import StudioPage from "../studio/page";

// The Android entry must not be cached across releases; keep the legacy
// /studio route working independently with the same uncached document.
export const dynamic = "force-dynamic";
export default StudioPage;
