import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { validBackupConnection } from "../scripts/backup-connection-policy.mjs";
import { SOURCE,TARGET,runSyntheticRestore,validateSyntheticEnvironment } from "../scripts/verify-synthetic-backup.mjs";

test("connection policy refuses inherited TLS overrides, ambiguous or missing credentials without printing input",()=>{
  assert.equal(validBackupConnection("postgresql://backup:example%3Fsecret@db.example.invalid:5432/atelier"),true);
  for(const v of [null,"","mysql://u:p@db.invalid/db","postgres://u@db.invalid/db","postgres://u:p@db.invalid/db?sslmode=disable","postgres://u:p@db.invalid/db?","postgres://u:p@db.invalid/db#x","postgres://u:p@host1,host2/db","postgres://u:p@db.invalid","postgres://u:p@db.invalid/a/b","postgres://u:p@db.invalid:70000/db","postgres://u:p@db.invalid/db\n"])assert.equal(validBackupConnection(v),false);
});
test("synthetic guard fails before commands for production env, Docker overrides and parameters",async()=>{
  for(const env of [{},{SEWSINESS_SYNTHETIC_RESTORE:"1",DATABASE_URL:"private"},{SEWSINESS_SYNTHETIC_RESTORE:"1",BACKUP_DATABASE_URL:"private"},{SEWSINESS_SYNTHETIC_RESTORE:"1",PGHOST:"private"},{SEWSINESS_SYNTHETIC_RESTORE:"1",AWS_ACCESS_KEY_ID:"private"},{SEWSINESS_SYNTHETIC_RESTORE:"1",DOCKER_HOST:"private"}]){
    let commands=0;
    const result=await runSyntheticRestore({env,run:()=>{commands++;throw Error("Not supposed to run")}});
    assert.equal(commands,0);assert.equal(result.result,"failed");assert.equal(result.failedStage,"guard");assert.doesNotMatch(JSON.stringify(result),/private/);
  }
  assert.throws(()=>validateSyntheticEnvironment({SEWSINESS_SYNTHETIC_RESTORE:"1"},["postgres://private"]));
});
function mockRun(failure){
  let calls=[],tempPaths=[];
  function run(command,args,input){
    calls.push({command,args:[...args]});
    if(command==="docker"){
      assert.deepEqual(args.slice(0,2),["--host","unix:///var/run/docker.sock"]);
      if(args.includes("run")){
        assert.ok(args.includes("--network")&&args.includes("none"));assert.equal(args.some(a=>a==="-p"||a==="--publish"||a==="-v"||a==="--mount"),false);
        return Buffer.from("synthetic container id");
      }
      if(args.includes("pg_isready"))return Buffer.from("ready");
      if(args.includes("psql")){
        const sql=input.toString();
        assert.ok([SOURCE,TARGET,"postgres"].includes(args.at(-1)));
        if(sql.startsWith("SELECT"))return Buffer.from("2:2:350:1:1");
        if(sql.includes("SET ROLE synthetic_viewer"))return Buffer.from("customer-a");
        return Buffer.alloc(0);
      }
      if(args.includes("pg_dump")){assert.equal(args.at(-1),SOURCE);return Buffer.from("synthetic archive");}
      if(args.includes("pg_restore")){
        if(args.includes("--list"))return Buffer.from("TABLE DATA synthetic customer\nTABLE DATA private synthetic_preference");
        assert.equal(args.at(-1),TARGET);if(failure==="restore")throw Error("secret raw process output");
        return Buffer.alloc(0);
      }
      if(args.includes("rm")){if(failure==="cleanup")throw Error("raw error");return Buffer.alloc(0);}
      throw Error("Unexpected command");
    }
    if(command==="age-keygen"){if(args[0]==="-o"){fs.writeFileSync(args[1],"synthetic fake key");tempPaths.push(args[1]);return Buffer.alloc(0);}return Buffer.from("age1synthetic");}
    if(command==="age"){
      // Fake bytes solely for orchestration tests; no encryption claim.
      const output=args[args.indexOf("-o")+1],source=args.at(-1),bytes=fs.readFileSync(source);
      const changed=Buffer.from(bytes.map(x=>x^0x5a));fs.writeFileSync(output,changed);tempPaths.push(output);
      return Buffer.alloc(0);
    }
    throw Error("Unexpected command");
  }
  return {run,calls,tempPaths};
}
test("orchestration runs fixed isolated source/target, verifies evidence and cleans all temporary bytes",async()=>{
  const stub=mockRun(),result=await runSyntheticRestore({env:{SEWSINESS_SYNTHETIC_RESTORE:"1"},run:stub.run});
  assert.equal(result.result,"passed");assert.ok(Object.values(result.stages).every(s=>s==="passed"));
  assert.equal(result.productionBackup,"unverified");assert.equal(result.productionRestore,"unverified");assert.equal(result.academyVolumeRestore,"unverified");
  assert.ok(stub.calls.some(c=>c.args.includes("rm")));assert.ok(stub.tempPaths.every(p=>!fs.existsSync(p)));
  assert.doesNotMatch(JSON.stringify(result),/synthetic archive|fake key|\/tmp\//);
});
test("restore failure skips verification, cleans up, and exposes only stage evidence",async()=>{
  const stub=mockRun("restore"),result=await runSyntheticRestore({env:{SEWSINESS_SYNTHETIC_RESTORE:"1"},run:stub.run});
  assert.equal(result.result,"failed");assert.equal(result.failedStage,"restore");assert.equal(result.stages.assertions,"not-run");assert.equal(result.stages.cleanup,"passed");assert.doesNotMatch(JSON.stringify(result),/secret raw process output/);
  assert.ok(stub.tempPaths.every(p=>!fs.existsSync(p)));
});

test("container cleanup failure does not leave temporary files and evidence fails honestly",async()=>{
  const stub=mockRun("cleanup"),result=await runSyntheticRestore({env:{SEWSINESS_SYNTHETIC_RESTORE:"1"},run:stub.run});
  assert.equal(result.result,"failed");assert.equal(result.failedStage,"cleanup");assert.equal(result.stages.restore,"passed");assert.equal(result.stages.cleanup,"failed");
  assert.ok(stub.tempPaths.every(p=>!fs.existsSync(p)));assert.doesNotMatch(JSON.stringify(result),/raw error/);
});
