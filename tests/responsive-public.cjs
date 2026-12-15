const { chromium } = require('playwright');
(async () => {
 const browser = await chromium.launch();
 const failures = [];
 try {
  for (const width of [320,360,390,414,768,1024,1280,1440,1920,2560]) {
   const page = await browser.newPage({viewport:{width,height:width<768?800:900}});
   try {
    for (const path of ['/', '/ready-to-wear', '/ready-to-wear/track']) {
     try {
      const response = await page.goto('https://sewsiness.com'+path,{waitUntil:'domcontentloaded',timeout:20000});
      await page.evaluate(()=>document.fonts.ready);
      const dimensions = await page.evaluate(()=>({viewport:document.documentElement.clientWidth,content:document.documentElement.scrollWidth}));
      if (!response?.ok() || dimensions.content>dimensions.viewport+2) failures.push({width,path,status:response?.status(),...dimensions});
      console.log(width,path,dimensions);
     } catch(error) { failures.push({width,path,error:String(error)}); }
    }
   } finally { await page.close(); }
  }
 } finally { await browser.close(); }
 if(failures.length){console.error(JSON.stringify(failures,null,2));process.exitCode=1;}
})().catch(error=>{console.error(error);process.exitCode=1;});
