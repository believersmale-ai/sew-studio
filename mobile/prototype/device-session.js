import { createSecureSession } from "./secure-session.js";

export function createDeviceSession(capacitor = globalThis.Capacitor) {
  if (!capacitor?.isNativePlatform?.() ||
      !["android","ios"].includes(capacitor.getPlatform?.()) ||
      !capacitor.isPluginAvailable?.("SecureSession")) {
    throw new Error("Native secure storage unavailable");
  }
  return createSecureSession(capacitor.Plugins?.SecureSession);
}
