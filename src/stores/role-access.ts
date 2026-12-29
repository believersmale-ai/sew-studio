"use client";

import { create } from "zustand";
import { apiGet } from "@/lib/api";
import { useAuth } from "@/stores/auth";
import type { MenuKey } from "@/lib/menu-config";

type Cell = { view: boolean; edit: boolean };
type RoleAccessData = { access: Record<MenuKey, Cell>; granted: MenuKey[] };

type State = { data: RoleAccessData | null; load: () => Promise<void> };

/** What the signed-in role may see/change per tool, as set by the platform admin. */
function identity() {
  const { user } = useAuth.getState();
  return user ? [user.id, user.shopId, user.role].join(":") : "";
}
let scope = identity();
let generation = 0;
export const useRoleAccess = create<State>((set) => ({
  data: null,
  load: async () => {
    const owner = identity();
    if (!owner) return;
    const request = ++generation;
    try {
      const d = await apiGet<RoleAccessData & { role: string }>("/api/role-access");
      if (identity() !== owner || generation !== request) return;
      set({ data: { access: d.access, granted: d.granted } });
    } catch {
      // If this cannot load, the sidebar falls back to its defaults; the server still enforces access.
    }
  },
}));

useAuth.subscribe(() => {
  const next = identity();
  if (scope === next) return;
  scope = next;
  generation++;
  useRoleAccess.setState({ data: null });
});
