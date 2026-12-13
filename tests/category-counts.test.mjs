import test from 'node:test';
import assert from 'node:assert/strict';
import { createCategoryCounter, isCategoryMatch } from '../src/utils/categoryMatching.ts';

test('sidebar totals preserve matching and count each product once per category', () => {
  const series = [
    'sunglasses, acetate-sunglasses',
    'sunglasses, acetate-sunglasses',
    ['metal-sunglasses', 'sunglasses'],
    ['acetate-sunglasses', 'acetate-sunglasses'],
    'Classis Sunglasses',
    '',
  ];
  const count = createCategoryCounter(series);
  for (const slug of ['sunglasses', 'acetate-sunglasses', 'metal-series', 'classics-sunglasses', 'unlisted']) {
    const expected = series.filter(value => isCategoryMatch(value, slug)).length;
    assert.equal(count('/zh/product/' + slug), expected, slug);
  }
  assert.equal(createCategoryCounter([])('/product/sunglasses'), 0);
});
