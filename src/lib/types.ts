// Shared domain types — mirror the database tables (serialised for the client).

import type { MeasurementKey } from "@/lib/measurements";

export type OrderStatus =
  | "Enquiry"
  | "Quoted"
  | "Consultation"
  | "Confirmed"
  | "Deposit Paid"
  | "In Production"
  | "Fitting"
  | "Alterations"
  | "Ready"
  | "Collected/Delivered"
  | "Completed";

export interface User {
  id: string;
  referenceId?: string | null;
  email: string;
  fullName: string;
  role: string;
  gender?: string | null;
  phone?: string | null;
  avatarUrl?: string | null;
  mentorId?: string | null;
  mentor?: { id: string; fullName: string } | null;
  trainingDurationWeeks?: number | null;
  trainingStartedAt?: string | null;
  programId?: string | null;
  program?: { id: string; name: string; level: string } | null;
  canAccessOrders?: boolean;
  canAccessBoard?: boolean;
  canManageFreelancers?: boolean;
}

export interface CompetencyUnit {
  id: string;
  programId: string;
  code?: string | null;
  title: string;
  learningOutcomes: string;
  assessmentCriteria: string;
  nominalHours?: number | null;
  order: number;
}

export interface TrainingProgram {
  id: string;
  scope?: "academy" | "studio";
  withdrawnAt?: string | null;
  originTemplateId?: string | null;
  templateRevision?: number;
  name: string;
  level: string;
  durationWeeks: number;
  description?: string | null;
  createdBy?: { id: string; fullName: string } | null;
  units: CompetencyUnit[];
  _count?: { trainees: number };
}

export interface Customer {
  id: string;
  name: string;
  phone?: string | null;
  email?: string | null;
  whatsapp?: string | null;
  gender?: string | null;
  occupation?: string | null;
  city?: string | null;
  country?: string | null;
  entrySource?: string | null;
  referredBy?: string | null;
  customerType?: string | null;
  preferredStyles?: string | null;
  favouriteColours?: string | null;
  coloursToAvoid?: string | null;
  favouriteFabrics?: string | null;
  preferredFit?: string | null;
  designPreferences?: string | null;
  styleNotes?: string | null;
  skinTone?: string | null;
  height?: number | null;
  weight?: number | null;
  loyaltyPoints: number;
  notes?: string | null;
  status: string;
  createdAt: string;
}

export interface Order {
  id: string;
  customerId: string;
  customer?: Customer;
  garmentDesign: string;
  designImage?: string | null;
  orderDate: string;
  deliveryDate?: string | null;
  status: OrderStatus;
  /** Detailed workshop stage (see production-stages.ts); null before work starts. */
  productionStage?: string | null;
  /** Per-stage checklist: stage name -> done / skipped, with when and who. */
  productionStartedAt?: string | null;
  productionLog?: Record<string, { state: "done" | "skipped"; at?: string; by?: string }>;
  assignedStaffId?: string | null;
  assignedStaff?: User | null;
  sellingPrice: number;
  fabricCost: number;
  customerSuppliedFabric?: boolean | null;
  labourCost: number;
  /** Other direct job costs (thread, zips, transport …). */
  otherCost?: number;
  /** Mark-up % on True Cost used when the order was priced; null = priced by hand. */
  markupPercent?: number | null;
  overheadAmountSnapshot?: number | null;
  overheadRateSnapshot?: number | null;
  overheadAllocationMethod?: 'material' | 'revenue' | null;
  /** Price True Costing suggested when the order was booked. */
  suggestedPrice?: number | null;
  notes?: string | null;
  priority: string;
  createdAt: string;
  updatedAt?: string;
  payments?: Payment[];
  fittings?: Fitting[];
  tasks?: Task[];
}

export interface Payment {
  id: string;
  receiptNumber?: string | null;
  receiptCurrency?: string | null;
  orderId: string;
  amount: number;
  method?: string | null;
  date: string;
  note?: string | null;
}

export interface Fitting {
  id: string;
  orderId: string;
  date: string;
  status: string;
  notes?: string | null;
}

export interface Task {
  id: string;
  title: string;
  orderId?: string | null;
  order?: Order | null;
  staffId?: string | null;
  staff?: User | null;
  manualStaffId?: string | null;
  manualStaffName?: string | null;
  status: string;
  priority: string;
  dueDate?: string | null;
  notes?: string | null;
  // Grading (school-portal style)
  maxScore?: number | null;
  score?: number | null;
  gradedById?: string | null;
  gradedBy?: { id: string; fullName: string } | null;
  gradedAt?: string | null;
  feedback?: string | null;
  competencyUnitId?: string | null;
  competencyUnit?: { id: string; title: string; programId: string } | null;
  createdAt: string;
}

// Every measurement key (core + extended) is an optional number in cm/kg, so
// new fields added to MEASUREMENT_FIELDS appear on this type automatically.
export interface MeasurementSet extends Partial<Record<MeasurementKey, number | null>> {
  id: string;
  customerId: string;
  staffId?: string | null;
  unit: string;
  dateTaken: string;
  bust?: number | null;
  waist?: number | null;
  hip?: number | null;
  shoulder?: number | null;
  length?: number | null;
  sleeve?: number | null;
  inseam?: number | null;
  neck?: number | null;
  height?: number | null;
  weight?: number | null;
  acrossBack?: number | null;
  bustPoint?: number | null;
  shoulderToBust?: number | null;
  underbust?: number | null;
  backLength?: number | null;
  frontLength?: number | null;
  upperArm?: number | null;
  wrist?: number | null;
  waistToHip?: number | null;
  crotchDepth?: number | null;
  thigh?: number | null;
  knee?: number | null;
  ankle?: number | null;
  outseam?: number | null;
  posture?: string | null;
  notes?: string | null;
  setName?: string | null;
  garmentType?: string | null;
  status?: string | null;
  customerApproval?: string | null;
  shoulderSlope?: string | null;
  customMeasurements?: string | null;
  staff?: { id: string; fullName: string } | null;
}

export interface StyleConcept {
  id: string;
  customerId: string;
  garmentType: string;
  occasion?: string | null;
  desiredLook?: string | null;
  season?: string | null;
  budget?: number | null;
  colourPreference?: string | null;
  conceptName: string;
  silhouette?: string | null;
  neckline?: string | null;
  sleeveStyle?: string | null;
  length?: string | null;
  fabric?: string | null;
  colour?: string | null;
  detailing?: string | null;
  embellishment?: string | null;
  whyThisMayWork?: string | null;
  fitConsiderations?: string | null;
  matchPercent?: number | null;
  designDirection?: string | null;
  imageUrl?: string | null;
  status: string;
  rejectionReason?: string | null;
  dataConfidence?: string | null;
  createdAt: string;
}

export interface CustomerFeedback {
  id: string;
  customerId: string;
  rating: number;
  type: string;
  feedback?: string | null;
  date: string;
}

export interface OverheadItem {
  id: string;
  name: string;
  amount: number;
}

export interface Settings {
  referenceId?: string | null;
  id: string;
  ownerGender: string;
  studioName: string;
  overheadAmount: number;
  selfPayout: number;
  currency: string;
  depositPercent?: number;
  rushFeePercent?: number;
  quoteValidDays?: number;
  fullBalanceBeforePickup?: boolean;
  fittingsIncluded?: number;
  alterationsWindowDays?: number;
  depositPolicyText?: string;
  alterationsPolicyText?: string;
  cancellationPolicyText?: string;
  // Overhead breakdown & studio operations
  overheadItems?: OverheadItem[];
  outstandingBalanceAlertThreshold?: number;
  typicalActiveOrdersPerStaff?: number;
  contactPhone?: string;
  contactEmail?: string;
  address?: string;
  taxId?: string;
  invoicePrefix?: string;
  // Standard overhead-recovery-rate costing (see src/lib/format.ts)
  overheadRecoveryBasis?: number;
  overheadAllocationMethod?: 'material' | 'revenue';
  overheadRevenueBasis?: number;
  /** Default mark-up % on True Cost, pre-filled when pricing an order. */
  defaultMarkupPercent?: number;
  quoteGarmentLabour?: import("@/lib/quote-pricing").GarmentLabourRate[];
  quoteComplexityLevels?: import("@/lib/quote-pricing").QuoteComplexityLevel[];
  quoteItemPresets?: { name: string; unitCost: number }[];
  quoteExtraPresets?: { name: string; price: number; cost: number }[];
}

export interface Freelancer {
  linkId: string; // this shop's link id — use for PATCH/DELETE on /api/freelancers
  id: string; // the freelancer's shared global account id
  name: string;
  specialty?: string | null;
  skills?: string | null;
  phone?: string | null;
  email?: string | null;
  avatarUrl?: string | null;
  verified?: boolean;
  rateNotes?: string | null;
  status: string; // Available | Busy | Unavailable
  createdAt: string;
}

export interface FreelanceJob {
  id: string;
  taskDescription: string;
  cost?: number | null;
  dueDate?: string | null;
  status: string; // Commissioned | In Progress | Delivered | Paid
  createdAt: string;
  freelancer?: { id: string; fullName: string };
  shop?: { name: string }; // present on the freelancer-facing API only
}

export type CommunityPostType =
  | "update"
  | "question"
  | "inspiration"
  | "announcement"
  | "showcase";

export interface CommunityComment {
  id: string;
  postId: string;
  authorName: string;
  authorId?: string | null;
  body: string;
  createdAt: string;
}

export interface CommunityPost {
  id: string;
  authorId?: string | null;
  authorName: string;
  authorRole?: string | null;
  type: CommunityPostType;
  title?: string | null;
  body: string;
  imageUrl?: string | null;
  pinned: boolean;
  createdAt: string;
  comments: CommunityComment[];
  _count?: { likes: number };
  likedByMe?: boolean;
}

export type TrainingStatus = "Learning" | "Practicing" | "Proficient";

export interface TrainingLog {
  id: string;
  traineeId: string;
  trainee?: { id: string; fullName: string; role: string };
  mentorId?: string | null;
  mentor?: { id: string; fullName: string } | null;
  skill?: string | null;
  title: string;
  note?: string | null;
  status: TrainingStatus;
  date: string;
  createdAt: string;
}

export interface Certificate {
  id: string;
  traineeId: string;
  trainee?: { id: string; fullName: string; email: string; gender?: string | null };
  issuedById: string;
  issuedBy?: { id: string; fullName: string };
  programName: string;
  durationWeeks: number;
  skillsAchieved: string;
  honors?: string | null;
  certificateNo: string;
  issuedAt: string;
  createdAt: string;
}




