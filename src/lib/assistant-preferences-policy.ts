import {z} from "zod";
export const preferenceSchema=z.object({language:z.enum(["en-GH","en-GB","en-US","neutral"]),tone:z.enum(["friendly","professional","concise","detailed"]),garmentAudience:z.enum(["unspecified","menswear","womenswear","unisex"]),designStyle:z.enum(["unspecified","classic","minimal","bold","traditional","contemporary"]),workHabit:z.enum(["unspecified","step-by-step","quick-options","explain-choices"])}).strict();
export type AssistantPreferences=z.infer<typeof preferenceSchema>;
export const defaultPreferences:AssistantPreferences={language:"neutral",tone:"professional",garmentAudience:"unspecified",designStyle:"unspecified",workHabit:"unspecified"};
const scope=z.string().regex(/^[a-f0-9]{64}$/);
export const savePreferencesSchema=z.object({scope,expectedRevision:z.string().uuid().nullable(),consent:z.literal(true),preferences:preferenceSchema}).strict();
export const deletePreferencesSchema=z.object({scope,expectedRevision:z.string().uuid()}).strict();
export type SavedPreferences={revision:string;preferences:AssistantPreferences};
export type PreferenceState={available:boolean;scope:string;memory:SavedPreferences|null};
