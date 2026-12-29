const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),ts=require("typescript"),{randomUUID}=require("node:crypto");
function load(path,deps={}){const js=ts.transpileModule(fs.readFileSync(path,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;const mod={exports:{}};new Function("require","module","exports",js)(n=>Object.hasOwn(deps,n)?deps[n]:require(n),mod,mod.exports);return mod.exports;}
const measurements=load("src/lib/design-measurements.ts",{"./measurements":load("src/lib/measurements.ts")});
const lib=load("src/lib/design-planner.ts",{"./design-measurements":measurements});
const serializers=load("src/lib/db/serializers.ts");
const sharp=require("sharp");
const server=load("src/lib/design-planner.server.ts",{"server-only":{},"./design-planner":lib});
const origin="https://www.sewsiness.com";
const shop=randomUUID(),owner=randomUUID(),other=randomUUID(),id=randomUUID();
const doc=()=>({...lib.blankDocument(),title:"Sample wrap",front:[lib.outlineFactory("wrap","#800020",true)],back:[lib.outlineFactory("wrap","#800020",true)]});
const write=(document=doc())=>({studioId:shop,id,revision:null,linkedOrderId:null,document});
const req=body=>new Request(origin+"/api/design-plans",{method:"PUT",headers:{origin,"content-type":"application/json"},body:JSON.stringify(body)});
test("only bounded editable geometry, known templates and safe colours are accepted",()=>{
 const body=write();assert.ok(lib.designWriteSchema.safeParse(body).success);
 assert.equal(lib.designWriteSchema.safeParse({...body,shop_id:other}).success,false);
 for(const patch of [{fabric:"https://external.invalid/photo.jpg"},{reference:"data:image/svg+xml;base64,PHN2Zz4="},{colour:"url(https://external.invalid)"},{front:[{...body.document.front[0],template:"<script>"}]},{front:[{...body.document.front[0],offset:[99999,0]}]},{back:[body.document.front[0]]}]){
  assert.equal(lib.designWriteSchema.safeParse({...body,document:{...body.document,...patch}}).success,false);
 }
 const s=lib.elementFactory("pen",[[10,10],[20,10],[20,20],[10,10]],"#800020",2);s.closed=true;s.fill="fabric";
 assert.ok(lib.elementSchema.safeParse(s).success);
 assert.equal(lib.elementSchema.safeParse({...s,closed:false}).success,false);
});
test("fabric and reference are verified raster JPEGs; malformed photos refused",async()=>{
 const bytes=await sharp({create:{width:40,height:40,channels:3,background:"#800020"}}).jpeg().toBuffer();
 const data="data:image/jpeg;base64,"+bytes.toString("base64");
 const body=write({...doc(),fabric:data,reference:data,tint:"#b6a788",tintStrength:.25});
 const parsed=await server.parseDesignRequest(req(body));assert.ok(parsed);assert.ok(parsed.document.fabric.startsWith("data:image/jpeg;base64,"));
 assert.deepEqual(await server.parseDesignRequest(req(write({...doc(),fabric:"data:image/jpeg;base64,YWJjZA=="}))),null);
 assert.equal(await server.parseDesignRequest(req({...body,extra:"x".repeat(1_000_000)})),null);
});
test("owner routes reject wrong role, wrong studio and cross-studio order; all persisted reads/writes scoped",async()=>{
 let role="madam",auth=true,revision=null,row=null,queries=[],allowLink=false,allowCustomer=false;
 const route=load("src/app/api/design-plans/route.ts",{
  "@/lib/role-access.guard":{requireAccess:async()=>auth?{ctx:{role,shopId:shop,userId:owner,db:{run:async(sql,args)=>{
   queries.push({sql,args});
   if(sql.includes("from public.orders"))return allowLink?[{id:args[1]}]:[];
   if(sql.includes("from public.customers"))return allowCustomer?[{id:args[1]}]:[];
   if(sql.includes("insert into public.studio_design_plans")){if(row)return[];revision=randomUUID();row={id,revision,linkedOrderId:args[3],document:JSON.parse(args[4])};return[row];}
   if(sql.includes("update public.studio_design_plans")){if(args[5]!==revision)return[];revision=randomUUID();row={...row,revision,linkedOrderId:args[3],document:JSON.parse(args[4])};return[row];}
   if(sql.includes("select document->>$4"))return [];
   if(sql.includes("where shop_id=$1 and owner_id=$2 and id=$3"))return row?[row]:[];
   if(sql.includes("group by 1"))return [];
   return row?[row]:[];
  }}}}:{error:Response.json({}, {status:401})}},
  "@/lib/invitation-origin":{isInvitationOriginAllowed:r=>r.headers.get("origin")===origin},
  "@/lib/design-planner":lib,"@/lib/design-planner.server":server,"@/lib/design-measurements":measurements,"@/lib/db/serializers":serializers
 });
 auth=false;assert.equal((await route.GET(new Request(origin+"/api/design-plans"))).status,401);auth=true;
 role="staff";assert.equal((await route.PUT(req(write()))).status,403);role="madam";
 assert.equal((await route.PUT(req({...write(),studioId:other}))).status,409);
 assert.equal((await route.PUT(req({...write(),linkedOrderId:other}))).status,400);
 assert.equal((await route.PUT(req(write({...doc(),planning:{...lib.blankPlanning(),customerId:other}})))).status,400);
 assert.ok(lib.designDocumentSchema.safeParse(doc()).success,"legacy document without planning remains valid");
 const first=await route.PUT(req(write()));assert.equal(first.status,200);const saved=(await first.json()).design;assert.equal(saved.document.title,"Sample wrap");
 assert.equal((await route.PUT(req(write()))).status,409);
 allowCustomer=true;const next=await route.PUT(req({...write(),revision:saved.revision,document:{...doc(),title:"Changed",planning:{...lib.blankPlanning(),customerId:owner,audience:"unisex"}}}));assert.equal(next.status,200);assert.equal((await next.json()).design.document.planning.customerId,owner);assert.ok(queries.some(q=>q.sql.includes("from public.customers")&&q.args[0]===shop&&q.args[1]===owner));
 assert.equal((await route.PUT(req({...write(),revision:saved.revision}))).status,409);
 assert.equal((await route.GET(new Request(origin+"/api/design-plans?id="+id))).status,200);
 for(const q of queries.filter(x=>x.sql.includes("studio_design_plans"))){assert.equal(q.args[0],shop);assert.equal(q.args[1],owner);}
 assert.equal(queries.filter(x=>/^(update|insert into) public.orders/.test(x.sql)).length,0);
});

test("measurement data is bounded, stored separately and optional for older drawings",()=>{
 const v=doc(), old={...v};delete old.measurements;
 assert.ok(lib.designDocumentSchema.safeParse(old).success);
 const patch={unit:"in",bodyCm:{bust:91.4,waist:71.1},finishedCm:{length:108.5,sleeve:22.9}};
 const parsed=lib.designDocumentSchema.parse({...v,measurements:patch});
 assert.deepEqual(parsed.front,v.front);
 assert.deepEqual(parsed.measurements,patch);
 for(const bad of [{...patch,bodyCm:{customerName:90}},{...patch,bodyCm:{bust:-1}},{...patch,bodyCm:{bust:9000}},{...patch,finishedCm:{length:"123"}}, {...patch,unit:"kg"}])
  assert.equal(lib.designDocumentSchema.safeParse({...v,measurements:bad}).success,false);
 assert.deepEqual(measurements.copyConfirmedDimensions({unit:"in",bust:"36",waist:28,weight:55,length:40,notes:"private",email:"fixture@example.invalid"}),{bust:91.4,waist:71.1});
});

test("copies the original recorded body and requested finished dimensions without personal notes",()=>{
 const row={unit:"in",bust:34,waist:28,hip:40,sleeve:23,length:42,dressLength:43,frontNeckDepth:5,weight:66,notes:"private",customerId:"private"};
 assert.deepEqual(measurements.copyConfirmedMeasurementSet(row),{bodyCm:{bust:86.4,waist:71.1,hip:101.6,sleeve:58.4},finishedCm:{length:106.7,dressLength:109.2,frontNeckDepth:12.7}});
});
