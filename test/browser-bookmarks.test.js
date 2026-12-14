import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,linkSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,rmSync,statSync,symlinkSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createBookmarks} from '../src/browser/bookmarks.js';

const fields={name:'慕雅居数据 BI',endpoint:'https://Reports.example.org/dashboard#!/sales'};
const publicIPv4={address:'93.184.216.34',family:4};
const lookup=async()=>[publicIPv4];
function fixture(t,resolve=lookup){
 const root=mkdtempSync(join(tmpdir(),'browser-bookmarks-'));
 t.after(()=>rmSync(root,{force:true,recursive:true}));
 const base=join(root,'browser-sessions');
 return {base,file:join(base,'bookmarks.json'),store:createBookmarks(base,{lookup:resolve})};
}

test('common sites are private to the workspace, restartable and independently removable per account',async t=>{
 const {base,file,store}=fixture(t);
 const other=createBookmarks(join(base,'other'),{lookup});
 assert.deepEqual(store.list(),[]);
 assert.equal(existsSync(base),false);
 const first=await store.add({action:'addSite',...fields,description:' 看销售情况 ',loginUrl:'https://Login.example.org',domains:['reports.example.org','CDN.example.org']});
 assert.match(first.site,/^custom-[0-9a-f-]{36}$/);
 assert.deepEqual(first,{custom:true,site:first.site,name:fields.name,description:'看销售情况',
  endpoint:'https://reports.example.org/dashboard#!/sales',loginUrl:'https://login.example.org/',
  domains:['reports.example.org','login.example.org','cdn.example.org']});
 assert.equal(statSync(base).mode&0o777,0o700);
 assert.equal(statSync(file).mode&0o777,0o600);
 assert.deepEqual(readdirSync(base),['bookmarks.json']);
 const second=await store.add({...fields,name:'另一个账号'});
 assert.equal(second.loginUrl,second.endpoint);
 assert.notEqual(first.site,second.site);
 assert.deepEqual(other.list(),[]);
 await assert.rejects(other.resolve(first),{status:409});
 const next=createBookmarks(base,{lookup});
 assert.deepEqual(next.list(),[first,second]);
 next.list()[0].domains.push('extra.example.org');
 assert.deepEqual(next.list(),[first,second]);
 next.remove(first.site);
 assert.deepEqual(store.list(),[second]);
 assert.throws(()=>next.remove('../'+second.site),{status:404});
 await assert.rejects(store.resolve(first),{status:409});
 assert.ok(!readFileSync(file,'utf8').includes(first.site));
});

test('overlapping additions retain distinct names and reject canonical duplicates',async t=>{
 const {store,base}=fixture(t);
 const other=createBookmarks(base,{lookup});
 const result=await Promise.allSettled([store.add(fields),other.add({...fields,name:'慕雅居数据ｂｉ'}),store.add({...fields,name:'另一个网站'})]);
 assert.deepEqual(result.map(r=>r.status),['fulfilled','rejected','fulfilled']);
 assert.equal(result[1].reason.status,409);
 assert.equal(store.list().length,2);
});

test('validate business page, login and extra host arguments before DNS or persistence',async t=>{
 let calls=0;
 const {store,base}=fixture(t,async()=>{calls++;return [publicIPv4];});
 const invalid={code:'INVALID_BROWSER_SITE'};
 for(const value of ['http://example.org','data:text/plain,x','https://localhost','https://intra.local/',
  'https://intra.internal','https://172.16.0.1','https://[::1]','https://0x7f000001','https://example.org:8080',
  'https://user:pass@example.org','https://@example.org','https://example.org?token=secret',
  'https://example.org/#access_token=secret','https://example.org/#!/account?token=secret',
  'https://example.org/a%3ftoken%3Dsecret','https://example.org/;jsessionid=secret',
  'https://*.example.org','https://x.example.org,evil.com','https://example.org\n--proxy-server=x']){
  await assert.rejects(store.add({...fields,endpoint:value}),invalid);
  await assert.rejects(store.add({...fields,loginUrl:value}),invalid);
 }
 for(const host of ['*','--bad.example.org','localhost','example.org,MAP * 127.0.0.1','https://example.org',
  '10.0.0.2','*.example.org','example.org:80','example.org/path','user@example.org','%65xample.org'])
  await assert.rejects(store.add({...fields,domains:[host]}),invalid);
 for(const name of ['','   ','达摩盘','生意参谋','边界bi','１６８８','ＴＭＡＬＬ','天猫','<img>','../other','a'.repeat(61)])
  await assert.rejects(store.add({...fields,name}),invalid);
 await assert.rejects(store.add({...fields,site:'dmp'}),invalid);
 await assert.rejects(store.add({...fields,domains:Array(13).fill('example.org')}),invalid);
 assert.equal(calls,0);
 assert.equal(existsSync(base),false);
});

test('resolve pins public answers per session and refuses mixed or rebound addresses on every origin',async t=>{
 let answer,lookups=[];
 const {store}=fixture(t,async(host,opts)=>{
  lookups.push([host,opts]);
  if(host==='static.example.org')return [{address:'2606:4700:4700::1111',family:6}];
  if(host==='login.example.org'&&answer)return answer;
  return [publicIPv4];
 });
 const setup={...fields,loginUrl:'https://login.example.org/sso',domains:['static.example.org']};
 const row=await store.add(setup);
 assert.equal(await store.resolve(row),'MAP reports.example.org 93.184.216.34,MAP login.example.org 93.184.216.34,MAP static.example.org [2606:4700:4700::1111],MAP * ~NOTFOUND');
 const expected=row.domains.map(host=>[host,{all:true,verbatim:true}]);
 assert.deepEqual(lookups,[...expected,...expected]);
 await assert.rejects(store.resolve({...row,domains:['other.example.org']}),{status:409});
 for(const address of ['127.0.0.1','169.254.169.254','100.64.0.1','10.0.0.1','192.168.0.1','224.0.0.1','::1','::ffff:192.168.0.1',
  '2001:0DB8::1','2002::1','3fff::1','fd00::2','fe80::3','2606:4700::1111%zone','8.8.8.8,MAP * 127.0.0.1']){
  answer=[publicIPv4,{address}];
  await assert.rejects(store.resolve(row),{status:400});
  await assert.rejects(store.add({...setup,name:'其他账号'}),{status:400});
 }
 answer=[];
 await assert.rejects(store.resolve(row),{status:400});
 assert.deepEqual(store.list(),[row]);
});

test('DNS failures identify only the failed hostname, never the resolver diagnostics',async t=>{
 const {store}=fixture(t,async host=>{
  if(host==='cdn.example.org')throw Error('private resolver at 10.0.0.123');
  return [publicIPv4];
 });
 await assert.rejects(store.add({...fields,domains:['cdn.example.org']}),error=>{
  assert.match(error.message,/cdn\.example\.org/);
  assert.doesNotMatch(error.message,/private resolver|10\.0\.0\.123/);
  return true;
 });
 assert.deepEqual(store.list(),[]);
});

test('removing a site while a new DNS lookup is pending invalidates that launch',async t=>{
 const {store,base}=fixture(t);
 const row=await store.add(fields);
 const launch=store.resolve(row);
 createBookmarks(base,{lookup}).remove(row.site);
 await assert.rejects(launch,{status:409});
});

test('reject linked or tampered data instead of exposing or overwriting other files',async t=>{
 const {base,file,store}=fixture(t);
 const other=base+'-other';
 mkdirSync(other);
 symlinkSync(other,base);
 assert.throws(()=>store.list(),{status:500});
 await assert.rejects(store.add(fields),{status:500});
 assert.deepEqual(readdirSync(other),[]);
 rmSync(base);
 mkdirSync(base);
 writeFileSync(other+'/outside','[]');
 for(const create of [symlinkSync,linkSync]){
  create(other+'/outside',file);
  assert.throws(()=>store.list(),{status:500});
  rmSync(file);
 }
 const row=await store.add(fields);
 for(const change of [{site:'../../other'},{domains:['169.254.169.254']},{name:'达摩盘'},{endpoint:'file:///data'}]){
  writeFileSync(file,JSON.stringify([{...row,...change}]));
  assert.throws(()=>store.list(),{status:500});
 }
});
