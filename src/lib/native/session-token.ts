import { randomBytes, createHash } from "node:crypto";

export const NATIVE_ACCESS_TTL_MS = 5 * 60 * 1000;
export const NATIVE_REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export type NativeTokenKind = "access" | "refresh";

export function issueNativeToken(kind: NativeTokenKind, now = Date.now()) {
  const prefix = kind === "access" ? "sna_" : "snr_";
  const token = prefix + randomBytes(32).toString("base64url");
  return { token, digest: digestNativeToken(token, kind)!, expiresAt: new Date(now + (kind === "access" ? NATIVE_ACCESS_TTL_MS : NATIVE_REFRESH_TTL_MS)) };
}

export function digestNativeToken(token: unknown, kind: NativeTokenKind): string | null {
  const pattern = kind === "access" ? /^sna_[A-Za-z0-9_-]{43}$/ : /^snr_[A-Za-z0-9_-]{43}$/;
  if (typeof token !== "string" || !pattern.test(token)) return null;
  return createHash("sha256").update(token, "utf8").digest("hex");
}
