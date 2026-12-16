"use client";

import type { ReactNode, Ref } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

// Shared registration controls. Keep phone input text at 16px to prevent
// keyboard zoom, with the same visible labels and focus treatment on desktop.
export const registrationControl = "min-h-12 h-12 w-full min-w-0 rounded-lg border border-[#DED5D8] bg-white px-3 text-base font-normal text-[#30272A] shadow-none outline-none placeholder:text-stone-400 focus-visible:border-[#800020] focus-visible:ring-2 focus-visible:ring-[#800020]/15 disabled:bg-stone-50 disabled:text-stone-500 sm:text-sm";
export const registrationTextarea = cn(registrationControl, "h-auto min-h-20 resize-y py-3");
export const registrationGrid = "grid min-w-0 gap-x-4 gap-y-3.5 min-[420px]:grid-cols-2";
export const registrationDialog = "flex min-h-0 flex-col gap-0 overflow-hidden rounded-xl border-[#E8DEE1] bg-white p-0 sm:max-w-[680px] sm:p-0 max-sm:pb-0!";
export const registrationDialogHeader = "shrink-0 gap-1 border-b border-[#EDE5E7] px-5 py-4 pr-14 sm:px-6 sm:pr-16";
export const registrationDialogBody = "min-h-0 flex-auto overflow-y-auto overscroll-contain px-5 py-5 sm:px-6";
export const registrationDialogFooter = "shrink-0 space-y-3 border-t border-[#EDE5E7] bg-white px-5 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:px-6";
export const registrationButtons = "flex items-center justify-end gap-3 [&>button]:min-h-12";

export function RegistrationField({label,htmlFor,required,hint,children,className}:{
  label:string;htmlFor:string;required?:boolean;hint?:string;children:ReactNode;className?:string;
}){
  return <div className={cn("min-w-0 space-y-1.5",className)}>
    <label htmlFor={htmlFor} className="block text-[13px] font-semibold leading-5 text-[#4A3A3F]">{label}{required&&<span className="ml-0.5 text-[#800020]" aria-hidden="true">*</span>}</label>
    {children}
    {hint&&<p id={`${htmlFor}-hint`} className="text-xs leading-relaxed text-stone-600">{hint}</p>}
  </div>;
}

export function RegistrationSection({title,children,className}: {title?:string;children:ReactNode;className?:string}){
  return <section className={cn("min-w-0 space-y-3.5",className)}>
    {title&&<h3 className="border-b border-[#EDE5E7] pb-2 text-sm font-semibold text-[#2F151B]">{title}</h3>}
    {children}
  </section>;
}

export function RegistrationSteps({labels,current,activeRef}:{labels:readonly string[];current:number;activeRef?:Ref<HTMLLIElement>}){
  return <ol aria-label="Registration progress" className="flex min-w-0 gap-2">
    {labels.map((label,index)=>(
      <li key={label} ref={index===current?activeRef:undefined} tabIndex={index===current?-1:undefined}
        aria-current={index===current?"step":undefined}
        className={cn("min-w-0 flex-1 outline-none",index===current?"text-[#800020]":"text-stone-500")}>
        <div className={cn("mb-2 h-1 rounded-full",index<current?"bg-[#C5A46D]":index===current?"bg-[#800020]":"bg-[#EDE5E7]")} aria-hidden="true"/>
        <span className="flex items-center gap-1 text-[11px] leading-4 sm:text-xs">
          {index<current&&<Check className="size-3 shrink-0 text-[#80602E]" aria-hidden="true"/>}
          <span className={cn("break-words",index===current?"font-semibold":"font-medium")}>{label}</span>
          {index<current&&<span className="sr-only"> completed</span>}
          {index===current&&<span className="sr-only">, step {index+1} of {labels.length}</span>}
        </span>
      </li>
    ))}
  </ol>;
}

export function RegistrationError({message}:{message:string}){
  return message?<p role="alert" className="rounded-lg border border-[#E7BDBD] bg-[#FFF6F5] px-3 py-2.5 text-sm leading-relaxed text-[#8E2727]">{message}</p>:null;
}
