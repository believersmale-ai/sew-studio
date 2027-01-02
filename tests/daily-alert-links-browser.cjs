const { dismissSeasonalGreeting } = require("./fixture-dismiss-new-year.cjs");
// Isolated browser fixture; intercept every API request, never mutate data.
const assert=require('node:assert/strict');
const { chromium }=require('playwright');
const { randomUUID }=require('node:crypto');
const url=new URL(process.env.STUDIO_TEST_URL||'http://127.0.0.1:3240');
assert.equal(url.hostname,'127.0.0.1');
const shopId=randomUUID(), outsider=randomUUID(), orderId=randomUUID(), fittingId=randomUUID(), taskId=randomUUID();
const settings={currency:'GHS',studioName:'Fixture studio'};
const owner={id:randomUUID(),shopId,role:'madam',fullName:'Fixture owner',email:'owner@example.invalid',shop:{id:shopId,name:'Fixture studio',plan:'enterprise',currency:'GHS'}};
const order={id:orderId,garmentDesign:'Selected garment fixture',customer:{id:randomUUID(),name:'Selected customer fixture'},status:'In Production',orderDate:'2026-12-24',sellingPrice:100,fabricCost:10,labourCost:20,payments:[],fittings:[],tasks:[]};
const fitting={id:fittingId,orderId,date:new Date(Date.now()+86400000).toISOString(),status:'Scheduled',order};
const task={id:taskId,title:'Selected task fixture',status:'To Do',priority:'Medium',dueDate:'2026-12-25'};
const otherTask={...task,id:randomUUID(),title:'Unrelated task fixture'};
const otherFitting={...fitting,id:randomUUID(),order:{...order,customer:{name:'Unrelated fitting fixture'}}};
const enabled={dashboard:true,orders:true,fittings:true,tasks:true},access=Object.fromEntries(Object.keys(enabled).map(key=>[key,{view:true,edit:true}]));
(async()=>{const browser=await chromium.launch({executablePath:process.env.STUDIO_TEST_CHROMIUM||undefined,args:['--no-sandbox']});try {
 for(const [kind,id,view,selected] of [
 ['order',orderId,'Orders','Selected garment fixture'],['fitting',fittingId,'Fittings','Selected customer fixture'],['task',taskId,'Tasks','Selected task fixture']]){
  const p=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'});await dismissSeasonalGreeting(p);
  p.setDefaultTimeout(25000);
  const calls=[];let session=owner;
  await p.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url()); if(u.origin!==url.origin)return route.abort();
   if(!['GET','HEAD'].includes(req.method()))return route.abort();
   if(!u.pathname.startsWith('/api/'))return route.continue();
   calls.push(u.pathname);
   const fixtures={'/api/auth/me':{user:session},'/api/menu-settings':enabled,'/api/role-access':{role:'madam',access},'/api/dashboard':{orders:[order],payments:[],fittings:[fitting,otherFitting],tasks:[task,otherTask],users:[],customers:[],settings},'/api/tasks':[task,otherTask],'/api/orders':[order],'/api/settings':settings,'/api/platform-settings':{},'/api/plan':{plan:'enterprise'},['/api/orders/'+orderId]:order};
   return route.fulfill({json:fixtures[u.pathname]??[]});
  });
  await p.goto(url.origin+'/app#attention='+kind+':'+shopId+':'+id);
  await p.getByText(selected,{exact:true}).first().waitFor();
  assert.equal(new URL(p.url()).hash,'');
  if(kind==='task')assert.equal(await p.getByText(otherTask.title,{exact:true}).count(),0);
  if(kind==='fitting')assert.equal(await p.getByText('Unrelated fitting fixture',{exact:true}).count(),0);
  if(kind!=='order'){await p.getByRole('button',{name:'Clear filters'}).click();await p.getByText(kind==='task'?otherTask.title:'Unrelated fitting fixture',{exact:true}).first().waitFor();}
  if(kind==='order')assert.ok(calls.includes('/api/orders/'+orderId));
  // Cross-studio link cannot fetch selected order or switch context.
  if(kind==='order'){
   session={...owner,shopId:outsider,shop:{...owner.shop,id:outsider}};await p.goto('about:blank');calls.length=0;
   await p.goto(url.origin+'/app#attention=order:'+shopId+':'+orderId);
   await p.getByText('Switch to the studio that received this alert, then reopen the link.').waitFor();
   assert.ok(!calls.includes('/api/orders/'+orderId));
  }
  await p.close();console.log(kind+' link opens exact authorized record; no write');
 }
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exit(1)});
