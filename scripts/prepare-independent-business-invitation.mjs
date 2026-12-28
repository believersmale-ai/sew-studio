// Explicit authorised operator only. No email sent. Username is a label in a
// distinct business credential namespace, not a verified mailbox claim.
import fs from "node:fs";
import {randomBytes,createHash} from "node:crypto";
import pg from "pg";
const [username,displayName,verifiedRecipient,file]=process.argv.slice(2);
const address=v=>typeof v==="string"&&v===v.trim().toLowerCase()&&v.length<=254&&/^\S+@\S+\.\S+$/.test(v);
if(process.env.SEW_BUSINESS_PROVISIONING_APPROVED!=="1"||!process.env.DATABASE_URL||!address(username)||!address(verifiedRecipient)||!displayName||displayName.length>100||!file||fs.existsSync(file))throw Error("Explicit verified-recipient provisioning approval and unused protected token file required.");
const db=new pg.Client({connectionString:process.env.DATABASE_URL});await db.connect();
try{await db.query("begin");
 const {rows}=await db.query("insert into private.business_accounts(email,display_name,linked_user_id) values($1,$2,null) returning user_id",[username,displayName]);
 const raw=randomBytes(32).toString("base64url"),hash=createHash("sha256").update(raw).digest("hex");
 await db.query("insert into private.business_invites(account_id,token_hash,expires_at,verified_recipient,recipient_verified_at) values($1,$2,now()+interval '30 minutes',$3,now())",[rows[0].user_id,hash,verifiedRecipient]);
 fs.writeFileSync(file,raw+"\n",{mode:0o600,flag:"wx"});await db.query("commit");console.log("Pending independent business invitation prepared. Secure token file created; nothing sent.");
}catch(e){await db.query("rollback").catch(()=>{});throw e;}finally{await db.end();}
