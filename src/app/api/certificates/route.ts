import { getTenant } from "@/lib/db/session";
import { serializeCertificate } from "@/lib/db/serializers";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CERT_SELECT =
  "*, trainee:profiles!certificates_trainee_id_fkey(id, full_name, email, gender), issued_by:profiles!certificates_issued_by_id_fkey(id, full_name)";

// GET /api/certificates?traineeId=ID — certificates for a trainee (or all if no filter)
export async function GET(req: Request) {
  try {
    const ctx = await getTenant();
    if (!ctx) return Response.json({ error: "Unauthorized" }, { status: 401 });

    const url = new URL(req.url);
    const requestedTraineeId = url.searchParams.get("traineeId");
    // Same rule as /api/training-logs: a trainee can't ask for anyone
    // else's certificates by passing a different traineeId.
    const traineeId = ctx.role === "trainee" ? ctx.userId : requestedTraineeId;

    let query = ctx.db.from("certificates").select(CERT_SELECT).eq("shop_id", ctx.shopId);
    if (traineeId) query = query.eq("trainee_id", traineeId);

    const { data: certs, error } = await query.order("issued_at", { ascending: false });
    if (error) throw error;

    return Response.json(certs.map(serializeCertificate));
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    return Response.json({ error: msg }, { status: 500 });
  }
}

// POST — issue a certificate to a trainee
export async function POST(req: Request) {
  try {
    const ctx = await getTenant();
    if (!ctx) return Response.json({ error: "Unauthorized" }, { status: 401 });

    const body = await req.json().catch(() => null);
    const { traineeId, issuedById, programName, durationWeeks, skillsAchieved, honors } = body || {};
    if (typeof traineeId !== "string" || !UUID.test(traineeId) || typeof issuedById !== "string" || !UUID.test(issuedById)) {
      return Response.json({ error: "A valid trainee and issuer are required." }, { status: 400 });
    }

    return await ctx.db.withTransaction(async (db) => {
      // Keep the existing one-certificate-per-trainee rule atomic. Use an
      // operation-specific lock; unrelated trainees can still issue in parallel.
      await db.run("select pg_advisory_xact_lock(hashtextextended($1::text, 0))",
        [`studio-certificate:${ctx.shopId}:${traineeId.toLowerCase()}`]);

      const trainee = await db.from("profiles").select("id").eq("id", traineeId).eq("shop_id", ctx.shopId).maybeSingle();
      const issuer = await db.from("profiles").select("id").eq("id", issuedById).eq("shop_id", ctx.shopId).maybeSingle();
      if (trainee.error || issuer.error) throw trainee.error ?? issuer.error;
      if (!trainee.data || !issuer.data) {
        return Response.json({ error: "Trainee or issuer not found in this shop." }, { status: 404 });
      }

      // Limit to one so historical duplicates still trigger the same rejection.
      const { data: existing, error: existingError } = await db
        .from("certificates").select("id").eq("trainee_id", traineeId).eq("shop_id", ctx.shopId).limit(1).maybeSingle();
      if (existingError) throw existingError;
      if (existing) {
        return Response.json({ error: "This trainee already has a certificate." }, { status: 409 });
      }

      const certNo = `MS-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`;
      const { data: cert, error } = await db
        .from("certificates").insert({
          shop_id: ctx.shopId,
          trainee_id: traineeId,
          issued_by_id: issuedById,
          program_name: programName || "Atelier Apprenticeship Programme",
          duration_weeks: Number(durationWeeks) || 12,
          skills_achieved: skillsAchieved || "",
          honors: honors || null,
          certificate_no: certNo,
        }).select(CERT_SELECT).single();
      if (error) throw error;
      return Response.json(serializeCertificate(cert));
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    return Response.json({ error: msg }, { status: 500 });
  }
}
