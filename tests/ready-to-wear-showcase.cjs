const { dismissSeasonalGreeting } = require("./fixture-dismiss-new-year.cjs");
// Requires a migrated disposable rtw_showcase_fixture database and a local app.
// Customer details and both payment flows are simulated; no real checkout calls.
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { chromium } = require("playwright");
const { Pool } = require("pg");

const base = new URL(process.env.RTW_PREVIEW_URL || "http://127.0.0.1:3100");
const db = new URL(process.env.RTW_TEST_DB);
const local = ["127.0.0.1", "localhost", "[::1]"];
assert.ok(local.includes(base.hostname) && local.includes(db.hostname) && db.pathname === "/rtw_showcase_fixture");
const pool = new Pool({ connectionString: db.href });
const shops = [];

async function atelier(name, {stock=3,published=true,archived=false,suspended=false}={}) {
  const id=randomUUID(),productId=randomUUID(),variantId=randomUUID();
  shops.push(id);
  await pool.query("insert into public.shops(id,name,slug,suspended_at) values($1,$2,$4,case when $3 then now() else null end)",[id,name,suspended,id]);
  await pool.query(`insert into public.rtw_products(id,shop_id,title,description,price,image_url,gallery_images,published,archived_at)
    values($1,$2,'Burgundy evening dress','An embroidered ready-to-wear dress.',450,'/site/gown.webp','["/site/thread.webp"]'::jsonb,$3,case when $4 then now() else null end)`,[productId,id,published,archived]);
  await pool.query("insert into public.rtw_variants(id,product_id,size,color,stock) values($1,$2,'M','Burgundy',$3)",[variantId,productId,stock]);
  return {id,productId,variantId};
}

(async () => {
  const browser = await chromium.launch({ executablePath:process.env.RTW_CHROMIUM || undefined });
  try {
    const published=await atelier("Sample Atelier");
    await atelier("Linen Studio");
    for(const [name,settings] of [["Draft Studio",{published:false}],["Sold-out Studio",{stock:0}],["Archived Studio",{archived:true}],["Suspended Studio",{suspended:true}]]){
      await atelier(name,settings);
    }
    for(const width of [390,1280]){
      const page=await browser.newPage({viewport:{width,height:900},reducedMotion:"reduce",serviceWorkers:"block"});await dismissSeasonalGreeting(page);
      page.setDefaultTimeout(15_000);
      const captured={orders:[],manual:[],paystack:[]};
      const shopPath=`/api/ready-to-wear/shop/${published.id}`;
      try {
        await page.route("**/*",async route=>{
          const req=route.request(), url=new URL(req.url());
          if(url.origin!==base.origin)return route.abort();
          if(url.pathname===shopPath && req.method()==="GET" && width===1280){
            const actual=await route.fetch(), json=await actual.json();
            return route.fulfill({response:actual,json:{...json,checkoutEnabled:true}});
          }
          if(req.method()==="POST"){
            if(url.pathname===shopPath){
              captured.orders.push(req.postDataJSON());
              return route.fulfill({status:201,json:{orderId:"sample-order",total:"900.00"}});
            }
            if(url.pathname==="/api/ready-to-wear/payments/manual"){
              captured.manual.push(req.postDataJSON());return route.fulfill({json:{ok:true}});
            }
            if(url.pathname==="/api/ready-to-wear/payments/initialize"){
              captured.paystack.push(req.postDataJSON());
              return route.fulfill({json:{authorizationUrl:new URL("/mock-payment",base).href}});
            }
            return route.abort();
          }
          if(url.pathname==="/mock-payment") return route.fulfill({body:"Mock Paystack checkout"});
          return ["GET","HEAD"].includes(req.method())?route.continue():route.abort();
        });
        await page.goto(base.href);
        await page.locator("#shop > details > summary").click();
        const showcase=page.getByRole("region",{name:"Shop by atelier"});
        const advertised=showcase.getByRole("link",{name:/Sample Atelier.*Shop collection/});
        assert.equal(await advertised.getAttribute("href"),`/ready-to-wear/${published.id}`);
        await showcase.getByRole("link",{name:/Linen Studio.*Shop collection/}).waitFor();
        for (const name of ["Draft Studio","Sold-out Studio","Archived Studio","Suspended Studio"]) {
          assert.equal(await showcase.getByText(name,{exact:true}).count(),0);
        }
        if(width===390 && process.env.RTW_PREVIEW_DIR){
          await showcase.scrollIntoViewIfNeeded();
          await showcase.locator("img").evaluateAll(async images=>Promise.all(images.map(image=>image.decode())));
          await showcase.screenshot({path:`${process.env.RTW_PREVIEW_DIR}/Sewsiness-Shop-by-Atelier.png`,animations:"disabled"});
        }
        const homepageImage=showcase.getByRole("link",{name:"Order Burgundy evening dress from Sample Atelier"});
        assert.equal(await homepageImage.getAttribute("href"),`/ready-to-wear/${published.id}?product=${published.productId}`);
        await homepageImage.click();
        const order=page.getByRole("dialog",{name:"Order ready to wear"});
        await order.waitFor({state:"visible"});
        await page.keyboard.press("Escape");
        await order.waitFor({state:"hidden"});
        assert.equal(captured.orders.length,0,"Opening a photo must never place an order");
        await page.goto(new URL("/ready-to-wear",base).href);
        const catalogueImage=page.getByRole("link",{name:"Order Burgundy evening dress from Sample Atelier"});
        assert.equal(await catalogueImage.getAttribute("href"),`/ready-to-wear/${published.id}?product=${published.productId}`);
        await catalogueImage.click();
        await order.waitFor({state:"visible"});
        await page.keyboard.press("Escape");
        await order.waitFor({state:"hidden"});
        await page.goto(new URL(`/ready-to-wear/${published.id}`,base).href);
        await page.getByRole("heading",{name:"Sample Atelier",exact:true}).waitFor();
        const card=page.getByRole("button",{name:"Order now",exact:true}).first();
        const photo=page.getByRole("button",{name:"Order Burgundy evening dress",exact:true});
        await photo.click();
        await order.waitFor({state:"visible"});
        await page.keyboard.press("Escape");
        await order.waitFor({state:"hidden"});
        await photo.and(page.locator(":focus")).waitFor({state:"visible",timeout:5000});
        assert.equal(captured.orders.length,0);
        await card.click();
        await order.waitFor({state:"visible"});
        await page.keyboard.press("Escape");
        await order.waitFor({state:"hidden"});
        await card.and(page.locator(":focus")).waitFor({state:"visible",timeout:5000});
        await card.click();
        await order.getByText("Photos & item details",{exact:true}).click();
        await order.getByRole("button",{name:"View photograph 2"}).click();
        await order.getByRole("img",{name:"Burgundy evening dress view 2"}).waitFor();
        await order.getByText("Photos & item details",{exact:true}).click();
        await order.getByLabel("Size and colour").selectOption(published.variantId);
        await order.getByLabel("Quantity").fill("2");
        await order.getByText("GHS 900.00",{exact:true}).waitFor();
        assert.ok(await order.evaluate(el=>el.scrollWidth<=el.clientWidth+1),"No horizontal overflow in checkout");
        if(width===390){
          assert.equal(await order.getByRole("radio",{name:/Paystack/}).count(),0);
          if(process.env.RTW_PREVIEW_DIR) await page.screenshot({path:`${process.env.RTW_PREVIEW_DIR}/Sewsiness-Ready-to-Wear-Checkout.png`,animations:"disabled"});
        } else {
          await order.getByRole("radio",{name:/Paystack/}).check();
          assert.ok(await order.getByLabel("Email",{exact:true}).evaluate(el=>el.required));
          await order.getByLabel("Email",{exact:true}).fill("sample@example.test");
        }
        await order.getByLabel("Full name").fill("Sample Shopper");
        await order.getByLabel("Phone / WhatsApp").fill("0240000000");
        await order.getByLabel("Delivery address").fill("Sample delivery street");
        await order.getByLabel("City / town").fill("Accra");
        if(width===390){
          await order.getByRole("button",{name:"Place order",exact:true}).click();
          await page.getByText(/Order sample-order placed/).waitFor();
          await page.getByLabel("Transaction reference").fill("TEST-REF");
          await page.getByRole("button",{name:"Submit for verification"}).click();
          await page.getByText(/Payment reference received/).waitFor();
          assert.equal(captured.manual[0].reference,"TEST-REF");
        } else {
          await order.getByRole("button",{name:"Continue to Paystack"}).click();
          await page.getByText("Mock Paystack checkout").waitFor();
          assert.equal(captured.paystack[0].orderId,"sample-order");
        }
        assert.equal(captured.orders.length,1);
        assert.equal(captured.orders[0].quantity,2);
        assert.equal(captured.orders[0].expectedUnitMinor,45000);
        assert.equal(captured.orders[0].paymentMethod,width===390?"manual":"paystack");
        console.log(`${width}px: published atelier opens its shop, checkout total and payment handoff passed`);
      } finally { await page.close(); }
    }
  } finally {
    await browser.close();
    if (shops.length) await pool.query("delete from public.shops where id=any($1::uuid[])",[shops]);
    await pool.end();
  }
})().catch(error=>{console.error(error);process.exitCode=1});
