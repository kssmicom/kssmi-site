import {current,seasonalScore} from './seasonalRank.js';
import defaults from '../config/product-selection.json' with { type: 'json' };

export const day = 86400000;
export const chinaDay = (ms = Date.now()) => Math.floor((ms + 8 * 3600000) / day);
export const dateString = d => new Date(d * day).toISOString().slice(0,10);
const weekOf = d => Math.floor((d + 3) / 7); // Monday in Shanghai
export function parseDay(value) {
  const d = Date.parse(value) / day;
  if (!Number.isInteger(d) || dateString(d) !== value) throw Error('Invalid calendar date '+value);
  return d;
}
export function validateSelection(config) {
  const sku = /^KS-[0-9]{4,8}$/;
  for (const key of ['featured','categories','excluded']) {
    const list=config[key];
    if (!Array.isArray(list)) throw Error('Expected array '+key);
    const seen=new Set();
    for (const row of list) {
      const id=key==='excluded'?row:row.id;
      const pattern=key==='categories'?/^[a-z0-9]+(?:-[a-z0-9]+)*$/:sku;
      if (typeof id!=='string'||!pattern.test(id)||seen.has(id)) throw Error('Bad or duplicate selection '+id);
      seen.add(id);
      if (key==='excluded') continue;
      if (row.from!==undefined) parseDay(row.from);
      if (row.until!==undefined) parseDay(row.until);
      if (row.from && row.until && row.from>row.until) throw Error('Reversed promotion dates '+id);
    }
  }
  return config;
}
validateSelection(defaults);
export function randomKey(id, seed) {
  let n = seed;
  for (const c of id) n = Math.imul(n ^ c.charCodeAt(0), 16777619);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export function primary(series) {
  return String(series).split(',').map(t=>t.trim()).find(t=>
    /^(acetate|metal|titanium|carbon-fiber|rimless|kids)-(sunglasses|optical-frames)$|^tr-90-eyewear$/.test(t)) || 'other';
}

export function selectProducts(items,heat={},today=chinaDay(),config=defaults,state=current,exposure={}) {
  const date=dateString(today), week=weekOf(today);
  const active=r=>(!r.from||r.from<=date)&&(!r.until||r.until>=date);
  const eligible=items.map(x=>x.data).filter(x=>x.itemNo && !config.excluded.includes(x.itemNo));
  const bySku=new Map(eligible.map(x=>[x.itemNo,x]));
  const explicit=config.featured.filter(active).map(r=>r.id).filter(id=>bySku.has(id));
  const start=explicit.length>3 ? (week*3)%explicit.length : 0;
  const selected=explicit.slice(start).concat(explicit.slice(0,start)).slice(0,3);
  const groups=new Set(selected.map(id=>primary(bySku.get(id).series)));
  const promos=config.categories.filter(active).map(r=>r.id);
  const candidates=eligible.filter(p=>!selected.includes(p.itemNo)).map(p=>{
    const tags=String(p.series).split(/,\s*/);
    const quality=Number(Boolean(p.videoUrl && p.videoPoster))*.23 +
      Math.min(1,(p.gallery?.length||0)/8)*.12 + Number(Boolean(p.cover && p.size && p.materials))*.1;
    const seasonal=seasonalScore(p,today,heat,exposure,state?.policy.scope==="sunglasses"?{...state,policy:state.policy.base??{market:'global'}}:state);
    return {id:p.itemNo,group:primary(p.series),promo:promos.some(t=>tags.includes(t)),
      score:seasonal!==null ? seasonal+.12*randomKey(p.itemNo,week) : quality+.15*(heat[p.itemNo]||0)/10+.5*randomKey(p.itemNo,week)};
  }).sort((a,b)=>b.score-a.score || a.id.localeCompare(b.id));
  while (selected.length<3 && candidates.length) {
    const next=candidates.find(c=>c.promo && !groups.has(c.group)) ||
      candidates.find(c=>c.promo) || candidates.find(c=>!groups.has(c.group)) || candidates[0];
    selected.push(next.id);
    groups.add(next.group);
    candidates.splice(candidates.indexOf(next),1);
  }
  return selected;
}
