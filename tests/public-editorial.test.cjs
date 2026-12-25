const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');

test('editorial enhancement retains all original configurable image bindings and photo chapters', () => {
  const home = read('src/app/page.tsx');
  for (const marker of [
    'studioImage={home.heroImage}', 'studioImageAlt={home.heroImageAlt}',
    'src={home.whoImage}', 'alt={home.whoImageAlt}', 'src={home.tryImage}',
    'src={home.closingImage}', '<FeaturedAteliers />', '<CostBars />',
    '<ExampleQuote />', '<StagePills />', '<ShoppingTicks />', '<Sparkline />',
    '<StockGauges />', 'home.promises.map', 'home.whoParagraphs.map',
    'home.productGroups.map', 'href={p.href}', 'courses.map',
    'href={createStudio}', '/ready-to-wear/track',
  ]) assert.ok(home.includes(marker), marker);
  const chapters = read('src/components/site/AtelierStory.tsx');
  for (const original of ['/site/hero.webp', '/site/maker.webp', '/site/thread.webp', 'studioImage', 'aria-pressed={chapter === i}']) {
    assert.ok(chapters.includes(original), original);
  }
  const story = read('src/app/our-story/page.tsx');
  assert.ok(story.includes('src={story.image}'));
  assert.ok(story.includes('story.gallery.map'));
  assert.ok(story.includes('<ReactMarkdown>{story.body}</ReactMarkdown>'));
  assert.ok(read('src/app/academy/page.tsx').includes('<CourseCover course={c}'));
});

test('supplemental photos are local WebP, bounded, lazy, and accessible', () => {
  const dir = path.join(root, 'public/site/editorial');
  const files = fs.readdirSync(dir);
  assert.deepEqual(files.sort(), ['academy.webp','costing.webp','fittings.webp','materials.webp','resources.webp','story.webp']);
  let bytes = 0;
  for (const file of files) {
    const data = fs.readFileSync(path.join(dir, file));
    assert.equal(data.toString('ascii', 0, 4), 'RIFF');
    assert.equal(data.toString('ascii', 8, 12), 'WEBP');
    assert.ok(data.length < 75_000);
    bytes += data.length;
  }
  assert.ok(bytes < 200_000);
  const photo = read('src/components/site/EditorialPhoto.tsx');
  assert.ok(photo.includes('loading="lazy"'));
  assert.ok(photo.includes('decoding="async"'));
  assert.ok(photo.includes('alt={photo.alt}'));
  assert.ok(photo.includes('src={`/site/editorial/${name}.webp`}'));
  assert.ok(!photo.includes('https://'));
  assert.ok(read('docs/public-editorial-photos.md').includes('https://www.pexels.com/license/'));
});

test('scroll effects are progressively enhanced and motion-preference aware', () => {
  const css = read('src/components/site/editorial-motion.module.css');
  assert.ok(css.includes('prefers-reduced-motion: no-preference'));
  assert.ok(css.includes('data-editorial-entered="true"'));
  assert.ok(css.includes('--editorial-scroll-progress'));
  assert.ok(css.includes('--editorial-photo-shift'));
  assert.ok(css.includes('--editorial-photo-scale'));
  assert.ok(css.includes('44px'));
  assert.ok(css.includes('1050ms'));
  assert.ok(read('src/components/site/AtelierStory.tsx').includes('data-editorial-frame'));
  assert.ok(read('src/components/site/EditorialPhoto.tsx').includes('data-editorial-frame'));
  const scroll = read('src/components/site/EditorialScroll.tsx');
  assert.ok(scroll.includes('passage * 2 - 1'));
  assert.ok(scroll.includes('requestAnimationFrame(update)'));
  assert.ok(scroll.includes('passive: true'));
  assert.ok(scroll.includes('preference.matches'));
  assert.ok(!scroll.includes('preventDefault'));
  assert.ok(read('src/components/site/EditorialScroll.tsx').includes('IntersectionObserver'));
  assert.ok(!/opacity:\s*0\s*[;}]/.test(css), 'content is not hidden');
  assert.ok(css.includes('pointer-events: none'));
  assert.ok(read('src/components/site/SiteShell.tsx').includes('aria-hidden="true" data-editorial-progress className={motion.progress}'));
});


test('all five additional owner photographs are retained as supplemental assets', () => {
  const files = fs.readdirSync(path.join(root,'public/site/owner-editorial')).sort();
  assert.deepEqual(files,['atelier-tablet.webp','digital-planning.webp','fabric-rolls.webp','garment-review.webp','printed-textiles.webp']);
  const total=files.reduce((sum,name)=>sum+fs.statSync(path.join(root,'public/site/owner-editorial',name)).size,0);
  assert.ok(total<250000);
  const photos=read('src/components/site/OwnerEditorialPhoto.tsx');
  for (const name of files.map(name=>name.replace('.webp',''))) assert.ok(photos.includes('name="'+name+'"'));
  assert.ok(photos.includes('not a Sewsiness screen'));
  assert.ok(photos.includes('loading="lazy"'));
  const home=read('src/app/page.tsx');
  assert.ok(home.includes('<StudioWorkPhotos />'));
  assert.ok(home.includes('<FabricDetails />'));
  assert.ok(home.includes('<StockGauges />'));
});

test('authentic Design Planner showcase preserves the reference photo and uses a bounded local sample', () => {
  const source = read('src/components/site/OwnerEditorialPhoto.tsx');
  const image = fs.readFileSync(path.join(root,'public/site/design-planner-sample.png'));
  assert.equal(image.subarray(1,4).toString(),'PNG');
  assert.equal(image.readUInt32BE(16),1440);
  assert.equal(image.readUInt32BE(20),1010);
  assert.ok(image.length < 220000);
  for (const label of ['data-studio-planner-showcase','data-studio-planner-screen','Actual Sewsiness Design Planner · sample garment and measurements','Design before you sew.','name="atelier-tablet"','name="garment-review"','name="digital-planning"','not a Sewsiness screen']) assert.ok(source.includes(label),label);
  assert.ok(source.indexOf('data-studio-planner-screen') < source.indexOf('name="digital-planning"'));
});

test('public-site upgrade keeps the original editorial chapters, registration CTA and customer tools', () => {
  const home=read('src/app/page.tsx');
  assert.ok(home.indexOf('href={createStudio}') < home.indexOf('<AtelierStory studioImage'), 'Studio registration is visible before the hero photo on mobile');
  for(const file of ['src/components/shop/ReadyToWearStore.tsx','src/components/shop/ReadyToWearTracking.tsx','src/components/shop/ReadyToWearPaymentResult.tsx','src/app/verify-certificate/page.tsx']){
    const s=read(file);assert.ok(s.includes('<BrandLogo'));assert.ok(s.includes('aria-label="Sewsiness home"'));
  }
  assert.ok(read('src/components/shop/ReadyToWearTracking.tsx').includes('"/api/ready-to-wear/track"'));
  assert.ok(read('src/components/shop/ReadyToWearPaymentResult.tsx').includes('"/api/ready-to-wear/payments/verify"'));
  assert.ok(read('src/app/verify-certificate/page.tsx').includes('"/api/public/academy/certificates/verify?code="'));
});

test("homepage gateway retains existing sections, source values and exact deep links",()=>{
  const home=read('src/app/page.tsx');
  for(const id of ['shop','who','app','training','products','contact','get-started'])assert.ok(home.includes('<HomeDisclosure id="'+id+'"'),id);
  for(const field of ['heroHeadline','heroText','heroPrimaryCta','heroSecondaryCta','heroNote','heroImage','heroImageAlt','promises','whoHeading','whoParagraphs','whoBadge','whoImage','whoImageAlt','audience','missionTitle','mission','visionTitle','vision','appHeading','appIntro','features','tryBadge','tryHeading','tryText','tryCta','tryImage','academyBadge','academyHeading','academyText','academyCta','productsHeading','productsIntro','productGroups','contactHeading','contactText','contactWhatsappCta','contactCommunityCta','closingHeading','closingCta','closingImage'])assert.ok(home.includes('home.'+field),field);
  for(const route of ['/#app','/academy','/ready-to-wear','/#products','/#contact','/academy/me','/academy/verify','/ready-to-wear/track','/our-story','/products/studio-systems'])assert.ok(home.includes('"'+route+'"'),route);
  const disclosure=read('src/components/site/HomeDisclosure.tsx');
  assert.ok(disclosure.includes('<details data-home-disclosure'));
  assert.ok(disclosure.includes('<summary'));
  assert.ok(disclosure.includes('{children}'));
  const fragments=read('src/components/site/SiteFragmentLanding.tsx');
  assert.ok(fragments.includes('disclosure.open = true'));
  assert.ok(fragments.includes('hashchange'));
  assert.ok(!fragments.includes('preventDefault'));
  const ateliers=read('src/components/site/FeaturedAteliers.tsx');
  assert.ok(ateliers.includes('listPublicAteliers(3, "recent")'));
  assert.ok(ateliers.includes('preview_product_id'));
  assert.ok(ateliers.includes('ShopGatewayPhoto'));
});
