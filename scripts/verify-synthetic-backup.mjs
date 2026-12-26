// An adversarially isolated, synthetic-only drill. No database URI, no
// credentials, no host mounts, no public ports, no external storage operations.
import { spawnSync } from "node:child_process";
import { randomUUID, createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const SOURCE = "sewsiness_backup_source_fixture";
export const TARGET = "sewsiness_backup_restore_fixture";
const DOCKER = ["--host", "unix:///var/run/docker.sock"];
const MAX = 2 * 1024 * 1024;
export const stages = ["guard","container","seed","dump","catalog","seal","checksum","decrypt","restore","assertions","media","cleanup"];
export function validateSyntheticEnvironment(env, argv = []) {
  if (env.SEWSINESS_SYNTHETIC_RESTORE !== "1" || argv.length !== 0) throw Error("Guard rejected");
  // Refuse any inherited external DB, credential or Docker target rather than
  // trying to infer whether a real location is safe.
  if (Object.keys(env).some(k => /^(?:DATABASE_URL|DIRECT_URL|BACKUP_|PG(?:HOST|PORT|USER|DATABASE|PASSWORD|SERVICE|OPTIONS|SSL)|AWS_|RAILWAY_|DOCKER_(?:HOST|CONTEXT|TLS|CERT))/.test(k) && env[k])) throw Error("Guard rejected");
}
export const sha = bytes => createHash("sha256").update(bytes).digest("hex");
export function manifest() {
  return {schema:1, scope:"synthetic-only", productionBackup:"unverified", productionRestore:"unverified", academyVolumeBackup:"unverified", academyVolumeRestore:"unverified", configurationRecovery:"unverified", result:"failed", stages:Object.fromEntries(stages.map(s=>[s,"not-run"]))};
}
const seed = `
CREATE SCHEMA synthetic;
CREATE SCHEMA private;
CREATE TABLE synthetic.studio(id text PRIMARY KEY);
CREATE TABLE synthetic.customer(id text PRIMARY KEY, studio text NOT NULL REFERENCES synthetic.studio(id), label text NOT NULL);
CREATE TABLE synthetic.orders(id text PRIMARY KEY, customer text REFERENCES synthetic.customer(id), total integer NOT NULL CHECK(total>=0));
CREATE TABLE private.synthetic_preference(user_id text PRIMARY KEY, choice text NOT NULL);
INSERT INTO synthetic.studio VALUES ('studio-a'),('studio-b');
INSERT INTO synthetic.customer VALUES ('customer-a','studio-a','Example A'),('customer-b','studio-b','Example B');
INSERT INTO synthetic.orders VALUES ('order-a','customer-a',100),('order-b','customer-b',250);
INSERT INTO private.synthetic_preference VALUES ('synthetic-user','concise');
ALTER TABLE synthetic.customer ENABLE ROW LEVEL SECURITY;
CREATE POLICY scoped_customer ON synthetic.customer FOR SELECT USING(studio=current_setting('app.synthetic_studio',true));
`;
const checks = "SELECT (SELECT count(*) FROM synthetic.studio)||':'||(SELECT count(*) FROM synthetic.customer)||':'||(SELECT sum(total) FROM synthetic.orders)||':'||(SELECT count(*) FROM private.synthetic_preference)||':'||(SELECT count(*) FROM pg_policies WHERE schemaname='synthetic' AND tablename='customer')";
const readOnlyScope = "SET ROLE synthetic_viewer; SET app.synthetic_studio='studio-a'; SELECT string_agg(id,',' ORDER BY id) FROM synthetic.customer";
const keyFile = "ephemeral.key";

function safeCommand(command,args,input) {
  // No inherited production env/credentials are passed to subprocesses.
  const env = {PATH:process.env.PATH??"/usr/bin:/bin", LANG:"C", LC_ALL:"C"};
  const r=spawnSync(command,args,{input,encoding:null,env,maxBuffer:MAX,timeout:120000,stdio:["pipe","pipe","pipe"]});
  if(r.status!==0 || r.error) throw Error("Stage command failed");
  return r.stdout??Buffer.alloc(0);
}
export async function runSyntheticRestore({env=process.env,argv=[],run=safeCommand,evidence=()=>{}}={}) {
  const m=manifest();let stage="guard",dir,container,created=false;
  const mark=s=>{stage=s;m.stages[s]="running";};
  const pass=()=>{m.stages[stage]="passed";};
  const docker=(args,input)=>run("docker",[...DOCKER,...args],input);
  const sql=(db,statement)=>docker(["exec","-i",container,"psql","--no-psqlrc","--quiet","--tuples-only","--no-align","--set","ON_ERROR_STOP=1","-U","postgres","-d",db],Buffer.from(statement)).toString().trim();
  try{
    mark("guard");validateSyntheticEnvironment(env,argv);dir=fs.mkdtempSync(path.join(os.tmpdir(),"sewsiness-synthetic-restore-"));fs.chmodSync(dir,0o700);
    container="sewsiness-synthetic-restore-"+randomUUID();pass();
    mark("container");
    created=true;
    docker(["run","--detach","--rm","--network","none","--name",container,"--label","sewsiness.scope=synthetic-restore","-e","POSTGRES_HOST_AUTH_METHOD=trust","postgres:18"]);
    let ready=false;
    for(let i=0;i<30;i++){
      try{docker(["exec",container,"pg_isready","-h","127.0.0.1","-U","postgres","-d","postgres"]);ready=true;break;}catch{await new Promise(r=>setTimeout(r,1000));}
    }
    if(!ready)throw Error("Container not ready");pass();
    mark("seed");
    sql("postgres",`CREATE DATABASE ${SOURCE};`);sql("postgres",`CREATE DATABASE ${TARGET};`);sql("postgres","CREATE ROLE synthetic_viewer NOLOGIN;");sql(SOURCE,seed);
    if(sql(SOURCE,checks)!=="2:2:350:1:1")throw Error("Invalid source fixture");pass();
    const dumpPath=path.join(dir,"source.dump"),cipherPath=path.join(dir,"source.dump.age"),restoredPath=path.join(dir,"restored.dump"),key=path.join(dir,keyFile);
    mark("dump");
    const dump=docker(["exec",container,"pg_dump","-U","postgres","--format=custom","--no-owner","--no-privileges","--dbname",SOURCE]);
    if(!dump.length||dump.length>MAX)throw Error("Invalid synthetic archive");fs.writeFileSync(dumpPath,dump,{mode:0o600});pass();
    mark("catalog");
    const catalog=docker(["exec","-i",container,"pg_restore","--list"],dump).toString();
    if(!catalog.includes("TABLE DATA")||!catalog.includes("synthetic")||!catalog.includes("private"))throw Error("Incomplete catalog");pass();
    mark("seal");
    run("age-keygen",["-o",key]);const recipient=run("age-keygen",["-y",key]).toString().trim();if(!/^age1[a-z0-9]+$/.test(recipient))throw Error("Invalid fixture key");
    run("age",["-r",recipient,"-o",cipherPath,dumpPath]);const encrypted=fs.readFileSync(cipherPath);if(!encrypted.length||encrypted.equals(dump))throw Error("Invalid cipher");pass();
    mark("checksum");
    const digest=sha(encrypted);fs.writeFileSync(path.join(dir,"cipher.sha256"),digest,{mode:0o600});
    if(sha(fs.readFileSync(cipherPath))!==fs.readFileSync(path.join(dir,"cipher.sha256"),"utf8"))throw Error("Checksum failure");
    const tampered=Buffer.from(encrypted);tampered[0]^=1;if(sha(tampered)===digest)throw Error("Tamper check did not fail");pass();
    mark("decrypt");
    run("age",["-d","-i",key,"-o",restoredPath,cipherPath]);const restored=fs.readFileSync(restoredPath);if(sha(restored)!==sha(dump))throw Error("Roundtrip mismatch");pass();
    mark("restore");
    docker(["exec","-i",container,"pg_restore","--exit-on-error","--no-owner","--no-privileges","-U","postgres","-d",TARGET],restored);pass();
    mark("assertions");
    if(sql(TARGET,checks)!=="2:2:350:1:1")throw Error("Restore result mismatch");
    // ACL/cluster role recovery is explicit rather than an assumption about a logical dump.
    sql(TARGET,"GRANT USAGE ON SCHEMA synthetic TO synthetic_viewer; GRANT SELECT ON synthetic.customer TO synthetic_viewer;");
    if(sql(TARGET,readOnlyScope)!=="customer-a")throw Error("Synthetic tenant policy did not isolate");pass();
    mark("media");
    const media=path.join(dir,"synthetic-media.bin"),sealedMedia=media+".age",openedMedia=media+".restored";
    fs.writeFileSync(media,Buffer.from("synthetic academy media only"),{mode:0o600});run("age",["-r",recipient,"-o",sealedMedia,media]);const mediaDigest=sha(fs.readFileSync(sealedMedia));if(sha(fs.readFileSync(sealedMedia))!==mediaDigest)throw Error("Media checksum mismatch");
    run("age",["-d","-i",key,"-o",openedMedia,sealedMedia]);if(sha(fs.readFileSync(media))!==sha(fs.readFileSync(openedMedia)))throw Error("Media roundtrip mismatch");pass();
    m.result="passed";
  }catch{
    m.stages[stage]="failed";m.failedStage=stage;
  }finally{
    // Try both disposals independently, even when one fails. The exact random
    // name is never user input; a partially started fixture also gets cleanup.
    let cleanupFailed=false;
    try{if(created)docker(["rm","-f",container]);}catch{cleanupFailed=true;}
    try{if(dir)fs.rmSync(dir,{recursive:true,force:true});}catch{cleanupFailed=true;}
    m.stages.cleanup=cleanupFailed?"failed":"passed";
    if(cleanupFailed){m.failedStage??="cleanup";m.result="failed";}
    // No dump, paths, URI, data, logs, checksum/key or raw command result in evidence.
    m.completedAt=new Date().toISOString();evidence(m);
  }
  return m;
}
function saveEvidence(m){
  const target=path.join(process.cwd(),"synthetic-backup-evidence.json");
  fs.writeFileSync(target,JSON.stringify(m,null,2)+"\n",{mode:0o600});
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const m=await runSyntheticRestore({argv:process.argv.slice(2),evidence:saveEvidence});
  console.log("Synthetic restore drill:",m.result,"(production remains unverified)");
  if(m.result!=="passed")process.exitCode=1;
}
