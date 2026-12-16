// One SKU covers all locales. Only opt in after reviewing the full color
// specification. Punctuation alone cannot distinguish finishes from variants.
const singleColorSkus = new Set([
  'KS-6084', 'KS-6118', 'KS-6153', 'KS-6162', 'KS-6194', 'KS-6225', 'KS-6233',
]);

export function productColor(sku: string, colors: string): string | undefined {
  if (!singleColorSkus.has(sku)) return undefined;
  const value = colors.trim();
  if (!value || Array.from(value).length > 40 || /[&,;，、،；؛/|]/u.test(value)) {
    throw new Error(`${sku}: review single-color designation and localized colors: ${colors}`);
  }
  return value;
}
