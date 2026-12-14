import { samplePricing } from './samplePricing.ts';
import { commercialPolicy } from './commercialPolicy.ts';
import { warrantyPolicy } from './warrantyPolicy.ts';

// Only the ready-stock sample is priced. Custom orders and freight are quoted separately.
export function buildSampleOffer(
  lang: string, siteUrl: string, canonicalUrl: string,
  labels: { readyStock: string; readyStockDescription: string },
) {
  const policy = commercialPolicy(lang);
  return {
    '@type': 'Offer',
    '@id': canonicalUrl + '#ready-stock-sample-offer',
    url: canonicalUrl,
    name: labels.readyStock,
    price: samplePricing.readyStock,
    priceCurrency: samplePricing.currency,
    availability: 'https://schema.org/InStock',
    itemCondition: 'https://schema.org/NewCondition',
    description: [labels.readyStockDescription, policy.delivery, policy.returns].join(' '),
    seller: { '@id': siteUrl + '/#organization' },
    warranty: {
      '@type': 'WarrantyPromise',
      description: policy.warranty,
      durationOfWarranty: {
        '@type': 'QuantitativeValue',
        value: warrantyPolicy.monthsFromReceipt,
        unitCode: 'MON',
      },
    },
  };
}
