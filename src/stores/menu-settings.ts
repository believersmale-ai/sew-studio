"use client";

import { create } from "zustand";
import { apiGet } from "@/lib/api";
import type { MenuAvailability, MenuKey, MenuMode } from "@/lib/menu-config";
import { useAuth } from "@/stores/auth";

type MenuSettingsState = {
  enabled: Partial<Record<MenuKey, boolean>> | null;
  modes: Partial<Record<MenuKey, MenuMode>> | null;
  academyPaidUntil: string | null;
  error: string | null;
  load: () => Promise<void>;
};
function identity() {
  const { user } = useAuth.getState();
  return user ? [user.id, user.shopId, user.role].join(":") : "";
}
let scope = identity();
let generation = 0;
export const useMenuSettings = create<MenuSettingsState>((set) => ({
  enabled: null, modes: null, academyPaidUntil: null, error: null,
  load: async () => {
    const owner = identity();
    if (!owner) return;
    const request = ++generation;
    try {
      const settings = await apiGet<MenuAvailability | Partial<Record<MenuKey, boolean>>>("/api/menu-settings?details=1");
      if (identity() !== owner || generation !== request) return;
      const value = "modes" in settings && "enabled" in settings
        ? { enabled: settings.enabled, modes: settings.modes, academyPaidUntil: settings.academyPaidUntil }
        : { enabled: settings, modes: null, academyPaidUntil: null };
      set({ ...value, error: null });
    } catch (error) {
      if (identity() !== owner || generation !== request) return;
      set({ error: error instanceof Error ? error.message : "Could not load menu settings." });
    }
  },
}));
useAuth.subscribe(() => {
  const next = identity();
  if (scope === next) return;
  scope = next;
  generation++;
  useMenuSettings.setState({ enabled: null, modes: null, academyPaidUntil: null, error: null });
});
