import test from 'node:test';
import assert from 'node:assert/strict';
import { commercialPolicy } from '../src/config/commercialPolicy.ts';
import { buildSampleOffer } from '../src/config/productSchema.ts';
import { checkCommercialPolicy } from '../scripts/check-commercial-policy.mjs';
import { warrantyPolicy } from '../src/config/warrantyPolicy.ts';
import { shippingPolicy } from '../src/config/shippingPolicy.ts';

const origin = 'https://kssmi.com';
const labels = { readyStock: 'Sample', readyStockDescription: 'One sample' };
for (const lang of 'en ar it es fr de pt ru ja tr ko zh hi vi jv ms tg'.split(' ')) {
  test('localized commercial terms and sample offer: ' + lang, () => {
    const policy = commercialPolicy(lang);
    const prefix = lang === 'en' ? '' : '/' + lang;
    const url = origin + prefix + '/product/example/';
    const offer = buildSampleOffer(lang, origin, url, labels);
    assert.match(policy.warranty, /12/);
    assert.match(policy.arrival, /3/);
    assert.match(policy.delivery, /EXW/);
    assert.match(policy.returns, /OEM\/ODM/);
    assert.equal(offer.warranty.durationOfWarranty.unitCode, 'MON');
    assert.equal(offer.warranty.durationOfWarranty.value, 12);
    assert.equal(offer.warranty.description, policy.warranty);
    assert.equal(offer.shippingDetails, undefined);
    assert.equal(offer.hasMerchantReturnPolicy, undefined);
    const links = [warrantyPolicy.faq, shippingPolicy.faq].map(slug => `<a href="${prefix}/faq/${slug}/"></a>`).join('');
    const html = `<dl data-commercial-terms>${links}${policy.warranty} ${policy.returns} ${policy.delivery}</dl>`;
    const check = (fields = {}, markup = html) => checkCommercialPolicy(url, markup, { offers: { ...offer, ...fields } });
    check();
    assert.throws(() => check({ warranty: null }), /warranty/);
    assert.throws(() => check({ shippingDetails: { shippingRate: 0 } }), /freight/);
    assert.throws(() => check({ hasMerchantReturnPolicy: { merchantReturnDays: 365 } }), /returns/);
    assert.throws(() => check({}, html.replace(policy.returns, '')), /visible policy/);
  });
}
