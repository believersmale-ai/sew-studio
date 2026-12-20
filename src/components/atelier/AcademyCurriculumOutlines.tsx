"use client";

import { AcademyOnlineCourses } from "@/components/atelier/AcademyOnlineCourses";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { AcademyCard, AcademyCardGrid, AcademyCover } from "@/components/atelier/AcademyCards";
import { apiGet, apiPost } from "@/lib/api";
import { useAuth } from "@/stores/auth";
import { useMenuSettings } from "@/stores/menu-settings";
import { CleanScreen, CleanSection, CleanLoading, CleanError, CleanEmpty, CleanButton } from "@/components/atelier/clean/WorkspaceUI";

type Outline = { kind?: "programme"|"template"; id: string; name: string; level: string; durationWeeks: number | null; description: string | null; units: { title: string; outcomes: string | null }[] };
export function AcademyCurriculumOutlines() {
  const user = useAuth(s => s.user);
  const refresh = useMenuSettings(s => s.load);
  const [selected, setSelected] = useState<string | null>(null);
  const [requesting, setRequesting] = useState(false);
  const [requestError, setRequestError] = useState("");
  const outlines = useQuery({ queryKey: ["academy-outlines", user?.id, user?.shopId, user?.role], queryFn: () => apiGet<Outline[]>("/api/academy/curriculum-outlines"), enabled: !!user });
  const access = useQuery({ queryKey: ["academy-outline-request", user?.id, user?.shopId], queryFn: () => apiGet<{enabled:boolean;status:string|null}>("/api/plan/academy-request"), enabled: user?.role === "madam" });
  async function requestAccess() {
    setRequesting(true); setRequestError("");
    try { await apiPost("/api/plan/academy-request", {}); await access.refetch(); }
    catch { setRequestError("Could not submit your request. Refresh access and try again."); }
    finally { setRequesting(false); }
  }
  const active = outlines.data?.find(p => p.id === selected);
  const activeId = active?.id;
  const detailHeading = useRef<HTMLHeadingElement>(null);
  const restoreFocus = useRef(false);
  useEffect(() => {
    if (activeId) detailHeading.current?.focus();
    else if (restoreFocus.current) {
      restoreFocus.current = false;
      document.getElementById("academy-outline-grid")?.focus();
    }
  }, [activeId]);
  return <CleanScreen>
    <AcademyOnlineCourses source="curriculum"/>
    <CleanSection title="Curriculum suggestions and outlines" action={<CleanButton variant="outline" onClick={() => void refresh()}>Refresh access</CleanButton>}>
      <p className="text-sm leading-relaxed text-stone-600">Browse suggested templates and published apprenticeship outlines. Templates become studio programmes only when an eligible studio copies them. Apprenticeship enrolment, training materials, assessments and certificates require studio Academy access.</p>
      {outlines.isPending ? <CleanLoading label="Loading programme outlines…"/> : outlines.isError ? <CleanError retry={() => void outlines.refetch()}/> : !outlines.data?.length ? <CleanEmpty title="No published apprenticeship programmes yet" description="Check back when the Academy publishes its curriculum."/> : active ? <div className="mt-4 space-y-3">
        <CleanButton variant="link" onClick={() => { restoreFocus.current = true; setSelected(null); }}>All programme outlines</CleanButton>
        <AcademyCover compact kind={active.kind === "template" ? "template" : "programme"} topic={active.name}/>
        <h3 ref={detailHeading} tabIndex={-1} className="text-lg font-semibold break-words">{active.name}</h3>
        <p className="text-sm text-stone-600">{[active.level, active.durationWeeks ? active.durationWeeks + (active.durationWeeks === 1 ? " week" : " weeks") : null].filter(Boolean).join(" · ")}</p>
        {active.kind==="template"&&<p className="text-sm text-stone-600">Suggested template · copy and customize with studio Academy access.</p>}
        {active.description && <p className="whitespace-pre-wrap break-words text-sm">{active.description}</p>}
        <CleanSection title="Learning outcomes">{active.units.map((unit,i)=><div key={i} className="border-b border-[#E4DEDD] py-3"><h4 className="font-semibold break-words text-sm">{unit.title}</h4>{unit.outcomes && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-stone-600">{unit.outcomes}</p>}</div>)}</CleanSection>
      </div> : <div id="academy-outline-grid" tabIndex={-1} className="mt-3"><AcademyCardGrid>
        {outlines.data.map(p=><AcademyCard key={p.id} kind={p.kind === "template" ? "template" : "programme"} title={p.name}
          description={p.description} meta={[p.level, p.durationWeeks ? `${p.durationWeeks} ${p.durationWeeks === 1 ? "week" : "weeks"}` : null, `${p.units.length} ${p.units.length === 1 ? "unit" : "units"}`]}
          action="View outline" onClick={()=>setSelected(p.id)}/>)}
      </AcademyCardGrid></div>}
    </CleanSection>
    <CleanSection title="Academy access">
      {user?.role !== "madam" ? <p className="text-sm text-stone-600">Ask your studio owner about Academy access.</p> : access.isPending ? <CleanLoading label="Checking access…"/> : access.isError ? <CleanError retry={()=>void access.refetch()}/> : access.data?.status === "pending" ? <p className="text-sm text-stone-600">Your request is pending review.</p> : access.data?.enabled ? <p className="text-sm text-stone-600">Academy access has been activated. Refresh access above.</p> : <><p className="mb-3 text-sm text-stone-600">Request access to enrol trainees and use the Academy training tools.</p><CleanButton disabled={requesting} onClick={()=>void requestAccess()}>{requesting ? "Submitting…" : "Request Academy access"}</CleanButton>{requestError && <p role="alert" className="mt-2 text-sm text-[#800020]">{requestError}</p>}</>}
    </CleanSection>
  </CleanScreen>;
}

