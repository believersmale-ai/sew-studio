import { NextResponse } from "next/server";
import { confirmationHeaders, confirmationPage, validEmailToken, sameOriginConfirmation } from "@/lib/email-confirmation";
import { publicRedirect } from "@/lib/public-links";
import { confirmStudioActivation } from "@/lib/studio-registration-activation";

function destination(req:Request,ok:boolean,status:303|307) {
  const response=NextResponse.redirect(publicRedirect(req,ok?"/app?activation=confirmed":"/studio/registration-sent?activation=invalid"),status);
  for(const [k,v] of Object.entries(confirmationHeaders)) response.headers.set(k,v);
  return response;
}
export async function GET(req:Request) {
  const token=new URL(req.url).searchParams.get("token") ?? "";
  if(!validEmailToken(token)) return destination(req,false,307);
  return confirmationPage({
    title:"Confirm your studio email",
    description:"Finish registering your Sewsiness studio, then sign in with your chosen email and password. Continue only if you created the account.",
    action:"/studio/confirm",fields:{token},button:"Confirm email",cancelPath:"/studio/registration-sent",cancelLabel:"Request another link",
  });
}
export async function POST(req:Request) {
  if(!sameOriginConfirmation(req)) return new Response("Open the studio confirmation link from your email and try again.",{status:403,headers:confirmationHeaders});
  const form=await req.formData().catch(()=>null);
  const token=form?.get("token");
  if(typeof token!=="string" || !validEmailToken(token)) return destination(req,false,303);
  return destination(req,await confirmStudioActivation(token),303);
}
