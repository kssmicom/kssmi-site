import test from 'node:test';
import assert from 'node:assert/strict';
import { productColor } from '../src/config/productColor.ts';
import { checkProductColor } from '../scripts/check-product-color.mjs';

test('only reviewed single-color models emit a localized color', () => {
  assert.equal(productColor('KS-6118', '黑色'), '黑色');
  assert.equal(productColor('KS-6118', '𠮷'.repeat(40)).length, 80);
  for (const value of ['', '蓝'.repeat(41), 'Black & White', '红、蓝', 'أسود، أزرق', 'Red/Blue']) {
    assert.throws(() => productColor('KS-6118', value), /single-color/);
  }
  assert.equal(productColor('KS-6261', 'Black'), undefined);
  assert.equal(productColor('KS-6005', 'Color Blocking'), undefined);
});

test('full option list survives markup escaping and cannot be replaced by a partial color', () => {
  const value = Array(20).fill('Clear').join(' & ');
  const html = '<span data-product-colors>' + value.replaceAll('&', '&amp;') + '</span>';
  const spec = { '@type': 'PropertyValue', propertyID: 'colorOptions', name: 'Colors', value };
  const model = { sku: 'KS-6261', additionalProperty: [spec] };
  const check = overrides => checkProductColor('sample', html, { ...model, ...overrides });
  check({});
  for (const color of [value, 'Clear', ['Clear'], null]) assert.throws(() => check({ color }), /Product.color/);
  for (const additionalProperty of [[], [spec, spec], [{ ...spec, value: 'Clear' }]]) {
    assert.throws(() => check({ additionalProperty }), /incomplete/);
  }
  assert.throws(() => checkProductColor('sample', '', model), /inconsistent/);
});

test('visible single color must match the Product exactly', () => {
  const check = color => checkProductColor('sample', '<span data-product-colors>Black</span>', { sku: 'KS-6118', color });
  check('Black');
  assert.throws(() => check('Blue'), /Product.color/);
  assert.throws(() => check(undefined), /Product.color/);
});
