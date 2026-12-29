
export async function PATCH() { return Response.json({error:"Only the Academy administration may develop or change official training programmes."},{status:403}); }

export async function DELETE() { return Response.json({error:"Only the Academy administration may develop or change official training programmes."},{status:403}); }
