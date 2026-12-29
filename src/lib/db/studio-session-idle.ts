import { STUDIO_SERVER_IDLE_SECONDS } from "../studio-idle";

// Normal session admission: limited recovery/provider sessions cannot authorize
// records. An enrolled factor must match the current version even if enrolment
// has subsequently been disabled or a deployment flag changes.
export const studioSessionNotIdle = (alias: "s" | "sess") =>
  `(${alias}.studio_activity_at is null or ${alias}.studio_activity_at > now() - interval '${STUDIO_SERVER_IDLE_SECONDS} seconds')
   and not ${alias}.studio_mfa_pending and not ${alias}.studio_recovery_only
   and not exists(select 1 from private.studio_mfa sf where sf.user_id=${alias}.user_id
     and sf.enabled_at is not null and ${alias}.studio_mfa_version is distinct from sf.version)`;
