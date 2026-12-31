"use client";

import { useRef, type ReactNode } from "react";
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

export function StudioAssistantDialog({open,onOpenChange,children,composer,mode,onBack,onSettings,settingsDisabled}:Props) {
  const close=useRef<HTMLButtonElement>(null);
  const launcher=useRef<HTMLButtonElement>(null);
  // Restore focus after the modal focus trap is removed. Do not steal focus
  // from a newly opened dialog or attempt to focus a hidden/unmounted launcher.
  function restoreLauncherFocus(event: Event) {
    event.preventDefault();
    const trigger=launcher.current;
    if(!trigger) return;
    const restore=()=>{
      if(launcher.current!==trigger||!trigger.isConnected||trigger.dataset.state!=="closed"||trigger.closest("[inert], [aria-hidden=true]")||getComputedStyle(trigger).visibility!=="visible")return;
      const active=document.activeElement;
      if(active===trigger)return;
      if(active&&active!==document.body&&active!==document.documentElement)return;
      trigger.focus({preventScroll:true});
    };
    restore();
    // Radix completes focus-scope cleanup after its close-autofocus event.
    // One deferred attempt handles that ordering without overriding user focus.
    requestAnimationFrame(restore);
  }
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
      <Dialog.Content data-studio-assistant-dialog data-assistant-mode={mode} className={styles.dialog} onOpenAutoFocus={event=>{event.preventDefault();close.current?.focus({preventScroll:true});}} onCloseAutoFocus={restoreLauncherFocus}>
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
