import {requestPublicOrigin} from "@/lib/public-links";
import { NextResponse } from "next/server";
import { createRequestClient } from "@/lib/db/requestClient";
import {cookies} from "next/headers";
import {completeStudioLimitedSession,factorError,limitedStudioSession,studioFactorStatus} from "@/lib/studio-mfa.server";

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const password = typeof body?.password === "string" ? body.password : "";
  if (password.length > 1024) return NextResponse.json({error:"Password is too long."},{status:400});
  if (password.length < 8) {
    return NextResponse.json({ error: "Use a password with at least 8 characters." }, { status: 400 });
  }

  try {
    const store=await cookies(),token=store.get("sew_session")?.value;
    const limited=await limitedStudioSession(token);
    if(limited?.studio_recovery_only&&token){
      if(req.headers.get("sec-fetch-site")==="cross-site"||req.headers.get("origin")!==requestPublicOrigin(req)||!req.headers.get("content-type")?.startsWith("application/json"))return NextResponse.json({error:"Forbidden."},{status:403});
      const result=await completeStudioLimitedSession(token,body?.mfaCode,"recovery",password);
      if(result.status!=="ok"){const e=factorError(result.status);return NextResponse.json({error:e.message,code:e.code},{status:e.status,headers:{"Cache-Control":"no-store"}});}
      store.delete("sew_session");return NextResponse.json({ok:true,signInRequired:true},{headers:{"Cache-Control":"no-store"}});
    }
    const db = await createRequestClient();
    const { data: authData } = await db.auth.getUser();
    if (!authData.user) {
      return NextResponse.json({ error: "This reset link has expired. Request a new one." }, { status: 401 });
    }

    if((await studioFactorStatus(authData.user.id)).enabled)return NextResponse.json({error:"Use a fresh password recovery link or change your password from security settings."},{status:403});
    const { error } = await db.auth.updateUser({ password });
    if (error) {
      return NextResponse.json({ error: "Could not update your password. Request a new reset link." }, { status: 400 });
    }
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Could not update your password. Request a new reset link." }, { status: 500 });
  }
}