import {getPool} from "@/lib/db/pool";
import {clean,isEmail,tooManyRequests} from "@/lib/public-trainings";
export async function POST(req:Request){
 if(req.headers.get("sec-fetch-site")==="cross-site"||!req.headers.get("content-type")?.startsWith("application/json"))return Response.json({error:"Invalid request"},{status:400});
 const ip=req.headers.get("x-forwarded-for")?.split(",")[0]?.trim()||"unknown";
 if(tooManyRequests("interest:"+ip))return Response.json({error:"Please try again later."},{status:429});
 const raw=await req.text();if(raw.length>4096)return Response.json({error:"Request too large"},{status:413});
 let b;try{b=JSON.parse(raw)}catch{return Response.json({error:"Invalid request"},{status:400})}
 if(!b||typeof b!=="object")return Response.json({error:"Invalid request"},{status:400});
 if(clean(b.website,100))return Response.json({ok:true});
 const category=clean(b.category,30),name=clean(b.fullName,120),email=clean(b.email,254).toLowerCase(),phone=clean(b.phone,30),location=clean(b.location,120);
 if(!["free","staff","dressmaker"].includes(category)||name.length<2||!isEmail(email)||b.consent!==true||(phone&&!/^[+\d][\d\s()-]{5,}$/.test(phone)))return Response.json({error:"Please check your details and consent."},{status:400});
 try{await getPool().query("insert into private.training_interest(category,full_name,email,phone,location) values($1,$2,$3,$4,$5) on conflict(category,email) do nothing",[category,name,email,phone,location]);return Response.json({ok:true});}catch{return Response.json({error:"Registration is temporarily unavailable. Please try again."},{status:503});}
}