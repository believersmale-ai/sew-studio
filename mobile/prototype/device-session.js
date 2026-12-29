import { createSecureSession } from "./secure-session.js";
import { desktopBridge } from "./platform.js";

export function createDeviceSession(capacitor = globalThis.Capacitor) {
  const desktop = desktopBridge();
  if (desktop) return createSecureSession(desktop.secureSession);
  if (!capacitor?.isNativePlatform?.() ||
      !["android","ios"].includes(capacitor.getPlatform?.()) ||
      !capacitor.isPluginAvailable?.("SecureSession")) {
    throw new Error("Native secure storage unavailable");
  }
  return createSecureSession(capacitor.Plugins?.SecureSession);
}
