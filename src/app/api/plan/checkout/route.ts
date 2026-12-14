import {randomUUID} from "node:crypto";
import {getTenant} from "@/lib/db/session";
import {getPool} from "@/lib/db/pool";
export async function POST(req:Request){
 const t=await getTenant();if(!t||t.role!=="madam")return Response.json({error:"Forbidden"},{status:403});
 const key=process.env.SEW_PLATFORM_PAYSTACK_SECRET_KEY;
 if(!key)return Response.json({error:"Online billing is not configured."},{status:503});
 const b=await req.json().catch(()=>null);
 if(!b||!["pro","enterprise","academy"].includes(b.plan)||!["monthly","annual"].includes(b.cycle))return Response.json({error:"Invalid billing option"},{status:400});
 const db=getPool();
 const {rows}=await db.query("select plan from public.shops where id=$1",[t.shopId]);
 const current=rows[0]?.plan;
 if(!current||(b.plan==="academy"&&current!=="pro")||(b.plan==="pro"&&current==="enterprise"))return Response.json({error:"Billing option unavailable for this studio."},{status:409});
 const price=await db.query(b.plan==="academy"?"select amount_minor from private.academy_addon_prices where cycle=$1 and enabled":"select amount_minor from private.subscription_prices where cycle=$1 and plan=$2 and enabled",b.plan==="academy"?[b.cycle]:[b.cycle,b.plan]);
 if(!price.rows.length)return Response.json({error:"Price not available."},{status:409});
 const amount=Number(price.rows[0].amount_minor);if(!Number.isSafeInteger(amount)||amount<=0)return Response.json({error:"Invalid configured price."},{status:500});
 const reference="SEW-SUB-"+randomUUID();
 await db.query("insert into private.platform_checkout_intents(reference,shop_id,user_id,plan,cycle,amount_minor) values($1,$2,$3,$4,$5,$6)",[reference,t.shopId,t.userId,b.plan,b.cycle,amount]);
 try{
 const response=await fetch("https://api.paystack.co/transaction/initialize",{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify({email:t.email,amount,currency:"GHS",reference}),signal:AbortSignal.timeout(15000)});
 const data=await response.json();const url=new URL(data?.data?.authorization_url??"");
 if(!response.ok||data.status!==true||data.data.reference!==reference||url.origin!=="https://checkout.paystack.com")throw new Error("Checkout rejected");
 return Response.json({reference,authorizationUrl:url.href});
 }catch{return Response.json({error:"Could not initialize online payment."},{status:502});}
}
