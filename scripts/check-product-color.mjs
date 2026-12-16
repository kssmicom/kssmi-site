import { productColor } from '../src/config/productColor.ts';

export function checkProductColor(page, html, product) {
  const match = html.match(/<span\b[^>]*\sdata-product-colors\b[^>]*>([^<]*)<\/span>/);
  const colors = (match?.[1] ?? '').replaceAll('&lt;', '<').replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&amp;', '&');
  const expected = productColor(product.sku, colors);
  const options = (product.additionalProperty ?? []).filter(p => p.propertyID === 'colorOptions');
  if (product.color !== expected || (expected !== undefined && [...expected].length > 40)) {
    throw new Error(page + ' invalid Product.color for the displayed specification');
  }
  if (colors && !expected) {
    const [spec] = options;
    if (options.length !== 1 || spec['@type'] !== 'PropertyValue' || !spec.name?.trim() || spec.value !== colors)
      throw new Error(page + ' incomplete color options');
  } else if (options.length || (!colors && html.includes('data-pagefind-meta="colors"'))) {
    throw new Error(page + ' inconsistent visible color specification');
  }
}
