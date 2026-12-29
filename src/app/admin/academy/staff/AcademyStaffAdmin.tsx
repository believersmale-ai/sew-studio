"use client";

import { useCallback, useEffect, useState } from "react";
import { Copy, GraduationCap, KeyRound, Plus, ShieldCheck, UsersRound } from "lucide-react";
import { api, apiGet, apiErrorMessage } from "@/lib/api";
import { ACADEMY_STAFF_ROLES, academyStaffRole, type AcademyStaffRole } from "@/lib/admin-access";

type Staff = { id: string; fullName: string; email: string; isSuper: boolean; areas: string[]; disabledAt: string | null };
type Studio = { id: string; name: string };
type Trainer = { id: string; fullName: string; email: string; active: boolean };
type Role = AcademyStaffRole | "trainer";
type Credentials = { email: string; temporaryPassword: string; trainer: boolean };
const input = "mt-1 block min-h-12 w-full min-w-0 rounded-lg border border-[#E4DEDD] bg-white px-3 text-sm";
const outline = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[#E4DEDD] bg-white px-3 text-sm font-semibold text-[#800020] disabled:opacity-50";
const primary = "inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-[#800020] px-4 text-sm font-semibold text-white disabled:opacity-50";
const rosterAreas = new Set<string>([...ACADEMY_STAFF_ROLES.map(r => r.area), "trainings"]);
const EMPTY = { fullName: "", email: "", role: "administrator" as Role, shopId: "" };

export function AcademyStaffAdmin() {
  const [staff, setStaff] = useState<Staff[] | null>(null);
  const [studios, setStudios] = useState<Studio[] | null>(null);
  const [trainers, setTrainers] = useState<Trainer[] | null>(null);
  const [selectedStudio, setSelectedStudio] = useState("");
  const [form, setForm] = useState(EMPTY);
  const [drafts, setDrafts] = useState<Record<string, AcademyStaffRole>>({});
  const [credentials, setCredentials] = useState<Credentials | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [trainerError, setTrainerError] = useState("");
  const [search, setSearch] = useState("");

  const loadStaff = useCallback(async () => {
    try {
      const result = await apiGet<{ admins: Staff[] }>("/api/admin/admins");
      setStaff(result.admins.filter(a => !a.isSuper && a.areas.some(area => rosterAreas.has(area))));
      setDrafts({});
    } catch (e) { setError(apiErrorMessage(e, "Unable to load Academy staff.")); }
  }, []);
  const loadStudios = useCallback(async () => {
    try {
      const result = await apiGet<{ studios: Studio[] }>("/api/admin/academy-staff/trainers");
      setStudios(result.studios);
    } catch (e) { setTrainerError(apiErrorMessage(e, "Unable to load Academy studios.")); }
  }, []);
  useEffect(() => { void loadStaff(); void loadStudios(); }, [loadStaff, loadStudios]);
  useEffect(() => {
    setTrainers(null); setTrainerError("");
    if (!selectedStudio) return;
    let active = true;
    apiGet<{ trainers: Trainer[] }>("/api/admin/academy-staff/trainers?" + new URLSearchParams({ shopId: selectedStudio })).then(r => {
      if (active) setTrainers(r.trainers);
    }).catch(e => { if (active) setTrainerError(apiErrorMessage(e, "Unable to load trainers.")); });
    return () => { active = false; };
  }, [selectedStudio]);

  async function run(key: string, task: () => Promise<void>) {
    if (busy) return;
    setBusy(key); setError(""); setNotice("");
    try { await task(); } catch (e) { setError(apiErrorMessage(e, "Unable to save the account.")); }
    finally { setBusy(""); }
  }

  async function create() {
    if (credentials) { setError("Finish saving the previous temporary password before creating another account."); return; }
    await run("create", async () => {
      const trainer = form.role === "trainer";
      const role = ACADEMY_STAFF_ROLES.find(r => r.key === form.role);
      if (!trainer && !role) throw new Error("Choose a staff role.");
      if (trainer && !form.shopId) throw new Error("Choose the trainer's studio.");
      const endpoint = trainer ? "/api/admin/academy-staff/trainers" : "/api/admin/admins";
      const body = trainer ? { fullName: form.fullName, email: form.email, shopId: form.shopId } : { fullName: form.fullName, email: form.email, areas: [role!.area] };
      const result = await api<{ email: string; temporaryPassword: string }>(endpoint, { method: "POST", body: JSON.stringify(body) });
      setCredentials({ email: result.email, temporaryPassword: result.temporaryPassword, trainer });
      setCopied(false); setNotice("Account created."); setForm({ ...EMPTY, role: form.role, shopId: form.shopId });
      if (trainer) {
        if (selectedStudio === form.shopId) {
          const list = await apiGet<{ trainers: Trainer[] }>("/api/admin/academy-staff/trainers?" + new URLSearchParams({ shopId: form.shopId }));
          setTrainers(list.trainers);
        } else setSelectedStudio(form.shopId);
      } else await loadStaff();
    });
  }
  const matching = staff?.filter(a => [a.fullName, a.email, academyStaffRole(a.areas)?.label || "Custom access"].some(v => v.toLowerCase().includes(search.trim().toLowerCase())));
  const chosen = ACADEMY_STAFF_ROLES.find(r => r.key === form.role);

  return (
    <main className="min-h-dvh bg-[#FAF6F6] p-3 sm:p-6 clean-route">
      <div className="mx-auto max-w-5xl space-y-4">
        <a href="/admin/academy" className="inline-flex min-h-11 items-center text-sm font-semibold text-[#800020]">← Academy</a>
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div><h1 className="text-2xl font-semibold text-[#351322]">Academy staff</h1><p className="mt-1 text-sm text-stone-600">Create accounts and assign Academy-specific access.</p></div>
          <a href="/admin/team" className={outline}><ShieldCheck className="size-4"/> Admin team</a>
        </header>
        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        {notice && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
        {credentials && <section className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-4" aria-label="Temporary sign-in details">
          <h2 className="font-semibold text-amber-950">Temporary password</h2>
          <p className="break-all text-sm text-amber-950">{credentials.email}</p>
          <code className="block break-all rounded-lg bg-white p-3 font-mono text-lg text-amber-950">{credentials.temporaryPassword}</code>
          <p className="text-sm text-amber-900">Copy this now and share it privately. It will not be shown again. The staff member signs in at {credentials.trainer ? "/studio" : "/admin"} and should change the password.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={outline} onClick={async () => { try { await navigator.clipboard.writeText(credentials.temporaryPassword); setCopied(true); } catch { setError("Clipboard unavailable. Copy the password manually."); } }}><Copy className="size-4"/>{copied ? "Copied" : "Copy password"}</button>
            <button type="button" className={outline} onClick={() => { setCredentials(null); setCopied(false); }}>Done</button>
          </div>
        </section>}
        <section className="rounded-xl border border-[#E4DEDD] bg-white p-4 sm:p-5 clean-surface">
          <h2 className="flex items-center gap-2 text-base font-semibold text-[#351322]"><Plus className="size-5 text-[#800020]"/> Create staff account</h2>
          <form className="mt-3 space-y-3" onSubmit={e => { e.preventDefault(); void create(); }}>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm font-medium">Full name<input required maxLength={120} className={input} value={form.fullName} onChange={e => setForm(f => ({ ...f, fullName: e.target.value }))}/></label>
              <label className="text-sm font-medium">Email address<input required type="email" maxLength={200} className={input} value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))}/></label>
              <label className="text-sm font-medium">Role<select className={input} value={form.role} onChange={e => setForm(f => ({ ...f, role: e.target.value as Role }))}>
                {ACADEMY_STAFF_ROLES.map(r => <option key={r.key} value={r.key}>{r.label}</option>)}<option value="trainer">Studio Trainer</option>
              </select></label>
              {form.role === "trainer" && <label className="text-sm font-medium">Academy studio<select required className={input} value={form.shopId} onChange={e => setForm(f => ({ ...f, shopId: e.target.value }))}><option value="" disabled>{studios ? "Select studio" : "Loading studios…"}</option>{studios?.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
            </div>
            <p className="text-sm text-stone-600">{form.role === "trainer" ? "Studio-scoped trainer. Teach and grade assigned apprentices, and recommend curriculum improvements. No platform administration access." : chosen?.description}</p>
            {form.role === "trainer" && trainerError && <p role="alert" className="text-sm text-red-700">{trainerError} <button type="button" onClick={() => void loadStudios()} className="underline">Retry</button></p>}
            {form.role === "trainer" && studios?.length === 0 && <p className="text-sm text-stone-600">No active Academy-enabled studios with training access.</p>}
            <button type="submit" disabled={!!busy || !!credentials || (form.role === "trainer" && !form.shopId)} className={primary}><Plus className="size-4"/>{busy === "create" ? "Creating…" : "Create account"}</button>
          </form>
        </section>
        <section className="rounded-xl border border-[#E4DEDD] bg-white p-4 sm:p-5 clean-surface">
          <header className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-semibold text-[#351322]"><UsersRound className="size-5 text-[#800020]"/> Academy platform staff</h2>
            <input aria-label="Search Academy staff" placeholder="Search staff" className="min-h-11 min-w-0 rounded-lg border border-[#E4DEDD] px-3 text-sm" value={search} onChange={e => setSearch(e.target.value)}/>
          </header>
          {staff === null ? <p className="mt-3 text-sm text-stone-600">{error ? "Staff list unavailable." : "Loading staff…"}</p> : matching?.length === 0 ? <p className="mt-3 text-sm text-stone-600">No matching Academy staff.</p> : <div className="mt-3 divide-y divide-[#E4DEDD]">
            {matching?.map(a => {
              const role = academyStaffRole(a.areas);
              const selected = role ? (drafts[a.id] ?? role.key) : undefined;
              return <article key={a.id} className="space-y-2 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2"><div className="min-w-0"><h3 className="break-words text-sm font-semibold">{a.fullName}</h3><p className="break-all text-xs text-stone-600">{a.email}</p><p className="mt-1 text-xs text-[#800020]">{role?.label || "Custom access"}</p></div><span className="rounded-md border px-2 py-1 text-xs">{a.disabledAt ? "Disabled" : "Active"}</span></div>
                {role ? <div className="flex flex-wrap items-end gap-2">
                  <label className="min-w-0 flex-1 text-xs font-medium">Role<select className={input} value={selected} disabled={!!busy} onChange={e => setDrafts(d => ({ ...d, [a.id]: e.target.value as AcademyStaffRole }))}>{ACADEMY_STAFF_ROLES.map(r => <option key={r.key} value={r.key}>{r.label}</option>)}</select></label>
                  <button type="button" className={outline} disabled={!!busy || selected === role.key} onClick={() => void run(a.id, async () => { const r = ACADEMY_STAFF_ROLES.find(r => r.key === selected); if (!r) throw new Error("Choose a valid role."); await api("/api/admin/admins/" + a.id, { method: "PATCH", body: JSON.stringify({ areas: [r.area] }) }); setNotice("Role updated."); await loadStaff(); })}>Save role</button>
                  <button type="button" className={outline} disabled={!!busy || !!credentials} onClick={() => { if (window.confirm("Reset this staff member's password and sign them out?")) void run(a.id, async () => { const r = await api<{ temporaryPassword?: string }>("/api/admin/admins/" + a.id, { method: "PATCH", body: JSON.stringify({ resetPassword: true }) }); if (!r.temporaryPassword) throw new Error("No temporary password returned."); setCredentials({ email: a.email, temporaryPassword: r.temporaryPassword, trainer: false }); setCopied(false); }); }}><KeyRound className="size-4"/> Reset password</button>
                  <button type="button" className={outline} disabled={!!busy} onClick={() => { const disabled = !a.disabledAt; if (!disabled || window.confirm("Disable this account and sign the person out?")) void run(a.id, async () => { await api("/api/admin/admins/" + a.id, { method: "PATCH", body: JSON.stringify({ disabled }) }); setNotice(disabled ? "Account disabled." : "Account enabled."); await loadStaff(); }); }}>{a.disabledAt ? "Enable" : "Disable"}</button>
                </div> : <a href="/admin/team" className="text-sm font-medium text-[#800020] underline">Manage custom access in Admin team</a>}
              </article>;
            })}
          </div>}
        </section>
        <section className="rounded-xl border border-[#E4DEDD] bg-white p-4 sm:p-5 clean-surface">
          <h2 className="flex items-center gap-2 text-base font-semibold text-[#351322]"><GraduationCap className="size-5 text-[#800020]"/> Studio trainers</h2>
          <label className="mt-3 block text-sm font-medium">Academy studio<select className={input} value={selectedStudio} onChange={e => setSelectedStudio(e.target.value)}><option value="">Select studio</option>{studios?.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          {trainerError && <p role="alert" className="mt-2 text-sm text-red-700">{trainerError}</p>}
          {selectedStudio && !trainerError && (trainers === null ? <p className="mt-3 text-sm text-stone-600">Loading trainers…</p> : trainers.length === 0 ? <p className="mt-3 text-sm text-stone-600">No active trainers at this studio.</p> : <div className="mt-3 divide-y divide-[#E4DEDD]">{trainers.map(t => <div key={t.id} className="py-3"><p className="text-sm font-semibold">{t.fullName}</p><p className="break-all text-xs text-stone-600">{t.email}</p></div>)}</div>)}
          <p className="mt-3 text-xs text-stone-600">Studio owners manage trainer assignments, existing-account invitations and ongoing access in their Team screen.</p>
        </section>
      </div>
    </main>
  );
}
