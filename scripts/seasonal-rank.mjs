import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import yaml from 'js-yaml';
import {chinaDay,dateString,parseDay,selectProducts} from '../src/utils/catalogSelection.js';
import {rankCatalog} from '../src/utils/catalogRank.js';
const root=fileURLToPath(new URL('../src/content/products/',import.meta.url));
const items=fs.readdirSync(root,{withFileTypes:true}).filter(e=>e.isDirectory()).map(e=>{
  const path=root+e.name+'/'+e.name+'.en.md';
  const text=fs.readFileSync(path,'utf8');
  const front=text.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!front) throw Error('Missing frontmatter '+path);
  const data=yaml.load(front[1],{schema:yaml.JSON_SCHEMA});
  if (!data.itemNo || data.slug!==e.name) throw Error('Invalid identity '+path);
  return {data,text};
});
const known=new Set(items.map(p=>p.data.itemNo));
import sharp from 'sharp';
import {createHash} from 'node:crypto';
import {current,seasons,target} from '../src/utils/seasonalRank.js';
import manual from '../src/config/product-selection.json' with {type:'json'};
const [action='analyze',...args]=process.argv.slice(2);
const opts={};
for (const arg of args) {
  const match=/^--(market|season|scope|lead|months|keep|date)=([\w-]+)$/.exec(arg);
  if (!match||match[1] in opts) throw Error('Invalid option '+arg);
  opts[match[1]]=match[2];
}
const {date,keep,market='global',season,scope='all',lead='5',months='2'}=opts;
if (!['analyze','refresh','catalog'].includes(action)||!['global','europe','australia'].includes(market)
  || !['all','sunglasses'].includes(scope)||season&&!seasons.includes(season)
  || !/^([0-9]|1[012])$/.test(lead)||!/^([1-9]|1[012])$/.test(months)
  || date&&action!=='analyze'||action==='catalog'&&args.length||known.size!==items.length||!items.length)
  throw Error('Invalid campaign or catalogue');
const today=date?parseDay(date):chinaDay();
const policy=action==='catalog'?current.policy:{market,season,scope,lead:+lead,months:+months};
if(action!=='catalog' && scope==='sunglasses') {
  policy.base=current.policy.base??current.policy;
}
const file=name=>new URL('../../seasonal-ranking/'+name+'.json',import.meta.url);
const trends=JSON.parse(fs.readFileSync(file('trends')));
for (const t of trends) {
  if (!/^https:\/\//.test(t.source)||!['colour','transparent','dark','warm','sun','light'].includes(t.tag)
    ||!['global','europe','australia'].includes(t.market)||t.season&&!seasons.includes(t.season)
    ||!Number.isFinite(t.confidence)||t.confidence<0||t.confidence>1||parseDay(t.expires)<parseDay(t.checked)
    ||parseDay(t.expires)-parseDay(t.checked)>31) throw Error('Invalid trend '+t.source);
}
const cache=fs.existsSync(file('products'))?JSON.parse(fs.readFileSync(file('products'))):{};
const products={},changed=[];
for (const {data:p,text} of items) {
  if (!/^KS-\d{4,8}$/.test(p.itemNo)||!p.cover.startsWith('/media/products/'+p.slug+'/')||p.cover.includes('..')) throw Error(p.slug);
  const image=fs.readFileSync(new URL('../public'+p.cover,import.meta.url));
  const hash=createHash('sha256').update('v1').update(text).update(image).digest('hex');
  if (cache[p.itemNo]?.hash===hash) {products[p.itemNo]=cache[p.itemNo].signals;continue;}
  changed.push(p.itemNo);
  const pixels=await sharp(image).flatten({background:'white'}).resize(96,96,{fit:'inside'}).toColourspace('srgb').raw().toBuffer();
  let count=0,dark=0,colour=0;
  for(let i=0;i<pixels.length;i+=3){
    const rgb=pixels.subarray(i,i+3), max=Math.max(...rgb), min=Math.min(...rgb);
    if(min>225) continue;
    count++;
    if(max<105) dark++;
    if(max-min>55 && max>125) colour++;
  }
  const sun=/sunglasses/.test(p.series);
  const light=/titanium|rimless|lightweight/i.test([p.materials,p.series,p.designStyle].join(' '));
  const warm=/brown|amber|tortoise|honey|burgundy/i.test(p.colors);
  const transparent=/transparent|crystal|translucent|clear/i.test(p.colors);
  const bright=colour/Math.max(1,count)>.15;
  const deep=dark/Math.max(1,count)>.45;
  const features={sun,light,warm,transparent,colour:bright,dark:deep};
  const tags=Object.keys(features).filter(k=>features[k]);
  const fit=[.35+.2*deep+.2*warm+.15*!sun,.35+.2*light+.2*transparent+.15*bright+.1*sun,
    .25+.4*sun+.15*bright+.1*light+.1*transparent,.35+.25*warm+.2*deep+.1*!sun].map(v=>+v.toFixed(2));
  const quality=([p.size,p.materials,p.colors,count>50,p.videoUrl&&p.videoPoster].filter(Boolean).length+Math.min(5,p.gallery?.length||0))/10;
  products[p.itemNo]={fit,tags,quality};
  cache[p.itemNo]={hash,count,dark,colour,signals:products[p.itemNo]};
}
const state={policy,products,trends:trends.map(({source,note,...signal})=>signal)};
const snapshot=JSON.parse(process.env.KSSMI_PRODUCT_HEAT||'{}');
const heat=snapshot.heat??snapshot, exposure=snapshot.exposure??{};
const picks=selectProducts(items,heat,today,manual,state,exposure);
const ids=rankCatalog(items,false,heat,today,manual,exposure,state).map(x=>x.data.itemNo);
if (new Set(ids).size!==items.length||picks.some((id,i)=>ids[[0,6,11][i]]!==id)||keep&&!picks.includes(keep))
  throw Error('Selection conflict. Check pinned products before refreshing.');
if(action!=='analyze'){
  for(const [path,value] of [[file('products'),cache],[new URL('../src/config/seasonal-ranking.json',import.meta.url),state]]){
    const content=JSON.stringify(value,null,2)+'\n';
    if(fs.existsSync(path)&&fs.readFileSync(path,'utf8')===content) continue;
    const tmp=new URL(path.href+'.'+process.pid+'.new');
    fs.writeFileSync(tmp,content,{flag:'wx'});
    fs.renameSync(tmp,path);
  }
}
console.log({action,total:ids.length,changed:changed.length,today:dateString(today),policy,target:target(today,policy),
  heat:Object.keys(heat).length,picks,first:ids.slice(0,12)});
