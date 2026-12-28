import { NextResponse } from "next/server";
import { authConfig } from "@/lib/alternative-auth/config";
import { googleFinish } from "@/lib/alternative-auth/google";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(request: Request) {
  const config=authConfig();
  if(!config.google)return new NextResponse(null,{status:404,headers:{"Cache-Control":"no-store"}});
  const url=new URL(request.url);
  let result="failed";
  try{result=await googleFinish(url.searchParams.get("state"),url.searchParams.get("code"));}catch{/* no provider response, token or account data in logs */}
  const destination=new URL(result==="registration-verified"?"/studio/register":"/app",config.origin);
  destination.searchParams.set("signin",result);
  const response=NextResponse.redirect(destination,303);
  response.headers.set("Cache-Control","private, no-store");
  response.headers.set("Referrer-Policy","no-referrer");
  return response;
}
