"use client";
import {InviteExistingAccount} from "@/components/atelier/StudioInvitations";

import { ImageUpload } from "@/components/atelier/ImageUpload";
import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  UsersRound,
  UserPlus,
  Mail,
  Search,
  Phone,
  Plus,
  Trash2,
  Scissors,
  Sparkles,
  Flower2,
  Shirt,
  PenTool,
  Camera,
  Briefcase,
  GraduationCap,
  Crown,
  ArrowRight,
  Pencil,
  CalendarDays,
  Clock,
  Lock,
  ShieldCheck,
  ShoppingBag,
  LayoutGrid,
  Copy,
  KeyRound,
} from "lucide-react";

import { PageHeader } from "@/components/atelier/PageHeader";
import { SectionCard } from "@/components/atelier/SectionCard";
import { FreelancerMarketplace } from "@/views/FreelancerMarketplace";
import { VerifiedBadge } from "@/components/atelier/VerifiedBadge";
import { PremiumMetric } from "@/components/atelier/PremiumMetric";
import { AnimatedNumber } from "@/components/atelier/AnimatedNumber";
import { EmptyState, SkeletonList } from "@/components/atelier/EmptyState";
import { PremiumButton } from "@/components/atelier/PremiumButton";
import { TeamPasswordResetDialog } from "@/components/atelier/TeamPasswordResetDialog";
import { canOfferTeamPasswordReset } from "@/lib/team-password-reset";
import { StatusBadge } from "@/components/atelier/StatusBadge";

import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";

import { apiDelete, apiGet, apiPatch, apiPost, apiErrorMessage, ApiHttpError } from "@/lib/api";
import { traineeTeamState, validateMemberIdentity } from "@/lib/trainee-registration";
import { emptyRegistration, validateRegistration, validateTrainingSchedule, type RegistrationDetails } from "@/lib/trainee-registration-details";
import { RegistrationFields, TraineeRegistrationDialog } from "@/components/atelier/TraineeRegistrationFields";
import { firstInvalidRegistrationStep } from "@/lib/registration-steps";
import { RegistrationError, RegistrationField, RegistrationSection, RegistrationSteps, registrationControl, registrationGrid, registrationDialog, registrationDialogHeader, registrationDialogBody, registrationDialogFooter, registrationButtons } from "@/components/atelier/RegistrationForm";
import { validStudioPhone } from "@/lib/studio-registration";
import { upsertRosterMember, type ManualStaff } from "@/lib/manual-staff";
import { formatDate } from "@/lib/format";
import type { Freelancer, FreelanceJob, TrainingLog, TrainingProgram, User } from "@/lib/types";
import { useAuth } from "@/stores/auth";
import { ConfirmDeleteDialog } from "@/components/atelier/ConfirmDeleteDialog";
import { useNav } from "@/stores/nav";
import { useRole } from "@/stores/role";

type RosterUser = User & { manual?: true };

/* ----------------------------- constants ----------------------------- */

const ROLE_OPTIONS = ["staff", "trainer", "trainee"] as const;
const GENDER_OPTIONS = ["Female", "Male", "Other", "Prefer not to say"] as const;
const SPECIALTIES = [
  "Beader",
  "Embroiderer",
  "Cutter",
  "Tailor",
  "Designer",
  "Photographer",
  "Other",
] as const;
const FREELANCER_STATUSES = ["Available", "Busy", "Unavailable"] as const;

const SPECIALTY_ICON: Record<
  string,
  React.ComponentType<{ className?: string }>
> = {
  Beader: Sparkles,
  Embroiderer: Flower2,
  Cutter: Scissors,
  Tailor: Shirt,
  Designer: PenTool,
  Photographer: Camera,
  Other: Briefcase,
};

const ROLE_ORDER: Record<string, number> = {
  madam: 0,
  staff: 1,
  trainer: 2,
  trainee: 3,
};

function roleLabel(role: string): string {
  if (role === "madam") return "Madam";
  if (!role) return "Staff";
  return role.charAt(0).toUpperCase() + role.slice(1);
}

function initialOf(name: string): string {
  return (name || "?").trim().charAt(0).toUpperCase() || "?";
}

/** Weeks elapsed since training started (floor of days/7). 0 if not started. */
function weeksElapsedFromStart(startedAt: string | null | undefined): number {
  if (!startedAt) return 0;
  const start = new Date(startedAt).getTime();
  if (isNaN(start)) return 0;
  const diff = Date.now() - start;
  if (diff < 0) return 0;
  return Math.floor(diff / (7 * 24 * 60 * 60 * 1000));
}

/** Convert an ISO date string to a "YYYY-MM-DD" value for <input type="date">. */
function toDateInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

/** Sentinel value used by the mentor Select to mean "Unassigned". */
const UNASSIGNED_MENTOR = "__none";
const NO_PROGRAM = "__no_program";

/* =============================== Team =============================== */

export default function Team() {
  const { user: owner } = useAuth();
  const role = useRole();
  const canEditTrainees = role.isOwner() || role.isTrainer();
  const canAddFreelancers =
    !role.isOwner() && owner?.canManageFreelancers === true;
  const { go } = useNav();
  const qc = useQueryClient();
  const [search,setSearch]=useState("");
  const [rosterRole,setRosterRole]=useState("all");
  const [availability,setAvailability]=useState("all");
  const [tab, setTab] = useState("staff");
  const [actionsOpen, setActionsOpen] = useState(false);
  const [addMemberOpen, setAddMemberOpen] = useState(false);
  const [initialManual, setInitialManual] = useState(false);
  const openMember = (manual: boolean) => { setInitialManual(manual); setAddMemberOpen(true); };
  const [addTraineeOpen, setAddTraineeOpen] = useState(false);
  const [addFreelancerOpen, setAddFreelancerOpen] = useState(false);
  const [createdFreelancerCredentials, setCreatedFreelancerCredentials] =
    useState<{ email: string; password: string } | null>(null);
  const [editMember, setEditMember] = useState<User | null>(null);
  const [resetMember, setResetMember] = useState<User | null>(null);
  const [removeMember, setRemoveMember] = useState<User | null>(null);
  const [removeManual, setRemoveManual] = useState<RosterUser | null>(null);

  const usersQ = useQuery<User[]>({
    queryKey: ["users"],
    queryFn: () => apiGet<User[]>("/api/users"),
  });
  const manualStaffKey = ["manual-staff", owner?.id] as const;
  const manualStaffQ = useQuery<ManualStaff[]>({
    queryKey: manualStaffKey,
    queryFn: () => apiGet<ManualStaff[]>("/api/manual-staff"),
    enabled: role.isOwner() && !!owner?.id,
  });
  const removeManualMutation = useMutation({
    mutationFn: (id: string) => apiDelete(`/api/manual-staff?id=${encodeURIComponent(id)}`),
    onSuccess: (_, id) => {
      qc.setQueryData<ManualStaff[]>(manualStaffKey, (rows) => (rows ?? []).filter((entry) => entry.id !== id));
      void qc.invalidateQueries({ queryKey: manualStaffKey });
      void qc.invalidateQueries({ queryKey: ["tasks"] });
      void qc.invalidateQueries({ queryKey: ["dashboard"] });
      setRemoveManual(null);
      toast.success("Linked member removed.");
    },
    onError: (error) => toast.error(apiErrorMessage(error, "Could not remove manual staff.")),
  });
  const freelancersQ = useQuery<Freelancer[]>({
    queryKey: ["freelancers"],
    queryFn: () => apiGet<Freelancer[]>("/api/freelancers"),
  });
  const trainingLogsQ = useQuery<TrainingLog[]>({
    queryKey: ["training-logs"],
    queryFn: () => apiGet<TrainingLog[]>("/api/training-logs"),
    enabled: tab === "trainees",
    retry: (count, error) => !(error instanceof ApiHttpError && [401, 403].includes(error.status)) && count < 2,
  });
  const traineeState = traineeTeamState(owner?.role, {
    isLoading: usersQ.isLoading, isError: usersQ.isError, hasData: usersQ.data !== undefined,
  }, {
    isLoading: trainingLogsQ.isLoading, isError: trainingLogsQ.isError, hasData: trainingLogsQ.data !== undefined,
    forbidden: trainingLogsQ.error instanceof ApiHttpError && trainingLogsQ.error.status === 403,
  });
  const openTrainee = () => { setSearch(""); setTab("trainees"); setAddTraineeOpen(true); };

  const permissionMutation = useMutation({
    mutationFn: ({ id, canManageFreelancers }: { id: string; canManageFreelancers: boolean }) =>
      apiPatch<User>(`/api/users/${id}`, { canManageFreelancers }),
    onSuccess: (u) => {
      qc.invalidateQueries({ queryKey: ["users"] });
      toast.success(
        u.canManageFreelancers
          ? `${u.fullName} can now manage freelancers.`
          : `${u.fullName}'s freelancer access was revoked.`
      );
    },
    onError: () => toast.error("Could not update permission."),
  });

  const users = usersQ.data ?? [];
  const manualStaff = role.isOwner() ? manualStaffQ.data ?? [] : [];
  const showAddedMember = (member: User) => {
    qc.setQueryData<User[]>(["users"], (current) => upsertRosterMember(current, member));
    setSearch(""); setRosterRole("all"); setTab(member.role === "trainee" ? "trainees" : "staff");
    void qc.invalidateQueries({ queryKey: ["users"] });
  };
  const freelancers = freelancersQ.data ?? [];
  const trainingLogs = trainingLogsQ.data ?? [];

  const stats = useMemo(
    () => ({
      staff: users.filter((u) => u.role === "staff").length + manualStaff.filter((u) => u.role === "staff").length,
      trainers: users.filter((u) => u.role === "trainer").length + manualStaff.filter((u) => u.role === "trainer").length,
      trainees: users.filter((u) => u.role === "trainee").length,
      freelancers: freelancers.length,
    }),
    [users, freelancers, manualStaff]
  );

  const q=search.trim().toLowerCase();
  const matchingUsers=users.filter(u=>`${u.fullName} ${u.email??""} ${u.phone??""}`.toLowerCase().includes(q));
  const staffUsers: RosterUser[] = [...matchingUsers, ...manualStaff.filter(u=>`${u.fullName} ${u.email}`.toLowerCase().includes(q))].filter(u=>u.role!=="trainee"&&(rosterRole==="all"||u.role===rosterRole));
  const matchingFreelancers=freelancers.filter(f=>`${f.name} ${f.specialty??""} ${f.skills??""}`.toLowerCase().includes(q)&&(availability==="all"||f.status===availability));
  const mentors = useMemo(
    () =>
      users
        .filter((u) => u.role === "trainer" || u.role === "madam")
        .sort((a, b) => a.fullName.localeCompare(b.fullName)),
    [users]
  );

  return (
    <div className="mx-auto w-full max-w-[1200px] space-y-5 px-4 pb-8 pt-4 sm:px-6 lg:px-8 lg:pt-6">
      <PageHeader
        eyebrow="Sewsiness · Studio"
        eyebrowIcon={UsersRound}
        title="Team"
       

      />

      {role.isOwner() && <div className="rounded-2xl border border-[#EEDFE3] bg-white p-3 shadow-sm sm:p-4">
        <div className="flex flex-wrap items-center gap-2">
          <PremiumButton onClick={() => openMember(false)}><UserPlus className="w-4 h-4" /> Add Staff</PremiumButton>
          {traineeState.canAdd && <PremiumButton variant="outline" onClick={openTrainee}><GraduationCap className="w-4 h-4" /> Add Trainee</PremiumButton>}
          <button type="button" aria-expanded={actionsOpen} onClick={() => setActionsOpen(v => !v)} className="inline-flex min-h-10 items-center rounded-lg border border-[#EEDFE3] bg-[#FCF8F9] px-4 text-sm font-medium text-[#800020] hover:bg-[#F5E9ED] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#800020]">{actionsOpen ? "Fewer options" : "More options"}</button>
        </div>
        {actionsOpen && <div className="mt-3 grid gap-2 border-t border-[#EEDFE3] pt-3 sm:grid-cols-2">
          <PremiumButton variant="outline" onClick={() => openMember(true)}>Add existing account</PremiumButton>
          <PremiumButton variant="outline" onClick={() => go("tasks")}>Manage staff tasks</PremiumButton>
          <details className="rounded-lg border border-[#EEDFE3] bg-[#FCF8F9] px-3 sm:col-span-2">
            <summary className="cursor-pointer py-3 text-sm font-medium text-[#800020]">Invite a team member</summary>
            <div className="pb-3"><InviteExistingAccount/></div>
          </details>
        </div>}
      </div>}
      {!role.isOwner() && traineeState.canAdd && <div className="mb-4"><PremiumButton onClick={openTrainee}><GraduationCap className="w-4 h-4" /> Add Trainee</PremiumButton></div>}
      {/* Premium stat strip */}
      <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
        <PremiumMetric
          label="Staff"
          value={usersQ.isLoading||usersQ.isError||(role.isOwner()&&(manualStaffQ.isLoading||manualStaffQ.isError))?"—":<AnimatedNumber value={stats.staff} />}
          icon={UsersRound}
          accent
        />
        <PremiumMetric
          label="Trainers"
          value={usersQ.isLoading||usersQ.isError||(role.isOwner()&&(manualStaffQ.isLoading||manualStaffQ.isError))?"—":<AnimatedNumber value={stats.trainers} />}
          icon={GraduationCap}
        />
        <div className="relative min-w-0">
          <PremiumMetric
            label="Trainees"
            value={traineeState.roster !== "ready" ? "—" : <AnimatedNumber value={stats.trainees} />}
            icon={GraduationCap}
          />
          <button type="button" aria-label="View trainees" aria-pressed={tab === "trainees"} onClick={() => {setTab("trainees");setSearch("");}} className="absolute inset-0 rounded-lg focus-visible:ring-2 focus-visible:ring-[#800020]" />
        </div>
        <PremiumMetric
          label="Freelancers"
          value={freelancersQ.isLoading||freelancersQ.isError?"—":<AnimatedNumber value={stats.freelancers} />}
          icon={Briefcase}
        />
      </div>

      <Tabs value={tab} onValueChange={v=>{setTab(v);setSearch("");}} className="min-w-0 w-full">
        <TabsList className="grid h-auto w-full grid-cols-3 gap-1 rounded-xl border border-[#EEDFE3] bg-white p-1 sm:inline-flex sm:w-auto">
          <TabsTrigger
            value="staff"
            className="rounded-md data-[state=active]:bg-[#F5E9ED] data-[state=active]:text-[#800020] min-h-11 px-3 py-2 text-sm font-medium text-stone-600 whitespace-nowrap"
          >
            Staff &amp; Trainers
          </TabsTrigger>
          <TabsTrigger
            value="trainees"
            className="rounded-md data-[state=active]:bg-[#F5E9ED] data-[state=active]:text-[#800020] min-h-11 px-3 py-2 text-sm font-medium text-stone-600 whitespace-nowrap"
          >
            Trainees
          </TabsTrigger>
          <TabsTrigger
            value="freelancers"
            className="rounded-md data-[state=active]:bg-[#F5E9ED] data-[state=active]:text-[#800020] min-h-11 px-3 py-2 text-sm font-medium text-stone-600 whitespace-nowrap"
          >
            Freelancers
          </TabsTrigger>
        </TabsList>

        <div className="mt-4 grid min-w-0 gap-2 rounded-xl border border-[#EEDFE3] bg-white p-3 sm:grid-cols-2"><div className="relative min-w-0"><Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400"/><Input className="min-h-11 pl-9" aria-label="Search team" placeholder={tab==="freelancers"?"Search name, specialty or skills":"Search name, email or phone"} value={search} onChange={e=>setSearch(e.target.value)}/></div>{tab==="staff"&&<select aria-label="Staff role" className="min-h-11 rounded-md border bg-white px-3 text-sm" value={rosterRole} onChange={e=>setRosterRole(e.target.value)}><option value="all">All staff roles</option><option value="madam">Owner</option><option value="staff">Staff</option><option value="trainer">Trainer</option></select>}{tab==="freelancers"&&<select aria-label="Freelancer availability" className="min-h-11 rounded-md border bg-white px-3 text-sm" value={availability} onChange={e=>setAvailability(e.target.value)}><option value="all">All availability</option>{FREELANCER_STATUSES.map(v=><option key={v}>{v}</option>)}</select>}</div>
        {((tab==="staff"&&usersQ.isError)||(tab==="trainees"&&usersQ.isError)||(tab==="freelancers"&&freelancersQ.isError))&&<p role="alert" className="mt-3 rounded-md border p-3 text-sm">Some team information could not load. <button className="underline text-[#800020]" onClick={()=>{if(tab==="freelancers")void freelancersQ.refetch();else{void usersQ.refetch();}}}>Retry</button></p>}
        <TabsContent value="staff" className="mt-5">
          {role.isOwner() && manualStaffQ.isError && <p role="alert" className="mb-3 rounded-md border p-3 text-sm">Manual staff could not load. <button className="underline text-[#800020]" onClick={()=>void manualStaffQ.refetch()}>Retry</button></p>}
          {!usersQ.isError && <StaffTrainersCard
            users={staffUsers}
            isLoading={usersQ.isLoading || (role.isOwner() && manualStaffQ.isLoading)}
            ownerId={owner?.id}
            onAdd={() => openMember(false)}
            isOwnerViewer={role.isOwner()}
            onEdit={(u) => setEditMember(u)}
            onResetPassword={setResetMember}
            onRemove={(u) => u.manual ? setRemoveManual(u) : setRemoveMember(u)}
            onToggleFreelancerAccess={(id, v) =>
              permissionMutation.mutate({ id, canManageFreelancers: v })
            }
            togglingId={
              permissionMutation.isPending
                ? permissionMutation.variables?.id
                : null
            }
          />}
        </TabsContent>

        <TabsContent value="trainees" className="mt-5">
          {traineeState.progress === "restricted" && <p className="mb-3 rounded-md border bg-white p-3 text-sm text-stone-600" role="status">{apiErrorMessage(trainingLogsQ.error, "Training progress is unavailable.")}{traineeState.canAdd ? " You can still manage trainee accounts." : ""}</p>}
          {traineeState.progress === "unavailable" && <p role="alert" className="mb-3 rounded-md border bg-white p-3 text-sm">Training progress could not load. <button type="button" className="underline text-[#800020]" onClick={() => void trainingLogsQ.refetch()}>Retry</button></p>}
          <TraineesCard
            users={matchingUsers}
            logs={traineeState.progress === "ready" ? trainingLogs : []}
            mentors={mentors}
            canAdd={traineeState.canAdd}
            canEdit={canEditTrainees}
            isOwnerViewer={role.isOwner()}
            ownerId={owner?.id}
            onResetPassword={setResetMember}
            rosterState={traineeState.roster}
            progressState={traineeState.progress}
            onAdd={openTrainee}
            onView={(id) => go("progress", { id })}
          />
        </TabsContent>

        <TabsContent value="freelancers" className="mt-5 space-y-5">
          {!freelancersQ.isError&&<FreelancersCard
            freelancers={matchingFreelancers}
            isLoading={freelancersQ.isLoading}
            onAdd={() => setAddFreelancerOpen(true)}
            canAdd={canAddFreelancers}
          />}
          {(role.isOwner() || owner?.canManageFreelancers === true) && <FreelancerMarketplace />}
          <FreelanceJobsSection freelancers={freelancers} />
        </TabsContent>
      </Tabs>

      {role.isOwner() && addMemberOpen && <AddMemberDialog
        initialManual={initialManual}
        open={addMemberOpen}
        onOpenChange={setAddMemberOpen}
        onDone={showAddedMember}
        onManualDone={(member) => {
          qc.setQueryData<ManualStaff[]>(manualStaffKey, (current) => upsertRosterMember(current, member));
          setSearch(""); setRosterRole("all"); setTab("staff");
          void qc.invalidateQueries({ queryKey: manualStaffKey });
        }}
      />}
      <ConfirmDeleteDialog
        open={!!removeManual}
        onOpenChange={(open) => !open && setRemoveManual(null)}
        title="Remove linked member?"
        description="This removes their access to this studio’s assigned tasks. Reassign unfinished tasks from Tasks. Work history and their original account remain unchanged."
        confirmLabel="Remove member"
        loading={removeManualMutation.isPending}
        onConfirm={() => removeManual && removeManualMutation.mutate(removeManual.id)}
      />
      {traineeState.canAdd && addTraineeOpen && <AddTraineeDialog
        open={addTraineeOpen}
        defaultMentorId={owner?.role === "trainer" ? owner.id : ""}
        isOwnerViewer={role.isOwner()}
        onOpenChange={setAddTraineeOpen}
        onDone={(member) => {
          showAddedMember(member);
          qc.invalidateQueries({ queryKey: ["training-logs"] });
        }}
        mentors={mentors}
      />}
      {role.isOwner() && resetMember && <TeamPasswordResetDialog key={resetMember.id} member={resetMember} onClose={() => setResetMember(null)} />}
      <RemoveMemberDialog member={removeMember} onClose={() => setRemoveMember(null)} />
      <EditMemberDialog
        key={editMember?.id ?? "none"}
        open={!!editMember}
        onOpenChange={(o) => !o && setEditMember(null)}
        member={editMember}
      />
      {canAddFreelancers && (
        <AddFreelancerDialog
          open={addFreelancerOpen}
          onOpenChange={setAddFreelancerOpen}
          onDone={() => qc.invalidateQueries({ queryKey: ["freelancers"] })}
          onAccountCreated={setCreatedFreelancerCredentials}
        />
      )}
      {canAddFreelancers && (
        <Dialog
          open={!!createdFreelancerCredentials}
          onOpenChange={(open) => {
            if (!open) setCreatedFreelancerCredentials(null);
          }}
        >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Freelancer login created</DialogTitle>
            <DialogDescription>
              Share these sign-in details with the freelancer. The password is
              shown only now.
            </DialogDescription>
          </DialogHeader>
          {createdFreelancerCredentials && (
            <div className="space-y-3 rounded-lg border border-[#EEDFE3] bg-slate-50 p-4 text-sm">
              <div>
                <p className="text-xs text-stone-500 mb-1">Login email</p>
                <p className="font-medium text-[#2F151B] break-all">
                  {createdFreelancerCredentials.email}
                </p>
              </div>
              <div>
                <p className="text-xs text-stone-500 mb-1">Initial password</p>
                <code className="block rounded bg-white border border-[#EEDFE3] p-2 text-[#2F151B] break-all select-all">
                  {createdFreelancerCredentials.password}
                </code>
              </div>
            </div>
          )}
          <DialogFooter>
            <PremiumButton
              type="button"
              variant="outline"
              size="md"
              onClick={async () => {
                if (!createdFreelancerCredentials) return;
                try {
                  await navigator.clipboard.writeText(
                    `Email: ${createdFreelancerCredentials.email}\nPassword: ${createdFreelancerCredentials.password}`
                  );
                  toast.success("Login details copied.");
                } catch {
                  toast.error("Could not copy login details. Select and copy them manually.");
                }
              }}
            >
              <Copy className="w-4 h-4" /> Copy login details
            </PremiumButton>
            <PremiumButton
              type="button"
              variant="primary"
              size="md"
              onClick={() => setCreatedFreelancerCredentials(null)}
            >
              Done
            </PremiumButton>
          </DialogFooter>
        </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

/* ======================= Staff & Trainers card ======================= */

function StaffTrainersCard({
  users,
  isLoading,
  ownerId,
  onAdd,
  isOwnerViewer,
  onEdit,
  onResetPassword,
  onRemove,
  onToggleFreelancerAccess,
  togglingId,
}: {
  users: RosterUser[];
  isLoading: boolean;
  ownerId?: string;
  onAdd: () => void;
  isOwnerViewer: boolean;
  onEdit: (u: User) => void;
  onResetPassword: (u: User) => void;
  onRemove: (u: RosterUser) => void;
  onToggleFreelancerAccess: (id: string, value: boolean) => void;
  togglingId?: string | null;
}) {
  const sorted = useMemo(() => {
    return [...users].sort((a, b) => {
      const ao = ROLE_ORDER[a.role] ?? 9;
      const bo = ROLE_ORDER[b.role] ?? 9;
      if (ao !== bo) return ao - bo;
      return a.fullName.localeCompare(b.fullName);
    });
  }, [users]);

  return (
    <SectionCard
      title={`Atelier Roster · ${users.length}`}
      bodyClassName="p-0"
      action={isOwnerViewer ? (
        <PremiumButton size="sm" onClick={onAdd}>
          <UserPlus className="w-4 h-4" /> Add Member
        </PremiumButton>
      ) : undefined}
    >
      {isLoading ? (
        <SkeletonList rows={4} />
      ) : sorted.length === 0 ? (
        <EmptyState
          icon={UsersRound}
          title="No members yet"
          description="Add your first staff member or trainer to start building the atelier roster."
          action={isOwnerViewer ? (
            <PremiumButton size="sm" onClick={onAdd}>
              <UserPlus className="w-4 h-4" /> Add Member
            </PremiumButton>
          ) : undefined}
        />
      ) : (
        <div className="divide-y divide-[#EEDFE3]/70">
          {sorted.map((u) => {
            const isOwner = u.role === "madam";
            const isMe = ownerId === u.id;
            return (
              <div
                key={u.id}
                className="group flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4 hover:bg-[#FCF8F9] transition-colors"
              >
                <div
                  className="w-11 h-11 rounded-full bg-[#800020] flex items-center justify-center text-white font-sans font-semibold text-base shrink-0"
                  aria-hidden
                >
                  {initialOf(u.fullName)}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-medium text-[#2F151B] break-words">
                      {u.fullName}
                    </span>
                    {isOwner && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#800020] bg-[#800020]/8 border border-[#800020]/15 px-1.5 py-0.5 rounded-md">
                        <Crown className="w-3 h-3" /> Owner
                      </span>
                    )}
                    {isMe && !isOwner && (
                      <span className="inline-flex items-center text-[11px] font-medium uppercase tracking-[0.18em] text-stone-500 bg-stone-100 px-1.5 py-0.5 rounded-md">
                        You
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-500 mt-1">
                    {u.email && (
                      <span className="inline-flex items-center gap-1 max-w-full break-all">
                        <Mail className="w-3 h-3 shrink-0" /> {u.email}
                      </span>
                    )}
                    {u.phone && (
                      <span className="inline-flex items-center gap-1">
                        <Phone className="w-3 h-3" /> {u.phone}
                      </span>
                    )}
                    {u.gender && (
                      <span className="inline-flex items-center rounded-md bg-[#FAF0F2] border border-[#EEDFE3] px-1.5 py-0.5 text-[11px] uppercase tracking-[0.14em] text-stone-500">
                        {u.gender}
                      </span>
                    )}
                    {!u.email && !u.phone && !u.gender && (
                      <span className="italic text-stone-400">
                        No contact details
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-3 max-sm:w-full max-sm:pl-[3.75rem]">
                  {!u.manual && !isOwner && isOwnerViewer && (
                    <label className="flex items-center gap-2 text-xs text-stone-500 cursor-pointer">
                      <Switch
                        checked={!!u.canManageFreelancers}
                        onCheckedChange={(v) =>
                          onToggleFreelancerAccess(u.id, v)
                        }
                        disabled={!!togglingId}
                        aria-label={`Freelancer access for ${u.fullName}`}
                      />
                      Freelancers
                    </label>
                  )}
                  <StatusBadge status={roleLabel(u.role)} />
                  {u.manual && <span className="text-xs text-stone-600 rounded border px-2 py-1">Other studio · assigned tasks only</span>}
                  {isOwner && (
                    <span className="hidden sm:inline text-[11px] uppercase tracking-[0.18em] text-stone-500">
                      Permanent
                    </span>
                  )}
                  {isOwnerViewer && !u.manual && (
                    <button
                      type="button"
                      onClick={() => onEdit(u)}
                      aria-label={`Edit details for ${u.fullName}`}
                      title="Edit details"
                      className="shrink-0 inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md border border-[#EEDFE3] bg-white text-xs text-stone-600 hover:text-[#800020] hover:border-[#800020]/40 hover:bg-[#FAF0F2] transition-colors"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Edit</span>
                    </button>
                  )}
                  {canOfferTeamPasswordReset(isOwnerViewer, ownerId, u) && (
                    <button type="button" onClick={() => onResetPassword(u)}
                      aria-label={`Reset password for ${u.fullName}`}
                      className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-md border border-[#EEDFE3] bg-white px-2.5 text-xs font-medium text-[#800020] hover:bg-[#FAF0F2]">
                      <KeyRound className="h-3.5 w-3.5" aria-hidden="true" /> Reset password
                    </button>
                  )}
                  {isOwnerViewer && !isOwner && (
                    <button
                      type="button"
                      onClick={() => onRemove(u)}
                      aria-label={`Remove ${u.fullName} from the studio`}
                      title="Remove from studio"
                      className="shrink-0 inline-flex items-center justify-center h-8 w-8 rounded-md text-stone-400 hover:text-[#8E3232] hover:bg-[#8E3232]/8 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </SectionCard>
  );
}

/* ========================== Freelancers card ========================= */

function FreelancersCard({
  freelancers,
  isLoading,
  onAdd,
  canAdd,
}: {
  freelancers: Freelancer[];
  isLoading: boolean;
  onAdd: () => void;
  canAdd: boolean;
}) {
  const qc = useQueryClient();
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [editFreelancer, setEditFreelancer] = useState<Freelancer | null>(null);

  const statusMutation = useMutation({
    mutationFn: ({ linkId, status }: { linkId: string; status: string }) =>
      apiPatch<Freelancer>(`/api/freelancers/${linkId}`, { status }),
    onSuccess: (f) => {
      qc.invalidateQueries({ queryKey: ["freelancers"] });
      toast.success(`${f.name} is now ${f.status}`);
    },
    onError: () => toast.error("Could not update status."),
  });

  const deleteMutation = useMutation({
    mutationFn: (linkId: string) => apiDelete(`/api/freelancers/${linkId}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["freelancers"] });
      toast.success("Freelancer removed from roster.");
      setDeleteId(null);
    },
    onError: () => toast.error("Could not remove freelancer."),
  });

  const target = freelancers.find((f) => f.linkId === deleteId) || null;

  return (
    <SectionCard
      title={`Commissioned Talent · ${freelancers.length}`}
      bodyClassName="p-0"
      action={canAdd ? (
        <PremiumButton size="sm" onClick={onAdd}>
          <Plus className="w-4 h-4" /> Add Freelancer
        </PremiumButton>
      ) : undefined}
    >
      {isLoading ? (
        <SkeletonList rows={4} />
      ) : freelancers.length === 0 ? (
        <EmptyState
          icon={UsersRound}
          title="No freelancers yet"
          description="Freelancers added to your studio will appear here. Ask a team member with freelancer-management access if you need someone added."
          action={canAdd ? (
            <PremiumButton size="sm" onClick={onAdd}>
              <Plus className="w-4 h-4" /> Add Freelancer
            </PremiumButton>
          ) : undefined}
        />
      ) : (
        <div className="divide-y divide-[#EEDFE3]/70">
          {freelancers.map((f) => {
            const SpecialtyIcon =
              SPECIALTY_ICON[f.specialty || "Other"] || Briefcase;
            return (
              <div
                key={f.linkId}
                className="group flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 px-5 py-4 hover:bg-[#FCF8F9] transition-colors"
              >
                <div
                  className="w-11 h-11 rounded-full bg-[#800020] flex items-center justify-center text-white shrink-0"
                  aria-hidden
                >
                  <SpecialtyIcon className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-medium text-[#2F151B] truncate">
                      {f.name}
                    </span>
                    {f.verified && <VerifiedBadge />}
                    {f.specialty && (
                      <span className="inline-flex items-center rounded-md bg-[#800020]/8 text-[#800020] px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.14em] border border-[#800020]/15">
                        {f.specialty}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-500 mt-1">
                    {f.skills && (
                      <span className="italic text-stone-400 truncate max-w-[280px]">
                        {f.skills}
                      </span>
                    )}
                    {f.phone && (
                      <span className="inline-flex items-center gap-1">
                        <Phone className="w-3 h-3" /> {f.phone}
                      </span>
                    )}
                    {f.email && (
                      <span className="inline-flex items-center gap-1 truncate max-w-[200px]">
                        <Mail className="w-3 h-3 shrink-0" /> {f.email}
                      </span>
                    )}
                    {!f.skills && !f.phone && !f.email && (
                      <span className="italic text-stone-400">
                        No contact details
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-start sm:justify-end gap-3 sm:gap-4 min-w-0">
                  {f.rateNotes && (
                    <div
                      className="hidden lg:block text-xs text-stone-500 italic max-w-[180px] truncate"
                      title={f.rateNotes}
                    >
                      {f.rateNotes}
                    </div>
                  )}
                  <StatusBadge status={f.status} />
                  <Select
                    value={f.status}
                    onValueChange={(v) =>
                      statusMutation.mutate({ linkId: f.linkId, status: v })
                    }
                  >
                    <SelectTrigger
                      size="sm"
                      className="w-[130px] bg-white border-[#EEDFE3] rounded-md h-9"
                      disabled={statusMutation.isPending}
                      aria-label={`Change status for ${f.name}`}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {FREELANCER_STATUSES.map((s) => (
                        <SelectItem key={s} value={s}>
                          {s}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <button
                    type="button"
                    onClick={() => setEditFreelancer(f)}
                    aria-label={`Working terms for ${f.name}`}
                    title="Edit details"
                    className="shrink-0 inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md border border-[#EEDFE3] bg-white text-xs text-stone-600 hover:text-[#800020] hover:border-[#800020]/40 hover:bg-[#FAF0F2] transition-colors"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Edit</span>
                  </button>
                  <PremiumButton
                    variant="ghost"
                    size="icon"
                    onClick={() => setDeleteId(f.linkId)}
                    aria-label={`Remove ${f.name}`}
                    className="text-stone-400 hover:text-[#8E3232] hover:bg-[#8E3232]/8"
                  >
                    <Trash2 className="w-4 h-4" />
                  </PremiumButton>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <EditFreelancerDialog
        key={editFreelancer?.linkId ?? "none"}
        open={!!editFreelancer}
        onOpenChange={(o) => !o && setEditFreelancer(null)}
        freelancer={editFreelancer}
      />

      <AlertDialog open={!!deleteId} onOpenChange={(o) => !o && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove freelancer?</AlertDialogTitle>
            <AlertDialogDescription>
              {target
                ? `This will permanently remove ${target.name} from your roster. This action cannot be undone.`
                : "This will permanently remove the freelancer from your roster. This action cannot be undone."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-[#8E3232] hover:bg-[#6B2626] text-white border-[#8E3232]"
              disabled={deleteMutation.isPending}
              onClick={() => deleteId && deleteMutation.mutate(deleteId)}
            >
              {deleteMutation.isPending ? "Removing…" : "Remove"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SectionCard>
  );
}

/* ========================== Trainees card =========================== */

interface TraineeStats {
  total: number;
  proficient: number;
  practicing: number;
  learning: number;
  mentor?: string;
}

function TraineesCard({
  users,
  logs,
  mentors,
  rosterState,
  progressState,
  canAdd,
  canEdit,
  isOwnerViewer,
  ownerId,
  onResetPassword,
  onAdd,
  onView,
}: {
  users: User[];
  logs: TrainingLog[];
  mentors: User[];
  rosterState: "ready" | "loading" | "unavailable";
  progressState: "ready" | "loading" | "unavailable" | "restricted";
  canAdd: boolean;
  canEdit: boolean;
  isOwnerViewer: boolean;
  ownerId?: string;
  onResetPassword: (u: User) => void;
  onAdd: () => void;
  onView: (id: string) => void;
}) {
  const [editTrainee, setEditTrainee] = useState<User | null>(null);
  const [registrationTrainee, setRegistrationTrainee] = useState<User | null>(null);

  const trainees = useMemo(
    () =>
      users
        .filter((u) => u.role === "trainee")
        .sort((a, b) => a.fullName.localeCompare(b.fullName)),
    [users]
  );

  // Match mentorId → user client-side (GET /api/users does not include mentor relation).
  const userById = useMemo(() => {
    const map = new Map<string, User>();
    for (const u of users) map.set(u.id, u);
    return map;
  }, [users]);

  const statsByTrainee = useMemo(() => {
    const map = new Map<string, TraineeStats>();
    for (const log of logs) {
      const s =
        map.get(log.traineeId) ?? {
          total: 0,
          proficient: 0,
          practicing: 0,
          learning: 0,
        };
      s.total += 1;
      if (log.status === "Proficient") s.proficient += 1;
      else if (log.status === "Practicing") s.practicing += 1;
      else s.learning += 1;
      if (!s.mentor && log.mentor?.fullName) s.mentor = log.mentor.fullName;
      map.set(log.traineeId, s);
    }
    return map;
  }, [logs]);

  return (
    <>
      <SectionCard
        title={rosterState === "ready" ? `Apprentices · ${trainees.length}` : "Apprentices"}
        bodyClassName="p-0"
        action={canAdd ? (
          <PremiumButton size="sm" onClick={onAdd}>
            <GraduationCap className="w-4 h-4" /> Add Trainee
          </PremiumButton>
        ) : undefined}
      >
        {rosterState === "loading" ? (
          <SkeletonList rows={3} />
        ) : rosterState === "unavailable" ? (
          <p className="p-4 text-sm text-stone-600">Trainee records are temporarily unavailable.</p>
        ) : trainees.length === 0 ? (
          <EmptyState
            icon={GraduationCap}
            title="No trainees yet"
            description={canAdd ? "Add an apprentice to your studio." : undefined}
            action={canAdd ? (
              <PremiumButton size="sm" onClick={onAdd}>
                <GraduationCap className="w-4 h-4" /> Add Trainee
              </PremiumButton>
            ) : undefined}
          />
        ) : (
          <div className="divide-y divide-[#EEDFE3]/70">
            {trainees.map((t) => {
              const s = statsByTrainee.get(t.id);
              const mentorUser = t.mentorId
                ? userById.get(t.mentorId)
                : undefined;
              const mentorName =
                mentorUser?.fullName ??
                t.mentor?.fullName ??
                s?.mentor ??
                "";
              const weeksElapsed = weeksElapsedFromStart(t.trainingStartedAt);
              const durationWeeks = t.trainingDurationWeeks ?? 0;
              const hasSchedule =
                !!t.trainingStartedAt && durationWeeks > 0;
              const progressPct = hasSchedule
                ? Math.min(100, Math.round((weeksElapsed / durationWeeks) * 100))
                : 0;
              return (
                <div
                  key={t.id}
                  className="group flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 px-5 py-4 hover:bg-[#FCF8F9] transition-colors"
                >
                  <div
                    className="w-11 h-11 rounded-full bg-[#800020] flex items-center justify-center text-white font-sans font-semibold text-base shrink-0"
                    aria-hidden
                  >
                    {initialOf(t.fullName)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-medium text-[#2F151B] truncate">
                        {t.fullName}
                      </span>
                      <StatusBadge status="Trainee" />
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-500 mt-1">
                      {t.email && (
                        <span className="inline-flex items-center gap-1 truncate max-w-[220px]">
                          <Mail className="w-3 h-3 shrink-0" /> {t.email}
                        </span>
                      )}
                      {t.phone && (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="w-3 h-3" /> {t.phone}
                        </span>
                      )}
                      {!t.email && !t.phone && (
                        <span className="italic text-stone-400">
                          No contact details
                        </span>
                      )}
                    </div>

                    {/* School-portal info — mentor · duration · started + Week X of Y */}
                    <div className="mt-2.5 flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-xs">
                      <span className="inline-flex items-center gap-1.5">
                        <UsersRound className="w-3 h-3 shrink-0 text-stone-400" />
                        <span className="text-[11px] uppercase tracking-[0.14em] text-stone-400">
                          Mentor
                        </span>
                        {mentorName ? (
                          <span className="text-stone-700 font-medium truncate max-w-[160px]">
                            {mentorName}
                          </span>
                        ) : (
                          <span className="text-amber-700 italic">Unassigned</span>
                        )}
                      </span>

                      <span className="inline-flex items-center gap-1.5">
                        <Clock className="w-3 h-3 shrink-0 text-stone-400" />
                        <span className="text-[11px] uppercase tracking-[0.14em] text-stone-400">
                          Duration
                        </span>
                        {t.trainingDurationWeeks ? (
                          <span className="text-stone-700 tabular-nums font-medium">
                            {t.trainingDurationWeeks}{" "}
                            {t.trainingDurationWeeks === 1 ? "week" : "weeks"}
                          </span>
                        ) : (
                          <span className="text-amber-700 italic">Not set</span>
                        )}
                      </span>

                      <span className="inline-flex items-center gap-1.5">
                        <CalendarDays className="w-3 h-3 shrink-0 text-stone-400" />
                        <span className="text-[11px] uppercase tracking-[0.14em] text-stone-400">
                          Started
                        </span>
                        {t.trainingStartedAt ? (
                          <>
                            <span className="text-stone-700 tabular-nums">
                              {formatDate(t.trainingStartedAt)}
                            </span>
                            {t.trainingDurationWeeks ? (
                              <>
                                <span className="text-stone-300" aria-hidden>
                                  ·
                                </span>
                                <span className="inline-flex items-center gap-1 text-[#800020] font-medium">
                                  <span className="tabular-nums">
                                    Week {weeksElapsed}
                                  </span>
                                  <span className="text-stone-400 font-normal">
                                    of {t.trainingDurationWeeks}
                                  </span>
                                </span>
                              </>
                            ) : null}
                          </>
                        ) : (
                          <span className="text-amber-700 italic">
                            Not started
                          </span>
                        )}
                      </span>
                    </div>

                    {/* Burgundy progress bar — weeksElapsed / trainingDurationWeeks */}
                    {hasSchedule ? (
                      <div className="mt-2.5 max-w-[280px]">
                        <div
                          className="h-1.5 rounded-full bg-stone-200/70 overflow-hidden"
                          role="progressbar"
                          aria-valuenow={progressPct}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-label={`${t.fullName} training progress`}
                        >
                          <div
                            className="h-full bg-[#800020] rounded-full transition-all duration-500"
                            style={{
                              width: `${
                                progressPct === 0 ? 1 : progressPct
                              }%`,
                            }}
                          />
                        </div>
                        <div className="mt-1 text-[11px] uppercase tracking-[0.14em] text-stone-400 tabular-nums">
                          {progressPct}% complete
                        </div>
                      </div>
                    ) : null}

                    {progressState === "ready" && <div className="mt-2 flex items-center gap-x-2.5 gap-y-1 text-xs flex-wrap">
                      {s && s.total > 0 ? (
                        <>
                          <span className="inline-flex items-center gap-1 text-stone-500">
                            <span className="font-semibold text-stone-700 tabular-nums">
                              {s.total}
                            </span>
                            <span className="uppercase tracking-[0.14em]">
                              {s.total === 1 ? "log" : "logs"}
                            </span>
                          </span>
                          <span className="text-stone-300" aria-hidden>
                            ·
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <span className="font-semibold text-emerald-700 tabular-nums">
                              {s.proficient}
                            </span>
                            <span className="text-emerald-700/80">
                              Proficient
                            </span>
                          </span>
                          <span className="text-stone-300" aria-hidden>
                            ·
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <span className="font-semibold text-sky-700 tabular-nums">
                              {s.practicing}
                            </span>
                            <span className="text-sky-700/80">Practicing</span>
                          </span>
                          <span className="text-stone-300" aria-hidden>
                            ·
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <span className="font-semibold text-amber-700 tabular-nums">
                              {s.learning}
                            </span>
                            <span className="text-amber-700/80">Learning</span>
                          </span>
                        </>
                      ) : (
                        <span className="italic text-stone-400">
                          No logs yet
                        </span>
                      )}
                    </div>}

                    {/* Studio access badges */}
                    <div className="mt-2 flex items-center gap-1.5 flex-wrap">
                      <span className="text-[11px] uppercase tracking-[0.14em] text-stone-400">
                        Access:
                      </span>
                      {(t as any).canAccessOrders || (t as any).canAccessBoard ? (
                        <>
                          {(t as any).canAccessOrders && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#800020] bg-[#800020]/8 border border-[#800020]/15 rounded px-1.5 py-0.5">
                              <ShoppingBag className="w-2.5 h-2.5" /> Orders
                            </span>
                          )}
                          {(t as any).canAccessBoard && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#800020] bg-[#800020]/8 border border-[#800020]/15 rounded px-1.5 py-0.5">
                              <LayoutGrid className="w-2.5 h-2.5" /> Board
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] text-stone-400">
                          <Lock className="w-2.5 h-2.5" /> Tasks only
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center sm:justify-end gap-2 shrink-0 pl-14 sm:pl-0">
                    {canEdit && (
                      <PremiumButton
                        variant="outline"
                        size="sm"
                        onClick={() => setEditTrainee(t)}
                        aria-label={`Edit profile for ${t.fullName}`}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Edit profile</span>
                      </PremiumButton>
                    )}
                    {(isOwnerViewer || (canEdit && !!ownerId && t.mentorId === ownerId)) && (
                      <PremiumButton type="button" variant="outline" size="sm" onClick={() => setRegistrationTrainee(t)} aria-label={`Registration details for ${t.fullName}`}>Registration</PremiumButton>
                    )}
                    {canOfferTeamPasswordReset(isOwnerViewer, ownerId, t) && (
                      <button type="button" onClick={() => onResetPassword(t)}
                        aria-label={`Reset password for ${t.fullName}`}
                        className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-md border border-[#EEDFE3] bg-white px-2.5 text-xs font-medium text-[#800020] hover:bg-[#FAF0F2]">
                        <KeyRound className="h-3.5 w-3.5" aria-hidden="true" /> Reset password
                      </button>
                    )}
                    {progressState !== "restricted" && <PremiumButton
                      variant="outline"
                      size="sm"
                      onClick={() => onView(t.id)}
                      aria-label={`View progress for ${t.fullName}`}
                    >
                      <GraduationCap className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">View progress</span>
                      <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                    </PremiumButton>}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </SectionCard>

      {registrationTrainee && <TraineeRegistrationDialog key={registrationTrainee.id} trainee={registrationTrainee} onClose={()=>setRegistrationTrainee(null)} />}
      <EditTraineeDialog
        key={editTrainee?.id ?? "closed"}
        open={!!editTrainee}
        onOpenChange={(o) => !o && setEditTrainee(null)}
        trainee={editTrainee}
        mentors={mentors}
        isOwnerViewer={isOwnerViewer}
      />
    </>
  );
}

/* ========================= Add Member Dialog ======================== */

interface MemberForm {
  fullName: string;
  email: string;
  role: string;
  gender: string;
  phone: string;
  password: string;
}

const EMPTY_MEMBER: MemberForm = {
  fullName: "",
  email: "",
  role: "staff",
  gender: "",
  phone: "",
  password: "",
};

function AddMemberDialog({
  initialManual,
  open,
  onOpenChange,
  onDone,
  onManualDone,
}: {
  initialManual: boolean;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onDone: (member: User) => void;
  onManualDone: (member: ManualStaff) => void;
}) {
  const [form, setForm] = useState<MemberForm>(EMPTY_MEMBER);
  const [manual, setManual] = useState(initialManual);
  const [manualError, setManualError] = useState("");
  const manualMutation = useMutation({
    mutationFn: () => apiPost<ManualStaff>("/api/manual-staff", { fullName: form.fullName, email: form.email, role: form.role }),
    onSuccess: (member) => {
      onManualDone(member);
      toast.success(`${member.fullName} added as ${roleLabel(member.role)}.`);
      setForm(EMPTY_MEMBER); setManual(false); onOpenChange(false);
    },
    onError: (err) => setManualError(apiErrorMessage(err, "Could not add the existing account.")),
  });

  const createMutation = useMutation({
    mutationFn: (body: MemberForm) => apiPost<User & { temporaryPassword?: string }>("/api/users", body),
    onSuccess: ({ temporaryPassword, ...u }) => {
      toast.success(`${u.fullName} added to the atelier.`, {
        description: temporaryPassword
          ? `Temporary password (shown once): ${temporaryPassword}. Share it securely and ask them to change it after signing in.`
          : `Role: ${roleLabel(u.role)}.`,
        duration: temporaryPassword ? 60000 : undefined,
      });
      onDone(u);
      setForm(EMPTY_MEMBER);
      onOpenChange(false);
    },
    onError: (err: Error) => {
      const msg = err.message || "";
      if (msg.includes("409")) {
        // 409 = email/phone already used by another account (or already linked).
        toast.error("Account or contact already exists", { description: apiErrorMessage(err, "For an existing Sewsiness account, choose Existing account. Do not create a duplicate login.") });
      } else {
        toast.error("Could not add member.", { description: apiErrorMessage(err, msg) });
      }
    },
  });

  const set = <K extends keyof MemberForm>(k: K, v: MemberForm[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  const valid = form.fullName.trim().length > 0 && form.email.trim().length > 0;
  const busy = createMutation.isPending || manualMutation.isPending;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return;
    if (busy) return;
    setManualError("");
    if (manual) manualMutation.mutate(); else createMutation.mutate(form);
  }

  function handleOpenChange(v: boolean) {
    if (!v) {
      // reset on close if not submitting
      if (busy) return;
      setForm(EMPTY_MEMBER); setManual(false);
    }
    onOpenChange(v);
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{manual ? "Add existing account" : "Create new account"}</DialogTitle>
          <DialogDescription>
            {manual ? "Link their existing account without an invitation. They can access assigned tasks in Other studios; full studio access and trainer grading are not yet available there." : "Create a sign-in for a staff member, trainer, or trainee."}
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-2 gap-2 rounded-lg bg-stone-100 p-1" aria-label="Member addition method">
          <button type="button" disabled={busy} aria-pressed={!manual} className={`rounded-md min-h-11 px-2 text-sm font-medium ${!manual ? "bg-white text-[#800020] shadow-sm" : "text-stone-600"}`} onClick={()=>{setManual(false);setManualError("");}}>New account</button>
          <button type="button" disabled={busy} aria-pressed={manual} className={`rounded-md min-h-11 px-2 text-sm font-medium ${manual ? "bg-white text-[#800020] shadow-sm" : "text-stone-600"}`} onClick={()=>{setManual(true);setManualError(""); if(form.role!=="staff"&&form.role!=="trainer")set("role","staff");}}>Existing account</button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Full Name" required>
              <Input
                value={form.fullName}
                onChange={(e) => set("fullName", e.target.value)}
                placeholder="e.g. Akosua Mensah"
                className="h-10 bg-white border-[#EEDFE3] rounded-md"
                required
                autoFocus
              />
            </Field>
            <Field label="Email" required>
              <Input
                type="email"
                value={form.email}
                onChange={(e) => set("email", e.target.value)}
                placeholder="name@studio.com"
                className="h-10 bg-white border-[#EEDFE3] rounded-md"
                required
              />
            </Field>
          </div>

          {manual ? <Field label="Role in this studio" required>
            <Select value={form.role} onValueChange={v=>set("role",v)}>
              <SelectTrigger className="h-11 w-full bg-white border-[#EEDFE3] rounded-md"><SelectValue/></SelectTrigger>
              <SelectContent><SelectItem value="staff">Staff</SelectItem><SelectItem value="trainer">Trainer</SelectItem></SelectContent>
            </Select>
          </Field> : <>
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Role">
              <Select
                value={form.role}
                onValueChange={(v) => set("role", v)}
              >
                <SelectTrigger className="h-10 bg-white border-[#EEDFE3] rounded-md w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ROLE_OPTIONS.map((r) => (
                    <SelectItem key={r} value={r}>
                      {roleLabel(r)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Gender">
              <Select
                value={form.gender}
                onValueChange={(v) => set("gender", v)}
              >
                <SelectTrigger className="h-10 bg-white border-[#EEDFE3] rounded-md w-full">
                  <SelectValue placeholder="Select gender" />
                </SelectTrigger>
                <SelectContent>
                  {GENDER_OPTIONS.map((g) => (
                    <SelectItem key={g} value={g}>
                      {g}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Phone">
              <Input
                value={form.phone}
                onChange={(e) => set("phone", e.target.value)}
                placeholder="+233 …"
                className="h-10 bg-white border-[#EEDFE3] rounded-md"
              />
            </Field>
            <Field label="Password">
              <Input
                value={form.password}
                onChange={(e) => set("password", e.target.value)}
                placeholder="Leave blank to generate one"
                className="h-10 bg-white border-[#EEDFE3] rounded-md tabular-nums"
              />
            </Field>
          </div>
          <p className="text-xs text-stone-400 -mt-1">
            Leave the password blank and a unique temporary one is generated
            and shown once after you add the member. Passwords you set must be
            at least 8 characters.
          </p>
          </>}

          {manual && manualError && <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{manualError}</p>}
          <DialogFooter>
            <PremiumButton
              type="button"
              variant="outline"
              size="md"
              onClick={() => handleOpenChange(false)}
              disabled={busy}
            >
              Cancel
            </PremiumButton>
            <PremiumButton
              type="submit"
              variant="primary"
              size="md"
              loading={busy}
              disabled={!valid || busy}
            >
              <UserPlus className="w-4 h-4" /> {manual ? "Add existing account" : "Add member"}
            </PremiumButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ======================== Add Trainee Dialog ======================== */

interface TraineeForm {
  fullName: string;
  email: string;
  mentorId: string;
  gender: string;
  phone: string;
  password: string;
  avatarUrl: string;
  programId: string;
  trainingStartedAt: string;
  trainingDurationWeeks: string;
  canAccessOrders: boolean;
  canAccessBoard: boolean;
  registration: RegistrationDetails;
}

const EMPTY_TRAINEE: TraineeForm = {
  fullName:"",email:"",mentorId:"",gender:"",phone:"",password:"",avatarUrl:"",
  programId:"",trainingStartedAt:"",trainingDurationWeeks:"",
  canAccessOrders:false,canAccessBoard:false,registration:{...emptyRegistration},
};

const TRAINEE_STEPS=["Profile","Background","Training","Login"] as const;

function AddTraineeDialog({
  open, defaultMentorId, isOwnerViewer, onOpenChange, onDone, mentors,
}: {
  open: boolean;
  defaultMentorId: string;
  isOwnerViewer: boolean;
  onOpenChange: (v: boolean) => void;
  onDone: (member: User) => void;
  mentors: User[];
}) {
  const [form,setForm]=useState<TraineeForm>(()=>({...EMPTY_TRAINEE,registration:{...emptyRegistration},mentorId:defaultMentorId}));
  const [step,setStep]=useState(0);
  const [error,setError]=useState("");
  const [credentials,setCredentials]=useState<{email:string;password:string}|null>(null);
  const [copied,setCopied]=useState(false);
  const bodyRef=useRef<HTMLDivElement>(null);
  const activeStep=useRef<HTMLLIElement>(null);
  const programsQ=useQuery<TrainingProgram[]>({
    queryKey:["training-programs"],queryFn:()=>apiGet<TrainingProgram[]>("/api/training-programs"),
    enabled:open,retry:(count,error)=>!(error instanceof ApiHttpError&&[401,403].includes(error.status))&&count<2,
  });
  const [pending,setPending]=useState(false);
  const submitting=useRef(false);

  async function createTrainee(body:TraineeForm){
    if(submitting.current)return;
    submitting.current=true;setPending(true);
    try{
      const {temporaryPassword,...u}=await apiPost<User & {temporaryPassword?:string}>("/api/users",{
        fullName:body.fullName.trim(),email:body.email.trim().toLowerCase(),role:"trainee",
        gender:body.gender||undefined,phone:body.phone.trim()||undefined,password:body.password||undefined,
        mentorId:body.mentorId||undefined,avatarUrl:body.avatarUrl||undefined,programId:body.programId||undefined,
        trainingStartedAt:body.trainingStartedAt||null,trainingDurationWeeks:body.trainingDurationWeeks||null,
        canAccessOrders:isOwnerViewer&&body.canAccessOrders,canAccessBoard:isOwnerViewer&&body.canAccessBoard,
        registration:body.registration,
      });
      toast.success(`${u.fullName} registered as a trainee.`);
      onDone(u);setError("");
      if(temporaryPassword){setCredentials({email:u.email,password:temporaryPassword});setForm({...EMPTY_TRAINEE,registration:{...emptyRegistration}});}
      else onOpenChange(false);
    }catch(err){setError(apiErrorMessage(err,"Could not register trainee. Please try again."));}
    finally{submitting.current=false;setPending(false);}
  }
  const set=<K extends keyof TraineeForm>(key:K,value:TraineeForm[K])=>setForm(f=>({...f,[key]:value}));
  function goStep(next:number){
    setError("");setStep(next);
    requestAnimationFrame(()=>{bodyRef.current?.scrollTo({top:0});activeStep.current?.focus({preventScroll:true});});
  }
  function stepError(index:number):string|null{
    if(index===0){
      if(!form.fullName.trim()||form.fullName.trim().length>120)return "Enter the trainee’s full name (up to 120 characters).";
      if(!validStudioPhone(form.phone.trim()))return "Enter a valid trainee phone number.";
      const {dateOfBirth,residentialAddress,town}=form.registration;
      return validateRegistration({...emptyRegistration,dateOfBirth,residentialAddress,town}).error??null;
    }
    if(index===1)return validateRegistration(form.registration).error??null;
    if(index===2)return validateTrainingSchedule(form.trainingStartedAt,form.trainingDurationWeeks).error??null;
    const identity=validateMemberIdentity(form.fullName,form.email);
    if(identity)return identity;
    if(form.password&&(form.password.length<8||form.password.length>1024))return "Use a temporary password with 8 to 1024 characters.";
    return null;
  }
  function handleSubmit(e:React.FormEvent){
    e.preventDefault();
    if(submitting.current||credentials)return;
    const invalid=firstInvalidRegistrationStep(step,stepError);
    if(invalid){if(invalid.step!==step)goStep(invalid.step);setError(invalid.message);return;}
    if(step<TRAINEE_STEPS.length-1){goStep(step+1);return;}
    setError("");void createTrainee(form);
  }
  function handleOpenChange(v:boolean){
    if(!v&&(submitting.current||credentials))return;
    onOpenChange(v);
  }
  async function copyPassword(){
    if(!credentials)return;
    try{await navigator.clipboard.writeText(credentials.password);setCopied(true);setError("");}
    catch{setError("Could not copy. Select the password and copy it manually.");}
  }

  return <Dialog open={open} onOpenChange={handleOpenChange}>
    <DialogContent className={registrationDialog} showCloseButton={!credentials}>
      <DialogHeader className={registrationDialogHeader}>
        <DialogTitle>{credentials?"Trainee registered":"Register trainee"}</DialogTitle>
        <DialogDescription>{credentials?"Share these sign-in details privately.":"Name and email are required; other details can be updated later."}</DialogDescription>
        {!credentials&&<div className="mt-3"><RegistrationSteps labels={TRAINEE_STEPS} current={step} activeRef={activeStep}/></div>}
      </DialogHeader>
      {credentials?<div className="flex min-h-0 flex-col">
        <div className={registrationDialogBody}>
          <div className="space-y-4 rounded-xl border border-[#E8DEE1] bg-[#FAF7F7] p-4">
            <div><p className="text-xs font-medium text-stone-600">Sign-in email</p><p className="mt-1 break-all text-sm font-semibold">{credentials.email}</p></div>
            <div><p className="text-xs font-medium text-stone-600">Temporary password</p>
              <div className="mt-2 flex flex-wrap items-center gap-2"><code className="min-w-0 flex-1 select-all break-all rounded-lg border border-[#DED5D8] bg-white p-3 text-base">{credentials.password}</code><PremiumButton type="button" variant="outline" onClick={()=>void copyPassword()}><Copy className="size-4" aria-hidden="true"/>{copied?"Copied":"Copy"}</PremiumButton></div>
            </div>
          </div>
          <p className="mt-3 text-sm text-stone-600">The password is shown once. The trainee must change it at first sign-in.</p>
        </div>
        <div className={registrationDialogFooter}><RegistrationError message={error}/><div className={registrationButtons}><PremiumButton type="button" className="w-full sm:w-auto" onClick={()=>{setCredentials(null);onOpenChange(false);}}>Done</PremiumButton></div></div>
      </div>:<form noValidate onSubmit={handleSubmit} className="flex min-h-0 flex-col">
        <div ref={bodyRef} className={registrationDialogBody}>
          <fieldset disabled={pending} className="min-w-0 space-y-5">
            {step===0&&<>
              <RegistrationSection>
                <ImageUpload kind="avatar" value={form.avatarUrl} onChange={v=>set("avatarUrl",v)} label="Profile photo (optional)"/>
                <RegistrationField label="Full name" htmlFor="trainee-name" required><input id="trainee-name" value={form.fullName} maxLength={120} onChange={e=>set("fullName",e.target.value)} className={registrationControl} required autoComplete="name"/></RegistrationField>
                <div className={registrationGrid}>
                  <RegistrationField label="Phone" htmlFor="trainee-phone"><input id="trainee-phone" type="tel" value={form.phone} maxLength={40} onChange={e=>set("phone",e.target.value)} className={registrationControl} placeholder="+233 …"/></RegistrationField>
                  <RegistrationField label="Gender" htmlFor="trainee-gender"><Select value={form.gender} onValueChange={v=>set("gender",v)}>
                    <SelectTrigger id="trainee-gender" className={registrationControl+" data-[size=default]:h-12"}><SelectValue placeholder="Select gender"/></SelectTrigger>
                    <SelectContent>{GENDER_OPTIONS.map(g=><SelectItem key={g} value={g}>{g}</SelectItem>)}</SelectContent>
                  </Select></RegistrationField>
                </div>
              </RegistrationSection>
              <RegistrationFields details={form.registration} onChange={v=>set("registration",v)} section="personal"/>
            </>}
            {step===1&&<>
              <RegistrationFields details={form.registration} onChange={v=>set("registration",v)} section="emergency"/>
              <RegistrationFields details={form.registration} onChange={v=>set("registration",v)} section="background"/>
            </>}
            {step===2&&<>
              <RegistrationSection title="Apprenticeship programme">
                <RegistrationField label="Training programme" htmlFor="trainee-programme">
                  <Select value={form.programId||NO_PROGRAM} disabled={!programsQ.isSuccess} onValueChange={v=>{
                    const id=v===NO_PROGRAM?"":v;const program=programsQ.data?.find(p=>p.id===id);
                    setForm(f=>({...f,programId:id,trainingDurationWeeks:f.trainingDurationWeeks||(program?.durationWeeks?String(program.durationWeeks):"")}));
                  }}>
                    <SelectTrigger id="trainee-programme" className={registrationControl+" data-[size=default]:h-12"}><SelectValue placeholder="Choose programme"/></SelectTrigger>
                    <SelectContent><SelectItem value={NO_PROGRAM}>Not enrolled</SelectItem>{(programsQ.data??[]).map(p=><SelectItem key={p.id} value={p.id}>{p.name} · {p.level}</SelectItem>)}</SelectContent>
                  </Select>
                </RegistrationField>
                {!programsQ.isSuccess&&<p className="text-xs text-stone-600">{programsQ.isLoading?"Loading programmes…":"Programmes unavailable. Assign one later."}</p>}
                <RegistrationField label="Mentor" htmlFor="trainee-mentor">
                  <Select value={form.mentorId||UNASSIGNED_MENTOR} onValueChange={v=>set("mentorId",v===UNASSIGNED_MENTOR?"":v)}>
                    <SelectTrigger id="trainee-mentor" className={registrationControl+" data-[size=default]:h-12"}><SelectValue placeholder="Assign mentor"/></SelectTrigger>
                    <SelectContent><SelectItem value={UNASSIGNED_MENTOR}>Unassigned</SelectItem>{mentors.map(m=><SelectItem key={m.id} value={m.id}>{m.fullName} · {roleLabel(m.role)}</SelectItem>)}</SelectContent>
                  </Select>
                </RegistrationField>
                <div className={registrationGrid}>
                  <RegistrationField label="Training start date" htmlFor="trainee-start"><input id="trainee-start" type="date" value={form.trainingStartedAt} onChange={e=>set("trainingStartedAt",e.target.value)} className={registrationControl}/></RegistrationField>
                  <RegistrationField label="Duration (weeks)" htmlFor="trainee-duration"><input id="trainee-duration" type="number" inputMode="numeric" min="1" max="520" step="1" value={form.trainingDurationWeeks} onChange={e=>set("trainingDurationWeeks",e.target.value)} className={registrationControl}/></RegistrationField>
                </div>
              </RegistrationSection>
              {isOwnerViewer&&<RegistrationSection title="Additional studio access">
                <div className="divide-y divide-[#EDE5E7] rounded-lg border border-[#EDE5E7] px-3">
                  <label className="flex min-h-12 items-center justify-between gap-3 text-sm"><span>Orders</span><Switch checked={form.canAccessOrders} onCheckedChange={v=>set("canAccessOrders",v)} aria-label="Orders access"/></label>
                  <label className="flex min-h-12 items-center justify-between gap-3 text-sm"><span>Production board</span><Switch checked={form.canAccessBoard} onCheckedChange={v=>set("canAccessBoard",v)} aria-label="Production board access"/></label>
                </div>
                <p className="text-xs text-stone-600">Assigned tasks only by default.</p>
              </RegistrationSection>}
            </>}
            {step===3&&<RegistrationSection title="Trainee portal login">
              <RegistrationField label="Email address" htmlFor="trainee-email" required><input id="trainee-email" type="email" inputMode="email" value={form.email} maxLength={254} onChange={e=>set("email",e.target.value)} className={registrationControl} autoComplete="off" required/></RegistrationField>
              <RegistrationField label="Temporary password" htmlFor="trainee-password" hint="Leave blank to generate a secure temporary password."><input id="trainee-password" type="password" autoComplete="new-password" maxLength={1024} aria-describedby="trainee-password-hint" value={form.password} onChange={e=>set("password",e.target.value)} className={registrationControl}/></RegistrationField>
            </RegistrationSection>}
          </fieldset>
        </div>
        <div className={registrationDialogFooter}>
          <RegistrationError message={error}/>
          <div className={registrationButtons}>
            <PremiumButton type="button" variant="outline" onClick={()=>step>0?goStep(step-1):handleOpenChange(false)} disabled={pending}>{step>0?"Back":"Cancel"}</PremiumButton>
            <PremiumButton type="submit" loading={pending} className="flex-1 sm:flex-none">{pending?"Registering…":step<TRAINEE_STEPS.length-1?"Continue":"Register trainee"}</PremiumButton>
          </div>
        </div>
      </form>}
    </DialogContent>
  </Dialog>;
}

/* ======================= Add Freelancer Dialog ====================== */

interface FreelancerForm {
  name: string;
  specialty: string;
  skills: string;
  phone: string;
  email: string;
  rateNotes: string;
  status: string;
  password: string;
}

const EMPTY_FREELANCER: FreelancerForm = {
  name: "",
  specialty: "Beader",
  skills: "",
  phone: "",
  email: "",
  rateNotes: "",
  status: "Available",
  password: "",
};

const JOB_STATUSES = ["Commissioned", "In Progress", "Delivered", "Paid"] as const;

function FreelanceJobsSection({ freelancers }: { freelancers: Freelancer[] }) {
  const qc = useQueryClient();
  const [assignOpen, setAssignOpen] = useState(false);

  const jobsQ = useQuery<FreelanceJob[]>({
    queryKey: ["freelance-jobs"],
    queryFn: () => apiGet<FreelanceJob[]>("/api/freelance-jobs"),
  });
  const jobs = jobsQ.data ?? [];

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiPatch<FreelanceJob>(`/api/freelance-jobs/${id}`, { status }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["freelance-jobs"] });
    },
    onError: () => toast.error("Could not update job status."),
  });

  return (
    <SectionCard
      title={`Freelance Jobs · ${jobs.length}`}
      bodyClassName="p-0"
      action={
        <PremiumButton
          size="sm"
          onClick={() => setAssignOpen(true)}
          disabled={freelancers.length === 0}
        >
          <Plus className="w-4 h-4" /> Assign Job
        </PremiumButton>
      }
    >
      {jobsQ.isLoading ? (
        <SkeletonList rows={3} />
      ) : jobs.length === 0 ? (
        <EmptyState
          icon={Briefcase}
          title="No freelance jobs yet"
          description={
            freelancers.length === 0
              ? "Add a freelancer first, then assign them work."
              : "Assign a piece of work to one of your freelancers."
          }
          action={
            <PremiumButton
              size="sm"
              onClick={() => setAssignOpen(true)}
              disabled={freelancers.length === 0}
            >
              <Plus className="w-4 h-4" /> Assign Job
            </PremiumButton>
          }
        />
      ) : (
        <div className="divide-y divide-[#EEDFE3]/70">
          {jobs.map((j) => (
            <div
              key={j.id}
              className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 px-5 py-3.5 hover:bg-[#FCF8F9] transition-colors"
            >
              <div className="flex-1 min-w-0">
                <div className="font-medium text-[#2F151B] text-sm truncate">
                  {j.taskDescription}
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-stone-500 mt-0.5">
                  {j.freelancer && <span>{j.freelancer.fullName}</span>}
                  {j.dueDate && <span>Due {formatDate(j.dueDate)}</span>}
                  {j.cost != null && (
                    <span className="tabular-nums">GHS {j.cost}</span>
                  )}
                </div>
              </div>
              <Select
                value={j.status}
                onValueChange={(v) =>
                  statusMutation.mutate({ id: j.id, status: v })
                }
              >
                <SelectTrigger
                  size="sm"
                  className="w-[140px] bg-white border-[#EEDFE3] rounded-md h-9 shrink-0"
                  disabled={statusMutation.isPending}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {JOB_STATUSES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ))}
        </div>
      )}

      <AssignJobDialog
        open={assignOpen}
        onOpenChange={setAssignOpen}
        freelancers={freelancers}
        onDone={() => qc.invalidateQueries({ queryKey: ["freelance-jobs"] })}
      />
    </SectionCard>
  );
}

function AssignJobDialog({
  open,
  onOpenChange,
  freelancers,
  onDone,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  freelancers: Freelancer[];
  onDone: () => void;
}) {
  const [freelancerId, setFreelancerId] = useState("");
  const [taskDescription, setTaskDescription] = useState("");
  const [cost, setCost] = useState("");
  const [dueDate, setDueDate] = useState("");

  const reset = () => {
    setFreelancerId("");
    setTaskDescription("");
    setCost("");
    setDueDate("");
  };

  const createMutation = useMutation({
    mutationFn: () =>
      apiPost<FreelanceJob>("/api/freelance-jobs", {
        freelancerId,
        taskDescription: taskDescription.trim(),
        cost: cost ? Number(cost) : undefined,
        dueDate: dueDate || undefined,
      }),
    onSuccess: () => {
      toast.success("Job assigned.");
      onDone();
      reset();
      onOpenChange(false);
    },
    onError: (err: Error) =>
      toast.error("Could not assign job.", { description: apiErrorMessage(err) }),
  });

  const valid = freelancerId && taskDescription.trim().length > 0;

  function handleOpenChange(v: boolean) {
    if (!v && !createMutation.isPending) reset();
    onOpenChange(v);
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Assign a job</DialogTitle>
          <DialogDescription>
            This is exactly what the freelancer will see when they log in —
            nothing about your shop, customers, or staff.
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (valid) createMutation.mutate();
          }}
          className="space-y-4"
        >
          <Field label="Freelancer" required>
            <Select value={freelancerId} onValueChange={setFreelancerId}>
              <SelectTrigger className="h-10 bg-white border-[#EEDFE3] rounded-md w-full">
                <SelectValue placeholder="Choose a freelancer" />
              </SelectTrigger>
              <SelectContent>
                {freelancers.map((f) => (
                  <SelectItem key={f.id} value={f.id}>
                    {f.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>

          <Field label="Task / garment" required>
            <Textarea
              value={taskDescription}
              onChange={(e) => setTaskDescription(e.target.value)}
              placeholder="e.g. Bead the bodice for order SW-1042 — floral pattern"
              className="bg-white border-[#EEDFE3] rounded-md min-h-[70px] resize-y"
              required
            />
          </Field>

          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Cost (GHS)">
              <Input
                type="number"
                min="0"
                step="1"
                value={cost}
                onChange={(e) => setCost(e.target.value)}
                placeholder="e.g. 150"
                className="h-10 bg-white border-[#EEDFE3] rounded-md tabular-nums"
              />
            </Field>
            <Field label="Due date">
              <Input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="h-10 bg-white border-[#EEDFE3] rounded-md"
              />
            </Field>
          </div>

          <DialogFooter>
            <PremiumButton
              type="button"
              variant="outline"
              size="md"
              onClick={() => handleOpenChange(false)}
              disabled={createMutation.isPending}
            >
              Cancel
            </PremiumButton>
            <PremiumButton
              type="submit"
              variant="primary"
              size="md"
              loading={createMutation.isPending}
              disabled={!valid}
            >
              Assign job
            </PremiumButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function AddFreelancerDialog({
  open,
  onOpenChange,
  onDone,
  onAccountCreated,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onDone: () => void;
  onAccountCreated: (credentials: { email: string; password: string }) => void;
}) {
  const [form, setForm] = useState<FreelancerForm>(EMPTY_FREELANCER);

  const createMutation = useMutation({
    mutationFn: (body: FreelancerForm) =>
      apiPost<Freelancer & { accountCreated: boolean; temporaryPassword?: string }>("/api/freelancers", {
        fullName: body.name,
        specialty: body.specialty,
        skills: body.skills || null,
        phone: body.phone || null,
        email: body.email,
        rateNotes: body.rateNotes || null,
        status: body.status,
        password: body.password || undefined,
      }),
    onSuccess: (f, body) => {
      toast.success(`${f.name} added to your freelancer roster.`, {
        description: f.accountCreated
          ? "A new login was created."
          : "Their existing freelancer login was linked.",
      });
      if (f.accountCreated && f.temporaryPassword) {
        onAccountCreated({ email: f.email || body.email, password: f.temporaryPassword });
      }
      onDone();
      setForm(EMPTY_FREELANCER);
      onOpenChange(false);
    },
    onError: (err: Error) => {
      toast.error("Could not add freelancer.", {
        description: apiErrorMessage(err),
      });
    },
  });

  const set = <K extends keyof FreelancerForm>(k: K, v: FreelancerForm[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  const valid = form.name.trim().length > 0 && form.email.trim().length > 0;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return;
    if (!createMutation.isPending) createMutation.mutate(form);
  }

  function handleOpenChange(v: boolean) {
    if (!v && !createMutation.isPending) setForm(EMPTY_FREELANCER);
    onOpenChange(v);
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Add freelancer</DialogTitle>
          <DialogDescription>
            Commission a beader, embroiderer, cutter, tailor or other
            specialist for bespoke work. They get their own separate login —
            they&apos;ll only ever see the jobs you assign them, never your
            customers, staff, or orders. If this email already has a
            freelancer account (from another shop), you&apos;ll just be
            linking to it, not creating a duplicate.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Name" required>
              <Input
                value={form.name}
                onChange={(e) => set("name", e.target.value)}
                placeholder="e.g. Adwoa Beads"
                className="h-10 bg-white border-[#EEDFE3] rounded-md"
                required
                autoFocus
              />
            </Field>
            <Field label="Specialty">
              <Select
                value={form.specialty}
                onValueChange={(v) => set("specialty", v)}
              >
                <SelectTrigger className="h-10 bg-white border-[#EEDFE3] rounded-md w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SPECIALTIES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>

          <Field label="Skills">
            <Input
              value={form.skills}
              onChange={(e) => set("skills", e.target.value)}
              placeholder="Comma-separated, e.g. pearl threading, bead embroidery"
              className="h-10 bg-white border-[#EEDFE3] rounded-md"
            />
          </Field>

          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Phone">
              <Input
                value={form.phone}
                onChange={(e) => set("phone", e.target.value)}
                placeholder="+233 …"
                className="h-10 bg-white border-[#EEDFE3] rounded-md"
              />
            </Field>
            <Field label="Email" required>
              <Input
                type="email"
                value={form.email}
                onChange={(e) => set("email", e.target.value)}
                placeholder="name@example.com — used for their login"
                className="h-10 bg-white border-[#EEDFE3] rounded-md"
                required
              />
            </Field>
          </div>

          <Field label="Initial password (optional)">
            <Input
              type="password"
              value={form.password}
              onChange={(e) => set("password", e.target.value)}
              placeholder="Leave blank to generate a secure password"
              className="h-10 bg-white border-[#EEDFE3] rounded-md"
              minLength={8}
              autoComplete="new-password"
            />
            <p className="text-xs text-stone-400 mt-1">
              Leave blank to generate a secure temporary password. You can
              share it with them after creation. Existing accounts keep their
              current password.
            </p>
          </Field>

          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Status">
              <Select
                value={form.status}
                onValueChange={(v) => set("status", v)}
              >
                <SelectTrigger className="h-10 bg-white border-[#EEDFE3] rounded-md w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {FREELANCER_STATUSES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>

          <Field label="Rate & notes">
            <Textarea
              value={form.rateNotes}
              onChange={(e) => set("rateNotes", e.target.value)}
              placeholder="What you pay them, lead time, preferred fabrics, payment terms…"
              className="bg-white border-[#EEDFE3] rounded-md min-h-[80px] resize-y"
            />
          </Field>

          <DialogFooter>
            <PremiumButton
              type="button"
              variant="outline"
              size="md"
              onClick={() => handleOpenChange(false)}
              disabled={createMutation.isPending}
            >
              Cancel
            </PremiumButton>
            <PremiumButton
              type="submit"
              variant="primary"
              size="md"
              loading={createMutation.isPending}
              disabled={!valid}
            >
              <Plus className="w-4 h-4" /> Add freelancer
            </PremiumButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ====================== Edit Trainee Profile Dialog ====================== */

interface EditTraineeForm {
  fullName: string;
  phone: string;
  gender: string;
  mentorId: string;
  programId: string;
  trainingDurationWeeks: string;
  trainingStartedAt: string;
  canAccessOrders: boolean;
  canAccessBoard: boolean;
  canManageFreelancers: boolean;
}

function EditTraineeDialog({
  open,
  onOpenChange,
  trainee,
  mentors,
  isOwnerViewer,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  trainee: User | null;
  mentors: User[];
  isOwnerViewer: boolean;
}) {
  const qc = useQueryClient();
  const programsQ = useQuery<TrainingProgram[]>({
    queryKey: ["training-programs"],
    queryFn: () => apiGet<TrainingProgram[]>("/api/training-programs"),
    enabled: open,
    retry: (count, error) => !(error instanceof ApiHttpError && [401, 403].includes(error.status)) && count < 2,
  });
  // Initialise from the trainee prop on mount. The parent passes a `key`
  // based on `editTrainee?.id` so the dialog remounts (and this runs again)
  // whenever a different trainee is opened.
  const [form, setForm] = useState<EditTraineeForm>(() => ({
    fullName: trainee?.fullName ?? "",
    phone: trainee?.phone ?? "",
    gender: trainee?.gender ?? "",
    mentorId: trainee?.mentorId ?? UNASSIGNED_MENTOR,
    programId: trainee?.programId ?? NO_PROGRAM,
    trainingDurationWeeks:
      trainee?.trainingDurationWeeks != null
        ? String(trainee.trainingDurationWeeks)
        : "12",
    trainingStartedAt: toDateInput(trainee?.trainingStartedAt),
    canAccessOrders: (trainee as any)?.canAccessOrders ?? false,
    canAccessBoard: (trainee as any)?.canAccessBoard ?? false,
    canManageFreelancers: (trainee as any)?.canManageFreelancers ?? false,
  }));

  const saveMutation = useMutation({
    mutationFn: (body: {
      fullName: string;
      phone: string | null;
      gender: string | null;
      mentorId: string | null;
      programId?: string | null;
      trainingDurationWeeks: number | null;
      trainingStartedAt: string | null;
      canAccessOrders: boolean;
      canAccessBoard: boolean;
      canManageFreelancers?: boolean;
    }) => apiPatch<User>(`/api/users/${trainee?.id}`, body),
    onSuccess: (u) => {
      qc.invalidateQueries({ queryKey: ["users"] });
      toast.success(`${u.fullName}'s profile updated.`, {
        description: "Mentor + training schedule saved.",
      });
      onOpenChange(false);
    },
    onError: (err: Error) => {
      toast.error("Could not update profile.", { description: apiErrorMessage(err) });
    },
  });

  const set = <K extends keyof EditTraineeForm>(k: K, v: EditTraineeForm[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!trainee) return;
    const durationRaw = form.trainingDurationWeeks.trim();
    const durationNum = durationRaw ? Number(durationRaw) : NaN;
    if (!form.fullName.trim()) {
      toast.error("Name can't be empty.");
      return;
    }
    saveMutation.mutate({
      fullName: form.fullName.trim(),
      phone: form.phone.trim() || null,
      gender: form.gender || null,
      mentorId:
        form.mentorId && form.mentorId !== UNASSIGNED_MENTOR
          ? form.mentorId
          : null,
      ...(programsQ.isSuccess ? {programId: form.programId && form.programId !== NO_PROGRAM ? form.programId : null} : {}),
      trainingDurationWeeks:
        !isNaN(durationNum) && durationNum > 0 ? durationNum : null,
      trainingStartedAt: form.trainingStartedAt || null,
      canAccessOrders: form.canAccessOrders,
      canAccessBoard: form.canAccessBoard,
      ...(isOwnerViewer && {
        canManageFreelancers: form.canManageFreelancers,
      }),
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit trainee profile</DialogTitle>
          <DialogDescription>
            Update details, assign a mentor and set the apprenticeship schedule
            {trainee ? ` for ${trainee.fullName}` : ""}.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 max-h-[70dvh] overflow-y-auto pr-1">
          <Field label="Full name">
            <Input
              value={form.fullName}
              onChange={(e) => set("fullName", e.target.value)}
              className="h-10 bg-white border-[#EEDFE3] rounded-md"
            />
          </Field>
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Phone">
              <Input
                value={form.phone}
                onChange={(e) => set("phone", e.target.value)}
                placeholder="+233 …"
                className="h-10 bg-white border-[#EEDFE3] rounded-md"
              />
            </Field>
            <Field label="Gender">
              <Select value={form.gender || undefined} onValueChange={(v) => set("gender", v)}>
                <SelectTrigger className="h-10 bg-white border-[#EEDFE3] rounded-md w-full">
                  <SelectValue placeholder="Select gender" />
                </SelectTrigger>
                <SelectContent>
                  {GENDER_OPTIONS.map((g) => (
                    <SelectItem key={g} value={g}>
                      {g}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>

          <Field label="Mentor">
            <Select
              value={form.mentorId || UNASSIGNED_MENTOR}
              onValueChange={(v) => set("mentorId", v)}
            >
              <SelectTrigger className="h-10 bg-white border-[#EEDFE3] rounded-md w-full">
                <SelectValue placeholder="Unassigned" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={UNASSIGNED_MENTOR}>Unassigned</SelectItem>
                {mentors.length === 0 ? (
                  <SelectItem value="__no_mentors" disabled>
                    No trainers or madam available
                  </SelectItem>
                ) : (
                  mentors.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.fullName} · {roleLabel(m.role)}
                    </SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>
          </Field>
          <p className="text-xs text-stone-400 -mt-2">
            Mentors must be a trainer or the Madam.
          </p>

          <Field label="Training program (curriculum)">
            <Select
              value={form.programId || NO_PROGRAM}
              disabled={!programsQ.isSuccess}
              onValueChange={(v) => set("programId", v)}
            >
              <SelectTrigger className="h-10 bg-white border-[#EEDFE3] rounded-md w-full">
                <SelectValue placeholder="Not enrolled" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_PROGRAM}>Not enrolled</SelectItem>
                {(programsQ.data ?? []).length === 0 ? (
                  <SelectItem value="__no_programs" disabled>
                    No training programs yet — create one under Curriculum
                  </SelectItem>
                ) : (
                  (programsQ.data ?? []).map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name} · {p.level}
                    </SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>
          </Field>
          <p className="text-xs text-stone-400 -mt-2">
            {programsQ.isError ? apiErrorMessage(programsQ.error, "Training programmes could not load. Your existing enrolment will be preserved.") : programsQ.isLoading ? "Loading training programmes…" : "Select an available curriculum for this apprentice."}
          </p>

          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Training duration (weeks)">
              <Input
                type="number"
                min="1"
                step="1"
                value={form.trainingDurationWeeks}
                onChange={(e) => set("trainingDurationWeeks", e.target.value)}
                placeholder="12"
                className="h-10 bg-white border-[#EEDFE3] rounded-md tabular-nums"
              />
            </Field>
            <Field label="Training started date">
              <Input
                type="date"
                value={form.trainingStartedAt}
                onChange={(e) => set("trainingStartedAt", e.target.value)}
                className="h-10 bg-white border-[#EEDFE3] rounded-md tabular-nums"
              />
            </Field>
          </div>

          <div className="rounded-md bg-[#FAF0F2] border border-[#EEDFE3] px-3 py-2.5 flex items-start gap-2">
            <CalendarDays className="w-3.5 h-3.5 text-[#800020] shrink-0 mt-0.5" />
            <p className="text-xs text-stone-500 leading-relaxed">
              The training duration + start date drive the progress bar on the
              trainee&rsquo;s card and the &ldquo;Week X of Y&rdquo; schedule
              in the Progress view.
            </p>
          </div>

          {/* Trainee access permissions */}
          <div className="rounded-md border border-[#EEDFE3] divide-y divide-[#EEDFE3]">
            <div className="px-3 py-2 bg-[#FCF8F9] flex items-center gap-2">
              <ShieldCheck className="w-3.5 h-3.5 text-[#800020]" />
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-stone-500">
                Studio access permissions
              </p>
            </div>
            <label className="flex items-center justify-between gap-3 px-3 py-2.5 cursor-pointer">
              <div className="min-w-0">
                <p className="text-sm font-medium text-[#2F151B] flex items-center gap-1.5">
                  <ShoppingBag className="w-3.5 h-3.5 text-stone-400" />
                  Orders access
                </p>
                <p className="text-xs text-stone-400 mt-0.5">
                  Let this trainee view the Orders list and order details.
                </p>
              </div>
              <Switch
                checked={form.canAccessOrders}
                onCheckedChange={(v) => set("canAccessOrders", v)}
              />
            </label>
            <label className="flex items-center justify-between gap-3 px-3 py-2.5 cursor-pointer">
              <div className="min-w-0">
                <p className="text-sm font-medium text-[#2F151B] flex items-center gap-1.5">
                  <LayoutGrid className="w-3.5 h-3.5 text-stone-400" />
                  Production Board access
                </p>
                <p className="text-xs text-stone-400 mt-0.5">
                  Let this trainee view the Production Board kanban.
                </p>
              </div>
              <Switch
                checked={form.canAccessBoard}
                onCheckedChange={(v) => set("canAccessBoard", v)}
              />
            </label>
            {isOwnerViewer && (
              <label className="flex items-center justify-between gap-3 px-3 py-2.5 cursor-pointer">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#2F151B] flex items-center gap-1.5">
                    <Briefcase className="w-3.5 h-3.5 text-stone-400" />
                    Freelancer management
                  </p>
                  <p className="text-xs text-stone-400 mt-0.5">
                    Let this trainee commission freelancers and assign jobs.
                  </p>
                </div>
                <Switch
                  checked={form.canManageFreelancers}
                  onCheckedChange={(v) => set("canManageFreelancers", v)}
                />
              </label>
            )}
          </div>
          <p className="text-xs text-stone-400 -mt-2 flex items-center gap-1.5">
            <Lock className="w-3 h-3" />
            Trainees only see Orders and the Board when you grant access here.
          </p>

          <DialogFooter>
            <PremiumButton
              type="button"
              variant="outline"
              size="md"
              onClick={() => onOpenChange(false)}
              disabled={saveMutation.isPending}
            >
              Cancel
            </PremiumButton>
            <PremiumButton
              type="submit"
              variant="primary"
              size="md"
              loading={saveMutation.isPending}
            >
              <Pencil className="w-4 h-4" /> Save profile
            </PremiumButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------ Field ------------------------------ */

function Field({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs font-medium uppercase tracking-[0.14em] text-stone-500 flex items-center gap-1">
        {label}
        {required && <span className="text-[#800020]">*</span>}
      </Label>
      {children}
    </div>
  );
}

/* ====================== Edit Member Dialog (staff, trainers, owner) ====================== */

function EditMemberDialog({
  open,
  onOpenChange,
  member,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  member: User | null;
}) {
  const qc = useQueryClient();
  const hydrate = useAuth((s) => s.hydrate);
  const [fullName, setFullName] = useState(member?.fullName ?? "");
  const [phone, setPhone] = useState(member?.phone ?? "");
  const [gender, setGender] = useState(member?.gender ?? "");
  const [avatarUrl, setAvatarUrl] = useState(member?.avatarUrl ?? "");

  const saveMutation = useMutation({
    mutationFn: (body: {
      fullName: string;
      phone: string | null;
      gender: string | null;
      avatarUrl: string | null;
    }) => apiPatch<User>(`/api/users/${member?.id}`, body),
    onSuccess: (u) => {
      qc.invalidateQueries({ queryKey: ["users"] });
      // Refresh the signed-in user's name/photo if the owner edited their own row.
      hydrate();
      toast.success(`${u.fullName}'s details updated.`);
      onOpenChange(false);
    },
    onError: (err: Error) => {
      toast.error("Could not update details.", { description: apiErrorMessage(err) });
    },
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!member) return;
    if (!fullName.trim()) {
      toast.error("Name can't be empty.");
      return;
    }
    saveMutation.mutate({
      fullName: fullName.trim(),
      phone: phone.trim() || null,
      gender: gender || null,
      avatarUrl: avatarUrl.trim() || null,
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit member details</DialogTitle>
          <DialogDescription>
            Update contact details for {member?.fullName ?? "this member"}
            {member ? ` (${roleLabel(member.role)})` : ""}.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <Field label="Full name">
            <Input
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="h-10 bg-white border-[#EEDFE3] rounded-md"
            />
          </Field>
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Phone">
              <Input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+233 …"
                className="h-10 bg-white border-[#EEDFE3] rounded-md"
              />
            </Field>
            <Field label="Gender">
              <Select value={gender || undefined} onValueChange={setGender}>
                <SelectTrigger className="h-10 bg-white border-[#EEDFE3] rounded-md w-full">
                  <SelectValue placeholder="Select gender" />
                </SelectTrigger>
                <SelectContent>
                  {GENDER_OPTIONS.map((g) => (
                    <SelectItem key={g} value={g}>
                      {g}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
          <Field label="Profile picture (optional)">
            <ImageUpload
              kind="avatar"
              value={avatarUrl}
              onChange={setAvatarUrl}
              label="Upload picture"
              hint="Photo from your phone or computer · JPG, PNG or WebP"
            />
          </Field>
          <p className="text-xs text-stone-400 -mt-1">
            Email{member?.email ? ` (${member.email})` : ""} is the sign-in
            identity and can&rsquo;t be changed here.
          </p>

          <DialogFooter>
            <PremiumButton
              type="button"
              variant="outline"
              size="md"
              onClick={() => onOpenChange(false)}
              disabled={saveMutation.isPending}
            >
              Cancel
            </PremiumButton>
            <PremiumButton
              type="submit"
              variant="primary"
              size="md"
              loading={saveMutation.isPending}
            >
              Save changes
            </PremiumButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ====================== Edit Freelancer Dialog ====================== */

function EditFreelancerDialog({
  open,
  onOpenChange,
  freelancer,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  freelancer: Freelancer | null;
}) {
  const qc = useQueryClient();
  const [rateNotes, setRateNotes] = useState(freelancer?.rateNotes ?? "");
  const [status, setStatus] = useState(freelancer?.status ?? "Available");

  const saveMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      apiPatch<Freelancer>(`/api/freelancers/${freelancer?.linkId}`, body),
    onSuccess: (f) => {
      qc.invalidateQueries({ queryKey: ["freelancers"] });
      toast.success(`${f.name}'s details updated.`);
      onOpenChange(false);
    },
    onError: (err: Error) => {
      toast.error("Could not update freelancer.", { description: apiErrorMessage(err) });
    },
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!freelancer) return;
    // Only this studio's working terms are editable. The freelancer's own profile is theirs.
    saveMutation.mutate({ rateNotes: rateNotes.trim() || null, status });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Working terms</DialogTitle>
          <DialogDescription>
            Set your rate notes and availability for {freelancer?.name ?? "this freelancer"}. Their profile can only be changed by the freelancer.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="rounded-lg border border-[#EEDFE3] bg-[#FCF8F9] p-3 text-sm">
            <p className="flex flex-wrap items-center gap-2 font-medium text-[#2F151B]">
              {freelancer?.name}
              {freelancer?.verified && <VerifiedBadge />}
            </p>
            <p className="mt-0.5 text-xs text-stone-500">
              {[freelancer?.specialty, freelancer?.skills].filter(Boolean).join(" · ") || "No specialty or skills listed"}
            </p>
            {(freelancer?.email || freelancer?.phone) && (
              <p className="mt-0.5 text-xs text-stone-500">{[freelancer?.email, freelancer?.phone].filter(Boolean).join(" · ")}</p>
            )}
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Status">
              <Select value={status} onValueChange={setStatus}>
                <SelectTrigger className="h-10 bg-white border-[#EEDFE3] rounded-md w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {FREELANCER_STATUSES.map((st) => (
                    <SelectItem key={st} value={st}>
                      {st}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Rate & notes">
              <Input
                value={rateNotes}
                onChange={(e) => setRateNotes(e.target.value)}
                placeholder="e.g. GHS 150 per piece"
                className="h-10 bg-white border-[#EEDFE3] rounded-md"
              />
            </Field>
          </div>
          <p className="text-xs text-stone-400 -mt-1">
            Freelancers who also work with other studios control their own
            contact details; you can always change their status and your rate
            notes.
          </p>

          <DialogFooter>
            <PremiumButton
              type="button"
              variant="outline"
              size="md"
              onClick={() => onOpenChange(false)}
              disabled={saveMutation.isPending}
            >
              Cancel
            </PremiumButton>
            <PremiumButton type="submit" variant="primary" size="md" loading={saveMutation.isPending}>
              Save changes
            </PremiumButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ====================== Remove Member Dialog ====================== */

function RemoveMemberDialog({
  member,
  onClose,
}: {
  member: User | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const removeMutation = useMutation({
    mutationFn: (id: string) => apiDelete<{ ok: boolean; openOrders: number }>(`/api/users/${id}`),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["users"] });
      qc.invalidateQueries({ queryKey: ["tasks"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      toast.success(`${member?.fullName ?? "Member"} was removed from the studio.`, {
        description:
          res?.openOrders > 0
            ? `${res.openOrders} unfinished order${res.openOrders === 1 ? " is" : "s are"} still assigned to them — reassign ${res.openOrders === 1 ? "it" : "them"} from the order page.`
            : undefined,
      });
      onClose();
    },
    onError: (err: Error) => {
      toast.error("Could not remove this member.", { description: apiErrorMessage(err) });
    },
  });

  return (
    <ConfirmDeleteDialog
      open={!!member}
      onOpenChange={(v) => !v && onClose()}
      title="Remove from studio?"
      description={
        <>
          <strong>{member?.fullName}</strong> will no longer be able to sign in or appear in your
          team. Their past orders, grades and certificates are kept, their unfinished tasks become
          unassigned{member?.role === "trainer" ? ", and trainees they mentored lose their mentor" : ""}.
        </>
      }
      confirmLabel="Remove member"
      loading={removeMutation.isPending}
      onConfirm={() => member && removeMutation.mutate(member.id)}
    />
  );
}
