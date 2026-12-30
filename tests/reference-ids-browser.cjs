// Full local authenticated web/API regression, no production requests.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),{chromium}=require("playwright");
const base=new URL(process.env.REFERENCE_IDS_TEST_BASE);assert.equal(base.origin,"http://127.0.0.1:34731");assert.equal(process.env.REFERENCE_IDS_DISPOSABLE,"1");
const f=JSON.parse(fs.readFileSync(process.env.REFERENCE_IDS_FIXTURE_FILE,"utf8"));
async function main(){
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_HEADLESS||"/usr/bin/chromium",args:["--no-sandbox","--disable-dev-shm-usage"]});
 const make=async(account,width=1440)=>{const c=await browser.newContext({viewport:{width,height:width===390?844:1000},serviceWorkers:"block"});if(account)await c.addCookies([{name:"sew_session",value:account.token,url:base.origin,httpOnly:true,sameSite:"Lax"}]);await c.route("**/*",r=>new URL(r.request().url()).origin===base.origin?r.continue():r.abort());return c;};
 const api=async(c,route)=>{const r=await c.request.get(base.origin+route,{timeout:120000});return {status:r.status(),body:await r.json(),headers:r.headers()};};
 const privateHeaders=h=>assert.match(h["cache-control"],/no-store/);
 const wait=async locator=>locator.waitFor({timeout:90000});
 const capture=async(p,name)=>{assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+" overflow");if(process.env.REFERENCE_IDS_CAPTURE_DIR)await p.screenshot({path:path.join(process.env.REFERENCE_IDS_CAPTURE_DIR,name+".png")});};
 try{
  const anonymous=await make(null),owner=await make(f.owner),staff=await make(f.worker),trainee=await make(f.trainee),trainer=await make(f.trainer),other=await make(f.otherOwner),admin=await make(f.admin);
  assert.equal((await api(anonymous,"/api/auth/me")).body.user,null);assert.equal((await api(anonymous,"/api/admin/shops")).status,401);assert.equal((await api(anonymous,"/api/users")).status,401);
  for(const [c,person] of [[owner,f.owner],[staff,f.worker],[trainee,f.trainee],[trainer,f.trainer]]){const a=await api(c,"/api/auth/me");assert.equal(a.status,200);privateHeaders(a.headers);assert.equal(a.body.user.referenceId,person.ref);assert.equal(a.body.user.studioReferenceId,f.studioRef);}
  const b=await api(other,"/api/auth/me");assert.ok(b.body.user);assert.equal(b.body.user.referenceId,null);assert.equal(b.body.user.studioReferenceId,null);
  const teams=await api(owner,"/api/users");assert.equal(teams.status,200);assert.equal(teams.body.length,4);assert.ok(teams.body.some(u=>u.id===f.trainee.id&&u.referenceId===f.trainee.ref));assert.ok(!teams.body.some(u=>u.id===f.otherOwner.id));
  const staffTeam=await api(staff,"/api/users");if(staffTeam.status===200)assert.ok(staffTeam.body.every(u=>!u.referenceId));else assert.ok([401,403].includes(staffTeam.status));
  assert.notEqual((await api(owner,"/api/users/"+f.otherOwner.id)).status,200);assert.notEqual((await api(staff,"/api/users/"+f.owner.id)).status,200);
  assert.equal((await api(trainer,"/api/users/"+f.trainee.id)).body.referenceId,f.trainee.ref);
  assert.notEqual((await api(trainer,"/api/users/"+f.owner.id)).status,200);
  assert.equal((await api(owner,"/api/settings")).body.referenceId,f.studioRef);
  const save=await owner.request.patch(base.origin+"/api/settings",{data:{studioName:"Synthetic Esma Studio settings"}});assert.equal(save.status(),200);assert.equal((await save.json()).referenceId,f.studioRef);
  assert.notEqual((await api(staff,"/api/admin/shops")).status,200);
  const list=await api(admin,"/api/admin/shops");assert.equal(list.status,200);privateHeaders(list.headers);assert.equal(list.body.find(s=>s.id===f.preview).referenceId,f.studioRef);assert.ok(list.body.filter(s=>s.id!==f.preview).every(s=>s.referenceId===null));
  const detail=await api(admin,"/api/admin/shops/"+f.preview);assert.equal(detail.status,200);assert.equal(detail.body.referenceId,f.studioRef);assert.ok(detail.body.members.every(u=>[f.owner.ref,f.worker.ref,f.trainer.ref,f.trainee.ref].includes(u.referenceId)));assert.equal((await api(admin,"/api/admin/shops/"+f.other)).body.referenceId,null);
  console.log("PASS real sessions/route authorization: owner, staff, apprentice, trainer, unrelated studio, anonymous, admin; reference unchanged after save; permissions intact.");
  for(const c of [owner,staff,trainee,trainer,other,admin,anonymous])await c.close();
  if(process.env.REFERENCE_IDS_HTTP_ONLY==="1")return;
  for(const width of [390,768,1440]){
   const c=await make(f.admin,width),p=await c.newPage();await p.goto(base.origin+"/admin",{waitUntil:"domcontentloaded",timeout:120000});
   if(width<1024){await wait(p.getByRole("button",{name:"Open navigation",exact:true}));await p.getByRole("button",{name:"Open navigation",exact:true}).click()}
   const studios=p.getByRole("navigation",{name:"Admin sections"}).getByRole("button",{name:/^Studios/});await wait(studios);await studios.click();
   const search=p.getByRole("textbox",{name:"Search studios"});await wait(search);await search.fill(f.studioRef);await wait(p.getByText("1 matching studios",{exact:true}));await wait(p.getByText(f.studioRef,{exact:true}));assert.equal(await p.getByRole("button",{name:/Synthetic Other Studio/}).count(),0);
   await capture(p,"admin-directory-"+width);await search.fill("");await wait(p.getByText(/3 matching studios/));await search.fill(f.studioRef);await p.getByRole("button",{name:/Synthetic Esma Review Renamed/}).click();
   const dialog=p.getByRole("dialog",{name:"Synthetic Esma Review Renamed"});await wait(dialog.getByText("Studio ID: "+f.studioRef));await dialog.getByRole("navigation",{name:"Studio management sections"}).getByRole("button",{name:"Members",exact:true}).click();const memberSearch=dialog.getByRole("textbox",{name:"Search studio members"});await wait(memberSearch);await memberSearch.fill(f.trainee.ref);await wait(dialog.getByText(f.trainee.ref,{exact:true}));assert.equal(await dialog.getByText(f.owner.ref,{exact:true}).count(),0);
   await capture(p,"admin-member-"+width);await c.close();
   const studio=await make(f.owner,width),s=await studio.newPage();await s.goto(base.origin+"/app",{waitUntil:"domcontentloaded",timeout:120000});const menu=s.getByRole("button",{name:"Account menu"});await wait(menu);await menu.click();await s.getByRole("menuitem",{name:"My profile"}).click();await wait(s.getByText(f.owner.ref,{exact:true}));await wait(s.getByText(f.studioRef,{exact:true}));await capture(s,"owner-profile-"+width);
   await menu.click();await s.getByRole("menuitem",{name:"Settings"}).click();await wait(s.getByText(f.studioRef,{exact:true}));await capture(s,"owner-settings-"+width);await studio.close();
   console.log("PASS actual admin directory search/clear, member search, owner profile/settings at "+width+"px.");
  }
 }finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1});
