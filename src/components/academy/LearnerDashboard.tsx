import Link from "next/link";
import Image from "next/image";
import { ArrowRight, BookOpen, CheckCircle2, GraduationCap, Layers3, Award, Flame, LibraryBig, PlayCircle, Download } from "lucide-react";
import type { CourseCard } from "@/lib/academy/data";
import type { Learner } from "@/lib/academy/auth";
import { MaterialLibrary } from "./MaterialLibrary";
import { SignOutButton } from "./SignOutButton";
import { CourseCover } from "./CourseCover";
import styles from "./learner-dashboard.module.css";

type EnrolledCourse = CourseCard & { done: number; completedAt: string | Date | null; lastLessonId: string | null };
type Certificate = { code: string; courseTitle: string; issuedAt: string | Date };
type DashboardData = { courses: EnrolledCourse[]; certificates: Certificate[]; streak: number };

function progress(c: EnrolledCourse) {
  return c.lessonCount > 0 ? Math.max(0, Math.min(100, Math.round(c.done / c.lessonCount * 100))) : 0;
}
function lessonLink(c: EnrolledCourse) {
  const route = "/academy/learn/" + encodeURIComponent(c.slug);
  return c.lastLessonId ? route + "?lesson=" + encodeURIComponent(c.lastLessonId) : route;
}
const completed = (c: EnrolledCourse) => Boolean(c.completedAt);

function CourseProgress({ course }: { course: EnrolledCourse }) {
  const pct = progress(course);
  return <div className={styles.progress}>
    <div className={styles.progressCaption}><span>{course.done} of {course.lessonCount} {course.lessonCount === 1 ? "lesson" : "lessons"}</span><strong>{pct}%</strong></div>
    <div className={styles.track} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={course.title + " progress"}>
      <span style={{ width: pct + "%" }}/>
    </div>
  </div>;
}

export function LearnerDashboard({ learner, data }: { learner: Pick<Learner, "fullName" | "email" | "authKind">; data: DashboardData }) {
  const courses = data.courses;
  // Keep original relative order within each group; unfinished work comes first.
  const orderedCourses = [...courses.filter(c => !completed(c) && c.done > 0), ...courses.filter(c => !completed(c) && c.done <= 0), ...courses.filter(completed)];
  const current = courses.find(c => !completed(c) && c.done > 0) ?? courses.find(c => !completed(c));
  const counts = [
    { key: "enrolled", label: "Enrolled courses", value: courses.length, Icon: Layers3 },
    { key: "lessons", label: "Lessons completed", value: courses.reduce((n, c) => n + Number(c.done), 0), Icon: BookOpen },
    { key: "completed", label: "Courses completed", value: courses.filter(completed).length, Icon: CheckCircle2 },
    { key: "certificates", label: "Certificates earned", value: data.certificates.length, Icon: Award }
  ];
  return <div className={styles.dashboard}>
    <div className={styles.intro}>
      <div className="min-w-0">
        <p className={styles.eyebrow}>Your learning workspace</p>
        <h1>My learning</h1>
        <p className={styles.account}>Welcome{learner.fullName.trim() ? ", " + learner.fullName.trim() : ""}. <span className={styles.email}>{learner.email}</span></p>
      </div>
      <div className={styles.accountActions}>{data.streak > 1 && <span className={styles.streak}><Flame size={16} aria-hidden="true"/> {data.streak}-day learning streak</span>}{learner.authKind === "email" && <SignOutButton/>}</div>
    </div>
    <section aria-labelledby="learning-next" className={styles.hero}>
      <div className={styles.heroContent}>
        <p className={styles.heroEyebrow}><GraduationCap size={18} aria-hidden="true"/> Sewsiness Academy</p>
        <h2 id="learning-next">{current ? "Pick up where you left off." : courses.length ? "Keep growing your craft." : "Your next chapter starts here."}</h2>
        {current ? <><p className={styles.heroCourse}>{current.title}</p><p className={styles.heroCopy}>{current.done} of {current.lessonCount} lessons completed</p><Link className={styles.primary} href={lessonLink(current)}><PlayCircle size={19} aria-hidden="true"/> {current.done > 0 ? "Continue learning" : "Start learning"} <ArrowRight size={17} aria-hidden="true"/></Link></> :
          <><p className={styles.heroCopy}>{courses.length ? "Review your completed courses or discover what to study next." : "Explore the Academy, enrol in a course and build your fashion skills one lesson at a time."}</p><Link className={styles.primary} href="/academy">Explore Academy <ArrowRight size={17} aria-hidden="true"/></Link></>}
      </div>
      <div className={styles.heroArt}><Image src="/site/maker.webp" alt="" fill sizes="(max-width: 620px) 104px, (max-width: 900px) 250px, 390px" priority className={styles.heroImage}/></div>
    </section>
    <section className={styles.metrics} aria-label="Learning progress summary">
      {counts.map(({ key, label, value, Icon }) => <div key={key} className={styles.metric}><span className={styles.metricIcon}><Icon size={20} aria-hidden="true"/></span><div><strong>{value}</strong><span>{label}</span></div></div>)}
    </section>
    <div className={styles.workspace}>
      <section id="my-courses" aria-labelledby="courses-heading" className={styles.courses}>
        <div className={styles.sectionHeading}><div><p className={styles.eyebrow}>Study & practice</p><h2 id="courses-heading">My courses</h2></div><Link className={styles.textLink} href="/academy">Browse courses <ArrowRight size={16} aria-hidden="true"/></Link></div>
        {courses.length === 0 ? <div className={styles.empty}><BookOpen aria-hidden="true" size={28}/><h3>No courses started</h3><p>Choose a published course and enrol to start learning.</p><Link href="/academy" className={styles.secondary}>Explore courses</Link></div> : <div className={styles.courseGrid}>
          {orderedCourses.map(c => <article key={c.id} className={styles.course}>
            <CourseCover course={c} className={styles.courseCover}/>
            <div className={styles.courseBody}>
              <span className={completed(c) ? styles.done : styles.inProgress}>{completed(c) ? "Completed" : c.done > 0 ? "In progress" : "Ready to start"}</span>
              <h3>{c.title}</h3>
              {c.subtitle && <p className={styles.subtitle}>{c.subtitle}</p>}
              <p className={styles.courseMeta}>{[c.level, c.category].filter(Boolean).join(" · ")}</p>
              <CourseProgress course={c}/>
              <Link className={styles.secondary} href={lessonLink(c)}>{completed(c) ? "Review" : c.done > 0 ? "Continue" : "Start course"} <ArrowRight size={16} aria-hidden="true"/></Link>
            </div>
          </article>)}
        </div>}
      </section>
      <aside className={styles.aside} aria-label="Learning resources and certificates">
        <section id="learning-materials" className={styles.sidePanel} aria-labelledby="resources-heading">
          <div className={styles.panelHeading}><span className={styles.panelIcon}><LibraryBig size={21} aria-hidden="true"/></span><div><p className={styles.eyebrow}>Learning library</p><h2 id="resources-heading">My resources</h2></div></div>
          <p className={styles.panelCopy}>Open your registered training materials here. Your online course lessons and assessments stay in their course.</p>
          <MaterialLibrary scope="session"/>
        </section>
        <section id="my-certificates" className={styles.sidePanel} aria-labelledby="certificates-heading">
          <div className={styles.panelHeading}><span className={styles.panelIcon}><Award size={21} aria-hidden="true"/></span><div><p className={styles.eyebrow}>Achievements</p><h2 id="certificates-heading">My certificates</h2></div></div>
          {data.certificates.length === 0 ? <div className={styles.certEmpty}><Award size={30} aria-hidden="true"/><p><strong>No certificates yet</strong></p><p>Finish every lesson in a course to earn your first certificate.</p></div> : <ul className={styles.certList}>
            {data.certificates.map(c => <li key={c.code}><div><h3>{c.courseTitle}</h3><p>{c.code}</p><p>{new Date(c.issuedAt).toLocaleDateString("en-GB", {dateStyle:"long",timeZone:"UTC"})}</p></div><a className={styles.secondary} aria-label={"Download certificate for " + c.courseTitle} href={"/api/academy/certificates/" + encodeURIComponent(c.code) + "/pdf"} target="_blank" rel="noopener noreferrer"><Download size={17} aria-hidden="true"/> Download</a></li>)}
          </ul>}
        </section>
      </aside>
    </div>
  </div>;
}
