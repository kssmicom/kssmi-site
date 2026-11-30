import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {ROOT,SCOPES,parseArgs,validateSite,withinSite,operation,localPrivatePath,jsonRequest,accessToken,runApi,oauthSetup,callbackCode,blogPlan} from '../scripts/search-console.mjs';

const site='https://kssmi.com/';
const reply=(body,status=200)=>new Response(typeof body==='string'?body:JSON.stringify(body),{status});

test('property boundaries reject other origins, deceptive hosts and wrong path prefixes',()=>{
  assert.equal(withinSite(site+'blog/a/',site),site+'blog/a/');
  assert.equal(withinSite('https://www.kssmi.com/a','sc-domain:kssmi.com'),'https://www.kssmi.com/a');
  for (const url of ['https://kssmi.com.evil.test/','https://evilkssmi.com/','https://kssmi.com:999/a','http://kssmi.com/','https://user:secret@kssmi.com/']) assert.throws(()=>withinSite(url,site));
  assert.throws(()=>withinSite('https://kssmi.com.evil.test/','sc-domain:kssmi.com'));
  assert.throws(()=>withinSite(site+'bloggers/a/',site+'blog/'));
  assert.throws(()=>validateSite(site+'blog'));
});
test('Sitemap submission uses encoded official endpoint, PUT and no body',async()=>{
  const op=operation('submit-sitemap',site,site+'sitemap.xml',true);
  assert.equal(op.endpoint,'https://www.googleapis.com/webmasters/v3/sites/https%3A%2F%2Fkssmi.com%2F/sitemaps/https%3A%2F%2Fkssmi.com%2Fsitemap.xml');
  let calls=0;
  assert.deepEqual(await runApi(op,'test-token',async(url,init)=>{
    calls++;assert.equal(url,op.endpoint);assert.equal(init.method,'PUT');assert.equal(init.body,undefined);assert.equal(init.redirect,'error');assert.equal(init.headers.Authorization,'Bearer test-token');return reply('');
  }),{});
  assert.equal(calls,1);
  assert.throws(()=>operation('submit-sitemap',site,site+'blog/a/'));
  assert.throws(()=>operation('request-indexing',site,site+'blog/a/'));
});
test('dry run makes zero network calls and needs no token',async()=>{
  const result=await runApi(operation('submit-sitemap',site,site+'sitemap.xml'),null,()=>{throw new Error('network forbidden');});
  assert.equal(result.dryRun,true);
});
test('inspection is read-only Google index inspection with explicit property',async()=>{
  const op=operation('inspect','sc-domain:kssmi.com',site+'blog/a/');
  await runApi(op,'fake',async(url,init)=>{
    assert.equal(url,'https://searchconsole.googleapis.com/v1/urlInspection/index:inspect');
    assert.deepEqual(JSON.parse(init.body),{inspectionUrl:site+'blog/a/',siteUrl:'sc-domain:kssmi.com',languageCode:'zh-CN'});
    return reply({inspectionResult:{indexStatusResult:{verdict:'PASS'}}});
  });
  await assert.rejects(runApi({method:'GET',endpoint:'https://evil.test/'},'fake'),/Unsupported/);
});
test('OAuth PKCE, unpredictable state and callback validation',()=>{
  const client={installed:{client_id:'test-client'}};
  const c=oauthSetup(client,12345,true), u=new URL(c.url);
  assert.equal(u.origin,'https://accounts.google.com');
  assert.equal(u.searchParams.get('scope'),SCOPES.write);
  assert.equal(u.searchParams.get('code_challenge'),createHash('sha256').update(c.verifier).digest('base64url'));
  assert.equal(u.searchParams.get('code_challenge_method'),'S256');
  assert.equal(c.redirect,'http://127.0.0.1:12345/oauth2/callback');
  assert.notEqual(c.state,oauthSetup(client,12345).state);
  assert.equal(callbackCode('/oauth2/callback?state='+c.state+'&code=example',c),'example');
  for (const suffix of ['?state=wrong&code=x','?state='+c.state+'&state='+c.state+'&code=x','?state='+c.state+'&code=x&code=y','?state='+c.state+'&error=access_denied']) assert.throws(()=>callbackCode('/oauth2/callback'+suffix,c));
  assert.throws(()=>callbackCode('/wrong?state='+c.state+'&code=x',c));
});
test('credential paths cannot point into public, dist or outside the private directory',async()=>{
  for (const path of ['public/oauth.json','dist/token.json','../credentials.json','.gsc-local/../public/token.json','.gsc-local']) await assert.rejects(localPrivatePath(path),/inside/);
  assert.equal(await localPrivatePath('.gsc-local/oauth-client.json'),ROOT+'/.gsc-local/oauth-client.json');
});
test('refresh uses fixed Google endpoint without redirect forwarding',async()=>{
  const token=await accessToken({client_id:'fake-client',refresh_token:'private-refresh',client_secret:'private-secret'},async(url,init)=>{
    assert.equal(url,'https://oauth2.googleapis.com/token');assert.equal(init.redirect,'error');assert.equal(init.body.get('refresh_token'),'private-refresh');assert.equal(init.body.get('grant_type'),'refresh_token');return reply({access_token:'private-access'});
  });
  assert.equal(token,'private-access');
});
test('quota and OAuth errors do not echo private server response bodies',async()=>{
  for (const status of [400,401,403,429,500]) await assert.rejects(jsonRequest('https://oauth2.googleapis.com/token',{},async()=>reply({secret:'private-refresh'},status)),error=>error.message.includes('HTTP '+status)&&!error.message.includes('private-refresh'));
  await assert.rejects(jsonRequest('https://oauth2.googleapis.com/token',{},async()=>{throw new Error('private-secret');}),e=>!e.message.includes('private-secret'));
});
test('plan includes the three reviewed posts and their 17 language versions',async()=>{
  const en=await blogPlan(), all=await blogPlan({allLanguages:true});
  const slugs=['eyewear-frame-materials-comparison','eyewear-lens-materials-comparison','oem-vs-odm-eyewear'];
  for (const slug of slugs) {
    assert.ok(en.urls.includes(site+'blog/'+slug+'/'));
    assert.equal(all.urls.filter(url=>url.endsWith('/blog/'+slug+'/')).length,17);
  }
  assert.equal(new Set(all.urls).size,all.urls.length);
  assert.ok(en.urls.every(url=>url.startsWith(site+'blog/')));
  assert.ok((await blogPlan({language:'zh'})).urls.every(url=>url.startsWith(site+'zh/blog/')));
  assert.match(all.requestIndexing,/UI only/);
});
test('CLI dry-run succeeds without local OAuth setup, and malformed arguments fail visibly',()=>{
  const execute=(args)=>spawnSync(process.execPath,['scripts/search-console.mjs',...args],{cwd:ROOT,encoding:'utf8'});
  const preview=execute(['submit-sitemap']);assert.equal(preview.status,0);assert.equal(JSON.parse(preview.stdout).dryRun,true);
  for (const args of [['inspect'],['submit-sitemap','--write'],['inspect','--url',site,'--execute']]) {
    const result=execute(args);assert.equal(result.status,1);assert.ok(result.stderr.trim());
  }
  assert.throws(()=>parseArgs(['inspect','--url','a','--url','b']),/Duplicate/);
});
