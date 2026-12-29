import assert from "node:assert/strict";
import {randomUUID,randomBytes} from "node:crypto";
import {hash as argonHash,verify as argonVerify} from "@node-rs/argon2";
import {getPool} from "../src/lib/db/pool";
import {hash} from "../src/lib/business/server";
import {authenticatorCode} from "../src/lib/studio-security-primitives";
import {POST as auth} from "../src/app/api/business/auth/route";
import {GET as overview} from "../src/app/api/business/overview/route";
async function main(){
 assert.equal(process.env.BUSINESS_TEST_DISPOSABLE_DB,"1");const url=new URL(process.env.DATABASE_URL??"");assert.equal(url.hostname,"127.0.0.1");assert.equal(url.pathname,"/business_test");
 const pg=getPool(),email="separate-fixture@example.invalid",recipient="verified-recipient@example.invalid",password="Synthetic-business-password-123!",otherPassword="Synthetic-technical-password-123!",technical=randomUUID(),otherHash=await argonHash(otherPassword);
 // Same username as unrelated technical account: must not link or mutate it.
 await pg.query("insert into auth.users(id,email) values($1,$2)",[technical,email]);await pg.query("insert into private.credentials(user_id,password_hash) values($1,$2)",[technical,otherHash]);await pg.query("insert into public.system_admins(id,email,full_name) values($1,$2,'Separate technical fixture')",[technical,email]);
 const principal=(await pg.query("insert into private.business_accounts(email,display_name) values($1,'Independent fixture leader') returning user_id",[email])).rows[0].user_id;assert.notEqual(principal,technical);
 const inv=randomBytes(32).toString("base64url");await pg.query("insert into private.business_invites(account_id,token_hash,expires_at,verified_recipient,recipient_verified_at) values($1,$2,now()+interval '30 minutes',$3,now())",[principal,hash(inv),recipient]);
 process.env.SEW_BUSINESS_PORTAL_ENABLED="1";process.env.BUSINESS_MFA_ENCRYPTION_KEY=Buffer.alloc(32,31).toString("hex");process.env.BUSINESS_MFA_RECOVERY_HMAC_KEY=Buffer.alloc(32,32).toString("hex");
 const req=(path:string,body?:object,cookie?:string)=>new Request("https://www.sewsiness.com/api/business/"+path,{method:body?"POST":"GET",headers:{...(body?{"Content-Type":"application/json",Origin:"https://www.sewsiness.com"}:{}),...(cookie?{Cookie:cookie}:{})},body:body?JSON.stringify(body):undefined});
 const start={action:"activate-independent-start",email,password,invitation:inv};
 delete process.env.SEW_BUSINESS_INDEPENDENT_PRINCIPAL_ENABLED;assert.equal((await auth(req("auth",start))).status,401);process.env.SEW_BUSINESS_INDEPENDENT_PRINCIPAL_ENABLED="1";
 assert.equal((await auth(req("auth",{...start,invitation:randomBytes(32).toString("base64url")}))).status,401);
 const begin=await auth(req("auth",start));assert.equal(begin.status,200,await begin.clone().text());const {setupToken,authenticatorSecret}=await begin.json();assert.ok(!begin.headers.get("set-cookie"));assert.equal((await pg.query("select status from private.business_accounts where user_id=$1",[principal])).rows[0].status,"pending");
 const code=authenticatorCode(authenticatorSecret,Math.floor(Date.now()/30000));const body={action:"activate-independent-complete",email,invitation:inv,setupToken,code};
 assert.equal((await auth(req("auth",{...body,setupToken:randomBytes(32).toString("base64url")}))).status,401);
 const results=await Promise.all([auth(req("auth",body)),auth(req("auth",body))]);assert.deepEqual(results.map(r=>r.status).sort(),[200,401]);const successful=results.find(r=>r.status===200)!;const recovery=(await successful.json()).recoveryCodes as string[];assert.equal(recovery.length,8);const cookie=successful.headers.get("set-cookie")!.split(";")[0];assert.equal((await overview(req("overview",undefined,cookie))).status,200);
 const a=(await pg.query("select * from private.business_accounts where user_id=$1",[principal])).rows[0];assert.equal(a.linked_user_id,null);assert.ok(await argonVerify(a.independent_password_hash,password));assert.notEqual(a.independent_factor_secret,authenticatorSecret);
 assert.equal((await pg.query("select password_hash from private.credentials where user_id=$1",[technical])).rows[0].password_hash,otherHash);assert.equal((await pg.query("select count(*)::int n from auth.users where id=$1",[principal])).rows[0].n,0);assert.equal((await pg.query("select count(*)::int n from private.sessions where user_id in ($1,$2)",[principal,technical])).rows[0].n,0);
 assert.equal((await auth(req("auth",{action:"login",email,password:otherPassword,code:recovery[0]}))).status,401);
 assert.equal((await auth(req("auth",{action:"login",email,password,code}))).status,401); // replay enrolled time counter
 const login=await auth(req("auth",{action:"login",email,password,code:recovery[0]}));assert.equal(login.status,200,await login.clone().text());
 assert.equal((await auth(req("auth",{action:"login",email,password,code:recovery[0]}))).status,401);
 delete process.env.SEW_BUSINESS_INDEPENDENT_PRINCIPAL_ENABLED;assert.equal((await overview(req("overview",undefined,cookie))).status,401);
 console.log("Independent CEO principal: gated, alternate-recipient invitation, private password setup, TOTP enrollment, atomic replay defense, same-username technical isolation, recovery-code single-use, session gate passed.");
}
main().finally(()=>getPool().end()).catch(e=>{console.error(e);process.exitCode=1;});
