const key = 'ks_catalog_history';
const day = 86400000;
const cycle = () => window.__kssmiConsent?.trackingCycle?.();
const original = new WeakMap();
let heat = {};
let heatUntil = 0;

export function historyForCatalog() {
  try {
    const current = cycle();
    if (!current) return [];
    const saved = JSON.parse(localStorage.getItem(key) || 'null');
    if (saved?.c !== current || !Array.isArray(saved.v)) return [];
    return saved.v.filter(x=>x && x.at>Date.now()-30*day && Array.isArray(x.tags)).slice(0,24);
  } catch { return []; }
}

export function preference(history, sku, tags, date) {
  if (!history.length) return 0;
  const seen = history.some(x=>x.sku===sku);
  const affinity = history.slice(0,8).reduce((sum,x,i)=>
    sum + tags.filter(tag=>x.tags.includes(tag)).length/(i+1),0);
  const age = Math.max(0,Date.now()-Date.parse(date))/day;
  return Math.min(4,affinity*.45) + (Number.isFinite(age)?3*Math.exp(-age/30):0) - (seen?5:0);
}

function rememberProduct() {
  const node = document.querySelector('[data-view-sku]');
  const current = cycle();
  if (!node || !current) return;
  try {
    const sku = node.dataset.viewSku;
    const tags = String(node.dataset.viewSeries || '').split(/,\s*/).filter(Boolean);
    if (!sku || !Array.isArray(tags)) return;
    const v = [{sku,tags,at:Date.now()}, ...historyForCatalog().filter(x=>x.sku!==sku)].slice(0,24);
    if (cycle()===current) localStorage.setItem(key, JSON.stringify({c:current,v}));
  } catch { /* Restricted storage keeps default recommendations. */ }
}

export function orderCards(cards, history, scores) {
  // Keep the preloaded cover in place. Never move items between paginated pages.
  const rest = cards.slice(1).map((card,i)=>{
    const {catalogSku:sku,catalogSeries:series,catalogDate:date} = card.dataset;
    const boost = Math.min(10,Math.max(0,Number(scores[sku])||0));
    return {card,weight:boost*.55 + preference(history,sku,String(series).split(/,\s*/),date) - i*.4};
  });
  return cards.slice(0,1).concat(rest.sort((a,b)=>b.weight-a.weight).map(x=>x.card));
}

function displayCatalog() {
  const first = document.querySelector('[data-catalog-sku]');
  if (!first) return;
  const grid = first.parentElement;
  const cards = original.get(grid) || Array.from(grid.querySelectorAll(':scope > [data-catalog-sku]'));
  original.set(grid,cards);
  const ranked = orderCards(cards,historyForCatalog(),heat);
  ranked.forEach((card,i)=>{ if (grid.children[i]!==card) grid.insertBefore(card,grid.children[i]); });
}

if (typeof document!=='undefined') {
  document.addEventListener('astro:page-load', async () => {
    rememberProduct();
    displayCatalog();
    if (import.meta.env.DEV || Date.now()<heatUntil || !document.querySelector('[data-catalog-sku]')) return;
    heatUntil = Date.now()+30*60000;
    const grid = document.querySelector('[data-catalog-sku]').parentElement;
    const start = performance.now();
    const controller = new AbortController();
    let interacting = grid.contains(document.activeElement);
    for (const event of ['pointermove','pointerdown','focusin','keydown','scroll']) {
      window.addEventListener(event,()=>{interacting=true;},{once:true,passive:true,signal:controller.signal});
    }
    const timeout = setTimeout(()=>controller.abort(),3000);
    try {
      const res = await fetch('/api/product-heat.php',{credentials:'omit',referrerPolicy:'no-referrer',signal:controller.signal});
      if (!res.ok) return;
      const data = await res.json();
      if (!data || typeof data!=='object') return;
      heat = data;
      // Late responses only affect subsequent navigation, never a grid in use.
      if (grid.isConnected && performance.now()-start<250 && !interacting) displayCatalog();
    } catch { /* Static build order remains available offline. */ }
    finally { clearTimeout(timeout); controller.abort(); }
  });
  window.addEventListener('vjt:consent-withdrawn',displayCatalog);
  window.addEventListener('kssmi:consent-changed',()=>{
    if (cycle()) rememberProduct();
    else displayCatalog();
  });
}
