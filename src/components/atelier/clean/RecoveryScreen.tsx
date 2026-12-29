import type { ReactNode } from "react";

export const recoveryAction = "inline-flex min-h-11 items-center justify-center rounded-lg px-4 py-2 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#800020]";
export const recoveryPrimary = `${recoveryAction} bg-[#800020] text-white hover:bg-[#650019]`;
export const recoverySecondary = `${recoveryAction} border border-[#800020] text-[#800020] hover:bg-[#FAF5F6]`;

export function RecoveryScreen({ title, description, actions, headingRef }: {
  title: string;
  description: string;
  actions: ReactNode;
  headingRef?: React.Ref<HTMLHeadingElement>;
}) {
  return (
    <main className="grid min-h-dvh place-items-center bg-[#FCF8F5] px-4 py-10 font-body text-[#30272A]">
      <div className="w-full max-w-lg space-y-4 rounded-2xl border border-[#EEDFE3] bg-white p-6 sm:p-8">
        <p className="text-sm font-semibold text-[#800020]">Sewsiness</p>
        <h1 tabIndex={headingRef ? -1 : undefined} ref={headingRef} className="text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>
        <p className="text-sm leading-6 text-[#62545A]">{description}</p>
        <div className="flex flex-wrap gap-3 pt-1">{actions}</div>
      </div>
    </main>
  );
}
