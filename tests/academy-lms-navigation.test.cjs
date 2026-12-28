// Execute the actual server pages with isolated dependencies. No production DB or accounts.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const root = path.resolve(__dirname, "../src");
const components = Object.fromEntries(["AcademyLearningShell", "AcademyLearningUnavailable", "SiteShell", "LessonView", "SignInPanel", "CleanScreen", "CleanEmpty", "CleanListRow", "CourseCover", "CourseEnrollment"].map(name => [name, function Component() {}]));
const course = { id: "course", slug: "start", title: "START", subtitle: "", level: "Beginner", category: "Business", description: "", lessonCount: 2, lessons: [
  { id: "first", title: "First lesson", section: "Start", kind: "reading", isPreview: false },
  { id: "second", title: "Second lesson", section: "Start", kind: "reading", isPreview: false },
] };
function fixture(overrides = {}) {
  const state = { learner: null, studio: null, course, progress: {}, allowed: true, enrolled: true, courses: [course], lessonReads: 0, catalogueReads: 0, ...overrides };
  const source = (file) => fs.readFileSync(path.join(root, file), "utf8");
  function load(file) {
    const mod = { exports: {} };
    const { outputText } = ts.transpileModule(source(file), { compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true
    } });
    const inject = name => {
      if (name === "next/navigation") return { redirect: to => { throw new Error("redirect:" + to); }, notFound: () => { throw new Error("not-found"); } };
      if (name === "next/link" || name === "react-markdown") return { __esModule: true, default: () => null };
      if (name === "@/lib/academy/auth") return { getLearner: async () => state.studio ? (state.allowed ? (state.learner || { id: "studio-learner", authKind: "studio", email: state.studio.email }) : null) : state.learner, getVerifiedEmailLearner: async () => state.learner, safeNext: v => v || "/academy/me" };
      if (name === "@/lib/db/session") return { getTenant: async () => state.studio };
      if (name === "@/lib/db/pool") return { getPool: () => ({ query: async () => ({ rows: [] }) }) };
      if (name === "@/lib/academy/studio-catalogue-access") return { studioCourseCatalogueAvailable: async () => state.allowed };
      if (name === "@/lib/academy/course-enrolment") return { isCourseEnrolled: async () => state.enrolled };
      if (name === "@/lib/academy/data") return {
        getCourse: async () => state.course, getProgress: async () => state.progress,
        getLesson: async (_id, lessonId) => { state.lessonReads++; return state.course.lessons.find(l => l.id === lessonId); },
        listEnrolledCourses: async () => { state.catalogueReads++; if (state.catalogueError) throw Error("database failure"); return state.courses; }
      };
      if (name === "@/components/atelier/clean/WorkspaceUI") return components;
      if (name.startsWith("@/components/")) return { ...components, heading: "" };
      return require(name);
    };
    new Function("require", "module", "exports", outputText)(inject, mod, mod.exports);
    return mod.exports.default;
  }
  const params = Promise.resolve({ slug: "start" });
  return { state, source, learn: (lesson) => load("app/academy/learn/[slug]/page.tsx")({ params, searchParams: Promise.resolve({ lesson }) }),
    publicCourse: () => load("app/academy/[slug]/page.tsx")({ params }),
    library: () => load("app/academy/learn/page.tsx")(), signIn: () => load("app/academy/sign-in/page.tsx")({searchParams:Promise.resolve({next:"/academy/learn/start"})}) };
}
function find(node, type) {
  if (!node || typeof node !== "object") return undefined;
  if (node.type === type) return node;
  const kids = node.props?.children;
  for (const child of Array.isArray(kids) ? kids.flat(Infinity) : [kids]) {
    const result = find(child, type); if (result) return result;
  }
}
test("studio curriculum and webinars do not mount the official Academy catalogue", () => {
  const { source } = fixture();
  for (const file of ["views/Curriculum.tsx","views/Webinars.tsx","components/atelier/AcademyCurriculumOutlines.tsx"]) assert.doesNotMatch(source(file), /AcademyOnlineCourses/);
  assert.doesNotMatch(source("components/academy/LessonView.tsx"), /href="\/academy"|href=\{\x60\/academy\/\$\{/);
});
test("signed-in Academy learner resumes first incomplete lesson inside LMS", async () => {
  const f = fixture({ learner: { id: "learner" }, studio: { role: "madam" }, progress: { first: { completed: true, position: 0 } } });
  const page = await f.learn();
  assert.equal(page.type, components.AcademyLearningShell);
  assert.equal(page.props.studio, true);
  assert.equal(page.props.learner, true);
  const lesson = find(page, components.LessonView);
  assert.equal(lesson.props.current.id, "second");
  assert.equal(lesson.props.signedIn, true);
  assert.equal(f.state.lessonReads, 1);
});
test("verified studio identity without specific course enrolment cannot read protected lesson", async () => {
  const f = fixture({ studio: { email: "owner@example.test", role: "madam" }, enrolled:false });
  const page = await f.learn();
  assert.equal(page.type, components.AcademyLearningShell);
  assert.ok(find(page, components.CourseEnrollment));
  assert.equal(find(page, components.LessonView),undefined);
  assert.equal(f.state.lessonReads, 0);
  await assert.rejects(f.signIn(), /redirect:\/academy\/learn\/start/);
});
test("studio role or platform denial doesn't fall back to the public verification form", async () => {
  const f = fixture({ studio: { role: "staff" }, allowed: false, learner: {id:"unrelated-email-learner"} });
  assert.equal((await f.learn()).type, components.AcademyLearningUnavailable);
  assert.equal((await f.signIn()).type, components.AcademyLearningUnavailable);
  assert.equal(f.state.lessonReads, 0);
});
test("existing signed-in accounts visiting old public course URL enter LMS", async () => {
  for (const identity of [{ learner: { id: "learner" } }, { studio: { role: "staff" } }]) {
    const f = fixture(identity);
    await assert.rejects(f.publicCourse(), /redirect:\/academy\/learn\/start/);
  }
});
test("anonymous visitors retain public course page; preview still accessible", async () => {
  const f = fixture({ course: { ...course, lessons: course.lessons.map((l, i) => ({ ...l, isPreview: i === 0 })) } });
  assert.equal((await f.publicCourse()).type, components.SiteShell);
  const page = await f.learn("first");
  assert.equal(page.type, components.AcademyLearningShell);
  assert.equal(find(page, components.LessonView).props.signedIn, false);
  assert.equal(f.state.lessonReads, 1);
  assert.ok(find(await f.learn("second"), components.SignInPanel));
  assert.equal(f.state.lessonReads, 1);
});
test("unpublished/missing course remains unavailable; empty published course has guidance", async () => {
  const f = fixture({ course: null, learner: { id: "learner" } });
  await assert.rejects(f.learn(), /not-found/);
  await assert.rejects(f.publicCourse(), /not-found/);
  f.state.course = { ...course, lessons: [] };
  assert.equal(find(await f.learn(), components.CleanEmpty).props.title, "No lessons yet");
});
test("LMS library retains studio role and platform gate, distinguishes empty from error", async () => {
  const guest = fixture();
  await assert.rejects(guest.library(), /redirect:\/academy\/sign-in\?next=\/academy\/learn/);
  const f = fixture({ studio: { role: "staff" }, allowed: false });
  assert.equal((await f.library()).type, components.AcademyLearningUnavailable);
  assert.equal(f.state.catalogueReads, 0);
  f.state.allowed = true;
  assert.equal(find(await f.library(), components.CleanListRow).props.title, "START");
  f.state.courses = [];
  assert.equal(find(await f.library(), components.CleanEmpty).props.title, "No courses enrolled yet");
  f.state.catalogueError = true;
  await assert.rejects(f.library(), /database failure/);
  f.state.catalogueError = false; f.state.studio = null; f.state.learner = { id: "learner" }; f.state.allowed = false; f.state.courses = [course];
  assert.equal(find(await f.library(), components.CleanListRow).props.title, "START");
});
