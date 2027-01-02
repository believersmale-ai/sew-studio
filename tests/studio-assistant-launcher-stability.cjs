const { dismissSeasonalGreeting } = require("./fixture-dismiss-new-year.cjs");
// Exercise the actual signed-in /app with populated synthetic records only.
const assert=require('node:assert/strict'),{chromium}=require('playwright'),path=require('node:path');
const base=new URL(process.env.STUDIO_TEST_URL||'http://127.0.0.1:34986'),before=process.env.ASK_BASELINE==='1',capture=process.env.ASK_CAPTURE_DIR;
assert.equal(base.hostname,'127.0.0.1');
const keys=['dashboard','orders','payments','customers','board','fittings','tasks','team','settings','costing','quote','style-assist','messages','projection','assets','contacts','asset-register','ready-to-wear','accra-runs','community','curriculum','webinars','progress','portfolio','certificate','profile','staff-workspaces','studio-sop','about-studio'];
const customer={id:'fixture-customer',name:'Amara Example',phone:'',email:'',customerType:'Regular',createdAt:'2026-12-01',_orderCount:12};
const orders=Array.from({length:12},(_,i)=>({id:'fixture-order-'+i,customer,customerId:customer.id,garmentDesign:['Ivory linen dress','Tailored kaftan','Kente wrap dress','Classic shirt'][i%4]+(i?' '+(i+1):''),sellingPrice:1040+i*40,fabricCost:200,labourCost:150,priority:i===0?'High':'Normal',orderDate:'2026-12-20',deliveryDate:'2026-12-29',createdAt:'2026-12-20T09:00:00Z',payments:[],status:i%3?'In Production':'Confirmed',productionStage:i%3===1?'Pattern Drafting':i%3===2?'Quality Check':null,productionLog:{},fittings:[],tasks:[]}));
const settings={currency:'GHS',studioName:'Example Atelier'};
const fixtures={'/api/menu-settings':Object.fromEntries(keys.map(k=>[k,true])),'/api/role-access':{role:'madam',access:Object.fromEntries(keys.map(k=>[k,{view:true,edit:true}])),granted:[]},'/api/dashboard':{orders,payments:[],fittings:[],tasks:[],users:[],customers:[customer],settings,styleConcepts:[]},'/api/settings':settings,'/api/platform-settings':{},'/api/workspace/activities':{activities:[]},'/api/staff-workspaces':{studios:[],activeStudio:null},'/api/orders':orders,'/api/customers':[customer],'/api/customers/fixture-customer':{customer,orders,measurements:[],feedback:[],styleConcepts:[]},'/api/plan':{plan:'enterprise'},'/api/users':[],'/api/tasks':[],'/api/auth/assistant-preferences':{available:false,memory:null,scope:'a'.repeat(64)},'/api/studio-assistant/speech':{enabled:false,available:false},'/api/studio-assistant/professional':{enabled:false,available:false},'/api/style-assist/status':{textReady:false,imageReady:false,conversationEnabled:false,plan:'enterprise',textRemaining:0,imageRemaining:0,consentRequired:true}};
const user={id:'fixture-user',role:'madam',fullName:'Example Owner',email:'owner@example.invalid',shopId:'fixture-shop',shop:{id:'fixture-shop',name:'Example Atelier',currency:'GHS',plan:'enterprise'}};
const closeEnough=(a,b)=>Math.abs(a-b)<=1;
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.STUDIO_TEST_CHROMIUM,args:['--no-sandbox','--disable-dev-shm-usage']});try{
 for(const [width,height] of [[320,740],[390,844],[768,1024],[1440,900]]){
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1,isMobile:width<1024,hasTouch:width<1024,reducedMotion:'reduce',serviceWorkers:'block'});await dismissSeasonalGreeting(page);page.setDefaultTimeout(15000);
  const writes=[],errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{window.SpeechRecognition=undefined;if(window.speechSynthesis){window.speechSynthesis.getVoices=()=>[];window.speechSynthesis.speak=()=>{throw Error('No audio expected')};window.speechSynthesis.cancel=()=>{};}});
  await page.route('**/*',r=>{const q=r.request(),u=new URL(q.url());if(u.origin!==base.origin)return r.abort();if(!['GET','HEAD'].includes(q.method())){if(u.pathname==='/api/auth/studio-activity')return r.fulfill({json:{ok:true}});writes.push(q.method()+' '+u.pathname);return r.abort();}if(u.pathname==='/api/auth/me')return r.fulfill({json:{user}});if(u.pathname.startsWith('/api/orders/'))return r.fulfill({json:orders.find(o=>o.id===u.pathname.split('/')[3])??[]});if(u.pathname.startsWith('/api/'))return r.fulfill({json:fixtures[u.pathname]??[]});return r.continue();});
  try{
   await page.goto(base.origin+'/app');await page.getByRole('heading',{name:'Dashboard',exact:true}).waitFor();
   const launcher=page.locator('[data-studio-assistant-launcher]'), view=page.locator('[data-studio-view]');await launcher.waitFor({state:'attached'});await page.evaluate(()=>document.fonts.ready);
   if(!before){await launcher.waitFor({state:'visible'});await page.evaluate(()=>window.__launcherNode=document.querySelector('[data-studio-assistant-launcher]'));}
   const nav=key=>width<1024?page.locator('[data-workspace-bottom-nav]').locator(`[data-nav-destination="${key}"]`):page.getByRole('navigation',{name:'Primary',exact:true}).locator(`[data-nav-destination="${key}"]`);
   async function stage(key,index){
    await page.locator(`[data-studio-view="${key}"]`).waitFor();await page.getByText('Loading page…',{exact:true}).waitFor({state:'hidden'});await page.waitForTimeout(120);
    const samples=[];
    for(const fraction of [0,.22,.5,.82,1,.25,0]){
     await page.evaluate(f=>{const m=document.querySelector('[data-workspace-main]');if(m.scrollHeight>m.clientHeight+10&&['auto','scroll'].includes(getComputedStyle(m).overflowY))m.scrollTo({top:(m.scrollHeight-m.clientHeight)*f,behavior:'instant'});else window.scrollTo({top:(document.documentElement.scrollHeight-innerHeight)*f,behavior:'instant'});},fraction);
     await page.waitForTimeout(110);
     const sample=await page.evaluate(()=>{const b=document.querySelector('[data-studio-assistant-launcher]'),r=b.getBoundingClientRect(),m=document.querySelector('[data-workspace-main]'),s=document.querySelector('[data-studio-assistant-shelf]'),d=document.querySelector('[data-workspace-bottom-nav]');return {x:r.x,y:r.y,width:r.width,height:r.height,visible:getComputedStyle(b).visibility!=='hidden'&&r.width>0,hit:b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)),nodeSame:b===window.__launcherNode,mainBottom:m.getBoundingClientRect().bottom,shelfTop:s?.getBoundingClientRect().top??null,shelfBottom:s?.getBoundingClientRect().bottom??null,dockTop:d&&d.getClientRects().length?d.getBoundingClientRect().top:null,overflow:document.documentElement.scrollWidth,viewport:innerWidth};});samples.push(sample);
     if(!before){assert.ok(sample.visible&&sample.hit&&sample.nodeSame,JSON.stringify({width,key,fraction,sample}));assert.ok(sample.width>=44&&sample.height>=44);assert.ok(sample.overflow<=sample.viewport+1);assert.ok(sample.mainBottom<=sample.shelfTop+1,'No page controls under shelf');if(sample.dockTop!==null)assert.ok(sample.shelfBottom<=sample.dockTop+1,'Dock not overlapped');assert.ok(closeEnough(sample.x,samples[0].x)&&closeEnough(sample.y,samples[0].y),'Launcher position must not drift');}
     if(capture&&width===390&&[0,.5,1].includes(fraction))await page.screenshot({path:path.join(capture,`${before?'before':'after'}-${key}-${fraction}.png`)});
     if(capture&&width!==390&&fraction===0&&key==='dashboard')await page.screenshot({path:path.join(capture,`${before?'before':'after'}-dashboard-${width}.png`)});
    }
    console.log(width,key,JSON.stringify(samples.map(({x,y,visible,hit})=>({x,y,visible,hit}))));
    return samples[0];
   }
   const initial=await stage('dashboard',0);await nav('orders').click();const orderAnchor=await stage('orders',1);
   await nav('board').click();const boardAnchor=await stage('board',2);
   await page.getByRole('button',{name:'New order',exact:true}).click();const formAnchor=await stage('new-order',3);
   if(!before){for(const a of [orderAnchor,boardAnchor,formAnchor])assert.ok(closeEnough(a.x,initial.x)&&closeEnough(a.y,initial.y),'Anchor unchanged across views');
    const field=view.locator('input:not([type=hidden]):not([disabled])').first();await field.scrollIntoViewIfNeeded();await field.focus();assert.ok(await launcher.isVisible(),'Normal field focus does not hide launcher');
    if(width<768){
      // Simulate only visualViewport height change for a raised mobile keyboard.
      // A normal focus alone must never suppress the button.
      await page.evaluate(()=>{const v=window.visualViewport;Object.defineProperty(v,'height',{configurable:true,get:()=>innerHeight-260});v.dispatchEvent(new Event('resize'));});
      await page.locator('[data-assistant-keyboard="true"]').waitFor();assert.equal(await launcher.isVisible(),false);
      await page.evaluate(()=>{const v=window.visualViewport;delete v.height;v.dispatchEvent(new Event('resize'));});
      await page.locator('[data-assistant-keyboard="true"]').waitFor({state:'hidden'});await launcher.waitFor({state:'visible'});
    }
    await page.keyboard.press('Tab');await launcher.focus();await page.keyboard.press('Enter');const dialog=page.getByRole('dialog',{name:'Ask Sewsiness'});await dialog.waitFor();assert.ok(await dialog.getByRole('button',{name:'Close assistant'}).evaluate(e=>e===document.activeElement));await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});await page.waitForFunction(()=>document.activeElement===document.querySelector('[data-studio-assistant-launcher]'));
    // Closing via the visible button must restore the same launcher too, without
    // scrolling the workspace or remounting its stable anchor.
    const initialScroll=await page.locator('[data-workspace-main]').evaluate(el=>el.scrollTop);
    await page.keyboard.press('Enter');await dialog.waitFor();await dialog.getByRole('button',{name:'Close assistant'}).click();await dialog.waitFor({state:'hidden'});
    await page.waitForFunction(()=>document.activeElement===document.querySelector('[data-studio-assistant-launcher]'));
    assert.equal(await page.locator('[data-workspace-main]').evaluate(el=>el.scrollTop),initialScroll);
    assert.equal(await launcher.evaluate(el=>el===window.__launcherNode),true);
    if(width<1024){const menu=page.getByRole('button',{name:'Workspace menu',exact:true});await menu.click();await page.locator('[data-workspace-menu]').waitFor();assert.equal(await launcher.isVisible(),false);await page.getByRole('button',{name:'Close workspace menu'}).click();await launcher.waitFor({state:'visible'});assert.equal(await page.locator('[data-workspace-bottom-nav] [data-nav-destination]').count(),5);}
    else {const toggle=page.getByRole('button',{name:'Collapse sidebar',exact:true});await toggle.click();await page.getByRole('button',{name:'Expand sidebar',exact:true}).waitFor();const b=await launcher.boundingBox();assert.ok(closeEnough(b.x,initial.x)&&closeEnough(b.y,initial.y));await page.getByRole('button',{name:'Expand sidebar',exact:true}).click();}
    const dialogBox=await launcher.boundingBox();assert.ok(closeEnough(dialogBox.x,initial.x)&&closeEnough(dialogBox.y,initial.y));
   }
   assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);
  }finally{await page.close();}
 }
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
