import { nativeHeaders, nativeOriginAllowed, nativePreflight } from "@/lib/native/http";
import { verifyNativeAccess } from "@/lib/native/authorization";
import { revokeNativeSession } from "@/lib/native/session-repository";

export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  const headers = nativeHeaders(request);
  if (!nativeOriginAllowed(request)) return Response.json({error:"Forbidden"},{status:403,headers});
  if (process.env.SEW_NATIVE_AUTH_ENABLED !== "1") return Response.json({error:"Unavailable"}, {status:404, headers});
  try {
    const identity = await verifyNativeAccess(request.headers.get("authorization"));
    if (!identity) return Response.json({error:"Unauthorized"}, {status:401, headers});
    await revokeNativeSession(identity.sessionId, identity.userId);
    return Response.json({ok:true}, {headers});
  } catch {
    return Response.json({error:"Unavailable"}, {status:503, headers});
  }
}

export const OPTIONS = nativePreflight;
