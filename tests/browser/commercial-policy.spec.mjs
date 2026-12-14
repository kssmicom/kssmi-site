import { test, expect } from '@playwright/test';
import { commercialPolicy } from '../../src/config/commercialPolicy.ts';

for (const lang of ['en', 'zh', 'ar']) {
  test(`sample policy, commercial terms and FAQ agree in ${lang}`, async ({ page, baseURL }) => {
    const prefix = lang === 'en' ? '' : '/' + lang;
    const policy = commercialPolicy(lang);
    await page.route('**/*', route => route.request().url().startsWith(baseURL + '/') ? route.continue() : route.abort());
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(prefix + '/product/ks-6170-metal-sunglasses/');
    const terms = page.locator('[data-commercial-terms]');
    await terms.scrollIntoViewIfNeeded();
    await expect(terms).toContainText(policy.warranty);
    await expect(terms).toContainText(policy.delivery);
    await expect(terms).toContainText(policy.returns);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const warranty = await terms.getByRole('link', { name: policy.warrantyLabel }).getAttribute('href');
    const shipping = await terms.getByRole('link', { name: policy.deliveryLabel }).getAttribute('href');
    await page.goto(warranty);
    await expect(page.locator('main')).toContainText(policy.warranty);
    await expect(page.locator('main')).toContainText(policy.arrival);
    await expect(page.locator('main')).toContainText(policy.returns);
    await page.goto(shipping);
    await expect(page.locator('main')).toContainText('EXW');
    await page.goto(prefix + '/about-us/');
    await expect(terms).toContainText(policy.warranty);
    await expect(terms).toContainText(policy.delivery);
  });
}
