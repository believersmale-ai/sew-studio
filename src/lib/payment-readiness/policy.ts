export type Provider = "paystack" | "stripe";
export type Scenario = "subscription" | "freelancer";
export type PublicReadiness = {provider:Provider; status:"Not configured"|"Test setup available"|"Account review pending"; split:"Not configured"|"Review required"|"Synthetic test available"};
const validSecret=(key:string|undefined,prefix:string)=>!!key&&new RegExp("^"+prefix+"[A-Za-z0-9_-]{8,250}$").test(key);
const account=(s:string|undefined,prefix:string)=>!!s&&new RegExp("^"+prefix+"[A-Za-z0-9_-]{4,100}$").test(s);
export function isolated(env:NodeJS.ProcessEnv=process.env){
 // A production operator cannot accidentally turn this candidate into a billing gateway.
 // A distinct sandbox database is mandatory; both flags are deployment-only.
 try {
  const db=new URL(env.DATABASE_URL??"");
  return env.SEW_PAYMENT_SANDBOX_ENABLED==="1" && env.SEW_PAYMENT_SANDBOX_ISOLATED==="1" &&
    ![env.RAILWAY_ENVIRONMENT_NAME,env.RAILWAY_ENVIRONMENT].some(v=>v?.toLowerCase()==="production") &&
    db.pathname==="/payment_sandbox" && db.protocol==="postgresql:";
 } catch {return false;}
}
export function readiness(env:NodeJS.ProcessEnv=process.env):PublicReadiness[]{
 const pay=validSecret(env.SEW_PAYMENT_PAYSTACK_TEST_KEY,"sk_test_"), stripe=validSecret(env.SEW_PAYMENT_STRIPE_TEST_KEY,"sk_test_");
 const payReady=isolated(env)&&pay&&env.SEW_PAYMENT_PAYSTACK_TEST_MERCHANT_VERIFIED==="1"&&account(env.SEW_PAYMENT_PAYSTACK_TEST_MERCHANT,"psb_");
 const stripeReady=isolated(env)&&stripe&&env.SEW_PAYMENT_STRIPE_TEST_MERCHANT_VERIFIED==="1"&&account(env.SEW_PAYMENT_STRIPE_TEST_ACCOUNT,"acct_")&&validSecret(env.SEW_PAYMENT_STRIPE_TEST_WEBHOOK_SECRET,"whsec_");
 return [
 {provider:"paystack",status:!pay?"Not configured":payReady?"Test setup available":"Account review pending",split:!env.SEW_PAYMENT_PAYSTACK_TEST_SUBACCOUNT?"Not configured":payReady&&env.SEW_PAYMENT_PAYSTACK_TEST_SPLIT_VERIFIED==="1"&&account(env.SEW_PAYMENT_PAYSTACK_TEST_SUBACCOUNT,"ACCT_")?"Synthetic test available":"Review required"},
 {provider:"stripe",status:!stripe?"Not configured":stripeReady?"Test setup available":"Account review pending",split:!env.SEW_PAYMENT_STRIPE_TEST_DESTINATION?"Not configured":stripeReady&&env.SEW_PAYMENT_STRIPE_TEST_CONNECT_VERIFIED==="1"&&account(env.SEW_PAYMENT_STRIPE_TEST_DESTINATION,"acct_")?"Synthetic test available":"Review required"}
 ];
}
export type ProviderConfig={provider:Provider;secret:string;webhookSecret:string;merchant:string;destination:string|null;origin:string;channel:"card"|"mobile_money";currency:"GHS"};
export function getConfig(provider:Provider,scenario:Scenario,channel:"card"|"mobile_money",env:NodeJS.ProcessEnv=process.env):ProviderConfig|null{
 if(!isolated(env))return null;
 const state=readiness(env).find(x=>x.provider===provider);
 if(state?.status!=="Test setup available" || scenario==="freelancer"&&state.split!=="Synthetic test available")return null;
 // Merchant/operator must verify the specific Ghana payment channel in the test account.
 if(channel==="mobile_money"&&(provider!=="paystack"||env.SEW_PAYMENT_PAYSTACK_TEST_MOMO_VERIFIED!=="1"||scenario==="freelancer"&&env.SEW_PAYMENT_PAYSTACK_TEST_MOMO_SPLIT_VERIFIED!=="1"))return null;
 let origin:string;
 try{const u=new URL(env.SEW_PAYMENT_SANDBOX_ORIGIN??"");if(u.protocol!=="https:"||u.username||u.password||u.pathname!=="/"||u.search||u.hash||["www.sewsiness.com","sewsiness.com","sew-studio-production-n.up.railway.app"].includes(u.hostname))return null;origin=u.origin;}catch{return null;}
 const pay=provider==="paystack";
 // fictitious institution tag for Paystack: set after operator verifies key and dedicated test merchant.
 // Stripe direct merchant and Connect account identities are checked using account APIs.
 const merchant=pay?env.SEW_PAYMENT_PAYSTACK_TEST_MERCHANT!:env.SEW_PAYMENT_STRIPE_TEST_ACCOUNT!;
 return {provider,secret:pay?env.SEW_PAYMENT_PAYSTACK_TEST_KEY!:env.SEW_PAYMENT_STRIPE_TEST_KEY!,webhookSecret:pay?env.SEW_PAYMENT_PAYSTACK_TEST_KEY!:env.SEW_PAYMENT_STRIPE_TEST_WEBHOOK_SECRET!,merchant,destination:scenario==="freelancer"?(pay?env.SEW_PAYMENT_PAYSTACK_TEST_SUBACCOUNT!:env.SEW_PAYMENT_STRIPE_TEST_DESTINATION!):null,origin,channel,currency:"GHS"};
}
export type Intent={reference:string;fixtureTenant:string;fixtureItem:string;amount:number;currency:"GHS";scenario:Scenario;commission:number;provider:Provider;merchant:string;destination:string|null;channel:ProviderConfig["channel"]};
export function scenarioAmounts(s:Scenario){
 // Demonstration only. These are fixed, synthetic values, never the approved commercial price.
 return s==="subscription"?{amount:4900,commission:0}:{amount:10000,commission:600};
}
export function fixtureMetadata(i:Intent){return {sandbox:"1",reference:i.reference,fixture_tenant:i.fixtureTenant,fixture_item:i.fixtureItem,merchant:i.merchant,purpose:i.scenario,channel:i.channel};}
export function metadataMatches(metadata:unknown,i:Intent){
 if(!metadata||typeof metadata!=="object"||Array.isArray(metadata))return false;
 return Object.entries(fixtureMetadata(i)).every(([k,v])=>(metadata as Record<string,unknown>)[k]===v);
}
