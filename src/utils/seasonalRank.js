import snapshot from '../config/seasonal-ranking.json' with {type:'json'};
export const current = snapshot;
export const seasons=['winter','spring','summer','autumn'];
export function target(today,{market='global',lead=5,months=2,season}={}) {
  const date=new Date(today*86400000);
  return Array.from({length:months},(_,i)=>{
    const d=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+lead+i,1));
    const index=Math.floor((d.getUTCMonth()+1)/3)+(market==='australia'?2:0);
    return {month:d.toISOString().slice(0,7),season:season||seasons[index%4]};
  });
}
export function seasonalScore(p,today,heat,exposure,state=current) {
  const row=state?.products[p.itemNo];
  if (!row) return null;
  const {policy,trends}=state;
  const window=target(today,policy);
  const fit=window.reduce((a,w)=>a+row.fit[seasons.indexOf(w.season)],0)/window.length;
  const date=new Date(today*86400000).toISOString().slice(0,10);
  const trend=Math.max(0,...trends.filter(t=>t.checked<=date && date<=t.expires &&
    row.tags.includes(t.tag) && (!t.season||window.some(w=>w.season===t.season)))
    .map(t=>t.confidence*(t.market==='global'||t.market===policy.market?1:policy.market==='global'?.5:0)));
  const fresh=Math.exp(-Math.max(0,today-(Date.parse(p.date)/86400000||0))/45);
  return .25*fit+.2*trend+.2*Math.min(1,(heat[p.itemNo]||0)/10)+.15*fresh+
    .1*row.quality+.1/(1+(exposure[p.itemNo]||0));
}
