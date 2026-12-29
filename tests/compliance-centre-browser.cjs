const assert=require("node:assert/strict"),{chromium}=require("playwright");
const base=new URL(process.env.STUDIO_TEST_URL||"http://127.0.0.1:3298");assert.equal(base.hostname,"127.0.0.1");
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.STUDIO_TEST_CHROMIUM,args:["--no-sandbox"]});try{
 for(const width of [390,1440]){const page=await browser.newPage({viewport:{width,height:900},serviceWorkers:"block",reducedMotion:"reduce"});
 let superAdmin=true,records=[],audit=[],writes=0,external=0;
 await page.route("**/*",async r=>{const req=r.request(),url=new URL(req.url());if(url.origin!==base.origin){external++;return r.abort();}
  if(url.pathname==="/api/admin-auth/me")return r.fulfill({json:{isSuper:superAdmin,areas:[],email:"fixture@example.invalid"}});
  if(url.pathname==="/api/admin/compliance"){
   if(!superAdmin)return r.fulfill({status:403,json:{error:"Super administrator access required."}});
   if(req.method()==="GET")return r.fulfill({json:{records,audit,operationalEvidence:{dataRights:"not_verified",retention:"not_verified",backupRestore:"not_verified",encryption:"not_verified",exportAudit:"not_verified"}}});
   assert.equal(req.method(),"PUT");const b=req.postDataJSON();writes++;const row={...b,revision:b.revision+1,updated_at:new Date().toISOString()};records=records.filter(x=>x.kind!==b.kind||x.key!==b.key).concat(row);audit.push({id:String(writes),occurred_at:new Date().toISOString(),actor_id:"fixture-admin",category:"governance",action:b.kind+".recorded",record_ref:b.key,revision:row.revision});return r.fulfill({json:{revision:row.revision}});
  }
  if(url.pathname.startsWith("/api/"))return r.fulfill({json:{}});return r.continue();
 });
 try{
 await page.goto(new URL("/admin/compliance",base).href);
 await page.getByRole("heading",{name:"Data protection & compliance"}).waitFor();
 await page.getByText("Not yet verified",{exact:true}).first().waitFor();
 await page.getByRole("button",{name:"Review registration record"}).click();await page.getByLabel("Registration status").selectOption("registered");await page.getByRole("button",{name:"Save internal record"}).click();await page.getByRole("region",{name:"Review internal record"}).getByRole("alert").waitFor();assert.equal(writes,0,"unverified certificate cannot be recorded");
 await page.getByRole("button",{name:"Cancel",exact:true}).click();
 await page.getByRole("button",{name:"Processors",exact:true}).click();await page.getByRole("button",{name:"Review Railway"}).click();await page.getByLabel("Processing region(s)").fill("Synthetic region");await page.getByRole("button",{name:"Save internal record"}).click();await page.getByText("Internal record saved. No external action taken.").waitFor();assert.equal(writes,1);
 await page.getByRole("button",{name:"DPIA & controls"}).click();await page.getByRole("button",{name:"Review control"}).first().click();await page.getByLabel("Control status").selectOption("reviewed");await page.getByLabel("Internal evidence reference").fill("fixture-proof");await page.getByLabel(/I have authorised management review/).check();await page.getByRole("button",{name:"Save internal record"}).click();await page.getByText("Internal record saved. No external action taken.").waitFor();assert.equal(writes,2);
 await page.getByRole("button",{name:"Incidents",exact:true}).click();await page.getByRole("button",{name:"Record suspected incident"}).click();await page.getByRole("button",{name:"Save internal record"}).click();await page.getByText("Internal record saved. No external action taken.").waitFor();assert.equal(writes,3);
 await page.getByRole("button",{name:"Audit & evidence",exact:true}).click();await page.getByText("Backup and isolated restore").waitFor();await page.getByText("incident.recorded · governance").waitFor();assert.equal(await page.getByText("Not yet verified",{exact:true}).count(),6);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 if(process.env.COMPLIANCE_CAPTURE_DIR)await page.screenshot({path:process.env.COMPLIANCE_CAPTURE_DIR+"/compliance-evidence-"+width+".png",fullPage:true});
 await page.getByRole("button",{name:"Manage platform"}).click();await page.getByRole("link",{name:/Data protection & compliance/}).waitFor();
 superAdmin=false;await page.reload();await page.getByText("Super administrator access required.",{exact:true}).waitFor();assert.equal(await page.getByRole("button",{name:"Processors",exact:true}).count(),0);await page.getByRole("button",{name:"Manage platform"}).click();assert.equal(await page.getByRole("link",{name:/Data protection & compliance/}).count(),0);
 assert.equal(writes,3);assert.equal(external,0);
 console.log(width+"px: actual UI default unverified, validation, synthetic reviewed controls and incident, metadata audit, no overflow, delegate denied, no external requests");
 }finally{await page.close()}
 }
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
