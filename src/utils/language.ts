/**
 * Extract the language code from a content collection entry ID.
 * ID format: "ks-6170-metal-sunglasses.en" → "en". Falls back to "en" if no language suffix.
 */
export function getProductLang(product: { id: string }): string {
  const parts = product.id.split('.');
  return parts.length > 1 ? parts.pop()! : 'en';
}

/**
 * Extract the slug from a content collection entry ID (removes language suffix).
 * ID format: "ks-6170-metal-sunglasses.en" → "ks-6170-metal-sunglasses"
 */
export function getProductSlug(product: { id: string }): string {
  const parts = product.id.split('.');
  return parts.slice(0, -1).join('.') || parts[0];
}
