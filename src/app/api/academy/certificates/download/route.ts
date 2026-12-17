import { studioAcademyAccess } from "@/lib/academy/studio-access";
import {getTenant} from "@/lib/db/session";
import {getPool} from "@/lib/db/pool";
import {PDFDocument,PDFString,StandardFonts,rgb} from "pdf-lib";
export async function GET(req:Request){
 const c=await getTenant();
 if(!c||c.role!=="trainee")return Response.json({error:"Forbidden"},{status:403});
 if(!(await studioAcademyAccess(c)))return Response.json({error:"Academy access required"},{status:403});
 
 const id=new URL(req.url).searchParams.get("id");
 if(!id||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))return Response.json({error:"Invalid certificate"},{status:400});
 const {rows}=await getPool().query("select cert.* from private.academy_certificates cert join public.training_programs p on p.id=cert.program_id where cert.id=$1 and cert.trainee_id=$2 and (p.shop_id is null or p.shop_id=$3) and cert.revoked_at is null",[id,c.userId,c.shopId]);
 const cert=rows[0];if(!cert)return Response.json({error:"Certificate unavailable"},{status:404});
 const pdf=await PDFDocument.create(),page=pdf.addPage([842,595]),regular=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.TimesRomanBold);
 const burgundy=rgb(.5,0,.125),gold=rgb(.72,.58,.28),ink=rgb(.16,.13,.14);
 page.drawText("SEWSINESS",{x:180,y:285,size:76,font:bold,color:gold,opacity:.065});
 page.drawRectangle({x:20,y:20,width:802,height:555,borderColor:burgundy,borderWidth:3});
 page.drawRectangle({x:30,y:30,width:782,height:535,borderColor:gold,borderWidth:1});
 const center=(value:string,y:number,size:number,font=regular,color=ink)=>{
  const supported=new Set(font.getCharacterSet());
  const clean=Array.from(value).map(ch=>supported.has(ch.codePointAt(0)!)?ch:"?").join("");
  const actual=Math.min(size,740/Math.max(1,font.widthOfTextAtSize(clean,1)));
  page.drawText(clean,{x:(842-font.widthOfTextAtSize(clean,actual))/2,y,size:actual,font,color});
 };
 const assets=Array.isArray(cert.branding_snapshot)?cert.branding_snapshot.filter((a:any)=>a?.authorized===true&&typeof a.image==="string"&&a.image.startsWith("data:image/png;base64,")):[];
 const details=cert.award_details_snapshot??{};
 const logos=assets.filter((a:any)=>["academy","regulator","accreditor","affiliate"].includes(a.kind)).slice(0,6);
 const image=async(asset:any,x:number,y:number,w:number,h:number)=>{if(!asset)return;const logo=await pdf.embedPng(Buffer.from(asset.image.split(",")[1],"base64"));const scale=Math.min(w/logo.width,h/logo.height);page.drawImage(logo,{x:x+(w-logo.width*scale)/2,y:y+(h-logo.height*scale)/2,width:logo.width*scale,height:logo.height*scale});};
 page.drawRectangle({x:35,y:35,width:772,height:525,borderColor:gold,borderWidth:.5});
 for(let i=0;i<logos.length;i++){const slot=720/logos.length;await image(logos[i],61+slot*i,505,slot-10,45);}
 center("SEWSINESS ACADEMY",480,22,bold,burgundy);
 center(details.title||"Certificate of Completion",438,30,bold,burgundy);
 center("This is to certify that",398,14);
 center(cert.recipient_name,350,36,bold,burgundy);
 page.drawLine({start:{x:140,y:335},end:{x:702,y:335},color:gold,thickness:1});
 center("has successfully completed the prescribed requirements for",307,14);
 center(cert.programme_title,270,26,bold);
 if(details.duration)center("Training duration: "+details.duration,240,12);
 if(details.accreditationReference)center("Accreditation reference: "+details.accreditationReference,220,10);
 await image(assets.find((a:any)=>a.kind==="director_signature"),100,148,210,45);
 await image(assets.find((a:any)=>a.kind==="authorized_signature"),532,148,210,45);
 await image(assets.find((a:any)=>a.kind==="seal"),384,135,74,74);
 for(const [x,name,title] of [[100,details.directorName,details.directorTitle||"Academy Director"],[532,details.signatoryName,details.signatoryTitle||"Authorized Signatory"]] as [number,string,string][]){
  page.drawLine({start:{x,y:145},end:{x:x+210,y:145},color:gold,thickness:.7});
  for(const [v,y] of [[name,130],[title,115]] as [string,number][]){if(!v)continue;const clean=Array.from(v).map(ch=>regular.getCharacterSet().includes(ch.codePointAt(0)!)?ch:"?").join("");const size=Math.min(10,205/Math.max(1,regular.widthOfTextAtSize(clean,1)));page.drawText(clean,{x:x+(210-regular.widthOfTextAtSize(clean,size))/2,y,size,font:regular,color:ink});}
 }
 center("Date of award: "+new Date(cert.issued_at).toISOString().slice(0,10),91,11);
 center("Certificate ID: "+cert.id,68,9);
 center("Verification code: "+cert.verification_code,53,9);
 const verifyUrl="https://sewsiness.com/verify-certificate?code="+encodeURIComponent(cert.verification_code);
 center("Verify at sewsiness.com/verify-certificate",40,8);
 const link=pdf.context.obj({Type:"Annot",Subtype:"Link",Rect:[210,36,632,49],Border:[0,0,0],A:{S:"URI",URI:PDFString.of(verifyUrl)}});
 page.node.addAnnot(pdf.context.register(link));
 const bytes=await pdf.save();
 return new Response(new Uint8Array(bytes),{headers:{"Content-Type":"application/pdf","Content-Disposition":'attachment; filename="sewsiness-certificate-'+id+'.pdf"',"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
}
