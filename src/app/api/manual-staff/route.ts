import { getTenant } from "@/lib/db/session";
import { addManualStaff, listManualStaff, removeManualStaff, ManualStaffCapacityError } from "@/lib/manual-staff.server";
import { isInvitationOriginAllowed } from "@/lib/invitation-origin";
import { parseManualStaff, isRosterId } from "@/lib/manual-staff";

const headers = { "Cache-Control": "no-store" };

export async function GET() {
  const ctx = await getTenant();
  if (!ctx) return Response.json({ error: "Unauthorized" }, { status: 401, headers });
  if (ctx.role !== "madam") return Response.json({ error: "Owner access required" }, { status: 403, headers });
  try {
    return Response.json(await listManualStaff(ctx.shopId), { headers });
  } catch (error) {
    console.error("[manual-staff/list]", error);
    return Response.json({ error: "Unable to load manual staff." }, { status: 500, headers });
  }
}

export async function POST(req: Request) {
  if (!isInvitationOriginAllowed(req)) return Response.json({ error: "Invalid origin" }, { status: 403, headers });
  const ctx = await getTenant();
  if (!ctx) return Response.json({ error: "Unauthorized" }, { status: 401, headers });
  if (ctx.role !== "madam") return Response.json({ error: "Owner access required" }, { status: 403, headers });
  const entry = parseManualStaff(await req.json().catch(() => null));
  if (!entry) return Response.json({ error: "Enter a full name, valid existing account email and Staff or Trainer role." }, { status: 400, headers });

  // Exact normalized email only; never expose or edit the other studio's profile,
  // role, credentials, shop, or permissions. The returned ID belongs to this
  // private roster entry, not to the original account.
  try {
    const member = await addManualStaff(ctx.shopId, ctx.userId, entry);
    if (!member) return Response.json({
      error: "No eligible existing account found, or this person is already on your team. Check their registered email and current roster.",
    }, { status: 409, headers });
    return Response.json(member, { status: 201, headers });
  } catch (error) {
    if(error instanceof ManualStaffCapacityError)return Response.json({error:error.message},{status:403,headers});
    console.error("[manual-staff/create]", error);
    return Response.json({ error: "Unable to add the existing account." }, { status: 500, headers });
  }
}

export async function DELETE(req: Request) {
  if (!isInvitationOriginAllowed(req)) return Response.json({ error: "Invalid origin" }, { status: 403, headers });
  const ctx = await getTenant();
  if (!ctx) return Response.json({ error: "Unauthorized" }, { status: 401, headers });
  if (ctx.role !== "madam") return Response.json({ error: "Owner access required" }, { status: 403, headers });
  const id = new URL(req.url).searchParams.get("id");
  if (!isRosterId(id)) return Response.json({ error: "Invalid roster entry." }, { status: 400, headers });
  try {
    if (!(await removeManualStaff(ctx.shopId, id))) return Response.json({ error: "Roster entry not found." }, { status: 404, headers });
    return Response.json({ ok: true }, { headers });
  } catch (error) {
    console.error("[manual-staff/remove]", error);
    return Response.json({ error: "Unable to remove manual staff." }, { status: 500, headers });
  }
}
