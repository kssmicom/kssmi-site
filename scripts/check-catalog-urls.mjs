import { pagePath } from '../src/utils/pagePath.js';

const origin = 'https://kssmi.com';
export function checkCatalogUrls(lang, rows, xml, lists) {
  const prefix = lang === 'en' ? '' : '/' + lang;
  const products = rows.filter(row => row.type === 'product').map(row => origin + row.url);
  for (const {url} of rows) {
    if (pagePath(url) !== url) throw Error('Noncanonical search link ' + url);
  }
  const expected = new Set(products);
  if (!expected.size || expected.size !== products.length) throw Error('Missing or duplicate search products ' + lang);
  const compare = (label, links) => {
    const seen = new Set();
    for (const link of links) {
      if (!link.startsWith(origin + prefix + '/product/') || !expected.has(link) || seen.has(link))
        throw Error(label + ' unexpected or duplicate product ' + link);
      seen.add(link);
    }
    for (const link of expected) if (!seen.has(link)) throw Error(label + ' missing product ' + link);
  };
  compare('sitemap', [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>m[1]));
  if (!lists['llms-products.txt']) throw Error('Missing product list ' + lang);
  for (const [name, text] of Object.entries(lists)) {
    const links = [...text.matchAll(/\]\((https:\/\/kssmi\.com\/[^)]+)\)/g)].map(m=>m[1]);
    for (const link of links) {
      if (!/\.(txt|xml)$/.test(link) && origin + pagePath(link.slice(origin.length)) !== link)
        throw Error(name + ' noncanonical link ' + link);
    }
    if (name === 'llms-products.txt') compare(name, links);
  }
  return expected;
}
