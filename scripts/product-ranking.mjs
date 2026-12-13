// Run from any directory. Only explicit management commands change the shared config.
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import yaml from 'js-yaml';
import {chinaDay,dateString,parseDay,selectProducts,validateSelection} from '../src/utils/catalogSelection.js';
import {rankCatalog} from '../src/utils/catalogRank.js';

const configPath=fileURLToPath(new URL('../src/config/product-selection.json',import.meta.url));
const root=fileURLToPath(new URL('../src/content/products/',import.meta.url));
const source=fs.readFileSync(configPath,'utf8');
const config=validateSelection(JSON.parse(source));
const items=fs.readdirSync(root,{withFileTypes:true}).filter(e=>e.isDirectory()).map(e=>{
  const path=root+e.name+'/'+e.name+'.en.md';
  const text=fs.readFileSync(path,'utf8');
  const front=text.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!front) throw Error('Missing frontmatter '+path);
  const data=yaml.load(front[1],{schema:yaml.JSON_SCHEMA});
  if (!data.itemNo || data.slug!==e.name) throw Error('Invalid identity '+path);
  return {data};
});
const known=new Set(items.map(p=>p.data.itemNo));
const tags=new Set(items.flatMap(p=>String(p.data.series).split(/,\s*/)));
const [action='status',...args]=process.argv.slice(2);
const option=name=>args.find(x=>x.startsWith('--'+name+'='))?.split('=')[1];
const options=args.filter(x=>x.startsWith('--'));
const values=args.filter(x=>!x.startsWith('--'));
const readOnly=['check','status'].includes(action);
if (!['add','remove','promote','unpromote','auto','exclude','restore','check','status'].includes(action))
  throw Error('Unknown ranking command');
const allowed=readOnly?['date']:['add','promote'].includes(action)?['from','until','days']:[];
for (const opt of options) if (!allowed.some(k=>opt.startsWith('--'+k+'=') && opt.split('=').length===2 && option(k))) throw Error('Invalid option '+opt);
if (new Set(options.map(o=>o.split('=')[0])).size!==options.length) throw Error('Duplicate options');
const today=option('date')?parseDay(option('date')):chinaDay();
if (action==='auto'||readOnly) {
  if (values.length) throw Error('Unexpected values');
  if (action==='auto') {config.featured=[]; config.categories=[];}
} else {
  const category=['promote','unpromote'].includes(action);
  const ids=[...new Set(values.map(x=>category?x.toLowerCase():x.toUpperCase()))];
  if (!ids.length) throw Error('Specify SKU or category');
  const from=option('from')||dateString(today);
  const days=Number(option('days'));
  if (option('days') && (option('until')||!Number.isInteger(days)||days<1||days>3650)) throw Error('Invalid duration');
  const until=days?dateString(parseDay(from)+days-1):option('until');
  if (until && until<dateString(today)) throw Error('Promotion already expired');
  for (const id of ids) {
    if (action==='add' && (!known.has(id)||config.excluded.includes(id))) throw Error('Unavailable SKU '+id);
    if (action==='promote' && !tags.has(id)) throw Error('Unavailable category '+id);
    if (action==='exclude' && !known.has(id) && !config.featured.some(r=>r.id===id)) throw Error('Unknown SKU '+id);
    if (['exclude','restore'].includes(action)) {
      config.excluded=config.excluded.filter(x=>x!==id);
      if (action==='exclude') config.excluded.push(id);
      else continue;
    }
    const list=category?config.categories:config.featured;
    const index=list.findIndex(r=>r.id===id);
    if (['add','promote'].includes(action)) {
      const entry={id,from,...(until?{until}:{})};
      if (index>=0) list[index]=entry;
      else list.push(entry);
    } else if (index>=0) list.splice(index,1);
  }
}
validateSelection(config);
const snapshot=JSON.parse(process.env.KSSMI_PRODUCT_HEAT||'{}');
const heat=snapshot.heat??snapshot;
const picks=selectProducts(items,heat,today,config,undefined,snapshot.exposure);
const sorted=rankCatalog(items,false,heat,today,config,snapshot.exposure);
const first=sorted.slice(0,12).map(x=>x.data.itemNo);
if (known.size!==items.length || picks.some(id=>!first.includes(id))) throw Error('Duplicate SKU or lost selection');
if (!readOnly && JSON.stringify(config)!==JSON.stringify(JSON.parse(source))) {
  const tmp=configPath+'.'+process.pid+'.new';
  fs.writeFileSync(tmp,JSON.stringify(config,null,2)+'\n',{flag:'wx'});
  try {
    if (fs.readFileSync(configPath,'utf8')!==source) throw Error('Configuration changed, retry');
    fs.renameSync(tmp,configPath);
  } finally { if(fs.existsSync(tmp))fs.unlinkSync(tmp); }
}
console.log(JSON.stringify({date:dateString(today),total:items.length,...config,
  unavailable:config.featured.filter(r=>!known.has(r.id)).map(r=>r.id),
  picks,first,heatAvailable:Object.keys(heat).length>0},null,2));
