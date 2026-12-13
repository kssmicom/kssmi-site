import test from 'node:test';
import assert from 'node:assert/strict';
import { pagePath } from '../src/utils/pagePath.js';
import { checkCatalogUrls } from '../scripts/check-catalog-urls.mjs';

test('directory paths are idempotent and never convert resources into pages', () => {
  for (const path of ['/', '/product', '/zh/product/ks-7100-test/'])
    assert.equal(pagePath(pagePath(path)), path.replace(/\/?$/, '/'));
  for (const path of ['//product/', '/en//product', '/image.webp', '/llms.txt', '/sitemap.xml', '/a?b', '/a#b'])
    assert.throws(() => pagePath(path));
});

test('new product must agree across search, sitemap and AI lists for its language', () => {
  for (const lang of ['en','zh']) {
    const url = (lang === 'en' ? '' : '/zh') + '/product/ks-7100-test/';
    const link = 'https://kssmi.com' + url;
    const check = (search=url, sitemap=link, ai=link) => checkCatalogUrls(lang,
      [{ type:'product', url:search }], '<loc>'+sitemap+'</loc>', {
        'llms-products.txt': '- [Test]('+ai+')',
        'llms.txt': '[Index](https://kssmi.com/en/llms-products.txt)'
      });
    assert.ok(check().has(link));
    assert.throws(() => check(url.slice(0,-1)));
    assert.throws(() => check(url,link.slice(0,-1)));
    assert.throws(() => check(url,link,link.slice(0,-1)));
    assert.throws(() => check(url,link,link+')\n- [Duplicate]('+link));
    assert.throws(() => check(url,link,''));
  }
});
