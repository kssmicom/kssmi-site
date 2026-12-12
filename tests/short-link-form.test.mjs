import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = file => readFileSync(new URL('../public/' + file, import.meta.url), 'utf8');

function form(existing) {
  const nodes = {};
  function field(id) {
    return nodes[id] ??= {
      value: '', dataset: { existing }, style: {},
      addEventListener(type, handler) { this[type] = () => handler({ preventDefault() {} }); },
    };
  }
  const requests = [];
  const location = { pathname: '/visitor-journey.php', assign(url) { this.url = url; } };
  runInNewContext(source('js/short-link-form.js'), {
    document: { getElementById: field }, URLSearchParams, window: { location },
    shortDestinationMessage() {}, shortCopy() {}, setTimeout() {},
    shortApi: payload => new Promise(resolve => requests.push({ payload, resolve })),
  });
  return { requests, location, target: nodes.shortTarget, lookup: nodes.shortDestinationForm.submit,
    create: nodes.shortDistributionForm.submit, id: nodes.shortDestinationId };
}

test('editing, late responses and repeated clicks cannot create a stale or duplicate link', async () => {
  const { requests, target, lookup, create, id } = form('search');
  target.value = 'A';
  const first = lookup();
  target.value = 'B';
  target.input();
  const second = lookup();
  requests[1].resolve({ body: { destination: { id: 2 } } });
  await second;
  requests[0].resolve({ body: { destination: { id: 1 } } });
  await first;
  assert.equal(id.value, 2);
  target.value = 'C';
  await create();
  assert.equal(requests.length, 2);
  assert.equal(id.value, '');
  const third = lookup();
  requests[2].resolve({ body: { destination: { id: 3 } } });
  await third;
  const pending = create();
  await create();
  assert.equal(requests.length, 4);
  assert.equal(requests[3].payload.destination_id, 3);
  requests[3].resolve({ body: { link: { code: 'abcdef' } } });
  await pending;
});

test('company searches existing URLs, tool users can create their own link', async () => {
  for (const mode of ['search', 'tool']) {
    const { requests, target, lookup, location, id } = form(mode);
    target.value = 'https://example.org/?a=1&b=' + 'x'.repeat(400);
    const pending = lookup();
    requests[0].resolve({ status: 409, body: { destination: { id: 4, target_url: target.value }, distribution_count: 1 } });
    await pending;
    if (mode === 'search') assert.equal(new URL(location.url, 'https://example.org').searchParams.get('sl_search'), target.value);
    else assert.equal(id.value, 4);
  }
});

test('both pages use the shared form and Track, neighbors and Back retain list state', () => {
  const page = source('visitor-journey.php');
  for (const template of [page, source('short-links.php')]) {
    assert.ok(template.includes("readfile(__DIR__ . '/js/short-link-form.js')"));
    assert.ok(template.includes('short_link_empty_history('));
  }
  assert.match(page, /'sl_search'\s*=>\s*4096\b/, 'dashboard must retain full destination URLs');
  const links = [...page.matchAll(/href="(\?tab=short-links[^"]+)"/g)].map(m => m[1]);
  const tracking = links.filter(link => link.includes('sl_tracking='));
  assert.equal(tracking.length, 2);
  const back = links.find(link => !link.includes('sl_tracking') && link.includes('echo $shortLinkPage;'));
  for (const link of [...tracking, back]) {
    assert.ok(link.includes('sl_page=<?php echo $shortLinkPage; ?>'));
    assert.ok(link.includes('rawurlencode($shortLinkSearch)'));
  }
});
