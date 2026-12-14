import { commercialPolicy } from '../src/config/commercialPolicy.ts';
import { warrantyPolicy } from '../src/config/warrantyPolicy.ts';
import { shippingPolicy } from '../src/config/shippingPolicy.ts';
import { samplePricing } from '../src/config/samplePricing.ts';

export function checkCommercialPolicy(page, html, product) {
  const [, lang = 'en'] = new URL(page).pathname.match(/^\/(?:([a-z]{2})\/)?/);
  const policy = commercialPolicy(lang);
  const offer = product?.offers;
  const duration = offer?.warranty?.durationOfWarranty;
  const requireField = (ok, field) => {
    if (!ok) throw new Error(page + ' invalid commercial terms: ' + field);
  };
  requireField(offer?.['@type'] === 'Offer' && offer.price === samplePricing.readyStock &&
    offer.priceCurrency === samplePricing.currency, 'sample offer');
  requireField(offer.warranty?.['@type'] === 'WarrantyPromise' &&
    duration?.unitCode === 'MON' && duration.value === warrantyPolicy.monthsFromReceipt &&
    offer.warranty.description === policy.warranty, 'warranty');
  requireField(offer.description?.includes(policy.delivery) && offer.description.includes(policy.returns),
    'delivery and returns');
  requireField(!offer.shippingDetails && !offer.hasMerchantReturnPolicy, 'unconfirmed freight or returns');
  const block = html.match(/<dl\b[^>]*data-commercial-terms[^>]*>([\s\S]*?)<\/dl>/)?.[1] ?? '';
  const prefix = lang === 'en' ? '' : '/' + lang;
  for (const slug of [warrantyPolicy.faq, shippingPolicy.faq]) {
    requireField(block.includes('href="' + prefix + '/faq/' + slug + '/"'), slug);
  }
  for (const text of [policy.warranty, policy.returns, policy.delivery]) {
    requireField(block.includes(text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')), 'visible policy');
  }
}
