import test from 'node:test';
import assert from 'node:assert/strict';
import { blogTableLayoutErrors } from '../scripts/blog-layout-checks.mjs';

const table = '<table><tbody><tr><td>Cost</td><td>Terms</td></tr></tbody></table>';
const image = '<img src="/media/blogs/checklist/quotation.webp" alt="Quotation">';

test('rejects the shipped table followed by a standalone image', () => {
  const errors = blogTableLayoutErrors(`${table}\n<figure class="blog-z-standalone">${image}</figure>`);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /quotation\.webp/);
});

test('rejects untransformed Markdown image paragraphs after tables', () => {
  assert.equal(blogTableLayoutErrors(`${table}<p>${image}</p>`).length, 1);
});

test('handles compact HTML, comments and single-quoted class attributes', () => {
  assert.equal(blogTableLayoutErrors(`${table}<!-- marker --><figure class='extra blog-z-standalone'>${image}</figure>`).length, 1);
});

test('accepts paired rows in either alternating direction', () => {
  for (const side of ['left', 'right']) {
    const html = `<div class="blog-z-row blog-z-row--media-${side} blog-z-row--table"><div class="blog-z-row__text">${table}</div><figure class="blog-z-row__media">${image}</figure></div>`;
    assert.deepEqual(blogTableLayoutErrors(html), []);
  }
});

test('allows intentionally standalone images separated by a heading or text', () => {
  assert.deepEqual(blogTableLayoutErrors(`${table}<h2>New section</h2><figure class="blog-z-standalone">${image}</figure>`), []);
  assert.deepEqual(blogTableLayoutErrors(`${table}<p>Comparison notes ${image}</p>`), []);
});
