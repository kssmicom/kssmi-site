import {rankCatalog} from './catalogRank.js';

// Freeze a single input for every language and pagination slice during a build.
let snapshot = {};
try {
  const parsed = JSON.parse(process.env.KSSMI_PRODUCT_HEAT || '{}');
  if (parsed && typeof parsed === 'object') snapshot = parsed;
} catch { /* Starting without a heat snapshot is supported. */ }
export function sortedCatalog(items, category=false) {
  return rankCatalog(items, category, snapshot.heat ?? snapshot, undefined, undefined, snapshot.exposure);
}
