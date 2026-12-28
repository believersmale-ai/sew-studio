// The launcher icons retain the existing icon source. Replace only generated
// splash bitmaps, using the original transparent emblem (no background removal).
const fs = require("node:fs/promises");
const path = require("node:path");
const sharp = require("sharp");
const mobile = path.resolve(__dirname, "..");
const source = path.join(mobile, "../public/brand/sewsiness-mark.png");
async function emblem(size) {
  const logo = await sharp(source).resize({ width: Math.round(size * .40), height: Math.round(size * .78), fit: "inside" }).png().toBuffer();
  return sharp({create:{width:size,height:size,channels:4,background:"#00000000"}})
    .composite([{ input: logo, gravity: "center" }]).png().toBuffer();
}
async function refine(file) {
  const {width,height} = await sharp(file).metadata();
  const art = await emblem(Math.round(Math.min(width,height) * .42));
  const output = await sharp({create:{width,height,channels:4,background:"#580f2b"}})
    .composite([{input:art,gravity:"center"}]).png().toBuffer();
  await fs.writeFile(file,output);
}
async function main() {
  const platform = process.argv[2];
  if (!["--android","--ios"].includes(platform)) throw Error("Specify --android or --ios.");
  if (platform === "--android") {
    const res = path.join(mobile,"android/app/src/main/res");
    let count = 0;
    for (const dir of await fs.readdir(res)) {
      if (!/^drawable(?:-|$)/.test(dir)) continue;
      const file = path.join(res,dir,"splash.png");
      try { await fs.access(file); } catch { continue; }
      await refine(file);
      count++;
    }
    if (!count) throw Error("No generated Android splash files found.");
    const target = path.join(res,"drawable-nodpi");
    await fs.mkdir(target,{recursive:true});
    // Android 12 system launch applies a circular mask; modest padding keeps
    // the original emblem entirely within that mask.
    const art = await emblem(256);
    await sharp({create:{width:384,height:384,channels:4,background:"#00000000"}})
      .composite([{input:art,gravity:"center"}]).png().toFile(path.join(target,"studio_launch_emblem.png"));
  } else {
    const dir = path.join(mobile,"ios/App/App/Assets.xcassets/Splash.imageset");
    const files = (await fs.readdir(dir)).filter(name => /^Default@.*\.png$/.test(name));
    if (!files.length) throw Error("No generated iOS splash files found.");
    for (const name of files) await refine(path.join(dir,name));
  }
}
if (require.main === module) main().catch(e => { console.error(e); process.exitCode = 1; });
module.exports = { emblem, refine };
