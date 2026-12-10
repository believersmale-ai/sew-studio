import { nativeHeaders, nativeOriginAllowed, nativePreflight, readNativeJson } from "@/lib/native/http";
import { verifyNativeAccess } from "@/lib/native/authorization";
import { revokeNativeSession, revokeNativeRefresh } from "@/lib/native/session-repository";

export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  const headers = nativeHeaders(request);
  if (!nativeOriginAllowed(request)) return Response.json({error:"Forbidden"},{status:403,headers});
  if (process.env.SEW_NATIVE_AUTH_ENABLED !== "1") return Response.json({error:"Unavailable"}, {status:404, headers});
  try {
    const identity = await verifyNativeAccess(request.headers.get("authorization"));
    if (identity) await revokeNativeSession(identity.sessionId, identity.userId);
    else {
      const parsed = await readNativeJson(request);
      if (!parsed.ok) return Response.json({error:"Invalid request"}, {status:parsed.status,headers});
      if (!await revokeNativeRefresh(parsed.body.refreshToken))
        return Response.json({error:"Unauthorized"}, {status:401,headers});
    }
    return Response.json({ok:true}, {headers});
  } catch {
    return Response.json({error:"Unavailable"}, {status:503, headers});
  }
}

export const OPTIONS = nativePreflight;
