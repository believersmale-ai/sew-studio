"use client";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/stores/auth";
import { apiGet } from "@/lib/api";
import { normalizeStudioActivities, type StudioActivity } from "@/lib/studio-registration";

const EMPTY: StudioActivity[] = [];
export function useWorkspaceActivities() {
  const user = useAuth(s=>s.user);
  const query = useQuery<{activities: StudioActivity[]}>({
    queryKey:["workspace-activities",user?.shopId,user?.id],
    queryFn:()=>apiGet<{activities:StudioActivity[]}>("/api/workspace/activities"),
    enabled:!!user?.shopId && user.role==="madam",
    staleTime:30000,
    gcTime:0,
    retry:false,
  });
  return user?.role==="madam" ? normalizeStudioActivities(query.data?.activities)??EMPTY : EMPTY;
}
