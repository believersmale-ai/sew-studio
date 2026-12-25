// Test real server-side role checks with synthetic local sessions. Never visit iZap/Meta.
const assert = require('node:assert/strict');
const { randomUUID, randomBytes, createHash } = require('node:crypto');
const { Pool } = require('pg');
const { chromium } = require('playwright');
const origin = new URL(process.env.STUDIO_TEST_URL || 'http://127.0.0.1:3240');
const db = new URL(process.env.RTW_TEST_DB || '');
assert.equal(origin.hostname, '127.0.0.1');
assert.equal(db.hostname, '127.0.0.1');
assert.equal(db.pathname, '/rtw_showcase_fixture');
const pool = new Pool({connectionString: db.href});
const users = [];
const path = '/admin/integrations/whatsapp';
const sha = v => createHash('sha256').update(v).digest('hex');
async function makeSession(kind, areas = []) {
  const id = randomUUID(), email = id + '@example.invalid', token = randomBytes(32).toString('base64url');
  await pool.query('insert into auth.users(id,email) values($1,$2)', [id,email]); users.push(id);
  if (kind !== 'member') await pool.query('insert into public.system_admins(id,email,full_name,is_super,areas,disabled_at) values($1,$2,\'Fixture admin\',$3,$4,$5)', [id,email,kind==='super',areas,kind==='disabled'?new Date():null]);
  await pool.query("insert into private.sessions(token_hash,user_id,expires_at) values($1,$2,now()+interval '1 day')", [sha(token),id]);
  return token;
}
(async()=>{
  let browser;
  try {
    browser = await chromium.launch({executablePath:process.env.STUDIO_TEST_CHROMIUM||undefined,args:['--no-sandbox']});
    for (const [kind,areas,allowed,width] of [['anonymous',[],false,390],['member',[],false,390],['academy',['academy'],false,390],['disabled',['integrations'],false,390],['delegated',['integrations'],true,390],['super',[],true,1440]]) {
      const context = await browser.newContext({viewport:{width,height:844},serviceWorkers:'block'});
      // Deny any external action or resource. No messages, login or setup outside fixture.
      await context.route('**/*',route=>new URL(route.request().url()).origin===origin.origin && ['GET','HEAD'].includes(route.request().method()) ? route.continue() : route.abort());
      if(kind!=='anonymous')await context.addCookies([{name:'sew_session',value:await makeSession(kind,areas),url:origin.origin,httpOnly:true,sameSite:'Lax'}]);
      const page=await context.newPage();
      const response = await page.goto(origin.origin + path);
      assert.equal(response.status(),200);
      if (allowed) {
        const link=page.getByRole('link',{name:'Connect WhatsApp in iZap'});
        await link.waitFor();
        assert.equal(await link.getAttribute('href'),'https://dash.izap.ai/login');
        assert.equal(await link.getAttribute('rel'),'noopener noreferrer');
        assert.equal(await link.getAttribute('referrerpolicy'),'no-referrer');
        await page.getByText('Verify in iZap',{exact:true}).waitFor();
        await page.getByText('Not configured',{exact:true}).waitFor();
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
        // The actual integrations page must expose the new route to the permitted role.
        const integrations = await page.goto(origin.origin+'/admin/integrations');
        assert.equal(integrations.status(),200);
        const entry=page.getByRole('link',{name:'Open WhatsApp setup'});
        await entry.waitFor();
        assert.equal(await entry.getAttribute('href'),path);
        await entry.click();
        await page.getByRole('link',{name:'Connect WhatsApp in iZap'}).waitFor();
      } else {
        await page.getByRole('heading',{name:'Integration administrator access required'}).waitFor();
        assert.equal(await page.getByRole('link',{name:'Connect WhatsApp in iZap'}).count(),0);
        assert.ok(!(await page.content()).includes('sewsinessapp@gmail.com'));
      }
      await context.close();
      console.log(kind + ': ' + (allowed?'setup accessible; correct public link and truthful status':'setup hidden'));
    }
  } finally {
    await browser?.close();
    if(users.length) await pool.query('delete from auth.users where id=any($1::uuid[])',[users]);
    await pool.end();
  }
})().catch(e=>{console.error(e);process.exit(1)});
