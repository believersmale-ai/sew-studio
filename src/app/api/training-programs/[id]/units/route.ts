
// POST /api/training-programs/[id]/units — add a unit of competency
// (curriculum module) to a program. Trainer/madam only.
export async function POST() { return Response.json({error:"Only the Academy administration may develop or change official training programmes."},{status:403}); }
