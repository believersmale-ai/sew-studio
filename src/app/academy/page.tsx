import type { Metadata } from "next";
import Link from "next/link";
import { Award, Clock3, PlayCircle, Users, BookOpen, CalendarDays, ArrowRight } from "lucide-react";
import { EditorialPhoto } from "@/components/site/EditorialPhoto";
import { SiteShell, heading } from "@/components/site/SiteShell";
import { TrainingInterest } from "@/components/site/TrainingInterest";
import { TrainingSessions } from "@/components/site/TrainingSessions";
import { CourseCover } from "@/components/academy/CourseCover";
import { ContinueLearning } from "@/components/academy/ContinueLearning";
import { listPublishedCoursesStrict } from "@/lib/academy/data";
import { isPastSession, loadPublicTrainings } from "@/lib/public-trainings";
import { loadWebsiteContent } from "@/lib/website-content.server";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Sewsiness Academy",
  description: "Free video courses, live classes and certificates for people who sew for a living. Learn pricing, record keeping and how to pay yourself.",
};

export default async function AcademyPage() {
  const [courses, trainings, { contact: CONTACT }] = await Promise.all([listPublishedCoursesStrict().catch(error=>{console.error("[academy courses]",error);return null;}), loadPublicTrainings(), loadWebsiteContent()]);
  const upcoming = trainings.filter((s) => !isPastSession(s));
  const replays = trainings.filter((s) => isPastSession(s) && s.hasReplay).reverse();
  return (
    <SiteShell>
      <section className="site-dark-panel relative overflow-hidden bg-[#2b0712] px-5 py-8 text-white sm:px-8 sm:py-16">
        <img src="/sewsiness-atelier-hero.webp" alt="" className="absolute inset-0 h-full w-full object-cover object-[70%_30%] opacity-25" />
        <div className="absolute inset-0 bg-[linear-gradient(90deg,#2b0712_8%,rgba(43,7,18,.7)_60%,rgba(43,7,18,.35))]" />
        <div className="relative mx-auto max-w-7xl">
          <p className="mb-3 text-xs font-bold text-[#E6C58D]">Sewsiness Academy</p>
          <h1 className={`${heading} max-w-3xl text-4xl font-semibold leading-[1.08] text-white sm:text-6xl`}>Build your fashion business.</h1>
          <p className="mt-6 max-w-xl text-base leading-8 text-white/80">Explore free courses, check when live classes are available, and see each course’s requirements for earning a certificate.</p>
          <div className="mt-6 flex flex-wrap gap-3"><a href="#courses" className="inline-flex min-h-12 items-center rounded-lg bg-[#E6C58D] px-5 py-3 font-semibold text-[#35121D]">Explore courses</a><a href="#register-interest" className="inline-flex min-h-12 items-center rounded-lg border border-white/70 px-5 py-3 font-semibold text-white">Register training interest</a></div>
          <div className="mt-8 max-w-2xl"><ContinueLearning tone="dark" /></div>
          <div className="mt-8 flex flex-wrap gap-x-8 gap-y-2 text-sm text-white/80">
            <span className="flex items-center gap-2"><PlayCircle className="size-4 text-[#f2c14e]" /> Watch on your phone</span>
            <span className="flex items-center gap-2"><Award className="size-4 text-[#f2c14e]" /> Certificate you can verify</span>
          </div>
        </div>
      </section>

      <nav aria-label="Academy sections" className="border-b border-[#EADDE0] bg-white"><div className="mx-auto grid max-w-7xl grid-cols-2 gap-2 px-5 py-4 sm:grid-cols-4 sm:px-8">{[{href:"#courses",label:"Courses",Icon:BookOpen},{href:"#live",label:"Live classes",Icon:CalendarDays},{href:"#register-interest",label:"Training registration",Icon:Users},{href:"/academy/me",label:"My learning",Icon:Award}].map(({href,label,Icon})=><Link key={href} href={href} className="flex min-h-12 items-center gap-2 rounded-lg border border-[#EADDE0] px-3 py-2 text-sm font-semibold text-[#800020] hover:bg-[#FCF8F5]"><Icon className="size-5 shrink-0"/>{label}</Link>)}</div></nav>
      <section id="courses" className="scroll-mt-32 px-5 py-9 sm:px-8 sm:py-20">
        <div className="mx-auto max-w-7xl">
          <h2 className={`${heading} text-4xl font-semibold text-[#35121d] sm:text-5xl`}>Courses</h2>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-[#6F565D]">Start with the foundations, practise with the tools, then continue to the next level. Existing studio account holders can learn with their current account.</p>
          {courses===null ? <div role="alert" className="mt-6 border-y border-[#EADDE0] py-5 text-sm text-[#6F565D]"><p>Courses could not load. Please try again.</p><a href="/academy" className="mt-2 inline-flex min-h-11 items-center font-semibold text-[#800020] underline">Try again</a></div> : courses.length === 0 ? (
            <p className="mt-8 rounded-2xl border border-[#e6d6d8] bg-white p-10 text-center text-sm leading-7 text-[#6F565D]">The first courses are being recorded. Join the <a href={CONTACT.community} className="font-bold text-[#800020] underline">WhatsApp community</a> and you will hear the moment they open.</p>
          ) : (
            <div className="mt-6 divide-y divide-[#EADDE0] border-y border-[#EADDE0] sm:grid sm:grid-cols-2 sm:gap-4 sm:divide-y-0 sm:border-0 lg:grid-cols-3">
              {courses.map((c) => (
                <Link key={c.id} href={`/academy/${c.slug}`} className="group flex min-w-0 items-start gap-3 py-4 transition hover:bg-white sm:block sm:overflow-hidden sm:rounded-xl sm:border sm:border-[#e6d6d8] sm:bg-white sm:py-0 sm:hover:shadow-md">
                  <CourseCover course={c} className="aspect-[4/3] w-24 shrink-0 rounded-md sm:aspect-[5/3] sm:w-full sm:rounded-none"/>
                  <div className="min-w-0 flex-1 sm:p-5">
                    <h3 className={`${heading} break-words text-2xl font-semibold leading-tight text-[#35121d] group-hover:text-[#800020] sm:text-3xl`}>{c.title}</h3>
                    {c.subtitle && <p className="mt-2 text-sm leading-6 text-[#6F565D]">{c.subtitle}</p>}
                    <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs font-semibold text-[#6F565D] sm:mt-4">
                      <span className="sm:hidden">{c.level}</span>
                      <span className="flex items-center gap-1.5"><PlayCircle className="size-3.5" />{c.lessonCount} {c.lessonCount===1?"lesson":"lessons"}</span>
                      {c.minutes > 0 && <span className="flex items-center gap-1.5"><Clock3 className="size-3.5" />{c.minutes} min</span>}
                      {c.learners > 0 && <span className="flex items-center gap-1.5"><Users className="size-3.5" />{c.learners} learning</span>}
                    </p>
                    <span className="mt-2 flex items-center gap-2 text-sm font-semibold text-[#800020] sm:mt-4 sm:border-t sm:border-[#EADDE0] sm:pt-3">View course <ArrowRight className="size-4"/></span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>

      <section id="live" className="scroll-mt-32 bg-[#f5ece8] px-5 py-9 sm:px-8 sm:py-20">
        <div className="mx-auto max-w-7xl">
          <div className="grid gap-5 lg:grid-cols-[1.05fr_.95fr] lg:items-center lg:gap-10">
            <div>
              <h2 className={`${heading} text-4xl font-semibold text-[#35121d] sm:text-5xl`}>Live classes</h2>
              <p className="mt-3 max-w-2xl text-sm leading-7 text-[#6F565D]">Join with your email, no app to install. Ask questions in the class chat and the host answers them.</p>
            </div>
            <EditorialPhoto name="academy" className="aspect-[2/1] rounded-xl lg:aspect-[16/7]" />
          </div>
          <div className="mt-8"><TrainingSessions sessions={upcoming} emptyText={<>No live class is scheduled right now.{CONTACT.community && <> <a href={CONTACT.community} className="font-bold text-[#800020] underline">Join our WhatsApp community</a> to hear about the next one first.</>}</>} /></div>
          {replays.length > 0 && <><h3 className={`${heading} mt-16 text-3xl font-semibold text-[#35121d]`}>Watch a past class</h3><div className="mt-6"><TrainingSessions sessions={replays} /></div></>}
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-5 py-12 sm:px-8"><TrainingInterest/></div>
      <section className="px-5 py-12 sm:px-8">
        <p className="mx-auto max-w-7xl text-sm text-[#6F565D]">Hiring someone who says they studied with us? <Link href="/academy/verify" className="font-bold text-[#800020] underline">Check a certificate number</Link>.</p>
      </section>
    </SiteShell>
  );
}
