"use client";

import { AcademyCard, AcademyCardGrid } from "@/components/atelier/AcademyCards";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/stores/auth";
import { apiGet } from "@/lib/api";
import { CleanSection, CleanButton, CleanLoading, CleanError, CleanEmpty } from "@/components/atelier/clean/WorkspaceUI";

type OnlineCourse = { id: string; slug: string; title: string; subtitle: string; level: string; category: string; lessonCount: number };
type Source = "curriculum" | "webinars";

/** The Academy publishes these centrally; neither studios nor learners need to copy them. */
export function AcademyOnlineCourses({ source }: { source: Source }) {
  const user = useAuth(s => s.user);
  const courses = useQuery({
    queryKey: ["studio-academy-courses", source, user?.id, user?.shopId, user?.role],
    queryFn: () => apiGet<OnlineCourse[]>(`/api/academy/studio-courses?source=${source}`),
    enabled: !!user,
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: "always",
  });

  return <CleanSection title="Academy online courses" className="mb-6"
    action={<CleanButton variant="outline" disabled={courses.isFetching} onClick={() => void courses.refetch()}>{courses.isFetching ? "Refreshing…" : "Refresh courses"}</CleanButton>}>
    <p className="mb-2 text-sm leading-relaxed text-stone-600">Open a course in your learning workspace for its online lessons. Apprentice downloads are separate and appear under My learning resources when a trainer enrols you and your programme has files.</p>
    {courses.isPending ? <CleanLoading label="Loading Academy courses…"/>
      : courses.isError ? <CleanError title="Could not load Academy courses" retry={() => void courses.refetch()}/>
      : !courses.data?.length ? <CleanEmpty title="No online courses published yet" description="Check back after the Academy publishes a course."/>
      : <AcademyCardGrid>
        {courses.data.map(course => <AcademyCard key={course.id} kind="course" title={course.title}
          category={course.category} description={course.subtitle}
          meta={[course.level, `${course.lessonCount} ${course.lessonCount === 1 ? "lesson" : "lessons"}`]}
          href={`/academy/learn/${encodeURIComponent(course.slug)}`} action="Open course"/>)}
      </AcademyCardGrid>}
  </CleanSection>;
}

