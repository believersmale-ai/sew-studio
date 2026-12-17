"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/stores/auth";
import { apiGet } from "@/lib/api";
import { CleanSection, CleanListRow, CleanButton, CleanLoading, CleanError, CleanEmpty } from "@/components/atelier/clean/WorkspaceUI";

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
    <p className="mb-2 text-sm leading-relaxed text-stone-600">Browse published courses from Sewsiness Academy. Open a course to learn using your Academy learner account.</p>
    {courses.isPending ? <CleanLoading label="Loading Academy courses…"/>
      : courses.isError ? <CleanError title="Could not load Academy courses" retry={() => void courses.refetch()}/>
      : !courses.data?.length ? <CleanEmpty title="No online courses published yet" description="Check back after the Academy publishes a course."/>
      : <div className="min-w-0">
        {courses.data.map(course => <Link key={course.id} href={`/academy/${encodeURIComponent(course.slug)}`} aria-label={`View course: ${course.title}`} className="block min-w-0 rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#800020] hover:bg-[#FAF7F8]">
          <CleanListRow title={course.title} subtitle={<>
            {course.subtitle && <span className="block break-words">{course.subtitle}</span>}
            <span className="block text-xs text-stone-600">{[course.level, course.category, `${course.lessonCount} ${course.lessonCount === 1 ? "lesson" : "lessons"}`].filter(Boolean).join(" · ")}</span>
          </>} trailing={<span className="font-semibold text-[#800020]">View</span>}/>
        </Link>)}
      </div>}
  </CleanSection>;
}
