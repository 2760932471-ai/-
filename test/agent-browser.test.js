import test from 'node:test';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {agentSessions,startAgentBrowser} from '../src/browser/agent-browser.js';
import {runBrowserAgent} from '../src/workforce/browser-agent.js';
import {tmallSearchUrl} from '../src/workforce/consumer-evidence.js';
import {sourcingURL} from '../public/sourcing.js';

test('CLI executes in bounded, isolated sessions, does not forward model keys or expose raw diagnostics',async t=>{
 const key='MODEL_SECRET_AGENT_TEST',before=process.env[key];process.env[key]='not-forwarded';
 t.after(()=>{if(before===undefined)delete process.env[key];else process.env[key]=before;});
 const calls=[];
 const open=agentSessions({executable:'',run:async(_bin,args,opts)=>{
  calls.push({args,opts});
  if(args.includes('scroll'))throw Error('private transport detail');
  return {stdout:JSON.stringify({success:true,data:{result:2}})};
 }});
 await assert.rejects(open('other'));
 const a=await open('tmall'),b=await open('1688');
 await assert.rejects(a.open(sourcingURL('花洒')));
 await assert.rejects(b.open('https://s.1688.com@other.com/'));
 assert.equal(calls.length,0);
 await a.open(tmallSearchUrl('花洒'));
 await b.open(sourcingURL('花洒'));
 const third=open('tmall');
 await assert.rejects(b.scroll('down'),/^Error: agent-browser [^a-z]+。$/);
 await a.close();await a.close();
 const c=await third;
 assert.equal(await c.evaluate('1+1'),2);
 await Promise.all([b.close(),c.close()]);
 const sessions=new Set();
 for(const {args,opts} of calls){
  assert.equal(opts.env[key],undefined);
  assert(!opts.shell);
  assert(args.includes('--allowed-domains')&&args.includes('--config'));
  sessions.add(args[args.indexOf('--session')+1]);
 }
 assert.equal(sessions.size,3);
 assert.equal(calls.filter(c=>c.args.at(-1)==='close').length,3);
});

test('real agent-browser CLI opens both marketplaces on intercepted fixtures, including a review click',async t=>{
 if(!process.env.AGENT_BROWSER_TEST_BIN)return t.skip('Set AGENT_BROWSER_TEST_BIN for real CLI integration');
 const execute=promisify(execFile),visited=[];
 const item='https://detail.tmall.com/item.htm?id=1234';
 const html=new Map([
  [tmallSearchUrl('花洒'),'<a href="'+item+'">手持花洒</a>'],
  [item,'<button>全部评价</button><div hidden data-review-item><span data-review-content>手柄很轻</span></div>'],
  [sourcingURL('花洒'),'<a href="https://detail.1688.com/offer/111.html"><h2>手持花洒</h2><span>￥23/只</span></a>'],
  ['https://detail.1688.com/offer/111.html','<main><div class="attributes"><span>材质</span><span>黄铜</span></div></main>']
 ]);
 const agent=await startAgentBrowser({bin:process.env.AGENT_BROWSER_TEST_BIN,run:async(bin,args,opts)=>{
  if(args.at(-2)!=='open')return execute(bin,args,opts);
  const url=args.at(-1),flags=args.slice(0,-2);
  assert(html.has(url));
  const route=await execute(bin,[...flags,'network','route','**/*','--body','{}'],opts);
  assert.equal(JSON.parse(route.stdout).success,true);
  const opened=await execute(bin,args,opts);
  visited.push(url);
  const content='document.body.innerHTML='+JSON.stringify(html.get(url))+';'+
   (url===item?'document.querySelector("button").onclick=()=>document.querySelector("div").hidden=false;':'')+'true';
  await execute(bin,[...flags,'eval',content],opts);
  return opened;
 }});
 assert.ok(agent);
 const result=await runBrowserAgent({goal:'分析天猫花洒评价'},{...agent.tmall(),reviewMode:'tmall',reviewQuery:'花洒',model:{},
  modelCall:async(_,messages)=>({message:{content:JSON.stringify(JSON.parse(messages[1].content).phase==='browser_review_selection'?
    {ids:['t0']}:{action:'click',ref:'r0'})}})});
 assert.equal(result.status,'succeeded',result.summary);
 assert.match(result.artifacts[0].body,/手柄很轻/);
 assert.equal((await agent.supply.search('花洒'))[0].price,23);
 assert.deepEqual((await agent.supply.detail('111')).facts,['材质：黄铜']);
 assert.deepEqual(visited,[...html.keys()]);
});
