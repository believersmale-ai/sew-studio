"use client";

import { create } from "zustand";
import { apiPost, apiGet, apiPatch } from "@/lib/api";
import { useRole, type Role } from "@/stores/role";
import { setStudioCurrency } from "@/lib/format";
import { clearTabOrderCostDrafts } from "@/lib/order-cost-draft";
import type { StudioSignup } from "@/lib/studio-registration";

export interface AuthShop {
  id: string;
  name: string;
  slug: string;
  currency: string;
  plan: string;
  trial_started_at: string | null;
  trial_ends_at: string | null;
}

export interface AuthUser {
  id: string;
  referenceId?: string | null;
  studioReferenceId?: string | null;
  email: string;
  fullName: string;
  role: string; // madam | staff | trainer | trainee | freelancer
  gender?: string | null;
  phone?: string | null;
  avatarUrl?: string | null;
  certification?: string | null;
  yearsExperience?: number | null;
  country?: string | null;
  shopId: string;
  shop?: AuthShop | null;
  canAccessOrders?: boolean;
  canAccessBoard?: boolean;
  canManageFreelancers?: boolean;
  mustChangePassword?: boolean;
}

type Status = "loading" | "authenticated" | "unauthenticated";

interface AuthState {
  user: AuthUser | null;
  status: Status;
  hydrate: () => Promise<void>;
  login: (email: string, password: string, rememberMe?: boolean, options?:{phone?:string;mfaCode?:string}) => Promise<AuthUser>;
  updateProfile: (patch: { fullName: string; phone: string | null; gender: string | null; avatarUrl?: string | null; certification?: string | null; yearsExperience?: string | number | null; country?: string | null }) => Promise<AuthUser>;
  register: (data: StudioSignup) => Promise<AuthUser | {activationRequired:true;delivery:"accepted"|"unconfirmed"}>;
  logout: (reason?: "idle") => Promise<void>;
}

const genderToOwnerLabel = (gender?: string | null): string => {
  if (gender === "Male") return "Master";
  if (gender === "Female") return "Madam";
  return "Madam";
};

const syncRoleStore = (user: AuthUser) => {
  setStudioCurrency(user.shop?.currency);
  const roleStore = useRole.getState();
  roleStore.setOwnerLabel(genderToOwnerLabel(user.gender));
  if (user.shop?.name) roleStore.setStudioName(user.shop.name);
  const userRole = user.role as Role;
  if (["madam", "staff", "trainer", "trainee", "freelancer"].includes(userRole)) {
    roleStore.setRole(userRole);
  }
};

// Share only an in-flight startup request; never persist session responses.
let hydration: Promise<void> | null = null;
let signOutRequest: Promise<void> | null = null;

export const useAuth = create<AuthState>((set, get) => ({
  user: null,
  status: "loading",
  hydrate: () => {
    if (hydration) return hydration;
    const initial = get();
    hydration = (async () => {
    try {
      const res = await apiGet<{ user: AuthUser | null }>("/api/auth/me");
      if (get().user !== initial.user || get().status !== initial.status) return;
      if (res.user) {
        set({ user: res.user, status: "authenticated" });
        syncRoleStore(res.user);
      } else {
        set({ user: null, status: "unauthenticated" });
      }
    } catch {
      if (get().user === initial.user && get().status === initial.status) {
        set({ user: null, status: "unauthenticated" });
      }
    }
    })().finally(() => { hydration = null; });
    return hydration;
  },
  login: async (email, password, rememberMe = false, options) => {
    if (signOutRequest) await signOutRequest;
    const res = await apiPost<{ user: AuthUser }>("/api/auth/login", { email, password, rememberMe,...options });
    set({ user: res.user, status: "authenticated" });
    syncRoleStore(res.user);
    return res.user;
  },
  updateProfile: async (patch) => {
    const before = get().user;
    const res = await apiPatch<{ user: AuthUser }>("/api/auth/profile", patch);
    if (get().user === before && get().status === "authenticated") {
      set({ user: res.user, status: "authenticated" });
      syncRoleStore(res.user);
    }
    return res.user;
  },
  register: async (data) => {
    if (signOutRequest) await signOutRequest;
    const res = await apiPost<{ user: AuthUser } | {activationRequired:true;delivery:"accepted"|"unconfirmed"}>("/api/auth/register", data);
    if("activationRequired" in res) return res;
    set({ user: res.user, status: "authenticated" });
    syncRoleStore(res.user);
    return res.user;
  },
  logout: async (reason) => {
    try { clearTabOrderCostDrafts(window.sessionStorage); } catch { /* Storage can be disabled. */ }
    if (!signOutRequest) {
      signOutRequest = apiPost("/api/auth/logout", {})
        .then(() => undefined, () => undefined)
        .finally(() => { signOutRequest = null; });
    }
    if (reason === "idle") {
      set({ user: null, status: "unauthenticated" });
    } else {
      await signOutRequest;
      set({ user: null, status: "unauthenticated" });
    }
  },
}));
