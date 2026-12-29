"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/stores/auth";
import { SectionCard } from "./SectionCard";

type Preference = { enabled: boolean; available: boolean };
const endpoint = "/api/auth/studio-reminders";

export function StudioDailyReminderSetting() {
  const user = useAuth((state) => state.user);
  const cache = useQueryClient();
  const queryKey = ["studio-daily-reminder", user?.id, user?.shopId] as const;
  const preference = useQuery({
    queryKey, enabled: user?.role === "madam",
    queryFn: async (): Promise<Preference> => {
      const response = await fetch(endpoint, { cache: "no-store" });
      if (!response.ok) throw new Error("Could not load the reminder setting.");
      return response.json();
    },
  });
  const change = useMutation({
    mutationFn: async (enabled: boolean): Promise<Preference> => {
      const response = await fetch(endpoint, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled }),
      });
      if (!response.ok) {
        const error = await response.json().catch(() => null);
        throw new Error(error?.error || "Could not save the reminder setting.");
      }
      return response.json();
    },
    onSuccess: (settings) => cache.setQueryData(queryKey, settings),
  });
  const value = preference.data;
  if (user?.role !== "madam" || (!value?.available && !value?.enabled)) return null;

  return (
    <SectionCard title="Daily reminder email">
      <p className="max-w-xl text-sm text-stone-600">
        Daily operational alerts are on by default. Get one summary at 7 am Ghana time at your owner sign-in email, only when orders, fittings or tasks need attention. Turn this switch off anytime to stop reminder emails.
      </p>
      <button type="button" role="switch" aria-checked={value.enabled} aria-label="Daily reminder email"
        disabled={change.isPending || (!value.available && !value.enabled)}
        onClick={() => change.mutate(!value.enabled)}
        className="mt-2 min-h-11 rounded-lg border border-[#800020] px-3 text-sm font-semibold text-[#800020] disabled:opacity-50"
      >
        Daily reminder {value.enabled ? "on" : "off"}
      </button>
      {change.isError && <p role="alert" className="mt-1 text-sm text-red-700">{change.error.message}</p>}
    </SectionCard>
  );
}
