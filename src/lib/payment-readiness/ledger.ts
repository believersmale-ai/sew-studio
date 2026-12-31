import {randomUUID,createHash} from "node:crypto";
import {getPool} from "@/lib/db/pool";
import {getConfig,scenarioAmounts,type Provider,type Scenario,type Intent,type ProviderConfig} from "./policy";
import {startHosted,verifyHosted,validReference} from "./providers";
const configFingerprint=(c:ProviderConfig)=>createHash("sha256").update(c.provider+"\0"+c.merchant+"\0"+c.secret).digest("hex");
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
type Row={reference:string;fixture_tenant:string;fixture_item:string;amount:number;currency:"GHS";scenario:Scenario;commission:number;provider:Provider;merchant:string;key_fingerprint:string;destination:string|null;channel:ProviderConfig["channel"];state:string;provider_session:string|null;checkout_url:string|null};
const intent=(o:Row):Intent=>({reference:o.reference,fixtureTenant:o.fixture_tenant,fixtureItem:o.fixture_item,amount:o.amount,currency:o.currency,scenario:o.scenario,commission:o.commission,provider:o.provider,merchant:o.merchant,destination:o.destination,channel:o.channel});
const publicRow=(r:Row)=>({reference:r.reference,provider:r.provider,scenario:r.scenario,state:r.state,checkoutUrl:r.state==="checkout_ready"?r.checkout_url:null,amount:r.amount,currency:r.currency,commission:r.commission});
export async function createFixture(adminId:string,b:Record<string,unknown>){
 const provider=b.provider,scenario=b.scenario,channel=b.channel,requestKey=b.requestKey;
 if(!["paystack","stripe"].includes(String(provider))||!["subscription","freelancer"].includes(String(scenario))||!["card","mobile_money"].includes(String(channel))||typeof requestKey!=="string"||!uuid.test(requestKey))return {status:400,data:{error:"Invalid synthetic test request."}};
 const cfg=getConfig(provider as Provider,scenario as Scenario,channel as ProviderConfig["channel"]);
 if(!cfg)return {status:409,data:{error:"Test environment or merchant/channel approval not ready."}};
 const pool=getPool(),a=scenarioAmounts(scenario as Scenario);
 // Claim once before calling the processor. On uncertain init do not start a duplicate.
 const claim=await pool.query("insert into private.payment_sandbox_intents(reference,request_key,admin_id,fixture_tenant,fixture_item,provider,scenario,currency,channel,amount,commission,merchant,destination,key_fingerprint) values($1,$2,$3,$4,$5,$6,$7,'GHS',$8,$9,$10,$11,$12,$13) on conflict(admin_id,request_key) do nothing returning *",["psb-"+randomUUID(),requestKey,adminId,randomUUID(),randomUUID(),provider,scenario,channel,a.amount,a.commission,cfg.merchant,cfg.destination,configFingerprint(cfg)]);
 if(claim.rowCount!==1){
  const existing=(await pool.query("select * from private.payment_sandbox_intents where admin_id=$1 and request_key=$2",[adminId,requestKey])).rows[0] as Row|undefined;
  if(!existing||existing.provider!==provider||existing.scenario!==scenario||existing.channel!==channel||existing.key_fingerprint!==configFingerprint(cfg))return {status:409,data:{error:"Request already used."}};
  return {status:existing.state==="pending"?409:200,data:publicRow(existing)};
 }
 const row=claim.rows[0] as Row;
 try{
  const hosted=await startHosted(cfg,intent(row));
  const saved=(await pool.query("update private.payment_sandbox_intents set provider_session=$2,checkout_url=$3,state='checkout_ready' where reference=$1 and state='pending' returning *",[row.reference,hosted.sessionId,hosted.url])).rows[0] as Row|undefined;
  if(!saved)return {status:409,data:{reference:row.reference,error:"State changed. Review the existing test reference."}};
  return {status:201,data:publicRow(saved)};
 }catch{return {status:502,data:{reference:row.reference,error:"Test checkout uncertain; retain this reference and verify before retrying. No live payment was initiated."}};}
}
export async function listFixtures(adminId:string){
 const r=await getPool().query("select * from private.payment_sandbox_intents where admin_id=$1 order by created_at desc limit 20",[adminId]);return (r.rows as Row[]).map(publicRow);
}
export async function verifyFixture(provider:Provider,reference:string,sessionId?:string,adminId?:string){
 if(!validReference(reference))return false;
 const pool=getPool(),r=(await pool.query("select * from private.payment_sandbox_intents where provider=$1 and reference=$2 and ($3::uuid is null or admin_id=$3::uuid)",[provider,reference,adminId??null])).rows[0] as Row|undefined;
 if(!r)return false;
 if(r.state==="verified_test")return !sessionId||r.provider_session===sessionId;
 const cfg=getConfig(provider,r.scenario,r.channel);
 if(!cfg||cfg.merchant!==r.merchant||cfg.destination!==r.destination||r.key_fingerprint!==configFingerprint(cfg))return false;
 const sid=sessionId??r.provider_session??(provider==="paystack"?reference:null);
 if(!sid||r.provider_session&&r.provider_session!==sid)return false;
 const proof=await verifyHosted(cfg,intent(r),sid);
 if(!proof)return false;
 // One immutable state transition per provider transaction. Duplicate webhooks are safe.
 const updated=await pool.query("update private.payment_sandbox_intents set state='verified_test',provider_transaction=$2,fee_minor=$3,provider_session=coalesce(provider_session,$4),checkout_url=null,verified_at=now() where reference=$1 and state in ('pending','checkout_ready') and (provider_session is null or provider_session=$4) returning reference",[reference,proof.transaction,proof.fee,sid]);
 return updated.rowCount===1||!!(await pool.query("select 1 from private.payment_sandbox_intents where reference=$1 and state='verified_test' and provider_transaction=$2 and provider_session=$3",[reference,proof.transaction,sid])).rowCount;
}
