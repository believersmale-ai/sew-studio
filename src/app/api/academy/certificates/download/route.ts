import {getTenant} from "@/lib/db/session";
import {getPool} from "@/lib/db/pool";
import {PDFDocument,StandardFonts,rgb} from "pdf-lib";
export async function GET(req:Request){
 const c=await getTenant();
 if(!c||c.role!=="trainee")return Response.json({error:"Forbidden"},{status:403});
 const id=new URL(req.url).searchParams.get("id");
 if(!id||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))return Response.json({error:"Invalid certificate"},{status:400});
 const {rows}=await getPool().query("select cert.* from private.academy_certificates cert join public.training_programs p on p.id=cert.program_id where cert.id=$1 and cert.trainee_id=$2 and p.shop_id=$3 and cert.revoked_at is null",[id,c.userId,c.shopId]);
 const cert=rows[0];if(!cert)return Response.json({error:"Certificate unavailable"},{status:404});
 const pdf=await PDFDocument.create(),page=pdf.addPage([842,595]),regular=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.TimesRomanBold);
 const burgundy=rgb(.5,0,.125),gold=rgb(.72,.58,.28),ink=rgb(.16,.13,.14);
 page.drawRectangle({x:20,y:20,width:802,height:555,borderColor:burgundy,borderWidth:3});
 page.drawRectangle({x:30,y:30,width:782,height:535,borderColor:gold,borderWidth:1});
 const center=(value:string,y:number,size:number,font=regular,color=ink)=>{
  const supported=new Set(font.getCharacterSet());
  const clean=Array.from(value).map(ch=>supported.has(ch.codePointAt(0)!)?ch:"?").join("");
  const actual=Math.min(size,740/Math.max(1,font.widthOfTextAtSize(clean,1)));
  page.drawText(clean,{x:(842-font.widthOfTextAtSize(clean,actual))/2,y,size:actual,font,color});
 };
 const logos=Array.isArray(cert.branding_snapshot)?cert.branding_snapshot.slice(0,6):[];
 for(let i=0;i<logos.length;i++){
  const asset=logos[i];if(asset?.authorized!==true||typeof asset.image!=="string"||!asset.image.startsWith("data:image/png;base64,"))continue;
  const logo=await pdf.embedPng(Buffer.from(asset.image.split(",")[1],"base64"));
  const slot=720/logos.length,scale=Math.min((slot-12)/logo.width,48/logo.height);
  page.drawImage(logo,{x:61+slot*i+(slot-logo.width*scale)/2,y:552-logo.height*scale,width:logo.width*scale,height:logo.height*scale});
 }
 center("SEWSINESS ACADEMY",logos.length?483:510,24,bold,burgundy);
 center("CERTIFICATE OF COMPLETION",447,32,bold,burgundy);
 center("This certificate is presented to",388,16);
 center(cert.recipient_name,330,36,bold,burgundy);
 page.drawLine({start:{x:130,y:310},end:{x:712,y:310},color:gold,thickness:1});
 center("For successfully completing the programme",275,16);
 center(cert.programme_title,230,27,bold);
 center("Issued: "+new Date(cert.issued_at).toISOString().slice(0,10),175,14);
 center("Authorized by Sewsiness Academy",130,14,bold,burgundy);
 center("Certificate ID: "+cert.id,83,10);
 center("Verification code: "+cert.verification_code,65,10);
 const bytes=await pdf.save();
 return new Response(new Uint8Array(bytes),{headers:{"Content-Type":"application/pdf","Content-Disposition":'attachment; filename="sewsiness-certificate-'+id+'.pdf"',"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
}
