import { STUDIO_SERVER_IDLE_SECONDS } from "../studio-idle";

// The alias is internal code only; the timeout is a shared compile-time number.
export const studioSessionNotIdle = (alias: "s" | "sess") =>
  `(${alias}.studio_activity_at is null or ${alias}.studio_activity_at > now() - interval '${STUDIO_SERVER_IDLE_SECONDS} seconds')`;
