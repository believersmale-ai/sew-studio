import { studioAcademyAccess } from "@/lib/academy/studio-access";
import { getTenant } from "@/lib/db/session";
import { serializeTrainingProgram } from "@/lib/db/serializers";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await getTenant();
    if (!ctx) return Response.json({ error: "Unauthorized" }, { status: 401 });
    if (!(await studioAcademyAccess(ctx))) return Response.json({ error: "Academy access is required. Browse published programme outlines instead." }, { status: 403 });

    const { id } = await params;
    const { data: program } = await ctx.db
      .from("training_programs")
      .select(
        "*, units:competency_units(*), created_by:profiles!training_programs_created_by_id_fkey(id, full_name), trainees:profiles!profiles_program_id_fkey(*)"
      )
      .eq("id", id)
      .or(`shop_id.eq.${ctx.shopId},shop_id.is.null`)
      .maybeSingle();
    if (!program || (program.withdrawn_at && !program.trainees?.length)) return Response.json({ error: "Program not found" }, { status: 404 });

    return Response.json({
      ...serializeTrainingProgram(program),
      trainees: Array.isArray(program.trainees)
        ? program.trainees.map((t: Record<string, any>) => ({ id: t.id, fullName: t.full_name }))
        : [],
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    return Response.json({ error: msg }, { status: 500 });
  }
}

export async function PATCH() { return Response.json({error:"Only the Academy administration may develop or change official training programmes."},{status:403}); }

export async function DELETE() { return Response.json({error:"Only the Academy administration may develop or change official training programmes."},{status:403}); }

