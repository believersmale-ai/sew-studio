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
  assert.ok(read('src/components/site/EditorialScroll.tsx').includes('IntersectionObserver'));
  assert.ok(!/opacity:\s*0\s*[;}]/.test(css), 'content is not hidden');
  assert.ok(css.includes('pointer-events: none'));
  assert.ok(read('src/components/site/SiteShell.tsx').includes('aria-hidden="true" data-editorial-progress className={motion.progress}'));
});
