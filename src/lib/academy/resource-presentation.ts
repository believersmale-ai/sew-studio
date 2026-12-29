export type MaterialScope = "studio" | "apprentice" | "session";
export type MaterialFailure = "restricted" | "unavailable";

export function materialFailure(status: number): MaterialFailure {
  return status === 401 || status === 403 ? "restricted" : "unavailable";
}

export function materialEmptyState(scope: MaterialScope, hasAccessibleItems: boolean) {
  if (hasAccessibleItems) return { title: "No matching resources", description: "Try another search or programme." };

  if (scope === "apprentice") return {
    title: "No materials shared for this programme yet",
    description: "You are enrolled, but there are no apprentice downloads available for your programme. Check with your trainer. Your curriculum and online lessons are separate.",
  };

  if (scope === "studio") return {
    title: "No materials available for your programmes",
    description: "No files are available to you in this trainer library yet. Ask the Academy team whether materials have been attached to your studio’s programmes.",
  };

  return {
    title: "No session materials available",
    description: "Files appear here only for training sessions you have been admitted to and that have shared materials. Online course lessons are in My courses, above.",
  };
}

const COURSE_COVERS: Record<string, string> = {
  start: "/site/thread.webp",
  "start tools": "/site/seamstress.webp",
  run: "/site/hero.webp",
  "run tools": "/atelier-login.jpg",
  grow: "/site/maker.webp",
  "grow tools": "/site/gown.webp",
};

export function academyCoverImage(kind: "course" | "programme" | "template", title: string, category = "") {
  if (kind === "course") {
    const track = title.trim().toLowerCase().replace(/\s+/g, " ");
    if (Object.hasOwn(COURSE_COVERS, track)) return COURSE_COVERS[track];
  }
  const topic = `${title} ${category}`;
  if (/business|grow|marketing|leadership|management/i.test(topic)) return "/site/maker.webp";
  if (/measurement|pattern|sewing|garment|fitting|fashion|textile/i.test(topic)) return "/site/seamstress.webp";
  return kind === "programme" ? "/site/seamstress.webp" : "/site/thread.webp";
}
