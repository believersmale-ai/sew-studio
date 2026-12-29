/** Native anchor navigation moves focus to the matching tabindex="-1" content landmark. */
export function SkipLink({ target }: { target: string }) {
  return (
    <a
      href={`#${target}`}
      className="fixed left-4 top-[max(1rem,env(safe-area-inset-top))] z-[100] inline-flex min-h-11 -translate-y-[200%] items-center rounded-lg bg-[#800020] px-4 py-2 text-sm font-semibold text-white focus:translate-y-0 focus:outline focus:outline-2 focus:outline-offset-[-3px] focus:outline-white focus:shadow-[0_0_0_2px_#800020]"
    >
      Skip to content
    </a>
  );
}
