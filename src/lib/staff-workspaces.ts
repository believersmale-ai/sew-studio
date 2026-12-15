export const WORK_STATUSES = ["To Do", "In Progress", "Done"] as const;
export type WorkStatus = typeof WORK_STATUSES[number];
export function isWorkStatus(value: unknown): value is WorkStatus {
  return typeof value === "string" && (WORK_STATUSES as readonly string[]).includes(value);
}

export type WorkspaceAccess = Record<"staff" | "trainer", { view: boolean; edit: boolean }>;

export interface StaffWorkspace {
  id: string;
  name: string;
  role: "staff" | "trainer";
  canEdit: boolean;
}
export interface StaffWorkTask {
  id: string;
  studioId: string;
  title: string;
  status: WorkStatus;
  priority: string;
  dueDate: string | null;
  notes: string | null;
  garment: string | null;
}
export interface StaffWorkspaceResponse {
  studios: StaffWorkspace[];
  tasks: StaffWorkTask[];
}
