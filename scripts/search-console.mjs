#!/usr/bin/env node
/** Local Google Search Console operations. No website runtime imports. */
import { readFile, writeFile, mkdir, lstat, rename, unlink, readdir } from 'node:fs/promises';
import { resolve, dirname, relative, sep, isAbsolute } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const SCOPES = {
  read: 'https://www.googleapis.com/auth/webmasters.readonly',
  write: 'https://www.googleapis.com/auth/webmasters',
};
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const API = 'https://www.googleapis.com/webmasters/v3';
const INSPECT = 'https://searchconsole.googleapis.com/v1/urlInspection/index:inspect';
const DEFAULT_SITE = 'https://kssmi.com/';
const CREDENTIALS = resolve(ROOT, '.gsc-local/credentials.json');
const LANGS = ['en','it','es','fr','de','pt','ru','ja','tr','ar','ko','zh','hi','vi','jv','ms','tg'];

export function parseArgs(argv) {
  const options = {}, args = [];
  const flags = new Set(['execute','write','all-languages','help']);
  const values = new Set(['site','url','urls-file','client','language']);
  for (let i=0;i<argv.length;i++) {
    const a=argv[i];
    if (!a.startsWith('--')) { args.push(a); continue; }
    const name=a.slice(2);
    if (Object.hasOwn(options,name)) throw new Error(`Duplicate option --${name}`);
    if (flags.has(name)) options[name]=true;
    else if (values.has(name) && argv[i+1] && !argv[i+1].startsWith('--')) options[name]=argv[++i];
    else throw new Error(`Unknown option or missing value: --${name}`);
  }
  return { command:args[0] || 'help', options, args:args.slice(1) };
}

export function validateSite(site) {
  if (site.startsWith('sc-domain:')) {
    const host=site.slice(10);
    if (!/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i.test(host)) throw new Error('Invalid sc-domain property.');
    return site;
  }
  const u=validateUrl(site);
  if (u.search || !u.pathname.endsWith('/')) throw new Error('URL-prefix property must have a trailing slash and no query.');
  return site;
}
function validateUrl(value) {
  let u;
  try { u=new URL(value); } catch { throw new Error('Expected an absolute HTTPS URL.'); }
  if (u.protocol!=='https:' || u.username || u.password || u.hash) throw new Error('Use an HTTPS URL without credentials or fragment.');
  return u;
}
export function withinSite(value, site) {
  validateSite(site);
  const u=validateUrl(value);
  if (site.startsWith('sc-domain:')) {
    const host=site.slice(10).toLowerCase();
    if ((u.hostname!==host && !u.hostname.endsWith('.'+host)) || u.port) throw new Error('URL is outside the selected property.');
  } else {
    const property=new URL(site);
    if (u.origin!==property.origin || !u.pathname.startsWith(property.pathname)) throw new Error('URL is outside the selected property.');
  }
  return u.href;
}
export function operation(command, site, value, execute=false) {
  validateSite(site);
  const encoded=encodeURIComponent(site);
  if (command==='sites') return { method:'GET',endpoint:API+'/sites' };
  if (command==='sitemaps') return { method:'GET',endpoint:API+'/sites/'+encoded+'/sitemaps' };
  if (command==='submit-sitemap') {
    const url=withinSite(value,site);
    if (!new URL(url).pathname.endsWith('.xml')) throw new Error('Submit an XML sitemap URL, not an article URL.');
    return { method:'PUT',endpoint:API+'/sites/'+encoded+'/sitemaps/'+encodeURIComponent(url), execute, site, sitemap:url };
  }
  if (command==='inspect') return { method:'POST',endpoint:INSPECT,body:{ inspectionUrl:withinSite(value,site), siteUrl:site, languageCode:'zh-CN' } };
  throw new Error('Unsupported API command. Ordinary blog indexing requests use the Search Console interface.');
}

// Keep both OAuth client configuration and refresh tokens outside public/ and dist/.
export async function localPrivatePath(filename) {
  const location=resolve(ROOT,filename);
  const rel=relative(resolve(ROOT,'.gsc-local'),location);
  if (!rel || isAbsolute(rel) || rel.startsWith('..'+sep) || rel==='..') throw new Error('Use a file inside this project’s .gsc-local directory.');
  const parts=relative(ROOT,location).split(sep);
  let current=ROOT;
  for (const part of parts) {
    current=resolve(current,part);
    try { if ((await lstat(current)).isSymbolicLink()) throw new Error('Credential paths must not use symbolic links.'); }
    catch (e) { if (e.code!=='ENOENT') throw e; }
  }
  return location;
}
async function readCredentials(filename=CREDENTIALS) {
  const path=await localPrivatePath(filename);
  let data;
  try { data=JSON.parse(await readFile(path,'utf8')); }
  catch (e) { if (e.code==='ENOENT') throw new Error('Not connected. Run auth with a Desktop OAuth client, or use the browser skill.'); throw new Error('Cannot read local credential JSON.'); }
  if (data.type!=='authorized_user' || typeof data.client_id!=='string' || !data.client_id || typeof data.refresh_token!=='string' || !data.refresh_token) throw new Error('Invalid local authorized_user credential. Run auth again.');
  return data;
}
async function saveCredentials(data) {
  const file=await localPrivatePath(CREDENTIALS);
  await mkdir(dirname(file),{recursive:true,mode:0o700});
  const temp=file+'.'+randomBytes(8).toString('hex');
  try { await writeFile(temp,JSON.stringify(data,null,2)+'\n',{mode:0o600,flag:'wx'}); await rename(temp,file); }
  finally { await unlink(temp).catch(()=>{}); }
}
export async function jsonRequest(endpoint, init={}, fetchImpl=fetch) {
  let response;
  try { response=await fetchImpl(endpoint,{...init,redirect:'error',signal:AbortSignal.timeout(30000)}); }
  catch { throw new Error('Google request failed or timed out. Check connectivity; credentials were not printed.'); }
  const body=await response.text();
  if (!response.ok) {
    const hints={400:'Invalid request or expired OAuth grant. Verify configuration; reauthorize if needed.',401:'Authorization expired or was revoked. Run auth again.',403:'Enable Search Console API, verify property access and OAuth scope.',429:'Google quota reached. Stop and retry later; do not loop.'};
    throw new Error(`Google HTTP ${response.status}: ${hints[response.status] || 'Request failed. Check the Google API service status.'}`);
  }
  if (!body) return {};
  try { return JSON.parse(body); } catch { throw new Error('Google returned an invalid JSON response.'); }
}
export async function accessToken(credentials, fetchImpl=fetch) {
  const body=new URLSearchParams({grant_type:'refresh_token',client_id:credentials.client_id,refresh_token:credentials.refresh_token});
  if (credentials.client_secret) body.set('client_secret',credentials.client_secret);
  const result=await jsonRequest(TOKEN_URL,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body},fetchImpl);
  if (typeof result.access_token!=='string' || !result.access_token) throw new Error('Google did not return an access token.');
  return result.access_token;
}
export async function runApi(op, token, fetchImpl=fetch) {
  const endpoint=new URL(op.endpoint);
  if (!(endpoint.origin==='https://www.googleapis.com' && endpoint.pathname.startsWith('/webmasters/v3/sites')) && op.endpoint!==INSPECT) throw new Error('Unsupported Google API endpoint.');
  if (endpoint.username || endpoint.password || endpoint.hash || endpoint.search) throw new Error('Unexpected API endpoint parameters.');
  if (op.method==='PUT' && !op.execute) return {dryRun:true,site:op.site,sitemap:op.sitemap,message:'No request sent. Add --execute only when sitemap submission is authorized.'};
  const headers={Authorization:'Bearer '+token};
  if (op.body) headers['Content-Type']='application/json';
  return jsonRequest(op.endpoint,{method:op.method,headers,...(op.body?{body:JSON.stringify(op.body)}:{})},fetchImpl);
}
export function oauthSetup(client, port, write=false) {
  if (!client?.installed?.client_id) throw new Error('Use a Google OAuth Desktop app client JSON (installed.client_id).');
  const verifier=randomBytes(48).toString('base64url'), state=randomBytes(32).toString('base64url');
  const redirect='http://127.0.0.1:'+port+'/oauth2/callback';
  const scope=write?SCOPES.write:SCOPES.read;
  const url=new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search=new URLSearchParams({client_id:client.installed.client_id,redirect_uri:redirect,response_type:'code',scope,state,code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256',access_type:'offline',prompt:'consent'}).toString();
  return {url:url.href,verifier,state,redirect,scope};
}
export function callbackCode(requestUrl, config) {
  const u=new URL(requestUrl,config.redirect);
  if (u.pathname!=='/oauth2/callback') throw new Error('Unexpected OAuth callback path.');
  const states=u.searchParams.getAll('state');
  const state=states.length===1?states[0]:'';
  const a=Buffer.from(state), b=Buffer.from(config.state);
  if (a.length!==b.length || !timingSafeEqual(a,b)) throw new Error('OAuth state did not match.');
  if (u.searchParams.has('error')) throw new Error('Google authorization was declined.');
  const codes=u.searchParams.getAll('code');
  if (codes.length!==1 || !codes[0]) throw new Error('OAuth callback did not contain a single code.');
  return codes[0];
}
async function authorize(clientFile, write=false) {
  const path=await localPrivatePath(clientFile);
  let client;
  try { client=JSON.parse(await readFile(path,'utf8')); } catch { throw new Error('Cannot read Desktop client JSON. Place it in .gsc-local first.'); }
  if (!client.installed?.client_id) throw new Error('Expected a Desktop app OAuth client, not a web client or service account.');
  let config, complete;
  let busy=false;
  const done=new Promise((resolveDone,rejectDone)=>{complete={resolve:resolveDone,reject:rejectDone};});
  // Prevent unhandled promise rejection while the listener is being configured.
  done.catch(()=>{});
  const server=createServer(async(req,res)=>{
    if (req.method!=='GET') {res.writeHead(405).end();return;}
    if (!config || busy) {res.writeHead(409).end();return;}
    let code;
    try {code=callbackCode(req.url,config);} catch (e) {
      res.writeHead(400,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}).end('Invalid or declined OAuth response. Return to the terminal.');
      if (e.message==='Google authorization was declined.') complete.reject(e);
      return;
    }
    busy=true;
    try {
      const body=new URLSearchParams({grant_type:'authorization_code',client_id:client.installed.client_id,code,code_verifier:config.verifier,redirect_uri:config.redirect});
      if (client.installed.client_secret) body.set('client_secret',client.installed.client_secret);
      const result=await jsonRequest(TOKEN_URL,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body});
      if (typeof result.refresh_token!=='string' || !result.refresh_token) throw new Error('No refresh token returned. Reauthorize with offline access.');
      const granted=(result.scope || config.scope).split(' ');
      if (!granted.includes(config.scope)) throw new Error('Required Search Console scope was not granted.');
      await saveCredentials({type:'authorized_user',client_id:client.installed.client_id,client_secret:client.installed.client_secret,refresh_token:result.refresh_token,scope:result.scope||config.scope});
      res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}).end('Search Console connected. Close this tab and return to the terminal.',()=>complete.resolve());
    } catch(e) {res.writeHead(500,{'Content-Type':'text/plain','Cache-Control':'no-store'}).end('Connection failed. Return to the terminal.',()=>complete.reject(e));}
  });
  const timer=setTimeout(()=>complete.reject(new Error('Authorization timed out after 5 minutes. Run auth again.')),300000);
  try {
    await new Promise((ok,bad)=>{server.once('error',bad);server.listen(0,'127.0.0.1',ok);});
    config=oauthSetup(client,server.address().port,write);
    console.log(JSON.stringify({authorizationUrl:config.url,scope:config.scope,message:'Open this URL in your system browser. Complete Google consent yourself. Tokens stay local.'},null,2));
    await done;
    return {connected:true,scope:config.scope,credentialsFile:'.gsc-local/credentials.json'};
  } finally {clearTimeout(timer);server.closeAllConnections();await new Promise(ok=>server.close(ok));}
}

export async function blogPlan({root=ROOT,site=DEFAULT_SITE,allLanguages=false,language='en'}={}) {
  validateSite(site);
  if (!LANGS.includes(language)) throw new Error('Unsupported blog language.');
  const content=resolve(root,'src/content/blog'), urls=[];
  const languages=allLanguages?LANGS:[language];
  for (const dir of (await readdir(content,{withFileTypes:true})).filter(x=>x.isDirectory()).sort((a,b)=>a.name.localeCompare(b.name))) {
    for (const lang of languages) {
      let body;
      try {body=await readFile(resolve(content,dir.name,dir.name+'.'+lang+'.md'),'utf8');} catch(e) {if(e.code==='ENOENT') continue;throw e;}
      const slug=body.match(/^slug:\s*["']?([a-z0-9-]+)["']?\s*$/m)?.[1];
      if (!slug) throw new Error('Blog file has no valid slug: '+dir.name);
      // Production canonical origin comes from the project, not a user-supplied alternate host.
      urls.push(withinSite('https://kssmi.com'+(lang==='en'?'':'/'+lang)+'/blog/'+slug+'/',site));
    }
  }
  return {site,sitemap:withinSite('https://kssmi.com/sitemap.xml',site),urlCount:urls.length,urls:[...new Set(urls)],requestIndexing:'Google Search Console UI only; API inspection does not request indexing.',propertyConsoleUrl:'https://search.google.com/search-console?resource_id='+encodeURIComponent(site)};
}
function inspectionSummary(url,result) {
  const r=result.inspectionResult || {}, i=r.indexStatusResult || {};
  return {url,verdict:i.verdict||'UNKNOWN',coverageState:i.coverageState||null,lastCrawlTime:i.lastCrawlTime||null,indexingState:i.indexingState||null,robotsTxtState:i.robotsTxtState||null,pageFetchState:i.pageFetchState||null,googleCanonical:i.googleCanonical||null,userCanonical:i.userCanonical||null,inspectionResultLink:r.inspectionResultLink||null,note:'This is Google’s known index state, not a live URL test or an indexing request.'};
}
const HELP=`Google Search Console local tool (Node 24+)\n\nnode scripts/search-console.mjs doctor\nnode scripts/search-console.mjs plan [--all-languages | --language en] [--site sc-domain:kssmi.com]\nnode scripts/search-console.mjs auth --client .gsc-local/oauth-client.json [--write]\nnode scripts/search-console.mjs sites\nnode scripts/search-console.mjs sitemaps [--site https://kssmi.com/]\nnode scripts/search-console.mjs submit-sitemap [--site ...] [--url https://kssmi.com/sitemap.xml] [--execute]\nnode scripts/search-console.mjs inspect --url https://kssmi.com/blog/SLUG/ [--site ...]\nnode scripts/search-console.mjs inspect --urls-file PATH [--site ...]\n\nSitemap submission defaults to a credential-free dry run. Inspection only reads Google’s index state.\nOrdinary blog URL indexing requests are supported via the browser skill, not the restricted Indexing API.\nSee docs/search-console.md. Credentials are local and never included in website builds.\n`;
export async function main(argv=process.argv.slice(2)) {
  const {command,options:o,args}=parseArgs(argv);
  if (args.length) throw new Error('Unexpected positional arguments. Use --url for a URL.');
  if (command==='help' || o.help) {console.log(HELP);return;}
  const allowed={doctor:[],plan:['all-languages','language','site'],auth:['client','write'],sites:[],sitemaps:['site'],'submit-sitemap':['site','url','execute'],inspect:['site','url','urls-file']};
  if (!Object.hasOwn(allowed,command)) throw new Error('Unknown command. Run help.');
  for (const key of Object.keys(o)) if (!allowed[command].includes(key)) throw new Error(`--${key} is not valid for ${command}.`);
  let result;
  const site=validateSite(o.site||process.env.GSC_SITE_URL||DEFAULT_SITE);
  if (command==='doctor') {
    let connected=false;
    try {await readCredentials();connected=true;} catch {}
    result={node:process.version,configured:connected,site,readiness:connected?'Local credential exists; use sites to verify access.':'API not connected; browser skill works with your existing Google login.',sitemap:'https://kssmi.com/sitemap.xml'};
  } else if (command==='plan') result=await blogPlan({site,allLanguages:!!o['all-languages'],language:o.language||'en'});
  else if (command==='auth') {
    if (!o.client) throw new Error('auth requires --client .gsc-local/oauth-client.json');
    result=await authorize(o.client,!!o.write);
  } else {
    let urls;
    if (command==='inspect') {
      if (!!o.url===!!o['urls-file']) throw new Error('inspect requires exactly one of --url and --urls-file.');
      if (o.url) urls=[o.url];
      else {
        let input;
        try {input=JSON.parse(await readFile(resolve(o['urls-file']),'utf8'));} catch {throw new Error('Cannot read URL-list JSON. Use a JSON array or plan output.');}
        urls=Array.isArray(input)?input:input?.urls;
      }
      if (!Array.isArray(urls) || !urls.length || urls.length>200 || urls.some(x=>typeof x!=='string')) throw new Error('Provide a JSON array with 1–200 URL strings.');
      urls=[...new Set(urls.map(x=>withinSite(x,site)))];
    }
    const op=command==='inspect'?null:operation(command,site,o.url||'https://kssmi.com/sitemap.xml',!!o.execute);
    if (command==='submit-sitemap' && !o.execute) result=await runApi(op,null);
    else {
      const creds=await readCredentials();
      if (command==='submit-sitemap' && !(creds.scope||'').split(' ').includes(SCOPES.write)) throw new Error('Sitemap submission requires write scope. Reauthorize with auth --write.');
      const token=await accessToken(creds);
      if (command==='inspect') {
        result=[];
        // Bounded and sequential: stop at the first permission/quota/transport error.
        for (const url of urls) result.push(inspectionSummary(url,await runApi(operation('inspect',site,url),token)));
      } else {
        result=await runApi(op,token);
        if (command==='submit-sitemap') result={submitted:true,site,sitemap:op.sitemap,note:'Google accepted the sitemap submission; this does not prove crawling or indexing.'};
      }
    }
  }
  console.log(JSON.stringify(result,null,2));
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  main().catch(error=>{console.error(error.message);process.exitCode=1;});
  // Report safe, purpose-built errors, never credential or raw OAuth response bodies.
}
