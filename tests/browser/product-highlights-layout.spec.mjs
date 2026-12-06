import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

// Exercise the component's real CSS in a browser. No built site or live
// product edits are needed to cover incomplete authoring states.
const source = readFileSync(new URL('../../src/components/product/S04_ProductHighlights.astro', import.meta.url), 'utf8');
const css = source.match(/<style is:global>([\s\S]*?)<\/style>/)[1];

for (const width of [390, 768, 1440]) {
  for (const direction of ['ltr', 'rtl']) {
    test(`${width}px ${direction}: headings stay with their content as sections are added`, async ({ page }) => {
      await page.setViewportSize({ width, height: 1000 });
      for (const evidence of [false, true]) {
        for (const sections of [1, 2, 3]) {
          await page.setContent(`<style>${css}</style>
            <div dir="${direction}" class="product-highlights-content ${evidence ? 'has-evidence-videos' : ''}">
              <h2 data-feature-heading>Technical Features</h2>
              <ul data-features><li><strong>Frame</strong>Acetate frame</li></ul>
              ${sections >= 2 ? '<h2 data-audience-heading>Perfect For</h2><ul data-audiences><li>Eyewear Brands</li></ul>' : ''}
              ${sections === 3 ? '<h2 data-overview-heading>Overview</h2><p data-overview>Product summary.</p>' : ''}
              ${evidence ? '<div class="evidence-videos-slot" data-evidence>Reference videos</div>' : ''}
            </div>`);
          const before = async (a, b) => {
            const first = await page.locator(a).boundingBox();
            const second = await page.locator(b).boundingBox();
            expect(first, a).not.toBeNull();
            expect(second, b).not.toBeNull();
            expect(first.y + first.height, `${a} must precede ${b}`).toBeLessThanOrEqual(second.y + 1);
          };
          await before('[data-feature-heading]', '[data-features]');
          if (evidence) await before('[data-features]', '[data-evidence]');
          if (sections >= 2) {
            await before(evidence ? '[data-evidence]' : '[data-features]', '[data-audience-heading]');
            await before('[data-audience-heading]', '[data-audiences]');
          }
          if (sections === 3) {
            await expect(page.locator('[data-overview-heading]')).toBeVisible();
            await before('[data-audiences]', '[data-overview-heading]');
            await before('[data-overview-heading]', '[data-overview]');
          }
        }
      }
    });
  }
}

// Exercise the real page as well: CSS fixtures cannot catch a caller that
// enables a heading for only one SKU or drops localized Markdown content.
const locales = ['en', 'zh', 'it', 'es', 'fr', 'de', 'pt', 'ru', 'ja', 'tr', 'ar', 'hi', 'ko', 'ms', 'vi', 'jv', 'tg'];
for (const lang of locales) {
  test(`KAS-514 ${lang}: every authored heading is visible on mobile and desktop`, async ({ page }, testInfo) => {
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      return ['127.0.0.1', 'localhost'].includes(url.hostname) ? route.continue() : route.abort();
    });
    const markdown = readFileSync(new URL(`../../src/content/products/kas-514-acetate-sunglasses/kas-514-acetate-sunglasses.${lang}.md`, import.meta.url), 'utf8');
    const expectedHeadings = [...markdown.matchAll(/^## (.+)$/gm)].map(match => match[1]);
    expect(expectedHeadings).toHaveLength(3);
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      const response = await page.goto(`${lang === 'en' ? '' : `/${lang}`}/product/kas-514-acetate-sunglasses/`);
      expect(response.status()).toBe(200);
      const content = page.locator('#highlights-content');
      const headings = content.locator(':scope > h2');
      await expect(headings).toHaveText(expectedHeadings);
      for (const heading of await headings.all()) await expect(heading).toBeVisible();
      const geometry = await content.evaluate(element => {
        const rect = node => { const r = node.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; };
        const h = element.querySelectorAll(':scope > h2');
        const u = element.querySelectorAll(':scope > ul');
        const p = element.querySelector(':scope > p');
        return { audienceHeading: rect(h[1]), audiences: rect(u[1]), overviewHeading: rect(h[2]), overview: rect(p), paragraphMargin: getComputedStyle(p).marginBlockStart };
      });
      expect(geometry.audienceHeading.bottom).toBeLessThanOrEqual(geometry.audiences.top + 1);
      expect(geometry.audiences.bottom).toBeLessThanOrEqual(geometry.overviewHeading.top + 1);
      expect(geometry.overviewHeading.bottom).toBeLessThanOrEqual(geometry.overview.top + 1);
      expect(geometry.paragraphMargin).toBe('0px');
      if (['en', 'zh', 'ar'].includes(lang)) {
        await content.screenshot({ path: testInfo.outputPath(`${lang}-${width}.png`) });
      }
    }
  });
}
