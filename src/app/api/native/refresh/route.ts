import { rotateNativeRefresh } from "@/lib/native/session-repository";
export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  const headers = {"Cache-Control":"no-store"};
  if(process.env.SEW_NATIVE_AUTH_ENABLED !== "1") return Response.json({error:"Unavailable"},{status:404,headers});
  try {
    const body = await request.json().catch(()=>null);
    const session = await rotateNativeRefresh(body?.refreshToken);
    if(!session) return Response.json({error:"Unauthorized"},{status:401,headers});
    const {accessToken,refreshToken,accessExpiresAt,refreshExpiresAt} = session;
    return Response.json({accessToken,refreshToken,accessExpiresAt,refreshExpiresAt},{headers});
  } catch { return Response.json({error:"Unavailable"},{status:503,headers}); }
}
