import test from 'node:test';
import assert from 'node:assert/strict';
import {primary,selectProducts,parseDay} from '../src/utils/catalogSelection.js';
import {rankCatalog} from '../src/utils/catalogRank.js';
import {orderCards,preference,historyForCatalog} from '../src/scripts/catalogClient.js';
import fs from 'node:fs';
const root=new URL('../src/content/products/',import.meta.url);
const items=fs.readdirSync(root).filter(s=>s.startsWith('ks-')).map(s=>{
  const text=fs.readFileSync(new URL(s+'/'+s+'.en.md',root),'utf8');
  return {data:Object.fromEntries([...text.matchAll(/^(itemNo|date|series): "(.+)"/gm)].map(m=>[m[1],m[2]]))};
});
const skus=rows=>rows.map(x=>x.data.itemNo);
test('catalog is stable across languages, all SKUs occur once and first page is mixed',()=>{
  const sorted=rankCatalog(items,false,{},20800);
  assert.deepEqual(skus(sorted),skus(rankCatalog([...items].reverse(),false,{},20800)));
  assert.equal(new Set(skus(sorted)).size,items.length);
  const group=sorted.slice(0,12).map(x=>primary(x.data.series));
  for (const g of group) assert.ok(group.filter(y=>y===g).length<=3);
  assert.ok(new Set(group).size>=5);
  for (const sku of selectProducts(items,{},20800)) assert.ok(skus(sorted.slice(0,12)).includes(sku));
});
test('strong heat can move a product from another page to the front',()=>{
  const sku=skus(rankCatalog(items)).at(-1);
  assert.ok(skus(rankCatalog(items,false,{[sku]:10}).slice(0,12)).includes(sku));
  assert.equal(skus(rankCatalog(items,true,{[sku]:10}))[0],sku);
});
test('personalisation is cycle-bound, preserves the LCP card and favours unseen related stock',()=>{
  const tags=['acetate-sunglasses'];
  const rows=['KS-6001','KS-6002','KS-6003'].map((sku,i)=>({dataset:{catalogSku:sku,catalogSeries:i===2?tags[0]:'metal-optical-frames',catalogDate:'2026-01-01'}}));
  let current=null,reads=0;
  globalThis.window={__kssmiConsent:{trackingCycle:()=>current}};
  globalThis.localStorage={getItem(){reads++;return JSON.stringify({c:'a',v:[{sku:'KS-6002',at:Date.now(),tags}]})}};
  try {
    assert.deepEqual(historyForCatalog(),[]);assert.equal(reads,0);
    current='a';
    const history=historyForCatalog();
    assert.ok(preference(history,'KS-6003',tags,'2026-01-01')>0);
    assert.deepEqual(orderCards(rows,history,{}),[rows[0],rows[2],rows[1]]);
    current='b';assert.deepEqual(historyForCatalog(),[]);
  } finally {delete globalThis.window;delete globalThis.localStorage;}
});

const policy=(ids=[],categories=[],excluded=[])=>({
  featured:ids.map(id=>({id})),categories:categories.map(id=>({id})),excluded
});
test('automatic picks are stable within the same Shanghai week and fill gaps with diverse groups',()=>{
  const monday=parseDay('2026-12-07');
  const selected=selectProducts(items,{},monday,policy());
  assert.deepEqual(selectProducts(items,{},monday+6,policy()),selected);
  assert.notDeepEqual(selectProducts(items,{},monday+7,policy()),selected);
  assert.equal(new Set(items.filter(p=>selected.includes(p.data.itemNo)).map(p=>primary(p.data.series))).size,3);
  const one=selectProducts(items,{},monday,policy([selected[2]]));
  assert.equal(one[0],selected[2]);assert.equal(one.length,3);
});
test('manual queue rotates fairly, including batches of more than three',()=>{
  const ids=skus(items.slice(0,10));
  const selected=new Set();
  for (let w=0;w<10;w++) {
    const opts=policy(ids);
    const picks=selectProducts(items,{},21000+7*w,opts);
    picks.forEach(id=>selected.add(id));
    const first=skus(rankCatalog(items,false,{},21000+7*w,opts).slice(0,12));
    assert.deepEqual([first[0],first[6],first[11]],picks);
  }
  assert.equal(selected.size,10);
});
test('dates are inclusive and unavailable or excluded items never hold a slot',()=>{
  const d=parseDay('2026-12-13');
  const automatic=selectProducts(items,{},d,policy());
  const sku=skus(items).find(id=>!automatic.includes(id));
  const opts=policy([sku,'KS-999999']);
  opts.featured[0].from='2026-12-14';opts.featured[0].until='2026-12-15';
  assert.deepEqual(selectProducts(items,{},d,opts),automatic);
  for(const day of [d+1,d+2]) assert.equal(selectProducts(items,{},day,opts)[0],sku);
  assert.deepEqual(selectProducts(items,{},d+3,opts),selectProducts(items,{},d+3,policy()));
  opts.excluded.push(sku);
  assert.ok(!selectProducts(items,{},d+1,opts).includes(sku));
  assert.throws(()=>parseDay('2026-02-30'));
});
test('category campaigns fill unreserved positions from matching items',()=>{
  const options=policy([],['titanium-sunglasses']);
  const picks=selectProducts(items,{},21000,options);
  assert.equal(items.filter(x=>picks.includes(x.data.itemNo)&&primary(x.data.series)==='titanium-sunglasses').length,3);
});
