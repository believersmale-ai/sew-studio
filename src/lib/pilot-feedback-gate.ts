// Never enabled in a production build, even if someone sets the opt-in flag.
// This is intentionally not a production telemetry or consent feature.
export function syntheticFeedbackEnabled(env:Readonly<Record<string,string|undefined>>):boolean{
 return env.NODE_ENV==="development" && env.SEW_SYNTHETIC_FEEDBACK_LAB==="1";
}
