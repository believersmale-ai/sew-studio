// A fragment carries identifiers only, never credentials. APIs still enforce
// the current studio and role; this is not a sign-in or studio-switch token.
export const ATTENTION_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export type AttentionKind = "order" | "fitting" | "task";
export function parseAttentionLink(hash: string) {
  const match = /^#attention=(order|fitting|task):([0-9a-f-]{36}):([0-9a-f-]{36})$/.exec(hash);
  if (!match || !ATTENTION_UUID.test(match[2]) || !ATTENTION_UUID.test(match[3])) return null;
  return { kind: match[1] as AttentionKind, shopId: match[2], id: match[3] };
}
