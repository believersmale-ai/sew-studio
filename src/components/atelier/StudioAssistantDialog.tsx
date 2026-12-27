"use client";

import { useEffect, useRef, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { ArrowLeft, MessageCircle, Settings2, Sparkles, X } from "lucide-react";
import styles from "./StudioAssistantDialog.module.css";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
  composer: ReactNode;
  mode: "chat" | "voice" | "settings";
  onBack: () => void;
  onSettings: () => void;
  settingsDisabled?: boolean;
};

// Keep the launcher out of normal document flow. Prefer the bottom right,
// then choose nearby clear space rather than covering a button, input, link,
// disclosure or sticky form action.
function useClearLauncher(open: boolean) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (open || !ref.current) return;
    const button = ref.current;
    let frame = 0;
    const measure = () => {
      frame = 0;
      if (!button.isConnected) return;
      const main = document.querySelector<HTMLElement>("[data-workspace-main]");
      if (!main) return;
      const dock = document.querySelector<HTMLElement>("[data-workspace-bottom-nav]");
      const header = main.querySelector<HTMLElement>("[data-workspace-header]") ?? main.querySelector<HTMLElement>("header");
      const dockBox = dock?.getBoundingClientRect();
      const headerBox = header?.getBoundingClientRect();
      const vw = document.documentElement.clientWidth;
      const vh = window.innerHeight;
      const viewport = window.visualViewport;
      const visibleBottom = viewport ? Math.min(vh, viewport.offsetTop + viewport.height) : vh;
      const editing = document.activeElement?.matches("input,textarea,select,[contenteditable=true]");
      // Do not cover a focused field or raised mobile keyboard.
      if (editing && vh - visibleBottom > 80) {
        button.dataset.obstructed = "true";
        return;
      }
      const bottomLimit = dockBox && dockBox.height > 0 ? Math.min(visibleBottom, dockBox.top) - 9 : visibleBottom - 16;
      const topLimit = Math.max(12, headerBox && headerBox.height > 0 ? headerBox.bottom + 10 : 12);
      const sidebar = document.querySelector<HTMLElement>("#studio-sidebar")?.getBoundingClientRect();
      const leftLimit = sidebar && sidebar.width > 0 ? sidebar.right + 14 : 14;
      const blockers = Array.from(main.querySelectorAll<HTMLElement>(
        "button,a[href],input,select,textarea,summary,[role=button],[contenteditable=true]"
      )).filter(el => el !== button && !button.contains(el) && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden")
        .map(el => el.getBoundingClientRect())
        .filter(r => r.width > 0 && r.height > 0 && r.bottom > topLimit && r.top < visibleBottom);
      const clear = (x: number, y: number, w: number, h: number) => blockers.every(r =>
        x + w + 4 <= r.left || x >= r.right + 4 || y + h + 4 <= r.top || y >= r.bottom + 4
      );
      // Icon-only on dense layouts. If a page temporarily has no clear space,
      // leave its controls unobstructed until scrolling exposes space again.
      const find = (compact: boolean) => {
        button.dataset.compact = String(compact);
        const {width:w,height:h} = button.getBoundingClientRect();
        const right = vw - w - 14;
        const xs = [right,leftLimit,Math.round((right + leftLimit)/2)].filter((x,i,all) => x >= leftLimit && x+w <= vw-10 && all.indexOf(x) === i);
        for (let y = bottomLimit-h; y >= topLimit; y-=12) {
          for (const x of xs) if (clear(x,y,w,h)) return {x,y};
        }
        return null;
      };
      const position = find(false) ?? find(true);
      if (position) {
        button.style.setProperty("--assistant-launcher-x", position.x+"px");
        button.style.setProperty("--assistant-launcher-y", position.y+"px");
        delete button.dataset.obstructed;
      } else button.dataset.obstructed = "true";
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(measure); };
    schedule();
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, true);
    window.visualViewport?.addEventListener("resize",schedule);
    window.visualViewport?.addEventListener("scroll",schedule);
    document.addEventListener("focusin",schedule);
    document.addEventListener("focusout",schedule);
    const main = document.querySelector("[data-workspace-main]");
    const observer = new ResizeObserver(schedule);
    if(main)observer.observe(main);
    const mutation = new MutationObserver(schedule);
    if(main)mutation.observe(main,{childList:true,subtree:true,attributes:true,attributeFilter:["aria-expanded","data-state","hidden"]});
    return () => {
      if(frame)cancelAnimationFrame(frame);
      observer.disconnect();mutation.disconnect();
      window.removeEventListener("resize",schedule);
      window.removeEventListener("scroll",schedule,true);
      window.visualViewport?.removeEventListener("resize",schedule);
      window.visualViewport?.removeEventListener("scroll",schedule);
      document.removeEventListener("focusin",schedule);
      document.removeEventListener("focusout",schedule);
    };
  },[open]);
  return ref;
}

export function StudioAssistantDialog({open,onOpenChange,children,composer,mode,onBack,onSettings,settingsDisabled}:Props) {
  const launcher=useClearLauncher(open);
  const close=useRef<HTMLButtonElement>(null);
  return <Dialog.Root open={open} onOpenChange={onOpenChange}>
    <Dialog.Trigger asChild>
      <button ref={launcher} type="button" aria-label="Ask Sewsiness" title="Ask Sewsiness" data-studio-assistant-launcher className={styles.launcher}>
        <span className={styles.launchIcon} aria-hidden="true"><MessageCircle size={23} strokeWidth={1.8}/><Sparkles size={12} strokeWidth={2.1}/></span>
        <span className={styles.launchShort} aria-hidden="true">Ask</span>
        <span className={styles.launchLong} aria-hidden="true">Ask Sewsiness</span>
      </button>
    </Dialog.Trigger>
    <Dialog.Portal>
      <Dialog.Overlay className={styles.overlay}/>
      <Dialog.Content data-studio-assistant-dialog data-assistant-mode={mode} className={styles.dialog} onOpenAutoFocus={event=>{event.preventDefault();close.current?.focus({preventScroll:true});}}>
        <header className={styles.header}>
          <div className={styles.headerMain}>
            {mode==="chat"?<div className={styles.headerIcon} aria-hidden="true"><Sparkles size={21} strokeWidth={1.8}/></div>:<button type="button" aria-label="Back to chat" className={styles.headerAction} onClick={onBack}><ArrowLeft size={22} aria-hidden="true"/></button>}
            <div className={styles.titleWrap}><Dialog.Title className={styles.title}>Ask Sewsiness</Dialog.Title><p className={styles.description}>{mode==="voice"?"Voice conversation":mode==="settings"?"Assistant settings":"Your studio assistant"}</p><Dialog.Description className="sr-only">Check authorized studio records or prepare unsaved forms. Studio facts stay in Sewsiness. Optional AI and audio require separate permissions.</Dialog.Description></div>
          </div>
          <div className={styles.headerActions}>{mode==="chat"&&<button type="button" aria-label="Assistant settings" title="Assistant settings" className={styles.headerAction} disabled={settingsDisabled} onClick={onSettings}><Settings2 size={20} aria-hidden="true"/></button>}
          <Dialog.Close ref={close} aria-label="Close assistant" className={styles.close}><X size={22} aria-hidden="true"/></Dialog.Close></div>
        </header>
        <div data-studio-assistant-scroll className={styles.body}>{children}</div>
        <footer className={styles.footer} data-studio-assistant-composer>{composer}</footer>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
