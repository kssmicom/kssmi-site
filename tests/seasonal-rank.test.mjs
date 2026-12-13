import test from 'node:test';
import assert from 'node:assert/strict';
import {target,seasonalScore,current} from '../src/utils/seasonalRank.js';
import {parseDay} from '../src/utils/catalogSelection.js';
import {rankCatalog} from '../src/utils/catalogRank.js';
const day=parseDay('2026-12-13');
test('OEM calendar crosses years and reverses hemispheres',()=>{
  assert.deepEqual(target(day),[{month:'2027-05',season:'spring'},{month:'2027-06',season:'summer'}]);
  assert.deepEqual(target(day,{market:'australia'}).map(x=>x.season),['autumn','winter']);
  assert.deepEqual(target(day,{lead:1,season:'spring'}).map(x=>x.month),['2027-01','2027-02']);
});
test('expired or mismatched regional signals give no bonus',()=>{
  const p={itemNo:'x',date:'2026-12-01'};
  const state={products:{x:{fit:[0,0,0,0],tags:['colour'],quality:1}},policy:{market:'europe'},trends:[]};
  const score=()=>seasonalScore(p,day,{}, {},state);
  const base=score();
  const t={checked:'2026-12-01',expires:'2026-12-13',market:'europe',tag:'colour',confidence:.5};
  state.trends.push(t);
  assert.ok(Math.abs(score()-base-.1)<1e-9);
  t.market='australia';assert.equal(score(),base);
  t.market='europe';t.expires='2026-12-12';assert.equal(score(),base);
});
test('sun campaign preserves original optical indices and all picks',()=>{
  const items=Object.keys(current.products).map((itemNo,i)=>({data:{itemNo,date:'2026-01-01',
    series:i%2?'metal-sunglasses':'metal-optical-frames'}}));
  const run=policy=>rankCatalog(items,false,{},day,undefined,{}, {...current,policy});
  const base={market:'australia'};
  const a=run(base),b=run({scope:'sunglasses',market:'europe',base});
  assert.equal(new Set(b).size,items.length);
  assert.notDeepEqual(a,b);
  a.forEach((p,i)=>{if(p.data.series.endsWith('frames')||[0,6,11].includes(i))assert.equal(p,b[i]);});
});
