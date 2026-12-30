// A read-only release check for the code shared with a private checkout.
// No tenant endpoints or online state are required.
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFileSync,statSync,realpathSync,readdirSync} from 'node:fs';
import {resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {strict as assert} from 'node:assert';
import {sfProfile,sfBudget,sfDevice} from './studio/production.js';
const root=realpathSync(fileURLToPath(new URL('.',import.meta.url)));
const sha=buf=>createHash('sha256').update(buf).digest('hex');
const args=process.argv.slice(2);
assert.ok(args.length===0||args.length===2&&args[0]==='--private'||args.length===4&&args[0]==='--private'&&args[2]==='--relay','Use node check.mjs [--private /path/to/checkout [--relay /path/to/relay]]');
const other=args.length?realpathSync(args[1]):null;
if(other)assert.notEqual(root,other);
const file=readFileSync(resolve(root,'shared.sha256'),'utf8');
const paths=new Set();
for(const line of file.trim().split('\n')){
 const m=/^([0-9a-f]{64})  ((?:studio|renderer|tests)\/[a-z0-9_.-]+\.(?:m?js|py|html|css)|renderer\/link-wheels\.json|drizzle\/0002_sofia_made\.sql)$/.exec(line);
 assert.ok(m,'无法识别共享清单');
 const [,hash,rel]=m;
 assert.ok(!paths.has(rel),'重复路径');paths.add(rel);
 for(const tree of [root,other].filter(Boolean)){
  const f=realpathSync(resolve(tree,rel));
  assert.ok(f.startsWith(tree+sep)&&statSync(f).isFile());
  assert.equal(sha(readFileSync(f)),hash,'版本差异 '+rel);
 }
 if(rel.endsWith('.js')||rel.endsWith('.mjs'))execFileSync(process.execPath,['--check',rel],{cwd:root});
 if(rel.endsWith('.py'))execFileSync('python3',['-B','-c','import ast,sys,pathlib; ast.parse(pathlib.Path(sys.argv[1]).read_bytes())',rel],{cwd:root});
}
for(const dir of ['studio','renderer','tests','drizzle'])for(const f of readdirSync(resolve(root,dir))){
 if(f==='__pycache__')continue;
 assert.ok(paths.has(dir+'/'+f),'未登记文件 '+dir+'/'+f);
}
// The isolated runner lives in the source package only. Never bundle the
// model, private receipts, credential cache or trial media into either tree.
const runner=['check_delivery.py','compose.py','delivery.py','infer.py','media_manifest.py','pack_voice.py','render_board.py','run.mjs','run_checks.py','surfaces.mjs'];
assert.deepEqual(readdirSync(resolve(root,'runner')).filter(n=>n!=='__pycache__').sort(),runner);
for(const name of runner){
 const file=realpathSync(resolve(root,'runner',name));
 assert.ok(file.startsWith(root+sep+'runner'+sep)&&statSync(file).isFile());
 if(name.endsWith('.mjs'))execFileSync(process.execPath,['--check',file],{cwd:root});
 else execFileSync('python3',['-B','-c','import ast,sys,pathlib; ast.parse(pathlib.Path(sys.argv[1]).read_bytes())',file],{cwd:root});
}
if(other){
 for(const name of ['build.mjs','baseline/adapter.mjs','archive/v4r1/manifest.json','renderer/scene.py','renderer/atelier.py','studio/proof.js','studio/node.public','studio/library.public','vendor/shot-stage.js','renderer/fit-index.json','studio/link-worker.zip','archive/fittings/SINK.01.glb']){
  assert.ok(statSync(resolve(other,name)).isFile(),'私有依赖缺失 '+name);
 }
 // The private ZIP is published separately. Validate byte offsets and model
 // dependencies too, since the Worker serves slices from a reconstructed ZIP.
 const get=name=>readFileSync(resolve(other,name));
 const catalog=JSON.parse(get('archive/v4r1/manifest.json'));
 const edition=JSON.parse(get('archive/fittings/edition.json'));
 const pins=JSON.parse(get('renderer/fit-index.json'));
 assert.equal(catalog.rows.length,81);
 assert.equal(edition.library,catalog.digest);
 assert.equal(edition.version,'F1');
 assert.equal(edition.zip,'Sofia-Kitchen-F1.zip');
 const archive=get('archive/fittings/Sofia-Kitchen-F1.zip');
 assert.equal(archive.length,edition.bytes);
 assert.equal(sha(archive),edition.digest);
 const entries=['FAYVEN.I01','FAYVEN.K01','FAYVEN.X02','SINK.01'];
 assert.deepEqual(edition.rows.map(r=>r.source).sort(),entries);
 for(const r of edition.rows){
  const id=r.source, glb=get('archive/fittings/'+id+'.glb');
  assert.equal(r.file,'glb/'+id+'-fit.glb');
  assert.equal(r.photo,'preview/'+id+'.jpg');
  assert.equal(sha(glb),pins[id].sha);
  assert.equal(glb.length,pins[id].bytes);
  assert.equal(r.sha,pins[id].sha);
  assert.equal(r.base||null,pins[id].base||null);
  if(id!=='SINK.01')assert.equal(catalog.rows.find(row=>row.id===id).sha,r.base);
  for(const [name,digest] of [[r.file,r.sha],[r.photo,r.picture]]){
   const {at,size}=edition.offsets[name];
   assert.ok(Number.isSafeInteger(at)&&Number.isSafeInteger(size)&&at>0&&size>0&&at+size<=archive.length);
   assert.equal(sha(archive.subarray(at,at+size)),digest,name);
  }
 }
 console.log('PASS · R1 原库与 F1 独立包、4 个模型和 4 张预览逐项核对');
}
const sharedPolicy=['config/outcome-spaces.js',...['core','skills','runtime'].map(n=>'src/taskflows/supervisor-'+n+'.js')];
for(const rel of sharedPolicy){
 const source=readFileSync(resolve(root,'..',rel));
 if(other)assert.ok(source.equals(readFileSync(resolve(other,'studio',rel.split('/').at(-1)))),'总控策略不同步 '+rel);
}
const relayPaths=[];
for(const line of readFileSync(resolve(root,'relay.sha256'),'utf8').trim().split('\n')){
 const m=/^([a-f0-9]{64})  relay\/(relay.mjs|build.mjs|test.mjs|drizzle\/0000_relay.sql)$/.exec(line);
 assert.ok(m);
 const [,hash,name]=m;
 assert.ok(!relayPaths.includes(name));relayPaths.push(name);
 assert.equal(sha(readFileSync(resolve(root,'relay',name))),hash);
 if(args[3])assert.equal(sha(readFileSync(resolve(args[3],name))),hash);
}
assert.equal(relayPaths.length,4);
console.log('PASS · 4 个独立中转文件'+(args[3]?'与中转版本一致':'已核对'));
const q={card:'NVIDIA TEST',backend:'OPTIX',slot:'test-slot-01',memory:8192,hourCents:130,reserveCents:5,limit:3600,probeMs:42000,program:'1'.repeat(64),samples:24,currency:'USD',gpuOnly:true};
assert.equal(sfBudget(sfDevice(q)),135);
for(const patch of [{backend:'CPU'},{gpuOnly:false},{samples:1},{hourCents:-1},{currency:'XYZ'},{probeMs:0},{limit:0}]){
 assert.equal(sfDevice({...q,...patch}),null);
}
assert.deepEqual(sfProfile('preview',511),{stage:'preview',width:270,height:480,frames:256,fps:12,samples:4});
assert.deepEqual(sfProfile('master',511),{stage:'master',width:540,height:960,frames:511,fps:24,samples:10});
assert.equal(sfProfile('other',511),null);
console.log('PASS',paths.size,'个共享文件',other?'两仓一致':'公开目录自检','· 清单',sha(file));
for(const [runtime,a] of [[process.execPath,['check-fittings.mjs']],[process.execPath,['tests/workshop-contract.mjs']],[process.execPath,['tests/shot-choice.mjs']],[process.execPath,['tests/policy.mjs']],['python3',['-B','tests/cadence.py']]])execFileSync(runtime,a,{cwd:root,stdio:'inherit'});
