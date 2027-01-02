"use client";

import Image from "next/image";
import { BrandLogo } from "@/components/atelier/BrandMark";
import { LoginPage } from "@/components/atelier/LoginPage";
import { cn } from "@/lib/utils";
import { NewYearGreeting } from "@/components/SeasonalTheme";
import { usePlatformSettings } from "@/components/atelier/PlatformExperience";

export function PlatformLogin({
  children,
  initialMode,
  eyebrow,
  heading,
  description,
  subtitle,
  tagline,
}: {
  children?: React.ReactNode;
  initialMode?: "login" | "register";
  eyebrow?: string;
  heading?: string;
  description?: string;
  subtitle?: string;
  tagline?: string;
} = {}) {
  const settings = usePlatformSettings();
  const isStudio = children == null;
  const isStudioRegistration = isStudio && initialMode === "register";
  return (
    <main
      className="clean-login h-[var(--mobile-visible-height,100dvh)] max-h-dvh overflow-y-auto bg-[#580F2B] p-0 text-[#2F151B] sm:bg-[var(--login-bg)] sm:p-3 md:p-4 lg:p-6"
      style={{ "--login-bg": settings.backgroundColor } as React.CSSProperties}
    >
      <div className={cn("mx-auto grid min-h-full content-start grid-rows-[auto_1fr] sm:grid-rows-1 w-full max-w-[1440px] grid-cols-1 overflow-hidden bg-[#580F2B] max-sm:bg-[linear-gradient(180deg,rgba(59,0,16,.78),rgba(48,8,24,.94)),url(/atelier-login.jpg)] max-sm:bg-cover max-sm:bg-center sm:rounded-[30px] sm:bg-[#fffdfc] sm:shadow-[0_30px_100px_rgba(57,16,25,0.18)] sm:ring-1 sm:ring-white/70 lg:grid-cols-[minmax(0,1.08fr)_minmax(0,.92fr)] lg:rounded-[30px]", isStudio && "max-sm:grid-rows-[minmax(min-content,1fr)]")}>
        <aside className={cn("relative isolate overflow-hidden bg-transparent sm:hidden lg:block lg:h-full lg:min-h-0 lg:bg-[#3B0010]", isStudio && "max-sm:hidden")}>
          <Image
            src="/atelier-login.jpg"
            alt=""
            fill
            priority
            sizes="55vw"
            className="hidden object-cover object-[center_38%] lg:block"
          />
          <div className="absolute inset-0 hidden bg-gradient-to-b from-[#230A10]/70 via-[#3B0010]/45 to-[#230A10]/80 lg:block" />
          <div className="relative z-10 flex h-full flex-col justify-between px-4 pb-1 pt-[max(10px,env(safe-area-inset-top))] text-white lg:p-12">
            <header className="flex min-w-0 items-center justify-center gap-3 lg:justify-start">
              <span className="inline-flex shrink-0 items-center rounded-xl bg-white px-2 py-1">
                <BrandLogo width={108} />
              </span>
              <p className="max-w-36 text-sm font-medium leading-snug text-[#F2D49A] lg:max-w-none">
                {subtitle ?? "Atelier management"}
              </p>
            </header>

            <div className="hidden max-w-[540px] pt-10 sm:block">
              <p className="text-xs font-semibold tracking-wide text-white/75">
                {eyebrow ?? (isStudioRegistration ? "Create your studio account" : "Made for the art of making")}
              </p>
              <h1 className="mt-3 font-sans text-4xl font-medium text-white! leading-[1.08] tracking-tight sm:text-5xl lg:text-6xl">
                {heading ?? (isStudioRegistration ? "Your craft. Your business." : settings.loginHeading)}
              </h1>
              <p className="mt-4 max-w-md text-sm leading-6 text-white/85 sm:text-base sm:leading-7">
                {description ?? (isStudioRegistration ? "Set up your studio and get ready to design, manage and grow with Sewsiness." : settings.loginDescription)}
              </p>
              <div className="mt-8 hidden items-center gap-3 text-xs tracking-wide text-white/80 sm:flex">
                <span className="h-px w-9 bg-white/55" />
                {tagline ?? "Thoughtfully made for your everyday craft"}
              </div>
            </div>
          </div>
        </aside>

        <section className={cn(
          "flex min-h-0 items-start justify-center px-4 sm:items-center pb-[max(12px,env(safe-area-inset-bottom))] pt-1 text-white sm:px-8 sm:py-8 sm:text-inherit md:px-8 lg:px-12 xl:px-[76px]",
          isStudio && "max-sm:min-h-min max-sm:px-5 max-sm:pb-[max(20px,env(safe-area-inset-bottom))] max-sm:pt-[max(20px,env(safe-area-inset-top))]",
        )}>
          <div data-studio-login-frame={isStudio ? "" : undefined} className={cn("w-full min-w-0 max-w-[480px] py-1 sm:my-auto sm:py-3", isStudio && "max-sm:my-auto max-sm:max-w-[400px]")}>
            {isStudio && <div data-studio-login-brand className="mb-4 flex w-full justify-center sm:hidden">
              <div className="inline-flex shrink-0 items-center rounded-2xl bg-white px-3 py-2 shadow-[0_5px_18px_rgba(48,8,24,.18)]">
                <BrandLogo width={144} />
              </div>
            </div>}
            <div className="mb-3 hidden sm:block lg:hidden">
              <BrandLogo width={168} />
            </div>
            <NewYearGreeting variant="login" />
            {children ?? <LoginPage initialMode={initialMode} />}
            <footer className="mt-3 text-center text-xs leading-relaxed text-white/70 [@media(max-height:700px)]:hidden sm:mt-4 sm:text-[#6F565D]">
              <p>{settings.loginFooter}</p>
            </footer>
          </div>
        </section>
      </div>
    </main>
  );
}
