import { NextResponse } from "next/server";
import { hash, verify } from "@node-rs/argon2";
import { getSystemAdminSession } from "@/lib/db/session";
import { getPool } from "@/lib/db/pool";
import {adminFactorSatisfied} from "@/lib/admin-mfa.server";

export const dynamic = "force-dynamic";

/** Lets any signed-in platform admin change their own password (new admins start with a one-time password). */
export async function POST(request: Request) {
  const session = await getSystemAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const b = (await request.json().catch(() => null)) as { current?: unknown; next?: unknown } | null;
  if (!b || typeof b.current !== "string" || typeof b.next !== "string") return NextResponse.json({ error: "Enter your current and new password." }, { status: 400 });
  if (b.next.length < 8 || b.next.length > 200) return NextResponse.json({ error: "Use a new password of at least 8 characters." }, { status: 400 });
  if (b.next === b.current) return NextResponse.json({ error: "Choose a password you have not used just now." }, { status: 400 });

  const client=await getPool().connect();
  try{
    await client.query("begin");
    const identity=await client.query("select id from auth.users where id=$1 and (banned_until is null or banned_until<=now()) for update",[session.adminId]);
    const row=(await client.query("select password_hash from private.credentials where user_id=$1 for update",[session.adminId])).rows[0];
    if(!identity.rowCount||!row||!await adminFactorSatisfied(session.adminId,client)||!await verify(row.password_hash,b.current).catch(()=>false)){
      await client.query("rollback");return NextResponse.json({error:"Your current password is not correct."},{status:400});
    }
    await client.query("update private.credentials set password_hash=$2,updated_at=now() where user_id=$1",[session.adminId,await hash(b.next)]);
    await client.query("delete from private.sessions where user_id=$1",[session.adminId]);
    await client.query("update private.admin_password_reset_tokens set used_at=now() where admin_id=$1 and used_at is null",[session.adminId]);
    await client.query("commit");
    return NextResponse.json({ok:true,signInAgain:true},{headers:{"Cache-Control":"no-store"}});
  }catch{
    await client.query("rollback").catch(()=>{});return NextResponse.json({error:"Unable to change password."},{status:503});
  }finally{client.release();}
}
