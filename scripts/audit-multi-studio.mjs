// Run against an isolated migrated database, never requires customer records.
import pg from "pg";
const url=process.env.AUDIT_DATABASE_URL;
if(!url) throw new Error("Set AUDIT_DATABASE_URL to an isolated migrated database");
const client=new pg.Client({connectionString:url});
await client.connect();
try {
 await client.query("begin read only");
 const queries={
 policies:"select schemaname,tablename,policyname,roles,cmd,qual,with_check from pg_policies where schemaname in ('public','private','auth') order by schemaname,tablename,policyname",
 profileDependencies:"select conrelid::regclass::text as relation,conname,pg_get_constraintdef(oid) as definition from pg_constraint where confrelid in (to_regclass('public.profiles'),to_regclass('auth.users'),to_regclass('public.studio_memberships')) or conrelid in (to_regclass('public.profiles'),to_regclass('public.studio_memberships')) order by 1,2",
 columns:"select table_schema,table_name,column_name,data_type,is_nullable,column_default from information_schema.columns where (table_schema,table_name) in (('public','profiles'),('public','studio_memberships'),('private','sessions'),('private','studio_invitations')) order by 1,2,ordinal_position",
 indexes:"select schemaname,tablename,indexname,indexdef from pg_indexes where tablename in ('profiles','studio_memberships','sessions','studio_invitations') order by 1,2,3",
 triggers:"select n.nspname as schema,c.relname as relation,t.tgname,pg_get_triggerdef(t.oid) as definition from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where not t.tgisinternal and n.nspname in ('public','private','auth') order by 1,2,3",
 functions:"select n.nspname as schema,p.proname,pg_get_functiondef(p.oid) as definition from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private','auth') and p.prokind='f' and p.prosrc ~* 'profiles|studio_memberships|auth[.]uid|active_shop_id' order by 1,2",
 rls:"select n.nspname as schema,c.relname,c.relrowsecurity,c.relforcerowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind in ('r','p') and n.nspname in ('public','private','auth') order by 1,2"
 };
 const report={};
 for(const [name,sql] of Object.entries(queries))report[name]=(await client.query(sql)).rows;
 console.log(JSON.stringify(report,null,2));
 await client.query("rollback");
}finally{await client.end();}
