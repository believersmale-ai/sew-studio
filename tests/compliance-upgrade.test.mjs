import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {randomUUID} from "node:crypto";
import pg from "pg";
import {migrate} from "../scripts/migrate.mjs";
const db=process.env.COMPLIANCE_UPGRADE_FIXTURE_DB;
test("real already-migrated checkpoint upgrades forward without rewriting governance evidence or historical migration",{skip:!db},async()=>{
 const u=new URL(db);assert.equal(u.hostname,"127.0.0.1");assert.equal(u.pathname,"/compliance_upgrade_fixture");
 const pool=new pg.Pool({connectionString:db}),client=await pool.connect(),admin=randomUUID();
 try{
  await client.query("create schema private; revoke all on schema private from public; create table private.schema_migrations(name text primary key, applied_at timestamptz not null default now())");
  const dir=path.resolve("db/migrations"),files=fs.readdirSync(dir).filter(n=>n.endsWith(".sql")).sort(),newFiles=["20270226_optional_admin_mfa.sql","20270227_compliance_mfa_audit.sql"];
  for(const f of files.filter(n=>!newFiles.includes(n))){await client.query(fs.readFileSync(path.join(dir,f),"utf8"));await client.query("insert into private.schema_migrations(name) values($1)",[f]);}
  assert.equal((await client.query("select count(*)::int n from private.schema_migrations")).rows[0].n,files.length-2);
  await client.query("insert into auth.users(id,email) values($1,'fixture-upgrade@example.invalid')",[admin]);await client.query("insert into public.system_admins(id,email,full_name,is_super,areas) values($1,'fixture-upgrade@example.invalid','Synthetic administrator',true,'{}')",[admin]);
  await client.query("insert into private.compliance_records(kind,record_key,value,revision,updated_by) values('checklist','security','{\"status\":\"unverified\"}',1,$1)",[admin]);
  await client.query("insert into private.data_protection_reviewer_grants(admin_id,review_requests,review_retention) values($1,true,false)",[admin]);
  const appliedBefore=(await client.query("select applied_at from private.schema_migrations where name='20270223_compliance_centre.sql'")).rows[0].applied_at;
  await client.query("insert into public.system_platform_audit_log(admin_id,entity,action,details) values($1,'integration_settings','integrations.updated','{}'),($1,'admin_security','admin.mfa_enabled','{}')",[admin]);
  assert.equal((await client.query("select count(*)::int n from private.compliance_audit")).rows[0].n,1);
  await migrate(db,()=>{});await migrate(db,()=>{});
  assert.equal((await client.query("select count(*)::int n from private.schema_migrations")).rows[0].n,files.length);
  assert.deepEqual((await client.query("select applied_at from private.schema_migrations where name='20270223_compliance_centre.sql'")).rows[0].applied_at,appliedBefore);
  assert.equal((await client.query("select count(*)::int n from private.admin_mfa")).rows[0].n,0);
  assert.equal((await client.query("select revision from private.compliance_records where kind='checklist' and record_key='security'")).rows[0].revision,1);
  assert.equal((await client.query("select review_requests from private.data_protection_reviewer_grants where admin_id=$1",[admin])).rows[0].review_requests,true);
  await client.query("insert into public.system_platform_audit_log(admin_id,entity,action,details) values($1,'admin_security','admin.mfa_recovery_used','{\"raw\":\"synthetic secret\"}')",[admin]);
  const a=(await client.query("select action,record_ref from private.compliance_audit order by id")).rows;assert.equal(a.length,2);assert.equal(a[1].action,"admin.mfa_recovery_used");assert.equal(a[1].record_ref,"admin_security");assert.doesNotMatch(JSON.stringify(a),/synthetic secret/);
  await assert.rejects(client.query("delete from private.compliance_audit"),/append-only/);
 }finally{client.release();await pool.end()}
});
