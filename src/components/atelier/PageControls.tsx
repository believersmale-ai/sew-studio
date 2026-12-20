"use client";

import { useSyncExternalStore, useState } from "react";

const desktopQuery = "(min-width: 1024px)";

function subscribeToDesktop(onChange: () => void) {
  const screen = window.matchMedia(desktopQuery);
  screen.addEventListener("change", onChange);
  return () => screen.removeEventListener("change", onChange);
}

export function useStudioPageSize(compact: number, desktop: number) {
  const isDesktop = useSyncExternalStore(
    subscribeToDesktop,
    () => window.matchMedia(desktopQuery).matches,
    () => false,
  );
  return isDesktop ? desktop : compact;
}

export function usePage<T>(items: T[], size: number, filterKey: string) {
  const pageSize = Number.isFinite(size) ? Math.max(1, Math.floor(size)) : 1;
  const pages = Math.max(1, Math.ceil(items.length / pageSize));
  const [selection, setSelection] = useState({ filterKey, pageSize, index: 0 });
  const matches = selection.filterKey === filterKey && selection.pageSize === pageSize;
  const page = matches ? Math.min(selection.index, pages - 1) : 0;
  if (!matches || selection.index !== page) {
    setSelection({ filterKey, pageSize, index: page });
  }
  function setPage(index: number) {
    if (!Number.isFinite(index)) return;
    setSelection({ filterKey, pageSize, index: Math.max(0, Math.min(Math.floor(index), pages - 1)) });
  }
  const start = page * pageSize;
  const end = Math.min(start + pageSize, items.length);
  return { items: items.slice(start, end), start, end, page, pages, total: items.length, setPage };
}

export function PageControls({ page, pages, total, start, end, setPage }: {
  page: number;
  pages: number;
  total: number;
  start: number;
  end: number;
  setPage: (n: number) => void;
}) {
  const control = "min-h-11 min-w-11 rounded-md border border-stone-300 bg-white px-2 font-medium text-stone-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#800020] disabled:opacity-50";
  return (
    <nav aria-label="Record pagination" className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-200 px-2 py-2 text-xs">
      <button type="button" aria-label="Previous page" disabled={page === 0} onClick={() => setPage(page - 1)} className={control}>Previous</button>
      <span role="status" aria-live="polite" aria-atomic="true" className="min-w-0 text-center tabular-nums text-stone-600">
        {total === 0 ? "0 records" : <><span className="block">Page {page + 1} of {pages}</span><span className="block">{start + 1}–{end} of {total} {total === 1 ? "record" : "records"}</span></>}
      </span>
      <button type="button" aria-label="Next page" disabled={page >= pages - 1} onClick={() => setPage(page + 1)} className={control}>Next</button>
    </nav>
  );
}
