import {current,seasonalScore} from './seasonalRank.js';
import {day,chinaDay,primary,randomKey,selectProducts} from './catalogSelection.js';
const now = chinaDay();
const slots = ['pick','hot','new','hot','new','explore','pick','hot','new','explore','hot','pick'];
export function rankCatalog(items, category=false, heat={}, today=now, config, exposure={}, state=current) {
  if (state?.policy.scope==='sunglasses') {
    const base={...state,policy:state.policy.base??{market:'global'}};
    const rows=rankCatalog(items,category,heat,today,config,exposure,base);
    const locked=selectProducts(items,heat,today,config,base,exposure);
    const buckets=new Map();
    rows.forEach(({data:p},index)=>{
      const group=primary(p.series);
      if (!group.endsWith('sunglasses')||locked.includes(p.itemNo)) return;
      if (!category && slots[index%12]==='new') return;
      const key=group+Number((heat[p.itemNo]||0)>0)+(category?'':':'+slots[index%12]);
      if (!buckets.has(key)) buckets.set(key,[]);
      buckets.get(key).push(index);
    });
    for (const indices of buckets.values()) {
      const score=x=>seasonalScore(x.data,today,heat,exposure,state)??0;
      const ordered=indices.map(i=>rows[i]).sort((a,b)=>score(b)-score(a));
      indices.forEach((i,j)=>rows[i]=ordered[j]);
    }
    return rows;
  }
  const selections = selectProducts(items,heat,today,config,state,exposure);
  const pool = items.map(entry => {
    const { itemNo:id, date, series } = entry.data;
    const group = primary(series);
    const stamp = Math.floor(Date.parse(date)/day) || 0;
    const pick = selections.indexOf(id);
    const hot = Math.min(1, Math.max(0,Number(heat[id]) || 0)/10);
    const fresh = Math.exp(-Math.max(0,today-stamp)/45);
    const explore = randomKey(id,today) / (1 + (exposure[id] || 0));
    return { entry, id, group, type:group.endsWith('sunglasses'), pick, hot, stamp, explore,
      score: seasonalScore(entry.data,today,heat,exposure,state) ?? .4*hot + .25*fresh + .2*Number(pick>=0) + .15*explore };
  });
  const tie = (a,b) => a.id.localeCompare(b.id);
  if (category) return pool.sort((a,b)=>b.hot-a.hot || b.score-a.score || tie(a,b)).map(x=>x.entry);
  const result = [];
  const queues = {
    pick: pool.filter(x=>x.pick>=0).sort((a,b)=>a.pick-b.pick),
    hot: pool.filter(x=>x.hot>0).sort((a,b)=>b.hot-a.hot || b.score-a.score || tie(a,b)),
    new: [...pool].sort((a,b)=>b.stamp-a.stamp || tie(a,b)),
    explore: [...pool].sort((a,b)=>(b.explore+b.score)-(a.explore+a.score) || tie(a,b)),
    mix: [...pool].sort((a,b)=>b.score-a.score || tie(a,b))
  };
  const remaining = new Set(pool);
  while (remaining.size) {
    const counts = new Map();
    let balance=0, last='';
    for (const slot of slots) {
      if (!remaining.size) break;
      const list = queues[slot];
      // Leave room for unplaced selections even when one category is trending.
      const valid = x=>remaining.has(x) && (counts.get(x.group)||0)<3 &&
        (slot==='pick' || x.pick<0) &&
        (slot==='pick' || (counts.get(x.group)||0)+queues.pick.filter(y=>remaining.has(y)&&y.group===x.group).length<3);
      const diverse = x=>valid(x) && x.group!==last && (x.type ? balance<2 : balance>-2);
      const chosen = (slot==='pick' && list.find(x=>remaining.has(x))) || list.find(diverse)
        || queues.mix.find(diverse) || list.find(valid) || queues.mix.find(valid)
        || queues.mix.find(x=>remaining.has(x)&&x.pick<0) || queues.mix.find(x=>remaining.has(x));
      result.push(chosen.entry);
      remaining.delete(chosen);
      balance+=chosen.type?1:-1;
      last=chosen.group;
      counts.set(last,(counts.get(last)||0)+1);
    }
  }
  return result;
}
