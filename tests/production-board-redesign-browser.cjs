const { dismissSeasonalGreeting } = require("./fixture-dismiss-new-year.cjs");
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
 try {
  for(const [width,height,label,readOnly] of [[320,850,'Small-phone',false],[390,844,'Phone',false],[800,1024,'Tablet',false],[1440,900,'Laptop',false],[1780,1000,'Desktop',false],[390,844,'Staff-readonly',true]]){
    if(process.env.BOARD_TEST_ONLY&&process.env.BOARD_TEST_ONLY!==label)continue;
    const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce',serviceWorkers:'block'});await dismissSeasonalGreeting(page);
    let requestMove=null;
    const currentUser=readOnly?{...user,role:"staff"}:user;
    const currentAccess=readOnly?{...access,board:{view:true,edit:false},payments:{view:false,edit:false}}:access;
    const currentOrders=readOnly?orders.map(({sellingPrice,payments,...o})=>o):orders;
    await page.route('**/*',async route=>{
      const req=route.request(),u=new URL(req.url());
      if(u.origin!==base.origin)return route.abort();
      if(req.method()==="PATCH"&&u.pathname.startsWith("/api/orders/")){
       requestMove={path:u.pathname,scope:u.searchParams.get("scope"),body:req.postDataJSON()};return route.fulfill({status:409,json:{error:"Quality inspection failed. Correct defects before release."}});
      }
      if(!['GET','HEAD'].includes(req.method()))return route.abort();
      if(u.pathname==='/api/auth/me')return route.fulfill({json:{user:currentUser}});
      if(u.pathname==='/api/role-access')return route.fulfill({json:{role:currentUser.role,access:currentAccess,granted:[]}});
      if(u.pathname==='/api/orders')return route.fulfill({json:currentOrders});
      if(u.pathname.startsWith('/api/'))return route.fulfill({json:fixtures[u.pathname]??[]});
      return route.continue();
    });
    await page.goto(new URL('/app',base).href);await page.addStyleTag({content:"nextjs-portal{display:none!important}"});
    if(!readOnly)await page.getByRole('heading',{name:'Dashboard',exact:true}).first().waitFor({timeout:90000});
    const board=width<1024?page.locator('[data-workspace-bottom-nav] [data-nav-destination="board"]'):page.getByRole('navigation',{name:'Primary',exact:true}).locator('[data-nav-destination="board"]');
    if(width===390&&!readOnly){
      const home=page.locator('[data-workspace-bottom-nav] [data-nav-destination="dashboard"]');
      for(const [key,label] of [["waiting","Waiting"],["garment","Garment Production"],["quality","Quality Control"],["done","Done"],["collected","Collected"]]){
        const summary=page.getByRole('heading',{name:'Production',exact:true}).locator('xpath=../..');
        await summary.getByRole('button',{name:new RegExp(label+'$')}).click();
        await page.locator('#board-col-'+key).waitFor({state:'visible'});
        assert.equal(await page.getByRole('group',{name:'Production stages'}).getByRole('button',{name:new RegExp('^'+label)}).getAttribute('aria-pressed'),'true');
        await home.click();await summary.waitFor();
      }
    }
    await board.waitFor({timeout:20000});await board.click();
    const grid=page.getByTestId('production-board-grid');await grid.waitFor({timeout:40000});
    const lanes=grid.locator(":scope > div");
    const visibleLanes=await lanes.evaluateAll(nodes=>nodes.filter(n=>getComputedStyle(n).display!=="none").length);
    const stageSelector=page.getByRole("group",{name:"Production stages"});
    const narrow=await stageSelector.isVisible();assert.equal(visibleLanes,narrow?1:5);
    const noPageClip=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));
    await noPageClip();
    if(narrow){await stageSelector.getByRole("button",{name:/Waiting/}).click();assert.equal(await grid.locator("#board-col-waiting").isVisible(),true);assert.equal(await grid.locator("#board-col-garment").isVisible(),false);await page.getByRole("button",{name:"Kente dress",exact:false}).first().waitFor();await stageSelector.getByRole("button",{name:/Garment Production/}).click();}
    await grid.locator("#board-col-garment").getByText("Sample Tailor",{exact:true}).first().waitFor();
    if(readOnly){
      await page.getByText("View only",{exact:true}).waitFor();assert.equal(await grid.getByRole("button",{name:/Drag .*to another stage/}).count(),0);assert.equal(await grid.locator("select").count(),0);assert.equal(await grid.getByText("Paid",{exact:true}).count(),0);
    }else{
      await grid.getByLabel("Set the stage for Burgundy evening gown").waitFor();
      if(width===390){await page.screenshot({path:"Board-Phone.png",fullPage:false});const select=grid.getByLabel("Set the stage for Burgundy evening gown");await select.selectOption("done");await page.getByText(/Quality inspection failed/).waitFor();assert.deepEqual(requestMove,{path:"/api/orders/demo-order-2",scope:"board",body:{productionStage:"Ready for Collection/Delivery"}});await grid.locator('#board-col-garment').getByRole("button",{name:"Burgundy evening gown",exact:true}).waitFor();}
    }
    await page.screenshot({path:width===390&&!readOnly?"Board-Quality-Blocked-Phone.png":`Board-${label}.png`,fullPage:false});
    await page.getByRole("button",{name:/^Filters/}).click();await page.getByLabel("Filter production priorities").waitFor();
    await page.getByLabel("Search production orders").fill("Tailored waistcoat");await page.getByRole("status").filter({hasText:"1 matching order"}).waitFor();await page.getByRole("button",{name:"Reset filters"}).click();
    if(width===390&&!readOnly){await page.getByRole("button",{name:"Close toast"}).click({timeout:1000}).catch(()=>{});await page.screenshot({path:"Board-Filters-Phone.png",fullPage:false});}
    const layouts=page.getByRole('group',{name:'Production layout'});
    await layouts.getByRole('button',{name:/^list$/i}).click();await page.locator("[data-production-register]").waitFor();await noPageClip();
    if(width===390&&!readOnly)await page.screenshot({path:"Board-List-Phone.png",fullPage:false});
    if(!readOnly){await layouts.getByRole('button',{name:/^quality$/i}).click();await page.getByText('Sample Tailor A',{exact:true}).filter({visible:true}).first().waitFor();assert.equal(await page.getByLabel("Search production orders").count(),0);await noPageClip();if(width===390||width===1440)await page.screenshot({path:`Board-Quality-${label}.png`,fullPage:false});}
    console.log(label,"visible lanes",visibleLanes,"no page clipping, filter and permission tests passed");await page.close();
  }
 } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
