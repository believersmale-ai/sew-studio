"use client";

import { TRIAL_ADJECTIVE } from "@/lib/studio-trial";
import { useEffect, useRef, useState,useCallback } from "react";
import { Eye, EyeOff, Lock, Mail, Phone, ShieldCheck } from "lucide-react";
import { useAuth } from "@/stores/auth";
import { toast } from "sonner";
import { PremiumButton } from "@/components/atelier/PremiumButton";
import { AlternativeSignIn,GoogleRegistrationOption } from "@/components/atelier/AlternativeSignIn";
import { cn } from "@/lib/utils";
import { AccountConsentChoices, consentSubmission, emptyConsentDraft } from "@/components/atelier/AccountConsentChoices";
import { StudioRegistrationFields } from "@/components/atelier/StudioRegistrationFields";
import { firstInvalidRegistrationStep } from "@/lib/registration-steps";
import { RegistrationError, RegistrationField, RegistrationSection, RegistrationSteps, registrationControl, registrationGrid } from "@/components/atelier/RegistrationForm";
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
  "h-12 w-full rounded-xl border border-[#ECDEE1] bg-white px-4 text-base text-[#2F151B] outline-none transition placeholder:text-[#7A6268] focus:border-[#800020] focus:ring-4 focus:ring-[#800020]/10 sm:h-[52px] sm:text-sm " +
  // Phones: generous touch fields with a leading icon.
  "max-sm:rounded-2xl max-sm:border-0 max-sm:pl-12 max-sm:shadow-none max-sm:placeholder:text-[#7A6268] max-sm:focus:ring-white/35";

export const authLinkClass =
  "inline-flex min-h-11 items-center font-semibold text-[#800020] underline-offset-4 hover:underline max-sm:text-white max-sm:underline";

export const phoneButton =
  "max-sm:rounded-2xl max-sm:bg-[#F2D49A] max-sm:text-[#580F2B] max-sm:shadow-[0_8px_20px_rgba(49,10,19,0.3)] max-sm:hover:bg-[#FAF0F2] max-sm:focus-visible:ring-white/60 max-sm:focus-visible:ring-offset-[#5C1626]";

export function LoginPage({ initialMode = "login" }: { initialMode?: Mode } = {}) {
  const { login, register, hydrate, status } = useAuth();
  const mode = initialMode;

  // shared / login state
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [emailConfirmed,setEmailConfirmed]=useState(false);
  const [phoneLogin,setPhoneLogin]=useState(false),[phoneMode,setPhoneMode]=useState(false),[loginPhone,setLoginPhone]=useState("");
  const [mfaRequired,setMfaRequired]=useState(false),[pendingFactor,setPendingFactor]=useState(false),[mfaCode,setMfaCode]=useState("");

  // register-only state
  const [shopName, setShopName] = useState("");
  const [googleEmail,setGoogleEmail]=useState<string|null>(null);
  const verifiedGoogle=useCallback((value:string|null)=>{setGoogleEmail(value);if(value)setEmail(value);else setEmail("");},[]);
  const [fullName, setFullName] = useState("");
  const [gender, setGender] = useState<string>("Female");
  const [ownerPhone,setOwnerPhone]=useState("");
  const [confirmPassword,setConfirmPassword]=useState("");
  const [step,setStep]=useState(0);
  const [details,setDetails]=useState({...emptyStudioDetails});
  const [studioContact,setStudioContact]=useState({...emptyStudioContact});
  const registrationInFlight=useRef(false);
  const activeStep=useRef<HTMLLIElement>(null);
  const updateContact=(key:keyof StudioContact,value:string)=>setStudioContact(v=>({...v,[key]:value}));
  const [consent,setConsent]=useState(emptyConsentDraft);
  const stepLabels=["Studio","Location","Setup","Owner","Privacy"] as const;

  useEffect(() => {
    if (status === "loading") hydrate();
  }, [status, hydrate]);
  useEffect(()=>{
    if(mode==="login" && new URLSearchParams(window.location.search).get("activation")==="confirmed")setEmailConfirmed(true);
  },[mode]);

  useEffect(()=>{if(mode!=="login")return;let active=true;fetch("/api/auth/studio-security",{cache:"no-store"}).then(r=>r.ok?r.json():null).then(info=>{if(active&&info){setPhoneLogin(info.phoneLogin===true);setPendingFactor(info.mfaPending===true);}}).catch(()=>{});return()=>{active=false;};},[mode]);
  const submitPendingFactor=async(e:React.FormEvent)=>{e.preventDefault();setError("");setSubmitting(true);try{const r=await fetch("/api/auth/studio-security/complete",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({code:mfaCode}),cache:"no-store"});const body=await r.json();if(!r.ok)throw new Error(body.error||"Verification was not completed.");window.location.assign("/app");}catch(err){setError(err instanceof Error?err.message:"Verification was not completed.");}finally{setMfaCode("");setSubmitting(false);}};
  const submitLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const user = await login(phoneMode?"":email, password, rememberMe,{...(phoneMode?{phone:loginPhone}:{}),...(mfaRequired?{mfaCode}:{})});
      setPassword("");setMfaCode("");
      toast.success(`Welcome back, ${user.fullName.split(" ")[0]}.`);
    } catch (err) {
      const msg = extractApiError(err, "Could not sign in.");
      if(err instanceof Error&&/mfa_(required|invalid|throttled|unavailable)/.test(err.message))setMfaRequired(true);
      setMfaCode("");
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  function goStep(next:number){
    setError("");setStep(next);
    requestAnimationFrame(()=>activeStep.current?.focus());
  }
  function stepError(index:number):string|null{
    if(index===0){
      if(!shopName.trim()||shopName.trim().length>120)return "Enter your studio name (up to 120 characters).";
      const {businessType,businessActivities,businessStructure,establishedYear,specialities}=details;
      return validateStudioDetails({...emptyStudioDetails,businessType,businessActivities,businessStructure,establishedYear,specialities}).error??null;
    }
    if(index===1){
      const {country,region,town}=details;
      if(studioContact.address.trim().length>300)return "Enter a business address of up to 300 characters.";
      return validateStudioDetails({...emptyStudioDetails,country,region,town}).error??null;
    }
    if(index===2)return validateStudioContact(studioContact).error??validateStudioDetails({...emptyStudioDetails,staffCount:details.staffCount,apprenticeCount:details.apprenticeCount}).error??null;
    if(index===4)return consent.required?null:"Accept the Terms of Use and acknowledge the Privacy Policy to continue. Optional AI choices may be left off.";
    if(!fullName.trim()||fullName.trim().length>120)return "Enter your full name (up to 120 characters).";
    if(email.trim().length>254||!/^\S+@[^\s@]+\.[^\s@]+$/.test(email.trim())||email.trim().split("@").length!==2)return "Enter a valid email address.";
    if(!validStudioPhone(ownerPhone.trim()))return "Enter a valid owner phone number.";
    if(password.length<8||password.length>1024)return "Use a password with 8 to 1024 characters.";
    if(password!==confirmPassword)return "Your passwords do not match.";
    return null;
  }
  const submitRegister=async(e:React.FormEvent)=>{
    e.preventDefault();
    if(registrationInFlight.current)return;
    const invalid=firstInvalidRegistrationStep(step,stepError);
    if(invalid){if(invalid.step!==step)goStep(invalid.step);setError(invalid.message);return;}
    if(step<stepLabels.length-1){goStep(step+1);return;}
    const registration=validateStudioDetails(details);
    const contact=validateStudioContact(studioContact);
    if(registration.error||contact.error){setError(registration.error||contact.error||"Check your registration details.");return;}
    registrationInFlight.current=true;setSubmitting(true);setError("");
    try{
      const user=await register({
        shopName:shopName.trim(),fullName:fullName.trim(),email:email.trim(),password,gender,...(googleEmail?{googleSignup:true}:{}),
        phone:ownerPhone.trim()||undefined,registration:registration.details,...contact.contact,consent:consentSubmission(consent),
      });
      if ("activationRequired" in user) {
        window.location.replace("/studio/registration-sent");
        return;
      }
      toast.success(`Welcome to ${user.shop?.name||shopName.trim()}!`);
    }catch(err){
      const msg=extractApiError(err,"Could not create your studio.");
      setError(msg);toast.error(msg);
    }finally{registrationInFlight.current=false;setSubmitting(false);}
  };

  if(mode==="login"&&pendingFactor)return <section aria-labelledby="studio-mfa-heading" className="space-y-4"><p className="text-xs font-semibold uppercase tracking-[.15em] text-[#B68C3E] max-sm:text-[#F2D49A]">Step 2 of 2</p><h2 id="studio-mfa-heading" className="text-3xl font-semibold text-[#2F151B] max-sm:text-white">Verify it’s you</h2><p className="text-sm text-stone-600 max-sm:text-white/90">Enter your authenticator or unused recovery code.</p><form onSubmit={submitPendingFactor} className="space-y-3"><Field label="Verification code" htmlFor="studio-pending-code" icon={ShieldCheck}><input id="studio-pending-code" required maxLength={80} autoComplete="one-time-code" value={mfaCode} onChange={e=>setMfaCode(e.target.value)} className={inputClass} /></Field>{error&&<ErrorNote>{error}</ErrorNote>}<PremiumButton type="submit" size="lg" loading={submitting} className={cn("w-full",phoneButton)}>Verify and sign in</PremiumButton></form><button type="button" className={authLinkClass} onClick={async()=>{await fetch("/api/auth/logout",{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"}).catch(()=>{});window.location.assign("/app");}}>Use another sign-in method</button></section>;
  return (
    <>
      {mode === "login" ? (
        <section key="login" id="panel-login" aria-labelledby="studio-signin-heading" className="animate-fade-in motion-reduce:animate-none">
          <p className="text-[10px] font-semibold uppercase tracking-[.19em] text-[#B68C3E] max-sm:text-[#F2D49A]">Your studio workspace</p>
          <h2 id="studio-signin-heading" className="mt-1 font-sans text-[28px] font-semibold tracking-tight text-[#2F151B] max-sm:text-white! sm:mt-2 sm:text-[42px]">
            Sign in
          </h2>
          <p className="mt-1 hidden text-sm leading-6 text-[#776267] sm:block">Welcome back. Design, manage and grow your business.</p>
          

          {emailConfirmed&&<p role="status" className="mt-3 rounded-xl border border-[#D5DEC7] bg-[#F3F8EE] px-3 py-2 text-sm text-[#36542B]">Email confirmed. Sign in to finish opening your studio.</p>}
          <form onSubmit={submitLogin} className="mt-2 space-y-2.5 sm:mt-8 sm:space-y-5">
            {phoneLogin&&<div className="grid grid-cols-2 gap-1 rounded-xl bg-white/15 p-1"><button type="button" aria-pressed={!phoneMode} onClick={()=>{setPhoneMode(false);setMfaRequired(false);setMfaCode("");}} className={cn("min-h-11 rounded-lg px-2 text-sm font-semibold",!phoneMode?"bg-white text-[#800020] shadow-sm":"text-[#2F151B] max-sm:text-white")}>Email</button><button type="button" aria-pressed={phoneMode} onClick={()=>{setPhoneMode(true);setMfaRequired(false);setMfaCode("");}} className={cn("min-h-11 rounded-lg px-2 text-sm font-semibold",phoneMode?"bg-white text-[#800020] shadow-sm":"text-[#2F151B] max-sm:text-white")}>Phone number</button></div>}
            {phoneMode?<Field label="Verified phone number" htmlFor="login-phone" icon={Phone}><input id="login-phone" type="tel" inputMode="tel" autoComplete="tel" required maxLength={40} value={loginPhone} onChange={e=>{setLoginPhone(e.target.value);setMfaRequired(false);}} className={inputClass} placeholder="+233 XX XXX XXXX"/></Field>:<Field label="Email address" htmlFor="email" icon={Mail}>
              <input
                id="email"
                type="email"
                inputMode="email"
                autoCapitalize="none"
                spellCheck={false}
                required
                autoComplete="email"
                value={email}
                onChange={(e) => {setEmail(e.target.value);setMfaRequired(false);}}
                className={inputClass}
                placeholder="Email address"
              />
            </Field>}

            <Field label="Password" htmlFor="password" icon={Lock}>
              <PasswordInput
                id="password"
                value={password}
                onChange={v=>{setPassword(v);setMfaRequired(false);}}
                show={showPassword}
                onToggle={() => setShowPassword((v) => !v)}
                autoComplete="current-password"
              />
            </Field>

            {mfaRequired&&<Field label="Authenticator or recovery code" htmlFor="studio-factor-code" icon={ShieldCheck}><input id="studio-factor-code" autoComplete="one-time-code" required maxLength={80} value={mfaCode} onChange={e=>setMfaCode(e.target.value)} className={inputClass} placeholder="Enter verification code"/></Field>}
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-xs">
              <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-[#776267] max-sm:text-white/90!">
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
                className="inline-flex min-h-11 items-center font-medium text-[#800020] underline-offset-4 hover:underline max-sm:text-white!"
              >
                Forgot password?
              </a>
            </div>

            {error && <ErrorNote>{error}</ErrorNote>}
          {error.includes("Confirm your studio email") && <a href="/studio/registration-sent" className={authLinkClass}>Request another confirmation link</a>}

            <PremiumButton
              type="submit"
              size="lg"
              loading={submitting}
              className={cn("h-12 w-full rounded-xl bg-[#800020] text-white shadow-[0_8px_18px_rgba(131,33,56,0.2)] hover:bg-[#650019] sm:h-[52px]", phoneButton)}
            >
              {submitting ? "Signing in…" : "Sign in"}
            </PremiumButton>
          </form>
          <AlternativeSignIn disabled={submitting}/>

          <div className="mt-4 border-t border-[#F3E7EA] pt-4 max-sm:border-0 max-sm:pt-0 max-sm:text-center sm:mt-8 sm:pt-6">
              <p className="text-[13px] leading-5 text-[#776267] max-sm:hidden sm:text-sm sm:leading-6">
                New to Sewsiness?
              </p>
            <a href="/studio/register" className={cn(authLinkClass, "mt-1 min-h-10 text-sm")}>
              Create a studio account
            </a>
            <nav aria-label="Freelancer account" className="mt-2 flex flex-wrap items-center justify-center gap-x-4 text-sm max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] max-sm:items-stretch max-sm:gap-3 max-sm:border-t max-sm:border-white/20 max-sm:pt-1 max-sm:text-left max-sm:text-[13px] sm:mt-4 sm:justify-start">
              <a href="/freelancer" className={authLinkClass}>Freelancer sign in</a>
              <a href="/freelancer?mode=register" className={cn(authLinkClass, "max-sm:justify-end max-sm:text-right")}>Create freelancer account</a>
            </nav>
          </div>
        </section>
      ) : (
        <section key="register" id="panel-register" aria-labelledby="studio-register-heading" className="min-w-0 animate-fade-in text-[#30272A] motion-reduce:animate-none max-sm:rounded-2xl max-sm:bg-white max-sm:p-4 max-sm:shadow-[0_12px_36px_rgba(31,7,14,0.2)]">
          <p className="text-[10px] font-semibold uppercase tracking-[.17em] text-[#926D26]">New studio registration</p>
          <h2 id="studio-register-heading" className="mt-1 font-sans text-[28px] font-semibold leading-tight tracking-tight text-[#2F151B] sm:text-[36px]">Create your studio</h2>
          <p className="mt-1 text-xs text-stone-600">Complete your business and owner details.</p>
          {step===0&&<GoogleRegistrationOption onVerified={verifiedGoogle} disabled={submitting}/>}
          <div className="mt-4 border-b border-[#EDE5E7] pb-3 sm:mt-5 sm:pb-4">
            <RegistrationSteps labels={stepLabels} current={step} activeRef={activeStep}/>
          </div>
          <form noValidate onSubmit={submitRegister} className="mt-4 space-y-4 sm:mt-5 sm:space-y-5">
            <fieldset disabled={submitting} className="min-w-0 space-y-4 sm:space-y-5">
              {step===0&&<RegistrationSection>
                <RegistrationField label="Studio / business name" htmlFor="shopName" required>
                  <input id="shopName" type="text" required maxLength={120} autoComplete="organization" value={shopName} onChange={e=>setShopName(e.target.value)} className={registrationControl} placeholder="e.g. Adom Couture"/>
                </RegistrationField>
                <StudioRegistrationFields details={details} onChange={setDetails} section="business"/>
              </RegistrationSection>}
              {step===1&&<RegistrationSection>
                <StudioRegistrationFields details={details} onChange={setDetails} section="location"/>
                <RegistrationField label="Business address / digital address" htmlFor="studio-address" hint="Displayed on studio invoices and receipts.">
                  <input id="studio-address" autoComplete="street-address" value={studioContact.address} onChange={e=>updateContact("address",e.target.value)} maxLength={300} className={registrationControl} placeholder="Street or digital address" aria-describedby="studio-address-hint"/>
                </RegistrationField>
              </RegistrationSection>}
              {step===2&&<>
                <RegistrationSection title="Business contacts">
                  <div className={registrationGrid}>
                    <RegistrationField label="Studio phone / WhatsApp" htmlFor="studio-phone">
                      <input id="studio-phone" type="tel" autoComplete="tel" value={studioContact.contactPhone} onChange={e=>updateContact("contactPhone",e.target.value)} maxLength={40} className={registrationControl} placeholder="+233 …"/>
                    </RegistrationField>
                    <RegistrationField label="Studio email" htmlFor="studio-email">
                      <input id="studio-email" type="email" autoComplete="off" value={studioContact.contactEmail} onChange={e=>updateContact("contactEmail",e.target.value)} maxLength={254} className={registrationControl}/>
                    </RegistrationField>
                  </div>
                  <p className="text-xs text-stone-600">Business contacts are used on customer documents.</p>
                </RegistrationSection>
                <RegistrationSection title="Business settings">
                  <RegistrationField label="Tax / business registration no." htmlFor="studio-tax-id">
                    <input id="studio-tax-id" value={studioContact.taxId} onChange={e=>updateContact("taxId",e.target.value)} maxLength={100} className={registrationControl} placeholder="Optional"/>
                  </RegistrationField>
                  <RegistrationField label="Studio currency" htmlFor="studio-currency" required>
                    <select id="studio-currency" value={studioContact.currency} onChange={e=>updateContact("currency",e.target.value)} className={registrationControl}>{STUDIO_CURRENCIES.map(([code,name])=><option key={code} value={code}>{code} — {name}</option>)}</select>
                  </RegistrationField>
                </RegistrationSection>
                <StudioRegistrationFields details={details} onChange={setDetails} section="team"/>
              </>}
              {step===3&&<>
                <RegistrationSection title="Owner details">
                  <RegistrationField label="Owner's full name" htmlFor="fullName" required>
                    <input id="fullName" type="text" required maxLength={120} autoComplete="name" value={fullName} onChange={e=>setFullName(e.target.value)} className={registrationControl}/>
                  </RegistrationField>
                  <div className={registrationGrid}>
                    <RegistrationField label="Owner's phone" htmlFor="owner-phone"><input id="owner-phone" type="tel" autoComplete="tel" value={ownerPhone} onChange={e=>setOwnerPhone(e.target.value)} maxLength={40} className={registrationControl} placeholder="+233 …"/></RegistrationField>
                    <RegistrationField label="Gender / owner title" htmlFor="gender">
                      <Select value={gender} onValueChange={setGender}>
                        <SelectTrigger id="gender" className={registrationControl+" data-[size=default]:h-12"}><SelectValue/></SelectTrigger>
                        <SelectContent><SelectItem value="Female">Female · Madam</SelectItem><SelectItem value="Male">Male · Master</SelectItem></SelectContent>
                      </Select>
                    </RegistrationField>
                  </div>
                </RegistrationSection>
                <RegistrationSection title="Sign-in details">
                  <RegistrationField label="Sign-in email" htmlFor="reg-email" required><input id="reg-email" type="email" inputMode="email" autoCapitalize="none" spellCheck={false} required maxLength={254} autoComplete="email" value={email} readOnly={!!googleEmail} onChange={e=>setEmail(e.target.value)} className={registrationControl}/></RegistrationField>
                  <RegistrationField label="Password" htmlFor="reg-password" required hint="At least 8 characters."><PasswordInput id="reg-password" value={password} onChange={setPassword} show={showPassword} onToggle={()=>setShowPassword(v=>!v)} autoComplete="new-password" minLength={8} maxLength={1024} controlClassName={registrationControl}/></RegistrationField>
                  <RegistrationField label="Confirm password" htmlFor="reg-confirm" required><PasswordInput id="reg-confirm" value={confirmPassword} onChange={setConfirmPassword} show={showPassword} onToggle={()=>setShowPassword(v=>!v)} autoComplete="new-password" minLength={8} maxLength={1024} controlClassName={registrationControl}/></RegistrationField>
                </RegistrationSection>
                <p className="rounded-lg border border-[#EFE2C9] bg-[#FBF7ED] px-3 py-2.5 text-xs leading-relaxed text-[#6B5028]">Your {TRIAL_ADJECTIVE} studio trial starts when you create your account.</p>
              </>}
              {step===4&&<AccountConsentChoices draft={consent} onChange={value=>{setConsent(value);setError("");}} registration/>}
            </fieldset>
            <RegistrationError message={error}/>
            <div className="flex items-center gap-3 border-t border-[#EDE5E7] pt-4">
              {step>0&&<PremiumButton type="button" variant="outline" size="lg" disabled={submitting} onClick={()=>goStep(step-1)} className="min-h-12 shrink-0 rounded-lg">Back</PremiumButton>}
              <PremiumButton type="submit" size="lg" loading={submitting} className="min-h-12 flex-1 rounded-lg">{submitting?"Creating studio…":step<stepLabels.length-1?"Continue":"Create studio account"}</PremiumButton>
            </div>
          </form>
          <p className="mt-4 text-center text-sm text-stone-600">Already have a studio?{" "}<a href="/app?activation=signin" className="inline-flex min-h-11 items-center font-semibold text-[#800020] underline-offset-4 hover:underline">Sign in</a></p>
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
  maxLength,
  controlClassName,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  show: boolean;
  onToggle: () => void;
  autoComplete: string;
  minLength?: number;
  maxLength?: number;
  controlClassName?: string;
}) {
  return (
    <div className="relative">
      <input
        id={id}
        type={show ? "text" : "password"}
        required
        minLength={minLength}
        maxLength={maxLength}
        autoComplete={autoComplete}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn(controlClassName??inputClass,"pr-14")}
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
      aria-controls={mode === m ? `panel-${m}` : undefined}
      tabIndex={mode === m ? 0 : -1}
      onKeyDown={(event) => {
        if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        const next = event.key === "Home" ? "login" : event.key === "End" ? "register" : m === "login" ? "register" : "login";
        onSwitch(next);
        event.currentTarget.closest('[role="tablist"]')?.querySelector<HTMLButtonElement>(`#tab-${next}`)?.focus();
      }}
      onClick={() => onSwitch(m)}
      className={cn(
        "relative min-h-11 flex-1 pb-1.5 text-[15px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[#5C1626]",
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
    <div role="tablist" aria-label="Account" className="mb-2 flex items-end justify-between px-1 sm:hidden">
      {tab("login", "Sign in")}
      {tab("register", "Sign up")}
    </div>
  );
}
