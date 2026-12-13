// Only buyer-facing material. Historical mappings and redirect tests need the originals.
const legacy = /(?:^|[^a-z0-9])((?:k(?:ao|as|js|mo|ms|ro|rs|so|ss|to|ts)|yeto[-_]lc)[_ ‐‑–—-]?\d{3}s?)(?![a-z0-9])/i;
export function rejectLegacyProduct(text, file) {
  const match = legacy.exec(text);
  if (match) throw Error('Legacy product identifier ' + match[1] + ' in ' + file);
}
