import { origin as testOrigin } from './site-origin.mjs';
import { expect, test } from '@playwright/test';

const product = '/product/ks-6134-acetate-optical-frame/';
const otherProduct = '/product/ks-6160-acetate-optical-frame/';
const mediaUrl = 'https://video.gumlet.io/67dad81fde27d6cecd801d87/6ab200b02394588e66b398e4/main.mp4';

test('product video waits for activation and offers a retry after a media failure', async ({ page }) => {
  const requests = [];
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    const url = route.request().url();
    if (url === mediaUrl) requests.push(url);
    return url.startsWith(testOrigin) ? route.continue() : route.abort();
  });
  await page.goto(product);
  const section = page.locator('#product-video');
  const video = section.locator('video');
  const play = section.locator('[data-video-play]');
  await expect(page.locator('product-video-player')).toHaveAttribute('data-initialized', 'true');
  await expect(page.locator('main #product-video product-video-player')).toHaveCount(1);
  await expect(section.locator('img')).toHaveAttribute('src', /ks-6134-video-poster\.webp$/);
  await expect(page.locator('[data-gallery-index][data-full$="-poster.webp"]')).toHaveCount(0);
  await expect(video).not.toHaveAttribute('src');
  await expect(video).toHaveAttribute('preload', 'none');
  await section.scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  expect(requests).toEqual([]);
  await play.focus();
  await page.keyboard.press('Enter');
  await expect(video).toHaveAttribute('src', mediaUrl);
  await expect(section.locator('[data-video-error]')).toBeVisible();
  await expect(play).toBeVisible();
  await expect(section.locator('[data-video-error] a')).toHaveAttribute('href', mediaUrl);
  const attempts = requests.length;
  expect(attempts).toBeGreaterThan(0);
  await play.click();
  await expect.poll(() => requests.length).toBeGreaterThan(attempts);
  expect(errors).toEqual([]);
});

test('products without video have no video section or empty placeholder', async ({ page }) => {
  await page.route('**/*', route => route.request().url().startsWith(testOrigin) ? route.continue() : route.abort());
  await page.goto(otherProduct);
  await expect(page.locator('main')).toBeVisible();
  await expect(page.locator('#product-video, product-video-player')).toHaveCount(0);
  await expect(page.locator('main #order-production, main #inquiry-form-section')).toHaveCount(2);
  await expect(page.locator('#printable-spec-card')).not.toContainText('videoUrl');
});

test('mobile video section retains translated controls and RTL layout', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/*', route => route.request().url().startsWith(testOrigin) ? route.continue() : route.abort());
  for (const [prefix, label, direction] of [['/zh', '播放产品视频', 'ltr'], ['/ar', 'تشغيل فيديو المنتج', 'rtl']]) {
    await page.goto(prefix + product);
    await expect(page.locator('#product-video')).toHaveAttribute('dir', direction);
    await expect(page.locator('#product-video [data-video-play]')).toHaveAccessibleName(new RegExp(label));
    await expect(page.locator('main #product-video product-video-player')).toHaveCount(1);
    await expect(page.locator('#printable-spec-card')).not.toContainText(mediaUrl);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
});
