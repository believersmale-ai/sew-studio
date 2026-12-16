"use client";

import { useEffect, useRef, useState } from "react";
import { Eye, EyeOff, Lock, Mail, Phone, Store, User as UserIcon, Users } from "lucide-react";
import { useAuth } from "@/stores/auth";
import { toast } from "sonner";
import { PremiumButton } from "@/components/atelier/PremiumButton";
import { cn } from "@/lib/utils";
import { StudioRegistrationFields } from "@/components/atelier/StudioRegistrationFields";
import { STUDIO_CURRENCIES, emptyStudioContact, emptyStudioDetails, validStudioPhone, validateStudioContact, validateStudioDetails, type StudioContact } from "@/lib/studio-registration";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type Mode = "login" | "register";

/**
 * api.ts throws errors like `"409 Conflict — {"error":"..."}"`.
 * Pull a clean user-facing message out of that payload.
 */
export function extractApiError(err: unknown, fallback: string): string {
  if (err instanceof Error) {
    const m = err.message;
    const idx = m.indexOf("—");
    if (idx >= 0) {
      const payload = m.slice(idx + 1).trim();
      try {
        const parsed = JSON.parse(payload);
        if (parsed?.error) return String(parsed.error);
      } catch {
        if (payload) return payload;
      }
    }
    return m || fallback;
  }
  return fallback;
}

export const inputClass =
  "h-[52px] w-full rounded-xl border border-[#ECDEE1] bg-white px-4 text-base text-[#2F151B] outline-none transition placeholder:text-[#7A6268] focus:border-[#800020] focus:ring-4 focus:ring-[#800020]/10 sm:h-[52px] sm:text-sm " +
  // Phones: generous touch fields with a leading icon.
  "max-sm:rounded-2xl max-sm:border-0 max-sm:pl-12 max-sm:shadow-none max-sm:placeholder:text-[#7A6268] max-sm:focus:ring-white/35";

export const phoneButton =
  "max-sm:rounded-2xl max-sm:bg-[#F2D49A] max-sm:text-[#580F2B] max-sm:shadow-[0_8px_20px_rgba(49,10,19,0.3)] max-sm:hover:bg-[#FAF0F2] max-sm:focus-visible:ring-white/60 max-sm:focus-visible:ring-offset-[#5C1626]";

export function LoginPage() {
  const { login, register, hydrate, status } = useAuth();
  const [mode, setMode] = useState<Mode>("login");

  // shared / login state
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  // register-only state
  const [shopName, setShopName] = useState("");
  const [fullName, setFullName] = useState("");
  const [gender, setGender] = useState<string>("Female");
  const [ownerPhone,setOwnerPhone]=useState("");
  const [confirmPassword,setConfirmPassword]=useState("");
  const [step,setStep]=useState(0);
  const [details,setDetails]=useState({...emptyStudioDetails});
  const [studioContact,setStudioContact]=useState({...emptyStudioContact});
  const registrationInFlight=useRef(false);
  const stepHeading=useRef<HTMLHeadingElement>(null);
  const updateContact=(key:keyof StudioContact,value:string)=>setStudioContact(v=>({...v,[key]:value}));
  const stepLabels=["Studio profile","Contact & setup","Owner account"];

  useEffect(() => {
    if (status === "loading") hydrate();
  }, [status, hydrate]);

  const switchMode = (m: Mode) => {
    if(submitting||registrationInFlight.current||m===mode)return;
    setMode(m);
    setError("");
    setPassword("");setConfirmPassword("");setShowPassword(false);
    setStep(0);
  };

  const submitLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const user = await login(email, password, rememberMe);
      toast.success(`Welcome back, ${user.fullName.split(" ")[0]}.`);
    } catch (err) {
      const msg = extractApiError(err, "Could not sign in.");
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  function goStep(next:number){
    setError("");setStep(next);
    requestAnimationFrame(()=>stepHeading.current?.focus());
  }
  function studioError(){
    if(!shopName.trim()||shopName.trim().length>120)return "Enter your studio name (up to 120 characters).";
    return validateStudioDetails({...details,staffCount:"",apprenticeCount:""}).error??null;
  }
  function setupError(){
    return validateStudioContact(studioContact).error??validateStudioDetails({...emptyStudioDetails,staffCount:details.staffCount,apprenticeCount:details.apprenticeCount}).error??null;
  }
  const submitRegister=async(e:React.FormEvent)=>{
    e.preventDefault();
    if(registrationInFlight.current)return;
    setError("");
    const businessError=studioError();
    if(businessError){if(step!==0)goStep(0);setError(businessError);return;}
    if(step===0){goStep(1);return;}
    const contactError=setupError();
    if(contactError){if(step!==1)goStep(1);setError(contactError);return;}
    if(step===1){goStep(2);return;}
    if(!fullName.trim()||fullName.trim().length>120){setError("Enter your full name (up to 120 characters).");return;}
    if(email.trim().length>254||!/^\S+@[^\s@]+\.[^\s@]+$/.test(email.trim())||email.trim().split("@").length!==2){setError("Enter a valid email address.");return;}
    if(!validStudioPhone(ownerPhone.trim())){setError("Enter a valid owner phone number.");return;}
    if(password.length<8||password.length>1024){setError("Use a password with 8 to 1024 characters.");return;}
    if(password!==confirmPassword){setError("Your passwords do not match.");return;}
    const registration=validateStudioDetails(details);
    const contact=validateStudioContact(studioContact);
    if(registration.error||contact.error){setError(registration.error||contact.error||"Check your registration details.");return;}
    registrationInFlight.current=true;setSubmitting(true);
    try{
      const user=await register({
        shopName:shopName.trim(),fullName:fullName.trim(),email:email.trim(),password,gender,
        phone:ownerPhone.trim()||undefined,
        registration:registration.details,...contact.contact,
      });
      toast.success(`Welcome to ${user.shop?.name||shopName.trim()}!`);
    }catch(err){
      const msg=extractApiError(err,"Could not create your studio.");
      setError(msg);toast.error(msg);
    }finally{registrationInFlight.current=false;setSubmitting(false);}
  };
  const registrationInput=cn(inputClass,"max-sm:pl-4");

  return (
    <>
      <PhoneTabs mode={mode} onSwitch={switchMode} />
      {mode === "login" ? (
        <section key="login" id="panel-login" role="tabpanel" aria-labelledby="tab-login" className="animate-fade-in motion-reduce:animate-none">
          <p className="hidden text-xs font-semibold uppercase tracking-[0.2em] text-[#800020] sm:block">
            Your studio, in good hands
          </p>
          <h2 className="font-serif text-[28px] font-medium tracking-tight text-[#2F151B] max-sm:text-white! sm:mt-3 sm:text-[42px]">
            Sign in
          </h2>
          

          <form onSubmit={submitLogin} className="mt-3 space-y-3 max-sm:space-y-3 [@media(max-height:700px)]:space-y-2.5 sm:mt-8 sm:space-y-5">
            <Field label="Email address" htmlFor="email" icon={Mail}>
              <input
                id="email"
                type="email"
                inputMode="email"
                autoCapitalize="none"
                spellCheck={false}
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={inputClass}
                placeholder="Email address"
              />
            </Field>

            <Field label="Password" htmlFor="password" icon={Lock}>
              <PasswordInput
                id="password"
                value={password}
                onChange={setPassword}
                show={showPassword}
                onToggle={() => setShowPassword((v) => !v)}
                autoComplete="current-password"
              />
            </Field>

            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 pt-0.5 text-xs">
              <label className="inline-flex min-h-12 cursor-pointer items-center gap-2 text-[#776267] max-sm:text-white/90!">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(event) => setRememberMe(event.target.checked)}
                  className="size-4 shrink-0 accent-[#800020] max-sm:accent-white"
                />
                Keep me signed in
              </label>
              <a
                href="/forgot-password"
                className="inline-flex min-h-12 items-center font-medium text-[#800020] underline-offset-4 hover:underline max-sm:text-white!"
              >
                Forgot password?
              </a>
            </div>

            {error && <ErrorNote>{error}</ErrorNote>}

            <PremiumButton
              type="submit"
              size="lg"
              loading={submitting}
              className={cn("h-[52px] w-full rounded-xl bg-[#800020] text-white shadow-[0_8px_18px_rgba(131,33,56,0.2)] hover:bg-[#650019] sm:h-[52px]", phoneButton)}
            >
              {submitting ? "Signing in…" : "Sign in"}
            </PremiumButton>
          </form>

          <div className="mt-4 border-t border-[#F3E7EA] pt-4 max-sm:border-0 max-sm:pt-0 max-sm:text-center sm:mt-8 sm:pt-6">
              <p className="text-[13px] leading-5 text-[#776267] max-sm:hidden sm:text-sm sm:leading-6">
                New to Sewsiness?
              </p>
            <button
              type="button"
              onClick={() => switchMode("register")}
              className="mt-2 text-sm font-semibold text-[#800020] underline-offset-4 hover:underline max-sm:hidden"
            >
              Create a shop account <span aria-hidden="true">→</span>
            </button>
            <p className="mt-2.5 text-[13px] leading-5 text-[#776267] max-sm:mt-0 max-sm:text-white/90! sm:mt-5 sm:text-sm sm:leading-6">
              Work with studios as a freelancer?{" "}
              <a
                href="/freelancer"
                className="font-medium text-[#800020] underline-offset-4 hover:underline max-sm:text-white! max-sm:underline"
              >
                Freelancer sign in
              </a>
            </p>
          </div>
        </section>
      ) : (
        <section key="register" id="panel-register" role="tabpanel" aria-labelledby="tab-register" className="animate-fade-in motion-reduce:animate-none">
          <h2 className="font-serif text-2xl font-medium tracking-tight text-[#2F151B] max-sm:text-white! sm:mt-2 sm:text-4xl">Register your studio</h2>
          <div className="mt-4" aria-label={`Registration step ${step+1} of 3`}>
            <div className="grid grid-cols-3 gap-1.5" aria-hidden="true">
              {stepLabels.map((label,i)=><div key={label} className={cn("h-1.5 rounded-full",i<=step?"bg-[#800020] max-sm:bg-[#F2D49A]":"bg-[#EEDFE3] max-sm:bg-white/25")}/>)}
            </div>
            <h3 ref={stepHeading} tabIndex={-1} className="mt-2 text-sm font-semibold text-[#580F2B] outline-none max-sm:text-white!">Step {step+1} of 3 · {stepLabels[step]}</h3>
          </div>
          <form noValidate onSubmit={submitRegister} className="mt-4 space-y-4 sm:mt-5">
            <fieldset disabled={submitting} className="space-y-4 min-w-0">
              {step===0&&<>
                <Field label="Studio / business name" htmlFor="shopName" required icon={Store}>
                  <input id="shopName" type="text" required maxLength={120} autoComplete="organization" value={shopName} onChange={e=>setShopName(e.target.value)} className={inputClass} placeholder="e.g. Adom Couture"/>
                </Field>
                <StudioRegistrationFields details={details} onChange={setDetails} section="business" auth/>
                <StudioRegistrationFields details={details} onChange={setDetails} section="location" auth/>
              </>}
              {step===1&&<>
                <p className="text-xs text-stone-600 max-sm:text-white/85!">Optional business contact information for invoices and receipts. Use business contact details, not private ones.</p>
                <Field label="Studio phone / WhatsApp" htmlFor="studio-phone" icon={Phone}>
                  <input id="studio-phone" type="tel" autoComplete="tel" value={studioContact.contactPhone} onChange={e=>updateContact("contactPhone",e.target.value)} maxLength={40} className={inputClass} placeholder="+233 …"/>
                </Field>
                <Field label="Studio email" htmlFor="studio-email" icon={Mail}>
                  <input id="studio-email" type="email" autoComplete="off" value={studioContact.contactEmail} onChange={e=>updateContact("contactEmail",e.target.value)} maxLength={254} className={inputClass} placeholder="hello@yourstudio.com"/>
                </Field>
                <Field label="Business address / digital address" htmlFor="studio-address">
                  <input id="studio-address" autoComplete="street-address" value={studioContact.address} onChange={e=>updateContact("address",e.target.value)} maxLength={300} className={registrationInput} placeholder="Street, town, digital address"/>
                </Field>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Tax / business registration no." htmlFor="studio-tax-id">
                    <input id="studio-tax-id" value={studioContact.taxId} onChange={e=>updateContact("taxId",e.target.value)} maxLength={100} className={registrationInput} placeholder="Optional"/>
                  </Field>
                  <Field label="Studio currency" htmlFor="studio-currency" required>
                    <select id="studio-currency" value={studioContact.currency} onChange={e=>updateContact("currency",e.target.value)} className={registrationInput}>{STUDIO_CURRENCIES.map(([code,name])=><option key={code} value={code}>{code} — {name}</option>)}</select>
                  </Field>
                </div>
                <StudioRegistrationFields details={details} onChange={setDetails} section="team" auth/>
              </>}
              {step===2&&<>
                <Field label="Owner's full name" htmlFor="fullName" required icon={UserIcon}>
                  <input id="fullName" type="text" required maxLength={120} autoComplete="name" value={fullName} onChange={e=>setFullName(e.target.value)} className={inputClass} placeholder="Full name"/>
                </Field>
                <Field label="Owner's phone" htmlFor="owner-phone" icon={Phone}>
                  <input id="owner-phone" type="tel" autoComplete="tel" value={ownerPhone} onChange={e=>setOwnerPhone(e.target.value)} maxLength={40} className={inputClass} placeholder="+233 …"/>
                </Field>
                <Field label="Gender / owner title" htmlFor="gender" icon={Users}>
                  <Select value={gender} onValueChange={setGender}>
                    <SelectTrigger id="gender" className="h-[52px] w-full rounded-xl border-[#ECDEE1] bg-white text-base font-normal data-[size=default]:h-[52px] text-[#2F151B] sm:text-sm max-sm:rounded-2xl max-sm:border-0 max-sm:pl-12"><SelectValue/></SelectTrigger>
                    <SelectContent><SelectItem value="Female">Female · Madam</SelectItem><SelectItem value="Male">Male · Master</SelectItem></SelectContent>
                  </Select>
                </Field>
                <Field label="Sign-in email" htmlFor="reg-email" required icon={Mail}>
                  <input id="reg-email" type="email" inputMode="email" autoCapitalize="none" spellCheck={false} required maxLength={254} autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} className={inputClass} placeholder="Email address"/>
                </Field>
                <Field label="Password" htmlFor="reg-password" required hint="At least 8 characters" icon={Lock}>
                  <PasswordInput id="reg-password" value={password} onChange={setPassword} show={showPassword} onToggle={()=>setShowPassword(v=>!v)} autoComplete="new-password" minLength={8}/>
                </Field>
                <Field label="Confirm password" htmlFor="reg-confirm" required icon={Lock}>
                  <PasswordInput id="reg-confirm" value={confirmPassword} onChange={setConfirmPassword} show={showPassword} onToggle={()=>setShowPassword(v=>!v)} autoComplete="new-password" minLength={8}/>
                </Field>
                <p className="rounded-xl border border-[#EEDFE3] bg-[#FAF0F2] p-3 text-xs text-[#580F2B]">Your two-month studio trial begins when you create your account.</p>
              </>}
            </fieldset>
            {error&&<ErrorNote>{error}</ErrorNote>}
            <div className="flex gap-3">
              {step>0&&<PremiumButton type="button" variant="outline" size="lg" disabled={submitting} onClick={()=>goStep(step-1)} className="shrink-0">Back</PremiumButton>}
              <PremiumButton type="submit" size="lg" loading={submitting} className={cn("h-[52px] flex-1 rounded-xl bg-[#800020] text-white hover:bg-[#650019]",phoneButton)}>
                {submitting?"Creating studio…":step<2?"Continue":"Create studio account"}
              </PremiumButton>
            </div>
          </form>
          <p className="mt-4 text-sm text-[#776267] max-sm:hidden">Already have a studio?{" "}<button type="button" disabled={submitting} onClick={()=>switchMode("login")} className="font-medium text-[#800020] underline-offset-4 hover:underline">Back to sign in</button></p>
        </section>
      )}
    </>
  );
}

/* ---------- small pieces ---------- */

export function Field({
  label,
  htmlFor,
  required,
  hint,
  icon: Icon,
  children,
}: {
  label: string;
  htmlFor: string;
  required?: boolean;
  hint?: string;
  icon?: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
}) {
  return (
    <div>
      {/* Keep labels visible while users enter values. */}
      <label htmlFor={htmlFor} className="mb-1.5 block text-[13px] font-semibold text-[#4F3138] max-sm:text-white! sm:mb-2">
        {label}
        {required && <span className="ml-0.5 text-[#800020] max-sm:text-[#F2D49A]!" aria-hidden="true">*</span>}
      </label>
      <div className="relative">
        {Icon && (
          <Icon className="pointer-events-none absolute left-4 top-1/2 z-10 hidden size-[18px] -translate-y-1/2 text-[#5C1626] max-sm:block" />
        )}
        {children}
      </div>
      {hint && <p className="mt-1.5 hidden text-xs leading-relaxed text-stone-400 sm:block">{hint}</p>}
    </div>
  );
}

export function PasswordInput({
  id,
  value,
  onChange,
  show,
  onToggle,
  autoComplete,
  minLength,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  show: boolean;
  onToggle: () => void;
  autoComplete: string;
  minLength?: number;
}) {
  return (
    <div className="relative">
      <input
        id={id}
        type={show ? "text" : "password"}
        required
        minLength={minLength}
        autoComplete={autoComplete}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={inputClass + " pr-14"}
        placeholder="Password"
      />
      <button
        type="button"
        onClick={onToggle}
        className="absolute right-1 top-1/2 flex size-12 -translate-y-1/2 items-center justify-center rounded-lg text-[#86696F] transition-colors hover:bg-[#F9F1F3] hover:text-[#5F464C] max-sm:rounded-2xl max-sm:text-[#7A6268]"
        aria-label={show ? "Hide password" : "Show password"}
      >
        {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}

export function ErrorNote({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="rounded-xl border border-[#a3333d]/20 bg-[#a3333d]/5 px-3.5 py-2.5 text-sm text-[#8f2933] max-sm:rounded-2xl max-sm:border-0 max-sm:bg-white max-sm:py-2 max-sm:text-[13px]">
      {children}
    </p>
  );
}

/** Sign in / Sign up tabs shown on phones only (desktop keeps its headings and links). */
export function PhoneTabs({ mode, onSwitch }: { mode: Mode; onSwitch: (m: Mode) => void }) {
  const tab = (m: Mode, label: string) => (
    <button
      type="button"
      role="tab"
      id={`tab-${m}`}
      aria-selected={mode === m}
      aria-controls={`panel-${m}`}
      onClick={() => onSwitch(m)}
      className={cn(
        "relative min-h-12 flex-1 pb-1.5 text-[15px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[#5C1626]",
        mode === m ? "font-semibold text-white" : "font-medium text-white/75"
      )}
    >
      {label}
      <span
        aria-hidden="true"
        className={cn(
          "absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-white transition-opacity",
          mode === m ? "opacity-100" : "opacity-0"
        )}
      />
    </button>
  );
  return (
    <div role="tablist" aria-label="Account" className="mb-3 mt-0 flex items-end justify-between px-1 sm:hidden">
      {tab("login", "Sign in")}
      {tab("register", "Sign up")}
    </div>
  );
}
