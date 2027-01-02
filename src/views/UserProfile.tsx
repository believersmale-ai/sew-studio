"use client";

import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowLeft,
  Mail,
  Phone,
  Save,
  UserRound,
  KeyRound,
  ShieldCheck,
  Calendar,
  GraduationCap,
  LogOut,
  Eye,
  EyeOff,
  ChevronDown,
  Camera,
} from "lucide-react";
import { PremiumButton } from "@/components/atelier/PremiumButton";
import { PrivacyRightsPanel } from "@/components/atelier/PrivacyRightsPanel";
import { AccountPrivacySettings } from "@/components/atelier/AccountPrivacySettings";
import { AssistantMemoryPanel } from "@/components/atelier/AssistantMemoryPanel";
import { AlternativeSignInSettings } from "@/components/atelier/AlternativeSignIn";
import {StudioSecuritySettings} from "@/components/atelier/StudioSecuritySettings";
import { SectionCard } from "@/components/atelier/SectionCard";
import { uploadImage } from "@/lib/imageUpload";
import { ImageUpload } from "@/components/atelier/ImageUpload";
import { apiGet, apiPatch, apiPost } from "@/lib/api";
import { useAuth, type AuthUser } from "@/stores/auth";
import { useNav } from "@/stores/nav";
import { formatDate } from "@/lib/format";

interface ProfileDetails extends AuthUser {
  mentorId?: string | null;
  trainingDurationWeeks?: number | null;
  trainingStartedAt?: string | null;
  createdAt?: string;
  certification?: string | null;
  yearsExperience?: number | null;
  country?: string | null;
}

const COUNTRY_CODES = "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW".split(" ");
const COUNTRY_NAMES = (() => {
  const names = new Intl.DisplayNames(["en"], { type: "region" });
  return COUNTRY_CODES.map(code => names.of(code) || code).sort((a,b)=>a.localeCompare(b));
})();

const ROLE_NAMES: Record<string, string> = {
  madam: "Studio owner",
  staff: "Staff",
  trainer: "Trainer",
  trainee: "Trainee",
  freelancer: "Freelancer",
};

const ROLE_ACCENT: Record<string, string> = {
  madam: "#800020",
  staff: "#0E7490",
  trainer: "#800020",
  trainee: "#650019",
  freelancer: "#794652",
};

/** api.ts throws `${status} ${statusText} — ${rawBody}` — rawBody is the
 *  route's JSON error payload, so pull the human message back out of it. */
function extractApiErrorMessage(err: unknown, fallback: string): string {
  if (!(err instanceof Error)) return fallback;
  const raw = err.message.split("—").slice(1).join("—").trim();
  try {
    const parsed = JSON.parse(raw);
    if (parsed?.error) return String(parsed.error);
  } catch {
    // not JSON — fall through
  }
  return raw || fallback;
}

function initialsOf(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
}

export default function UserProfile() {
  const { selectedId, go } = useNav();
  const { user: currentUser, updateProfile, logout } = useAuth();
  const isSelf = !selectedId || selectedId === currentUser?.id;
  // The signed-in owner/trainer can edit any team member's basic details —
  // the server re-checks this on save (and further scopes trainers to
  // their own mentees), this only controls whether we show the form.
  const canEditOthers = currentUser?.role === "madam" || currentUser?.role === "trainer";

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [gender, setGender] = useState("");
  const [certification, setCertification] = useState("");
  const [yearsExperience, setYearsExperience] = useState("");
  const [country, setCountry] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [avatarBroken, setAvatarBroken] = useState(false);
  const [saving, setSaving] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const photoInput = useRef<HTMLInputElement>(null);
  const detailsRef = useRef<HTMLDetailsElement>(null);

  async function choosePhoto(file?: File) {
    if (!file || photoBusy || saving) return;
    setPhotoBusy(true);
    try {
      setAvatarUrl(await uploadImage(file, "avatar"));
      setAvatarBroken(false);
      if (detailsRef.current) detailsRef.current.open = true;
      toast.success("Photo ready. Save profile to apply it.");
    } catch (err) {
      toast.error(extractApiErrorMessage(err, "Photo upload failed."));
    } finally {
      setPhotoBusy(false);
      if (photoInput.current) photoInput.current.value = "";
    }
  }

  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const [passwordMfa,setPasswordMfa]=useState(false),[passwordMfaCode,setPasswordMfaCode]=useState("");

  const profileQuery = useQuery<ProfileDetails>({
    queryKey: ["user-profile", isSelf ? currentUser?.id : selectedId],
    queryFn: async () => {
      if (isSelf) {
        const response = await apiGet<{ user: ProfileDetails }>("/api/auth/me");
        if (!response.user) throw new Error("Your profile could not be found.");
        return response.user;
      }
      return apiGet<ProfileDetails>(`/api/users/${selectedId}`);
    },
    enabled: !!currentUser && (isSelf || !!selectedId),
  });

  useEffect(() => {
    if (!profileQuery.data) return;
    setFullName(profileQuery.data.fullName || "");
    setPhone(profileQuery.data.phone || "");
    setGender(profileQuery.data.gender || "");
    setCertification(profileQuery.data.certification || "");
    setYearsExperience(profileQuery.data.yearsExperience?.toString() || "");
    setCountry(profileQuery.data.country || "");
    setAvatarUrl(profileQuery.data.avatarUrl || "");
    setAvatarBroken(false);
  }, [profileQuery.data]);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (photoBusy) return;
    setSaving(true);
    try {
      if (isSelf) {
        await updateProfile({ fullName, phone: phone.trim() || null, gender: gender || null, avatarUrl: avatarUrl.trim() || null, certification, yearsExperience, country });
      } else if (selectedId) {
        await apiPatch(`/api/users/${selectedId}`, {
          fullName,
          phone: phone.trim() || null,
          gender: gender || null,
          avatarUrl: avatarUrl.trim() || null,
        });
      }
      await profileQuery.refetch();
      toast.success("Profile updated.");
    } catch (err) {
      toast.error(extractApiErrorMessage(err, "Could not update this profile."));
    } finally {
      setSaving(false);
    }
  }

  async function changePassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (newPassword !== confirmPassword) {
      toast.error("The new passwords don't match.");
      return;
    }
    setChangingPassword(true);
    try {
      await apiPost("/api/auth/change-password", { currentPassword, newPassword,...(passwordMfa?{mfaCode:passwordMfaCode}:{}) });
      setPasswordMfaCode("");
      toast.success("Password updated.");
      setShowPasswordForm(false);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err) {
      if(err instanceof Error&&/mfa_(required|invalid|throttled|unavailable)/.test(err.message))setPasswordMfa(true);setPasswordMfaCode("");
      toast.error(extractApiErrorMessage(err, "Could not update your password."));
    } finally {
      setChangingPassword(false);
    }
  }

  const profile = profileQuery.data;
  const showEditForm = isSelf || canEditOthers;
  const accent = ROLE_ACCENT[profile?.role || ""] || "#800020";

  return (
    <div className="mx-auto w-full max-w-[900px] min-w-0 px-1 py-3 sm:px-4 md:p-6">
      {selectedId && (
        <button onClick={() => go("team")} className="mb-5 inline-flex items-center gap-2 text-sm text-stone-500 hover:text-[#800020] transition-colors">
          <ArrowLeft className="size-4" /> Team
        </button>
      )}

      {profileQuery.isLoading ? (
        <div className="space-y-4">
          <div className="h-24 rounded-2xl bg-stone-100 animate-pulse" />
          <div className="h-64 rounded-2xl bg-stone-100 animate-pulse" />
        </div>
      ) : profileQuery.isError || !profile ? (
        <>
          <SectionCard title="Profile unavailable">
            <p className="text-sm text-stone-500">This profile could not be loaded or you do not have permission to view it.</p>
            <PremiumButton className="mt-4" variant="outline" onClick={() => profileQuery.refetch()}>Try again</PremiumButton>
          </SectionCard>
        </>
      ) : (
        <>
          {/* ─── Premium profile header banner ──────────────────── */}
          <div
            className="relative overflow-hidden rounded-2xl border border-[#EEDFE3] elevate-sm mb-3"
            style={{
              background: "#ffffff",
            }}
          >
            <div className="flex items-center gap-3 p-4 sm:gap-5 sm:p-6">
              <div className="relative shrink-0">
                {avatarUrl && !avatarBroken ? (
                   
                  <img
                    src={avatarUrl}
                    alt={`${profile.fullName} profile picture`}
                    onError={() => setAvatarBroken(true)}
                    className="size-16 rounded-full object-cover sm:size-20 border border-[#EEDFE3]"
                  />
                ) : (
                  <div
                    className="flex size-16 items-center justify-center rounded-full text-white text-2xl sm:size-20 font-semibold font-sans"
                    style={{ background: accent }}
                  >
                    {initialsOf(profile.fullName || profile.email)}
                  </div>
                )}
                {showEditForm ? <>
                  <button type="button" disabled={photoBusy || saving} aria-label="Upload profile photo" onClick={()=>photoInput.current?.click()} className="absolute -bottom-2 -right-2 grid size-9 place-items-center rounded-full border-2 border-white bg-[#800020] text-white disabled:opacity-50"><Camera className="size-4" /></button>
                  <input ref={photoInput} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1} aria-label="Choose profile photo" onChange={e=>void choosePhoto(e.target.files?.[0])}/>
                </> : <span className="absolute -bottom-1 -right-1 flex size-5 items-center justify-center rounded-full border-2 border-white bg-[#4A6B53]"><ShieldCheck className="size-2.5 text-white" /></span>}
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="font-sans text-lg sm:text-2xl font-semibold text-[#2F151B] break-words">{profile.fullName}</h2>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <span
                    className="rounded-full border px-3 py-1 text-xs font-medium"
                    style={{ borderColor: `${accent}30`, backgroundColor: `${accent}0d`, color: accent }}
                  >
                    {ROLE_NAMES[profile.role] || profile.role}
                  </span>
                  {profile.shop?.name && profile.shop.name!==currentUser?.shop?.name && <span className="text-xs text-stone-500">{profile.shop.name}</span>}
                  {profile.createdAt && (
                    <span className="inline-flex items-center gap-1 text-xs text-stone-400">
                      <Calendar className="size-3" /> Joined {formatDate(profile.createdAt)}
                    </span>
                  )}
                </div>
              </div>

            </div>
            {(profile.referenceId || (isSelf && profile.studioReferenceId)) && <div className="flex flex-wrap gap-x-6 gap-y-3 border-t border-[#EEDFE3] bg-[#FCF8F9] px-4 py-3 sm:px-6">
              {profile.referenceId && <div className="min-w-0"><p className="text-xs font-medium text-stone-600">User ID</p><code className="select-all break-all text-sm font-semibold text-[#800020]">{profile.referenceId}</code></div>}
              {isSelf && profile.studioReferenceId && <div className="min-w-0"><p className="text-xs font-medium text-stone-600">Studio ID</p><code className="select-all break-all text-sm font-semibold text-[#800020]">{profile.studioReferenceId}</code></div>}
              <p className="w-full text-xs text-stone-500">Permanent support references. Not sign-in credentials.</p>
            </div>}
          </div>

          <div className="grid min-w-0 gap-3">
            <details ref={detailsRef} className="group min-w-0 rounded-xl border border-[#EEDFE3] bg-white clean-disclosure" open={!isSelf || undefined}>
              <summary className="flex cursor-pointer list-none items-center gap-3 p-4 text-sm font-semibold text-[#2F151B]"><UserRound className="size-5 text-[#800020]" /><span className="flex-1">{isSelf ? "Personal & professional information" : "Member details"}</span><ChevronDown className="size-4 group-open:rotate-180" /></summary>
              <div className="border-t border-[#EEDFE3] p-4">
              {showEditForm ? (
                <form onSubmit={save} className="grid min-w-0 gap-3 sm:grid-cols-2">
                  <label className="text-xs font-medium text-stone-600">
                    Full name
                    <input required value={fullName} onChange={(event) => setFullName(event.target.value)} className="mt-2 h-11 w-full rounded-md border border-[#EEDFE3] px-3 text-sm text-[#2F151B] outline-none focus:border-[#800020] focus:ring-2 focus:ring-[#800020]/10" />
                  </label>
                  <label className="text-xs font-medium text-stone-600">
                    Email
                    <span className="mt-2 flex min-h-11 min-w-0 items-center gap-2 break-all rounded-md border border-[#EEDFE3] bg-stone-50 px-3 text-sm font-normal text-stone-500"><Mail className="size-4 shrink-0" /><span className="min-w-0 break-all">{profile.email}</span></span>
                  </label>
                  <label className="text-xs font-medium text-stone-600">
                    Phone
                    <span className="relative mt-2 block">
                      <Phone className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-stone-400" />
                      <input type="tel" autoComplete="tel" value={phone} onChange={(event) => setPhone(event.target.value)} className="h-11 w-full rounded-md border border-[#EEDFE3] pl-9 pr-3 text-sm text-[#2F151B] outline-none focus:border-[#800020] focus:ring-2 focus:ring-[#800020]/10" />
                    </span>
                  </label>
                  <label className="text-xs font-medium text-stone-600">
                    Gender
                    <select value={gender} onChange={(event) => setGender(event.target.value)} className="mt-2 h-11 w-full rounded-md border border-[#EEDFE3] bg-white px-3 text-sm text-[#2F151B] outline-none focus:border-[#800020]">
                      <option value="">Not specified</option>
                      <option value="Female">Female</option>
                      <option value="Male">Male</option>
                      <option value="Other">Other</option>
                    </select>
                  </label>
                  <div className="sm:col-span-2 border-t border-[#EEDFE3] pt-3 text-sm font-semibold text-[#2F151B]">Professional profile</div>
                  <label className="text-xs font-medium text-stone-600">Certification / qualifications<input maxLength={500} value={certification} onChange={e=>setCertification(e.target.value)} className="mt-2 h-11 w-full rounded-md border border-[#EEDFE3] px-3 text-sm" /></label>
                  <label className="text-xs font-medium text-stone-600">Years of experience<input type="number" min={0} max={80} value={yearsExperience} onChange={e=>setYearsExperience(e.target.value)} className="mt-2 h-11 w-full rounded-md border border-[#EEDFE3] px-3 text-sm" /></label>
                  <label className="text-xs font-medium text-stone-600">Country of location<input maxLength={100} autoComplete="country-name" list="profile-country-options" value={country} onChange={e=>setCountry(e.target.value)} className="mt-2 h-11 w-full rounded-md border border-[#EEDFE3] px-3 text-sm" /><datalist id="profile-country-options">{COUNTRY_NAMES.map(name=><option key={name} value={name}/>)}</datalist></label>
                  <div className="sm:col-span-2">
                    <p className="text-xs font-medium text-stone-600 mb-2">Profile picture</p>
                    <ImageUpload
                      kind="avatar"
                      value={avatarUrl}
                      onChange={url=>{setAvatarUrl(url);setAvatarBroken(false);}}
                      label="Upload photo"
                      hint="A clear, front-facing photo works best · JPG, PNG or WebP · up to 5 MB"
                    />
                  </div>
                  <div className="sm:col-span-2 flex flex-col gap-2 pt-1 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-xs text-stone-400">
                      {isSelf ? "Review your details before saving." : "Visible to studio owners and trainers."}
                    </p>
                    <PremiumButton type="submit" loading={saving} disabled={photoBusy}>
                      <Save className="size-4" /> Save profile
                    </PremiumButton>
                  </div>
                </form>
              ) : (
                <dl className="grid gap-5 sm:grid-cols-2">
                  <div><dt className="text-[11px] uppercase tracking-[0.15em] text-stone-400">Email</dt><dd className="mt-1 text-sm text-[#2F151B]">{profile.email}</dd></div>
                  <div><dt className="text-[11px] uppercase tracking-[0.15em] text-stone-400">Phone</dt><dd className="mt-1 text-sm text-[#2F151B]">{profile.phone || "Not provided"}</dd></div>
                  <div><dt className="text-[11px] uppercase tracking-[0.15em] text-stone-400">Gender</dt><dd className="mt-1 text-sm text-[#2F151B]">{profile.gender || "Not provided"}</dd></div>
                  <div><dt className="text-[11px] uppercase tracking-[0.15em] text-stone-400">Certification</dt><dd className="mt-1 text-sm text-[#2F151B]">{profile.certification || "Not provided"}</dd></div>
                  <div><dt className="text-[11px] uppercase tracking-[0.15em] text-stone-400">Experience</dt><dd className="mt-1 text-sm text-[#2F151B]">{profile.yearsExperience == null ? "Not provided" : `${profile.yearsExperience} years`}</dd></div>
                  <div><dt className="text-[11px] uppercase tracking-[0.15em] text-stone-400">Country</dt><dd className="mt-1 text-sm text-[#2F151B]">{profile.country || "Not provided"}</dd></div>
                </dl>
              )}
              </div>
            </details>

            {(profile.trainingDurationWeeks || profile.trainingStartedAt) && (
              <SectionCard title="Training">
                <dl className="grid gap-5 sm:grid-cols-2">
                  {profile.trainingDurationWeeks && (
                    <div><dt className="text-[11px] uppercase tracking-[0.15em] text-stone-400">Duration</dt><dd className="mt-1 text-sm text-[#2F151B]">{profile.trainingDurationWeeks} weeks</dd></div>
                  )}
                  {profile.trainingStartedAt && (
                    <div><dt className="text-[11px] uppercase tracking-[0.15em] text-stone-400">Started</dt><dd className="mt-1 text-sm text-[#2F151B]">{formatDate(profile.trainingStartedAt)}</dd></div>
                  )}
                </dl>
              </SectionCard>
            )}

            {isSelf && (
              <SectionCard
                title="Password & security"
              >
                {!showPasswordForm ? (
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-sm text-stone-500">Change the password you use to sign in.</p>
                    <PremiumButton type="button" variant="outline" size="sm" onClick={() => setShowPasswordForm(true)}>
                      Change password
                    </PremiumButton>
                  </div>
                ) : (
                  <form onSubmit={changePassword} className="grid gap-4 sm:grid-cols-2">
                    <label className="text-xs font-medium text-stone-600 sm:col-span-2">
                      Current password
                      <span className="relative mt-2 block">
                        <input
                          required
                          type={showCurrent ? "text" : "password"}
                          autoComplete="current-password"
                          value={currentPassword}
                          onChange={(event) => setCurrentPassword(event.target.value)}
                          className="h-11 w-full rounded-md border border-[#EEDFE3] pl-3 pr-12 text-sm text-[#2F151B] outline-none focus:border-[#800020] focus:ring-2 focus:ring-[#800020]/10"
                        />
                        <button
                          type="button"
                          onClick={() => setShowCurrent((v) => !v)}
                          className="absolute right-0 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-md text-[#685C60] hover:text-[#800020]"
                          aria-label={showCurrent?"Hide current password":"Show current password"}
                          aria-pressed={showCurrent}
                        >
                          {showCurrent ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                        </button>
                      </span>
                    </label>
                    <label className="text-xs font-medium text-stone-600">
                      New password
                      <span className="relative mt-2 block">
                        <input
                          required
                          minLength={8}
                          type={showNew ? "text" : "password"}
                          autoComplete="new-password"
                          value={newPassword}
                          onChange={(event) => setNewPassword(event.target.value)}
                          className="h-11 w-full rounded-md border border-[#EEDFE3] pl-3 pr-12 text-sm text-[#2F151B] outline-none focus:border-[#800020] focus:ring-2 focus:ring-[#800020]/10"
                        />
                        <button
                          type="button"
                          onClick={() => setShowNew((v) => !v)}
                          className="absolute right-0 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-md text-[#685C60] hover:text-[#800020]"
                          aria-label={showNew?"Hide new password":"Show new password"}
                          aria-pressed={showNew}
                        >
                          {showNew ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                        </button>
                      </span>
                    </label>
                    <label className="text-xs font-medium text-stone-600">
                      Confirm new password
                      <input
                        required
                        minLength={8}
                        type={showNew ? "text" : "password"}
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(event) => setConfirmPassword(event.target.value)}
                        className="mt-2 h-11 w-full rounded-md border border-[#EEDFE3] px-3 text-sm text-[#2F151B] outline-none focus:border-[#800020] focus:ring-2 focus:ring-[#800020]/10"
                      />
                    </label>
                    {passwordMfa&&<label className="text-xs font-medium text-stone-600 sm:col-span-2">Authenticator or recovery code<input required autoComplete="one-time-code" maxLength={80} value={passwordMfaCode} onChange={e=>setPasswordMfaCode(e.target.value)} className="mt-2 h-11 w-full rounded-md border border-[#EEDFE3] pl-3 text-sm"/></label>}
                    <p className="text-xs text-stone-400 sm:col-span-2">Use at least 8 characters.</p>
                    <div className="sm:col-span-2 flex flex-wrap items-center justify-end gap-2">
                      <PremiumButton
                        type="button"
                        variant="ghost"
                        onClick={() => {
                          setShowPasswordForm(false);
                          setCurrentPassword("");
                          setNewPassword("");
                          setConfirmPassword("");
                        }}
                      >
                        Cancel
                      </PremiumButton>
                      <PremiumButton type="submit" loading={changingPassword}>
                        <KeyRound className="size-4" /> Update password
                      </PremiumButton>
                    </div>
                  </form>
                )}
                <StudioSecuritySettings/>
                <AlternativeSignInSettings/>
              </SectionCard>
            )}
            {isSelf && <AccountPrivacySettings key={"privacy-settings:"+currentUser?.id+":"+currentUser?.shopId+":"+currentUser?.role}/>}
            {isSelf && <PrivacyRightsPanel key={"privacy-rights:"+currentUser?.id+":"+currentUser?.shopId+":"+currentUser?.role}/>}
            {isSelf && <AssistantMemoryPanel/>}
            {isSelf && <PremiumButton variant="outline" onClick={() => logout()} className="w-full"><LogOut className="size-4" /> Sign out</PremiumButton>}
          </div>
        </>
      )}
    </div>
  );
}
