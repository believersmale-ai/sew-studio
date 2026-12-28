const assert=require('node:assert/strict'),path=require('path');
const { chromium }=require(process.env.PLAYWRIGHT_MODULE||"playwright");
const base=new URL(process.env.STUDIO_TEST_URL||process.env.BROWSER_BASE_URL||"http://127.0.0.1:3279");
assert.equal(base.hostname,"127.0.0.1");
const name='Sample Atelier · demonstration';
const user={id:'demo-owner',role:'madam',fullName:'Sample Owner',email:'owner@example.invalid',shopId:'demo',shop:{id:'demo',name,currency:'GHS',plan:'enterprise'}};
const settings={studioName:name,currency:'GHS'};
const enabled={dashboard:true,orders:true,payments:true,customers:true,board:true,fittings:true,tasks:true};
const access=Object.fromEntries(Object.keys(enabled).map(x=>[x,{view:true,edit:true}]));
const items=[['Measurements consultation','Enquiry','Ama Example',null],['Kente dress','Confirmed','Adwoa Example',null],['Burgundy evening gown','In Production','Akos Example','Pattern Drafting'],['Tailored waistcoat','In Production','Kofi Example','Cutting'],['Linen occasion dress','In Production','Esi Example','Quality Check'],['Bridal reception dress','Ready','Abena Example','Ready for Collection/Delivery'],['Two-piece suit','Collected/Delivered','Kwame Example',null]];
const orders=items.map(([garmentDesign,status,customer,productionStage],idx)=>({id:'demo-order-'+idx,garmentDesign,status,customer:{id:'demo-customer-'+idx,name:customer},customerId:'demo-customer-'+idx,orderDate:'2026-12-20',createdAt:'2026-12-20T09:00:00Z',productionStartedAt:status==='In Production'?'2026-12-20T10:00:00Z':null,deliveryDate:'2026-12-28',productionStage,sellingPrice:650,fabricCost:230,labourCost:100,otherCost:30,priority:idx===2?'High':'Normal',payments:[],designImage:idx===2?'/site/gown.webp':undefined,productionLog:{},assignedStaffId:'demo-staff',assignedStaff:{id:'demo-staff',fullName:'Sample Tailor',role:'staff'},fittings:idx===2?[{id:'fitting-1',orderId:'demo-order-2',date:'2026-12-23T11:00:00Z',status:'Scheduled'}]:[]}));
const users=[{id:'demo-staff',fullName:'Sample Tailor',role:'staff',email:'staff@example.invalid'}],tasks=[{id:'demo-task',orderId:'demo-order-2',title:'Check lining',status:'Todo',priority:'Normal',createdAt:'2026-12-20',dueDate:'2026-12-24'}];
const fixtures={'/api/auth/me':{user},'/api/menu-settings':enabled,'/api/role-access':{role:'madam',access},'/api/dashboard':{orders,payments:[],fittings:[],tasks,users,customers:[],settings},'/api/settings':settings,'/api/platform-settings':{},'/api/orders':orders,'/api/users':users,'/api/tasks':tasks,'/api/plan':{plan:'enterprise'},'/api/quality-report':[{staff_id:'1',staff_name:'Sample Tailor A',inspected_orders:8,passed_orders:6,rework_orders:2,inspections:11,passed_inspections:7,repeat_inspections:3},{staff_id:'2',staff_name:'Sample Tailor B',inspected_orders:5,passed_orders:5,rework_orders:0,inspections:6,passed_inspections:6,repeat_inspections:1}]};


(async()=>{
 const browser=await chromium.launch({executablePath:process.env.STUDIO_TEST_CHROMIUM||process.env.CHROMIUM,args:["--no-sandbox","--disable-dev-shm-usage"]});
 try{
  for(const [width,height,label] of [[390,844,"Phone"],[800,1024,"Tablet"],[1440,900,"Laptop"]]){
   const page=await browser.newPage({viewport:{width,height},reducedMotion:"reduce",serviceWorkers:"block"});
   const order={...orders[4],status:"In Production",productionStage:"Quality Check",tasks:[],payments:[],fittings:[],customer:orders[4].customer};
   let certified=false,officer=false,certRequest=null;
   const quality={id:"11111111-1111-4111-8111-111111111111",outcome:"passed",inspector_name:"Sample Supervisor",created_at:"2027-01-10T11:00:00Z",checks:["Measurements and fit","Seams and stitching","Finishing and pressing","Fastenings and closures","Fabric condition and cleanliness","Design and client specifications"].map(label=>({label,result:"pass"})),notes:"Synthetic garment checked."};
   await page.route("**/*",async route=>{
    const req=route.request(),u=new URL(req.url());if(u.origin!==base.origin)return route.abort();
    if(u.pathname.endsWith("/quality-certification")){
      if(req.method()==="POST"){certRequest=req.postDataJSON();certified=true;return route.fulfill({status:201,json:{certified:true,release:false}});}
      return route.fulfill({json:{required:true,revision:"22222222-2222-4222-8222-222222222222",latest:{id:quality.id,outcome:"passed",inspector:quality.inspector_name,at:quality.created_at,current:true},certificate:certified?{approver:"Sample Owner",at:"2027-01-10T12:00:00Z",exceptionReason:null,valid:true}:null,canCertify:!certified,exceptionRequired:false}});
    }
    if(u.pathname.endsWith("/quality"))return route.fulfill({json:[quality]});
    if(u.pathname==="/api/quality-officers"){if(req.method()==="POST"){officer=true;return route.fulfill({json:{ok:true}});}return route.fulfill({json:{officers:[{id:"fixture-trainer",full_name:"Sample Supervisor",role:"trainer",grant_id:officer?"grant-fixture":null}]}});}
    if(u.pathname==="/api/orders/"+order.id)return route.fulfill({json:order});
    if(!["GET","HEAD"].includes(req.method()))return route.abort();
    if(u.pathname.startsWith("/api/"))return route.fulfill({json:fixtures[u.pathname]??[]});
    return route.continue();
   });
   await page.goto(new URL("/app",base).href);await page.addStyleTag({content:"nextjs-portal{display:none!important}"});
   const nav=width<1024?page.locator('[data-workspace-bottom-nav] [data-nav-destination="board"]'):page.getByRole('navigation',{name:"Primary",exact:true}).locator('[data-nav-destination="board"]');
   await nav.waitFor({timeout:30000});await nav.click();
   const grid=page.getByTestId('production-board-grid');await grid.waitFor({timeout:30000});
   const stages=page.getByRole('group',{name:'Production stages'});
   if(await stages.isVisible())await stages.getByRole('button',{name:/Quality Control/}).click();
   assert.ok(await grid.locator('#board-col-quality').isVisible());
   await page.getByRole("button",{name:"Linen occasion dress",exact:true}).click();
   await page.getByText("Quality inspections",{exact:true}).click();
   const cert=page.getByRole("region",{name:"Quality certification"});await cert.getByText("Awaiting certification",{exact:true}).waitFor();await cert.scrollIntoViewIfNeeded();
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await page.screenshot({path:`QC-${label}-Awaiting.png`});
   await cert.getByLabel("I reviewed this inspection and certify the garment.").check();await cert.getByRole("button",{name:"Certify quality"}).click();await cert.getByText("Certified",{exact:true}).waitFor();assert.equal(certRequest.confirm,true);await cert.scrollIntoViewIfNeeded();await page.screenshot({path:`QC-${label}-Certified.png`});
   await cert.getByRole("button",{name:"Quality officers"}).click();await cert.getByRole("button",{name:"Authorize",exact:true}).click();await cert.getByRole("button",{name:"Confirm",exact:true}).click();await cert.getByText("Trainer · Authorized",{exact:false}).first().waitFor({timeout:10000}).catch(()=>cert.getByText("trainer · Authorized",{exact:false}).waitFor());await cert.scrollIntoViewIfNeeded();if(label==="Phone")await page.screenshot({path:"QC-Officer-Phone.png"});
   console.log(label,"certification and officer fixture journey passed");await page.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
