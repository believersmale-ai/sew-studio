import { readFile } from "node:fs/promises";
import { join } from "node:path";

let release: string | undefined;

// The repository runs next start from the project root with the default distDir.
// This ID is emitted by each built artifact; it doesn't change on server restart.
export async function getStudioRelease(): Promise<string | null> {
  if (process.env.NODE_ENV !== "production") return null;
  if (release) return release;

  try {
    const buildId = (await readFile(join(process.cwd(), ".next", "BUILD_ID"), "utf8")).trim();
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(buildId)) return null;
    release = buildId;
    return release;
  } catch {
    // Update detection is optional; don't block sign-in or the workspace.
    return null;
  }
}
