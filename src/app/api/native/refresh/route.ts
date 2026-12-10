import { nativeHeaders, nativeOriginAllowed, nativePreflight, readNativeJson } from "@/lib/native/http";
import { rotateNativeRefresh } from "@/lib/native/session-repository";
export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  const headers = nativeHeaders(request);
  if (!nativeOriginAllowed(request)) return Response.json({error:"Forbidden"},{status:403,headers});
  if(process.env.SEW_NATIVE_AUTH_ENABLED !== "1") return Response.json({error:"Unavailable"},{status:404,headers});
  try {
    const parsed = await readNativeJson(request);
    if (!parsed.ok) return Response.json({error:"Invalid request"},{status:parsed.status,headers});
    const body = parsed.body;
    const session = await rotateNativeRefresh(body?.refreshToken);
    if(!session) return Response.json({error:"Unauthorized"},{status:401,headers});
    const {accessToken,refreshToken,accessExpiresAt,refreshExpiresAt} = session;
    return Response.json({accessToken,refreshToken,accessExpiresAt,refreshExpiresAt},{headers});
  } catch { return Response.json({error:"Unavailable"},{status:503,headers}); }
}

export const OPTIONS = nativePreflight;
