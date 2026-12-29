import {getPool} from "@/lib/db/pool";
import {allowsIncidentTransition,type ComplianceMutation} from "@/lib/compliance-policy";
export class ComplianceError extends Error{constructor(public status:number,message:string){super(message)}}
export async function complianceSnapshot(adminId:string){
 const db=await getPool().connect();
 try{
 await db.query("begin");
 const auth=await db.query("select id from public.system_admins where id=$1 and is_super=true and disabled_at is null for share",[adminId]);
 if(!auth.rowCount)throw new ComplianceError(403,"Super administrator access required.");
 const r=await db.query("select kind,record_key as key,value,revision,updated_at from private.compliance_records order by kind,record_key");
 const a=await db.query("select id::text,occurred_at,actor_id,category,action,record_ref,revision from private.compliance_audit order by occurred_at desc,id desc limit 50");
 await db.query("commit");return {records:r.rows,audit:a.rows,operationalEvidence:{dataRights:"not_verified",retention:"not_verified",backupRestore:"not_verified",encryption:"not_verified",exportAudit:"not_verified"}};
 }catch(e){await db.query("rollback").catch(()=>{});throw e;}finally{db.release();}
}
export async function saveCompliance(adminId:string,b:ComplianceMutation){
 const db=await getPool().connect();
 try{
  await db.query("begin");
  // Revalidate privilege in the same transaction and lock against revocation.
  const a=await db.query("select id from public.system_admins where id=$1 and is_super=true and disabled_at is null for share",[adminId]);
  if(!a.rowCount)throw new ComplianceError(403,"Super administrator access required.");
  await db.query("select pg_advisory_xact_lock(87312051)");
  const existing=(await db.query("select revision,value from private.compliance_records where kind=$1 and record_key=$2 for update",[b.kind,b.key])).rows[0];
  if((existing?.revision??0)!==b.revision)throw new ComplianceError(409,"Record changed. Reload before saving.");
  if(b.kind==="incident"&&!allowsIncidentTransition(existing?.value?.status,b.value.status))throw new ComplianceError(400,"Review the incident workflow before changing stage.");
  if(!existing&&b.kind==="incident"&&(await db.query("select count(*)::int as total from private.compliance_records where kind='incident'")).rows[0].total>=500)throw new ComplianceError(409,"Incident register limit reached; review retention.");
  if(!existing&&b.kind==="vendor"&&(await db.query("select count(*)::int as total from private.compliance_records where kind='vendor'")).rows[0].total>=100)throw new ComplianceError(409,"Vendor register limit reached.");
  const revision=b.revision+1;
  await db.query("insert into private.compliance_records(kind,record_key,value,revision,updated_by) values($1,$2,$3::jsonb,$4,$5) on conflict(kind,record_key) do update set value=excluded.value,revision=excluded.revision,updated_at=clock_timestamp(),updated_by=excluded.updated_by",[b.kind,b.key,JSON.stringify(b.value),revision,adminId]);
  await db.query("insert into private.compliance_audit(actor_id,category,action,record_ref,revision) values($1,'governance',$2,$3,$4)",[adminId,b.kind+".recorded",b.key,revision]);
  await db.query("commit");return {revision};
 }catch(e){await db.query("rollback").catch(()=>{});throw e;}finally{db.release();}
}
