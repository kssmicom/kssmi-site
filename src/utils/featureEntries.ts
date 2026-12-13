import { getCollection } from 'astro:content';

// The optional eyewear collection may have no directory yet. Vite tracks
// glob additions so the first article enables the normal content loader.
const files = import.meta.glob('../content/feature/**/*.md');

export async function getFeatureEntries() {
  return Object.keys(files).length ? getCollection('feature') : [];
}
