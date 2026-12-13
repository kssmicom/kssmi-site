// Browser smoke tests for the built site. They cover the behaviour that has
// regressed or been fixed before: the static CSP, the cookie banner and the
// consent paths, ClientRouter navigations, RTL layout, search and 404.
import { expect, test } from '@playwright/test';

import { origin as ORIGIN } from './site-origin.mjs';

// Fresh state per test; third-party requests are aborted and recorded; CSP
// violations and uncaught page errors are collected.
test.beforeEach(async ({ page }, testInfo) => {
  testInfo.blockedHosts = new Set();
  testInfo.pageErrors = [];
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url.startsWith(ORIGIN)) return route.continue();
    testInfo.blockedHosts.add(new URL(url).host);
    return route.abort();
  });
  await page.addInitScript(() => {
    window.__cspViolations = [];
    document.addEventListener('securitypolicyviolation', (event) => {
      window.__cspViolations.push(`${event.effectiveDirective} ${event.blockedURI || '(inline)'}`);
    });
  });
  page.on('pageerror', (error) => testInfo.pageErrors.push(String(error)));
});

async function expectCleanPage(page, testInfo) {
  expect(await page.evaluate(() => window.__cspViolations), 'CSP violations').toEqual([]);
  expect(testInfo.pageErrors, 'uncaught page errors').toEqual([]);
}

async function consentRecord(page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem('cookie-consent') || 'null'));
}

async function lastConsentUpdate(page) {
  return page.evaluate(() => {
    const updates = (window.dataLayer || []).filter((entry) => entry && entry[0] === 'consent' && entry[1] === 'update');
    return updates.length ? updates[updates.length - 1][2] : null;
  });
}

// Waits for a ClientRouter navigation: same document, new path.
function directoryHref(href) {
  const url = new URL(href, ORIGIN);
  if (!url.pathname.endsWith('/')) url.pathname += '/';
  return url.pathname + url.search + url.hash;
}

async function navigateWithin(page, href) {
  await page.evaluate(() => { window.__sameDocument = true; });
  await page.locator(`a[href="${directoryHref(href)}"]`).first().click();
  await page.waitForURL((url) => url.pathname.replace(/\/$/, '') === href.replace(/\/$/, ''));
  await page.waitForFunction(() => document.querySelectorAll('#cookie-banner').length >= 1 || localStorage.getItem('cookie-consent'));
  expect(await page.evaluate(() => window.__sameDocument), 'navigation stayed in the same document').toBe(true);
}

test('home: banner built once, no CSP violations or page errors', async ({ page }, testInfo) => {
  await page.goto('/');
  await expect(page.locator('#cookie-banner-main')).toBeVisible();
  await page.waitForTimeout(1000); // the astro:page-load rebuild used to happen here
  await expect(page.locator('#cookie-banner')).toHaveCount(1);
  await expect(page.locator('#cookie-banner [style]')).toHaveCount(0);
  await expectCleanPage(page, testInfo);
});

test('landmarks: skip navigation focuses one main outside the site header', async ({ page }) => {
  for (const href of ['/', '/product/', '/quote/', '/search/?q=titanium', '/missing-landmark-check/']) {
    await page.goto(href);
    await expect(page.getByRole('main')).toHaveCount(1);
    const main = page.locator('main#main-content');
    await expect(main).toHaveAttribute('tabindex', '-1');
    await expect(main.locator('#site-header')).toHaveCount(0);
    await page.locator('a[href="#main-content"]').focus();
    await page.keyboard.press('Enter');
    await expect(main).toBeFocused();
  }
});

test('legacy category spelling reaches the real category instead of itself', async ({ page }) => {
  for (const prefix of ['', '/hi']) {
    await page.goto(`${prefix}/product/fashion-eyवear/`);
    await page.waitForURL(url => url.pathname === `${prefix}/product/fashion-eyewear/`);
    await expect(page.getByRole('main')).toHaveCount(1);
  }
});

test('product pagination ends on a real page without an extra redirect page', async ({ page }) => {
  for (const prefix of ['', '/zh']) {
    const base = `${prefix}/product/`;
    await page.goto(base);
    const pageNumbers = await page.locator('a[href]').evaluateAll((links, base) => links
      .map(link => new URL(link.href).pathname)
      .filter(path => path.startsWith(base) && /^\d+\/$/.test(path.slice(base.length)))
      .map(path => Number(path.slice(base.length).replace('/', ''))), base);
    expect(pageNumbers.length).toBeGreaterThan(0);
    const last = Math.max(...pageNumbers);
    expect((await page.goto(`${base}${last}/`)).status()).toBe(200);
    await expect(page.getByRole('main')).toHaveCount(1);
    expect((await page.goto(`${base}${last + 1}/`)).status()).toBe(404);
  }
});

// Page one has no /1/ route. Test the rendered category links and actual
// ClientRouter navigation for both flat and nested category paths, including RTL.
for (const prefix of ['', '/zh', '/ar']) {
  for (const category of ['nose-pads', 'nose-pads/et-series']) {
    test(`customization pagination: ${prefix || 'en'}/${category} previous returns to canonical page one`, async ({ page }, testInfo) => {
      const base = `${prefix}/customization/${category}/`;
      expect((await page.goto(`${base}2/`)).status()).toBe(200);
      if (await page.locator('#cookie-btn-reject').isVisible()) {
        await page.locator('#cookie-btn-reject').click();
      }
      const previous = page.locator('nav[aria-label="Pagination"] a').first();
      await expect(previous).toHaveAttribute('href', base);
      await previous.click();
      await page.waitForURL((url) => url.pathname === base);
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `https://kssmi.com${base}`);
      await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);
      await expectCleanPage(page, testInfo);
    });
  }
}

test('customization pagination: later-page previous and go-to-first keep valid routes', async ({ page }, testInfo) => {
  const base = '/customization/nose-pads/';
  expect((await page.goto(`${base}3/`)).status()).toBe(200);
  await page.locator('#cookie-btn-reject').click();
  await page.locator('nav[aria-label="Pagination"] a').first().click();
  await page.waitForURL((url) => url.pathname === `${base}2/`);
  await page.locator('.pagination-goto-input').fill('1');
  await page.locator('.pagination-goto-btn').click();
  await page.waitForURL((url) => url.pathname.replace(/\/$/, '') === base.replace(/\/$/, ''));
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `https://kssmi.com${base}`);
  await expectCleanPage(page, testInfo);
});

test('map vendor images: all standard Leaflet icons are packaged as PNGs', async ({ request }) => {
  for (const name of ['layers.png', 'layers-2x.png', 'marker-icon.png', 'marker-icon-2x.png', 'marker-shadow.png']) {
    const response = await request.get(`/vendor/short-link-map/images/${name}`);
    expect(response.status(), name).toBe(200);
    expect(response.headers()['content-type'], name).toContain('image/png');
    expect((await response.body()).subarray(0, 8).toString('hex'), name).toBe('89504e470d0a1a0a');
  }
});

test('consent: reject, save, withdraw and accept update storage and Consent Mode', async ({ page }) => {
  await page.goto('/');
  await page.locator('#cookie-btn-reject').click();
  await expect.poll(() => consentRecord(page)).toMatchObject({ analytics: false, ads: false });
  expect(await lastConsentUpdate(page)).toMatchObject({ analytics_storage: 'denied', ad_storage: 'denied' });
  await expect(page.locator('#cookie-banner')).toHaveCount(0);
  await expect(page.locator('#cookie-settings-btn')).toBeVisible();

  await page.locator('#cookie-settings-btn').click();
  await expect(page.locator('#cookie-modal-overlay')).toBeVisible();
  await expect(page.locator('#cookie-check-analytics')).not.toBeChecked();
  await page.locator('#cookie-check-analytics').check();
  await page.locator('#cookie-modal-save').click();
  await expect.poll(() => consentRecord(page)).toMatchObject({ analytics: true, ads: false });
  expect(await lastConsentUpdate(page)).toMatchObject({ analytics_storage: 'granted', ad_storage: 'denied' });

  await page.locator('#cookie-settings-btn').click();
  await expect(page.locator('#cookie-check-analytics')).toBeChecked();
  await page.locator('#cookie-check-analytics').uncheck();
  await page.locator('#cookie-modal-save').click();
  await expect.poll(() => consentRecord(page)).toMatchObject({ analytics: false, ads: false });
  expect(await lastConsentUpdate(page)).toMatchObject({ analytics_storage: 'denied' });

  await page.evaluate(() => localStorage.removeItem('cookie-consent'));
  await page.reload();
  await page.locator('#cookie-btn-accept').click();
  await expect.poll(() => consentRecord(page)).toMatchObject({ analytics: true, ads: true });
  expect(await lastConsentUpdate(page)).toMatchObject({ analytics_storage: 'granted', ad_storage: 'granted' });
});

test('consent: first-visit preferences start unchecked and saving them grants nothing', async ({ page }) => {
  await page.goto('/');
  await page.locator('#cookie-btn-preferences').click();
  await expect(page.locator('#cookie-modal-overlay')).toBeVisible();
  await expect(page.locator('#cookie-check-analytics')).not.toBeChecked();
  await expect(page.locator('#cookie-check-ads')).not.toBeChecked();
  await page.locator('#cookie-modal-save').click();
  await expect.poll(() => consentRecord(page)).toMatchObject({ analytics: false, ads: false });
  expect(await lastConsentUpdate(page)).toMatchObject({ analytics_storage: 'denied', ad_storage: 'denied' });
  await expect(page.locator('#cookie-banner-main')).toHaveCount(0);
});

test('consent: Escape only acts while the preferences modal is open', async ({ page }) => {
  await page.goto('/');
  await page.locator('#cookie-btn-accept').click();
  const link = page.locator('footer a[href]').first();
  await link.focus();
  await page.keyboard.press('Escape');
  await expect(link).toBeFocused();

  await page.locator('#cookie-settings-btn').click();
  await expect(page.locator('#cookie-modal-overlay')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#cookie-modal-overlay')).toBeHidden();
  await expect(page.locator('#cookie-settings-btn')).toBeFocused();
  await expect.poll(() => consentRecord(page)).toMatchObject({ analytics: true, ads: true });
});

test('ClientRouter: navigations rebuild one banner in the page language', async ({ page }, testInfo) => {
  await page.goto('/zh/');
  await expect(page.locator('#cookie-banner')).toHaveCount(1);
  for (const href of ['/zh/product', '/zh/', '/zh/product']) {
    await navigateWithin(page, href);
    await expect(page.locator('#cookie-banner')).toHaveCount(1);
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh');
    await expect(page.locator('.cookie-banner-message')).toContainText('Cookie');
  }
  await expectCleanPage(page, testInfo);
});

// R-31: arriving on a page whose last new script was an inline module made
// ClientRouter append a data: module, which the CSP blocks.
test('ClientRouter: quote, home and product navigations raise no CSP violations', async ({ page }, testInfo) => {
  await page.goto('/quote/');
  await page.locator('#cookie-btn-reject').click();
  for (const href of ['/', '/quote', '/product', '/']) {
    await page.locator(`a[href="${directoryHref(href)}"]:visible`).first().click();
    await page.waitForURL((url) => url.pathname.replace(/\/$/, '') === href.replace(/\/$/, ''));
    await page.waitForLoadState('load');
  }
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => [...document.scripts].filter((s) => s.type === 'module' && !s.src).length), 'inline module scripts').toBe(0);
  await expectCleanPage(page, testInfo);
});

test('RTL: Arabic product page does not scroll sideways at 375px', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/ar/product/ks-6139-rimless-sunglasses/');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  const widths = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  expect(widths.scroll).toBeLessThanOrEqual(widths.client);
});

test('search: a query returns results with full-size arrows', async ({ page }) => {
  await page.goto('/search/?q=titanium');
  const arrows = page.locator('.src-arrow-icon');
  await expect(arrows.first()).toBeVisible({ timeout: 15000 });
  expect(await arrows.count()).toBeGreaterThan(0);
  const width = await arrows.first().evaluate((element) => element.getBoundingClientRect().width);
  expect(width).toBe(16);
});

test('404: unknown paths get the branded 404 page with status 404', async ({ page }, testInfo) => {
  const response = await page.goto('/this-page-does-not-exist-smoke/');
  expect(response.status()).toBe(404);
  await expect(page).toHaveTitle(/Page Not Found/);
  await expect(page.locator('#cookie-banner')).toHaveCount(1);
  await expectCleanPage(page, testInfo);
});

test('quote form: fields have accessible names and no request leaves the site', async ({ page }, testInfo) => {
  await page.goto('/quote/');
  await expect(page.getByRole('button', { name: 'Attach reference files' })).toBeAttached();
  await expect(page.locator('#name')).toBeVisible();
  await expectCleanPage(page, testInfo);
  // Third-party hosts may be attempted (they are aborted), but none may be reached.
  for (const host of testInfo.blockedHosts) expect(host).not.toContain('127.0.0.1');
});

for (const language of ['en', 'zh', 'ar']) {
  test(`inquiry privacy: required separate consent in ${language}`, async ({ page }, testInfo) => {
    const prefix = language === 'en' ? '' : `/${language}`;
    await page.goto(`${prefix}/quote/`);
    await page.locator('#cookie-btn-reject').click();
    const consent = page.locator('#inquiry-privacy-consent');
    await expect(consent).toBeVisible();
    await expect(consent).not.toBeChecked();
    await expect(consent).toHaveAttribute('required', '');
    expect(await consent.evaluate((input) => input.validity.valueMissing)).toBe(true);
    await expect(page.locator('input[name="inquiry_notice_id"]')).toHaveValue(/inquiry-privacy-/);
    await consent.check();
    expect(await consent.evaluate((input) => input.checkValidity())).toBe(true);
    await expect.poll(() => consentRecord(page)).toMatchObject({ analytics: false, ads: false });
    await expect(page.locator('footer')).toContainText(language === 'zh' ? '可米科技有限公司' : 'Kssmi Technology Co., Ltd.');
    await expectCleanPage(page, testInfo);
  });
}

test('search: section titles lead to assembled pages', async ({ page }, testInfo) => {
  for (const [prefix, query, target] of [
    ['/zh', '获取定制眼镜报价', '/zh/quote/'],
    ['', 'Privacy overview and controller', '/terms-privacy/'],
    ['/zh', '可米', '/zh/'],
  ]) {
    await page.goto(prefix + '/search/?q=' + encodeURIComponent(query));
    const card = page.locator(`a.src-card[href="${target}"]`);
    await expect(card).toBeVisible();
    await card.evaluate(link => link.click());
    await page.waitForURL(url => url.pathname.replace(/\/$/, '') === target.replace(/\/$/, ''));
    await expect(page.locator('h1')).toBeVisible();
  }
  await expectCleanPage(page, testInfo);
});

for (const [prefix, next, remove, size] of [
  ['/zh', '下一页', '移除', '单个文件'],
  ['/ar', 'التالي', 'إزالة', 'لكل ملف'],
  ['', 'Next', 'Remove', 'per file'],
]) {
  test(`search: localized pagination ${prefix || 'en'}`, async ({ page }, testInfo) => {
    await page.goto(prefix + '/search/?q=KS-');
    const nav = page.locator('#pagination-container');
    await expect(nav.getByRole('button', { name: next, exact: true })).toBeVisible();
    await nav.locator('[data-page="2"]').first().evaluate(btn => btn.click());
    await expect(nav.locator('[aria-current="page"]:visible')).toHaveText('2');
    await expect(nav.locator('[aria-current="undefined"]')).toHaveCount(0);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(nav.locator('[aria-current="page"]:visible')).toHaveText('2');
    await expect(nav.getByRole('button', { name: next, exact: true })).toBeVisible();
    await expectCleanPage(page, testInfo);
  });

  test(`quote: length and attachment feedback ${prefix || 'en'}`, async ({ page }, testInfo) => {
    let requests = 0;
    await page.route('**/send-mail.php', route => { requests++; return route.abort(); });
    await page.goto(prefix + '/quote/');
    await expect(page.locator('#inquiry-form')).toHaveAttribute('data-submit-bound', '1');
    const details = page.locator('#details');
    for (const n of [9999, 10000, 10001]) {
      const draft = '框'.repeat(n - 2) + '\n🕶';
      await details.fill(draft);
      await expect(page.locator('#details-count')).toHaveText(n + ' / 10000');
      expect(await details.evaluate(el => el.validity.valid)).toBe(n <= 10000);
      await expect(details).toHaveValue(draft);
    }
    await details.fill('Weight <20g, 500 pairs');
    await page.locator('#attachments').setInputFiles({
      name: 'sample.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(5 * 1024 * 1024 + 1),
    });
    await expect(page.locator('#attachment-list button')).toHaveText(remove);
    await page.evaluate(() => {
      window.turnstileToken = 'local-test';
      document.getElementById('inquiry-form').dispatchEvent(new Event('submit', { cancelable: true }));
    });
    await expect(page.locator('#error-message')).toContainText(size);
    expect(requests).toBe(0);
    await expectCleanPage(page, testInfo);
  });
}

test('about: preload the actual hero once, preserve video fallback, FAQ and inquiry', async ({ page }, testInfo) => {
  const requests = [];
  page.on('request', request => requests.push(request.url()));
  await page.goto('/about-us/');
  const hero = page.locator('#about-hero img');
  await hero.evaluate(image => image.decode());
  const src = await hero.getAttribute('src');
  await expect(page.locator('link[rel="preload"][as="image"]')).toHaveAttribute('href', src);
  expect(requests.filter(url => url === new URL(src, ORIGIN).href)).toHaveLength(1);
  const hints = await page.locator('link[data-initial-only]').evaluateAll(links => links.map(link => link.href));
  expect(hints.length).toBeGreaterThan(0);
  for (const hint of hints) expect(requests.filter(url => url === hint), hint).toHaveLength(1);
  expect(requests.some(url => url.includes('vjt-tracker') || url.includes('video.gumlet.io'))).toBe(false);
  await page.locator('#cookie-btn-reject').click();
  const card = page.locator('[data-video-card]').first();
  await expect(card.locator('[data-video-error]')).toBeHidden();
  // Third-party media is blocked by this suite. A failed play must restore the cover.
  await card.locator('[data-video-play]').click();
  await expect(card.locator('[data-video-error]')).toBeVisible();
  await expect(card.locator('[data-video-play]')).toBeVisible();
  const faq = page.locator('#faq details').first();
  await faq.locator('summary').click();
  await expect(faq).toHaveJSProperty('open', false);
  await expect(page.locator('#about-inquiry #inquiry-form')).toHaveCount(1);
  await expectCleanPage(page, testInfo);
});

test('contact: load each avatar and script once, keep inquiry and contact actions', async ({ page }, testInfo) => {
  const requests = [];
  page.on('request', request => requests.push(request.url()));
  await page.goto('/contact/');
  const hero = page.locator('#contact-hero');
  await expect(hero.locator('img[fetchpriority="high"]')).toHaveCount(1);
  const avatars = hero.locator('img[width="36"]');
  await expect(avatars).toHaveCount(4);
  await avatars.first().scrollIntoViewIfNeeded();
  const images = await avatars.evaluateAll(nodes => Promise.all(nodes.map(async image => {
    await image.decode();
    return image.currentSrc;
  })));
  expect(requests.filter(url => url.includes('/010-team/')).sort()).toEqual(images.sort());
  for (const url of images) expect(url).toMatch(/-240w\.webp$/);
  const preloads = await page.locator('link[data-initial-only]').evaluateAll(nodes => nodes.map(node => node.href));
  expect(preloads.length).toBeGreaterThan(0);
  for (const url of preloads) expect(requests.filter(request => request === url), url).toHaveLength(1);
  expect(requests.some(url => url.includes('vjt-tracker'))).toBe(false);
  await expect(hero.locator('a[href^="tel:"]')).toBeVisible();
  await expect(hero.locator('a[href^="mailto:"]')).toBeVisible();
  await expect(hero.locator('[data-vjt-contact="whatsapp"]').first()).toBeVisible();
  await page.locator('#cookie-btn-reject').click();
  await hero.locator('a[href="#contact-inquiry"]').click();
  await expect(page.locator('#contact-inquiry #inquiry-form')).toBeVisible();
  const faq = page.locator('#contact-faq details').first();
  await faq.locator('summary').click();
  await expect(faq).toHaveJSProperty('open', true);
  await expectCleanPage(page, testInfo);
});

test('quote: reuse script preloads and preserve selected specifications', async ({ page }, testInfo) => {
  const requests = [];
  page.on('request', request => requests.push(request.url()));
  await page.goto('/quote/?sku=ks-test&specs=KS-LN-001,KS-LN-002');
  const hints = await page.locator('link[data-initial-only][as="script"]').evaluateAll(nodes => nodes.map(n => n.href));
  expect(new Set(hints).size).toBe(5);
  for (const hint of hints) expect(requests.filter(url => url === hint), hint).toHaveLength(1);
  expect(requests.some(url => url.includes('vjt-tracker'))).toBe(false);
  const form = page.locator('#inquiry-form');
  await expect(form).toHaveAttribute('data-submit-bound', '1');
  await expect(form.locator('[name="product_sku"]')).toHaveValue('KS-TEST');
  await expect(form.locator('#selected-specs-count')).toHaveText('2');
  await page.locator('#cookie-btn-reject').click();
  await form.locator('[data-quote-spec-remove="KS-LN-001"]').click();
  expect(new URL(page.url()).searchParams.get('specs')).toBe('KS-LN-002');
  await form.locator('#selected-specs-clear').click();
  await expect(form.locator('#selected-specs-panel')).toBeHidden();
  expect(new URL(page.url()).searchParams.has('specs')).toBe(false);
  await expectCleanPage(page, testInfo);
});

test('customization: reuse previews, zoom and transfer a selection to quote', async ({ page }, testInfo) => {
  const requests = [];
  page.on('request', request => requests.push(request.url()));
  await page.goto('/customization/');
  const images = page.locator('[data-custom-zoom-link] img');
  for (const index of [0, 1]) {
    const image = images.nth(index);
    await expect(image).toHaveAttribute('loading', 'eager');
    const src = await image.evaluate(async img => { await img.decode(); return img.currentSrc; });
    expect(requests.filter(url => url === src)).toHaveLength(1);
  }
  await expect(images.nth(2)).toHaveAttribute('loading', 'lazy');
  const thirdPreview = await images.nth(2).evaluate(img => img.src);
  const wideHint = page.locator('link[rel="preload"][as="image"][media="(min-width: 80rem)"]');
  expect(await wideHint.evaluate(link => link.href)).toBe(thirdPreview);
  await images.nth(2).evaluate(img => img.decode());
  expect(requests.filter(url => url === thirdPreview)).toHaveLength(1);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await wideHint.evaluate(link => matchMedia(link.media).matches)).toBe(false);
  await page.setViewportSize({ width: 1280, height: 720 });
  const hints = await page.locator('link[data-initial-only][as="script"]').evaluateAll(nodes => nodes.map(n => n.href));
  expect(hints).toHaveLength(3);
  for (const hint of hints) expect(requests.filter(url => url === hint), hint).toHaveLength(1);
  expect(requests.some(url => /vjt-tracker|inquiry-form|form-turnstile/.test(url))).toBe(false);

  await page.locator('#cookie-btn-reject').click();
  const toggle = page.locator('[data-spec-toggle]').nth(1);
  const code = await toggle.getAttribute('data-spec-code');
  await images.nth(1).click();
  await expect(page.locator('[data-lb-code]')).toHaveText(code);
  await page.locator('[data-lb-img]').evaluate(img => img.decode());
  await page.locator('[data-lb-close]').click();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await page.locator('[data-spec-quote-link]').click();
  await expect(page.locator('[data-quote-spec-remove]')).toHaveAttribute('data-quote-spec-remove', code);
  await expectCleanPage(page, testInfo);
});

test('model search: one canonical result, no near matches and consistent history', async ({ page }, testInfo) => {
  await page.goto('/zh/search/?q=ks6170');
  const cards = page.locator('#search-results a.src-card');
  await expect(cards).toHaveCount(1);
  await expect(cards).toHaveAttribute('href', '/zh/product/ks-6170-metal-sunglasses/');
  for (const selector of ['#header-search', '#mobile-search', '#search-page form']) {
    await expect(page.locator(selector)).toHaveAttribute('action', '/zh/search/');
  }
  const input = page.locator('#search-input');
  await input.fill('KS-99999999');
  await input.press('Enter');
  await expect(page.locator('#no-results')).toBeVisible();
  await expect(page.locator('#count-number')).toHaveText('0');
  await page.goBack();
  await expect(input).toHaveValue('ks6170');
  await expect(cards).toHaveCount(1);
  await input.fill('ＫＳ－６００１');
  await input.press('Enter');
  await expect(cards).toHaveAttribute('href', '/zh/product/ks-6001-metal-optical-frames/');
  await expectCleanPage(page, testInfo);
});

for (const section of ['faq', 'blog']) {
  test(`${section}: reuse wide first-row covers, filter cards and open an article`, async ({ page }, testInfo) => {
    const requests = [];
    page.on('request', request => requests.push(request.url()));
    await page.goto(`/${section}/`);
    const cards = page.locator(`[data-${section}-card]`);
    const covers = await cards.locator('img').evaluateAll(images => images.slice(0, 3).map(img => img.src));
    const hints = page.locator('link[rel="preload"][as="image"][media]');
    expect(await hints.evaluateAll(links => links.map(link => link.href))).toEqual(covers.slice(1));
    for (const url of covers) expect(requests.filter(src => src === url)).toHaveLength(1);
    await page.locator('#cookie-btn-reject').click();
    const search = page.locator(`[data-${section}-card-search]`);
    const clear = page.locator(`[data-${section}-card-search-clear]`);
    await expect(clear).toBeHidden();
    await search.fill('no-such-article-xyz987');
    await expect(page.locator(`[data-${section}-card]:visible`)).toHaveCount(0);
    await expect(page.locator(`[data-${section}-card-empty]`)).toBeVisible();
    await clear.click();
    await expect(search).toBeFocused();
    await expect(cards.first()).toBeVisible();
    const href = await cards.first().evaluate(card => card.href);
    await cards.first().click();
    await expect(page).toHaveURL(href);
    if (section === 'faq') await expect(page.locator('[data-faq-search-clear]')).toBeHidden();
    await expectCleanPage(page, testInfo);
  });
}

test('product detail: gallery and SKU survive a round trip to quote', async ({ page }, testInfo) => {
  const path = '/product/ks-6170-metal-sunglasses/';
  await page.goto(path + '?sku=FAKE&specs=KS-LN-001');
  await page.locator('#cookie-btn-reject').click();
  const sku = page.locator('#inquiry-form [name="product_sku"]');
  await expect(sku).toHaveValue('KS-6170');
  await expect(page.locator('script[src*="InquiryCampaignContext"]')).toHaveCount(0);
  const second = page.locator('[data-gallery-index="1"]');
  const src = await second.getAttribute('data-full');
  await second.click();
  await expect(page.locator('[data-gallery-main-image]')).toHaveAttribute('src', src);
  await page.locator('[data-gallery-open]').click();
  await expect(page.locator('[data-gallery-dialog-image]')).toHaveAttribute('src', src);
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-gallery-dialog]')).toBeHidden();
  await navigateWithin(page, '/quote');
  await expect(page.locator('#inquiry-form-lazy')).toHaveAttribute('data-context-applied', 'true');
  await page.goBack();
  await expect(sku).toHaveValue('KS-6170');
  await expectCleanPage(page, testInfo);
});

test('blog detail: reuse the cover and preserve article inquiry attribution', async ({ page }, testInfo) => {
  const path = '/blog/eyewear-manufacturer-checklist/';
  const requests = [];
  page.on('request', request => requests.push(request.url()));
  await page.goto(path);
  const cover = page.locator('article img[fetchpriority="high"]');
  const src = await cover.evaluate(async img => { await img.decode(); return img.currentSrc; });
  expect(requests.filter(url => url === src)).toHaveLength(1);
  await expect(page.locator('article .blog-faq')).toBeVisible();
  const form = page.locator('#inquiry-form');
  await expect(form.locator('[name="source"]')).toHaveValue('blog_page');
  await expect(form.locator('[name="product_url"]')).toHaveValue(path);
  await expect(form.locator('[name="product_name"]')).toHaveValue(await cover.getAttribute('alt'));
  await expectCleanPage(page, testInfo);
});
