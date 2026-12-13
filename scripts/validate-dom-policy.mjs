import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (relativePath) => readFileSync(path.join(root, relativePath), 'utf8');
const failures = [];

function assert(condition, message) {
  if (!condition) failures.push(message);
}

const header = read('src/components/Header.astro');
const headerScript = read('public/js/header.js');
const languageTrees = header.match(/class="lang-dropdown-container\b/g) ?? [];

assert(languageTrees.length === 1, `Header must contain exactly one language tree; found ${languageTrees.length}.`);
assert(header.includes('id="header-menu-data"'), 'Header must keep one serialized secondary-menu data source.');
assert(headerScript.includes('function renderMenuContent(') && header.includes("runtimeAssetUrl('header')"), 'Header secondary menus must remain interaction-rendered.');
assert(!header.includes('productsMenu?.children'), 'Products mega-menu tree must not be server-rendered.');
assert(!header.includes('eyewearMenu?.children'), 'Eyewear mega-menu tree must not be server-rendered.');
assert(!header.includes('blogMenu?.children'), 'Blog mega-menu tree must not be server-rendered.');
assert(!header.includes('new ResizeObserver(updateHint)'), 'Hidden language menus must not trigger layout measurement during page initialization.');
assert(!header.includes('Initial check: batch read'), 'Language-menu scroll hints must be measured only after interaction.');

const homeCardFiles = [
  'src/components/collection/home/Materials.astro',
  'src/components/collection/home/Construction.astro',
  'src/components/collection/home/S03_FrameShape.astro',
  'src/components/collection/home/S04_FrameStyle.astro',
  'src/components/collection/home/S05_Frame_Color.astro',
  'src/components/collection/home/S06_FrameSurfaceFinish.astro',
];

for (const file of homeCardFiles) {
  const source = read(file);
  assert(source.includes('contain-below-fold--lg'), `${file} must defer below-the-fold layout and paint work.`);
  const grid = source.match(/<(MaterialCards|ConstructionCells) materials=\{materials\} prefix=\{prefix\}/);
  assert(grid, `${file} must pass the localized items and URL prefix to the card renderer.`);
  if (!grid) continue;
  const cards = read(`src/components/collection/home/${grid[1]}.astro`);
  assert(cards.includes('m.points?.map(') && !cards.includes("m.points?.join(' · ')"),
    `${file} must render each feature as an independently interactive item.`);
  assert(/<li class="(?:mat|con)-point(?: |")/.test(cards), `${file} must retain the interactive point hooks.`);
}

const astroConfig = read('astro.config.mjs');
assert(astroConfig.includes("inlineStylesheets: 'auto'"), 'Astro must inline small CSS chunks while keeping the main critical bundle external.');

const technicalSpecs = read('src/components/product/S04_ProductHighlights.astro');
assert(
  /@media \(max-width: 1023px\)[\s\S]*?\.product-highlights-content\s*\{\s*display:\s*block;/.test(technicalSpecs),
  'Product highlights must leave desktop grid placement on tablet and phone viewports.',
);
assert(
  /\.product-highlights-content > h2:nth-of-type\(2\)\s*\{\s*display:\s*block;/.test(technicalSpecs),
  'The Perfect For heading must be explicitly visible on tablet and phone viewports.',
);
assert(
  /@media \(min-width: 640px\) and \(max-width: 1023px\)[\s\S]*?grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\);/.test(technicalSpecs),
  'The Perfect For list must retain its two-column tablet layout.',
);

// VJT injects consented Visitor/Session/Step fields only into POST forms so
// search GET requests never leak analytics context into their URLs. These two
// AJAX inquiry forms must therefore declare their real transport explicitly;
// an omitted method defaults to GET in the DOM and silently drops attribution.
const inquiryForm = read('src/components/InquiryForm.astro') + '\n' + read('public/js/inquiry-form.js');
const inquiryFormLoader = read('src/components/InquiryFormLazy.astro') + '\n' + read('src/components/InquiryCampaignContext.astro');
const notFoundPage = read('src/components/pages/NotFoundPage.astro');
assert(
  /<form\s+id="inquiry-form"\s+method="post"\s+action="\/send-mail\.php"\s+data-astro-reload\b/.test(inquiryForm),
  'Inquiry form must explicitly POST to /send-mail.php so VJT context reaches the successful Core outcome, and keep data-astro-reload so ClientRouter never intercepts a native fallback POST.',
);
assert(
  /<form\s+id="rescue-form"\s+method="post"\s+action="\/send-mail\.php"\s+data-astro-reload\b/.test(notFoundPage),
  '404 rescue form must explicitly POST to /send-mail.php so VJT context reaches the successful Core outcome, and keep data-astro-reload so ClientRouter never intercepts a native fallback POST.',
);
assert(
  inquiryForm.includes("'vjt_utm_content', 'vjt_utm_term', 'vjt_journey_step'"),
  'Inquiry consent withdrawal cleanup must remove the Journey step with the other VJT fields.',
);
assert(
  inquiryFormLoader.includes("import InquiryForm from './InquiryForm.astro';")
    && inquiryFormLoader.includes('<InquiryForm'),
  'Inquiry form loader must render the form with the page instead of fetching a separate HTML fragment.',
);
assert(
  !inquiryFormLoader.includes('fetch(') && !inquiryFormLoader.includes('innerHTML'),
  'Inquiry form loader must not use a second request or dynamic HTML injection.',
);

// The consent record is changed only by ConsentController's locked write
// protocol. A direct write elsewhere could revive a withdrawn consent cycle or
// overwrite another tab's newer choice.
const consentWriter = 'src/components/ConsentController.astro';
const directConsentWrite = /setItem\(\s*['"]cookie-consent['"]|setItem\(\s*(?:KEY|STORAGE_KEY)\b/;
const scanned = [];
(function scan(relativeDir) {
  for (const name of readdirSync(path.join(root, relativeDir))) {
    const relativePath = path.posix.join(relativeDir, name);
    if (statSync(path.join(root, relativePath)).isDirectory()) {
      if (!['node_modules', 'media', 'pagefind'].includes(name)) scan(relativePath);
    } else if (/\.(astro|js|mjs|ts)$/.test(name)) {
      scanned.push(relativePath);
    }
  }
})('src');
(function scanPublic(relativeDir) {
  for (const name of readdirSync(path.join(root, relativeDir))) {
    const relativePath = path.posix.join(relativeDir, name);
    if (statSync(path.join(root, relativePath)).isDirectory()) {
      if (!['media', 'pagefind', 'assets'].includes(name)) scanPublic(relativePath);
    } else if (/\.js$/.test(name)) {
      scanned.push(relativePath);
    }
  }
})('public');
for (const relativePath of scanned) {
  if (relativePath === consentWriter) continue;
  assert(
    !directConsentWrite.test(read(relativePath)),
    `${relativePath} writes the consent record directly; use window.__kssmiConsent.set() (ConsentController).`,
  );
}
assert(
  read(consentWriter).includes("locks.request(LOCK_STATE, { mode: 'exclusive' }"),
  'ConsentController must write the consent record inside the exclusive state lock.',
);

if (failures.length) {
  console.error('DOM policy validation failed:');
  failures.forEach((failure) => console.error(`- ${failure}`));
  process.exit(1);
}

console.log('DOM policy validation passed: Header trees, home cards, and inquiry attribution form contracts are intact.');
