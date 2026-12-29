import { AcademyLearningShell } from "./AcademyLearningShell";
import { CleanEmpty, CleanScreen } from "@/components/atelier/clean/WorkspaceUI";

/** Don't send a restricted signed-in studio to a second sign-in flow. */
export function AcademyLearningUnavailable({ title = "Academy courses", current = "courses" }: {
  title?: string;
  current?: "courses" | "learning" | "sign-in";
}) {
  return <AcademyLearningShell studio current={current}>
    <CleanScreen>
      <h1 className="text-2xl font-semibold">{title}</h1>
      <CleanEmpty title="Course catalogue unavailable" description="Your studio does not currently have access to the learning sections. Contact your studio administrator for help."/>
    </CleanScreen>
  </AcademyLearningShell>;
}
