import { studioAcademyAccess } from "@/lib/academy/studio-access";
import { getTenant } from "@/lib/db/session";
import { serializeTrainingProgram } from "@/lib/db/serializers";

const PROGRAM_SELECT =
  "*, units:competency_units(*), created_by:profiles!training_programs_created_by_id_fkey(id, full_name), trainees:profiles!profiles_program_id_fkey(count)";

// GET /api/training-programs — list this shop's curriculum.
// Everyone in the shop can view (a trainee needs to see the curriculum
// they're enrolled in), but only trainer/madam can create or edit one.
export async function GET() {
  try {
    const ctx = await getTenant();
    if (!ctx) return Response.json({ error: "Unauthorized" }, { status: 401 });
    if (!(await studioAcademyAccess(ctx))) return Response.json({ error: "Academy access is required. Browse published programme outlines instead." }, { status: 403 });

    const { data: programs, error } = await ctx.db
      .from("training_programs")
      .select(PROGRAM_SELECT)
      .or(`shop_id.eq.${ctx.shopId},shop_id.is.null`)
      .order("created_at", { ascending: false });
    if (error) throw error;

    return Response.json(programs.map(serializeTrainingProgram).filter(p=>!p.withdrawnAt||p._count.trainees>0));
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    return Response.json({ error: msg }, { status: 500 });
  }
}

// POST /api/training-programs — create a program (trainer/madam only),
// optionally with an initial list of competency units.
export async function POST() { return Response.json({error:"Only the Academy administration may develop or change official training programmes."},{status:403}); }

