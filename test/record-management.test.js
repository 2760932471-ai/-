import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';
import {createWorkspaceManager,ensureMuyajuWorkspace} from '../src/workspaces.js';
import {createPlatform} from '../src/platform.js';
import {recordRoute} from '../src/record-management.js';

const folder=async t=>{
 const dir=await mkdtemp('/tmp/manage-workbench-');
 t.after(()=>rm(dir,{recursive:true,force:true}));
 return dir;
};
const chat={provider:'api',name:'门店分析',model:'demo-analyst',secretEnv:'MODEL_SECRET_SAMPLE',endpoint:'https://models.example.org/v1/chat/completions'};
const picture={provider:'openai',enabled:true,name:'主图制作',model:'demo-studio',secretEnv:'IMAGE_SECRET_SAMPLE',endpoint:'https://models.example.org/v1'};
const request={requestId:'rename-demo-1234',text:'只用我的资料分析淋浴花洒的试销机会',executionMode:'flow'};
const version=revision=>({revision});
test('task titles do not rewrite briefs or their evidence, archived tasks leave the scheduler and resume only explicitly',async t=>{
 const dir=await folder(t);
 let p=await createPlatform(dir);
 const g=await p.create(request);
 const {id}=g;
 await p.records.renameGoal(id,{name:'花洒初选',revision:g.version});
 assert.equal(p.goals()[0].text,request.text);
 assert.equal(p.goals()[0].displayTitle,'花洒初选');
 await assert.rejects(p.records.remove('goals',id,version(g.version)),{status:409});
 const entry=await p.records.remove('goals',id,{...version(g.version),titleRevision:1});
 assert.equal(p.goals().length,0);
 assert.equal(p.hasFlowGoal(id),false);
 assert.equal(entry.name,'花洒初选');
 assert.deepEqual(Object.keys(entry).sort(),['token','type','kind','name','id','deletedAt'].sort());
 await assert.rejects(p.create(request),{status:404});
 await assert.rejects(p.records.remove('goals',id,version(g.version)),{status:404});
 await p.pump();
 p=await createPlatform(dir);
 assert.deepEqual(p.records.list(),[entry]);
 const other=await createPlatform(dir+'/other');
 await assert.rejects(other.records.restore(entry.token),{status:404});
 await p.records.restore(entry.token);
 const restored=p.goals()[0];
 assert.equal(restored.id,id);
 assert(restored.paused);
 assert.equal(restored.text,request.text);
 assert.deepEqual(restored.artifacts,g.artifacts);
 await assert.rejects(p.records.restore(entry.token),{status:404});
 assert.equal((await p.create(request)).id,id);
 assert(!recordRoute('goals/'+id+'/actions','DELETE',null,p));
});
test('workspace recycle persists, isolates deleted spaces from requests and pumps, and honors role conflicts and startup',async t=>{
 const root=await folder(t);
 let m=await createWorkspaceManager(root);
 const w=await ensureMuyajuWorkspace(m);
 const p=await m.get(w.id);
 await p.workforce.saveModel(null,chat);
 await assert.rejects(m.remove('default',version(1)),/默认空间/);
 await assert.rejects(m.remove(w.id,version(5)),{status:409});
 const saved=await m.remove(w.id,w);
 assert(!m.list().some(r=>r.id===w.id));
 await assert.rejects(m.get(w.id),{status:404});
 await assert.rejects(p.workforce.saveModel(null,chat),{status:404});
 await m.pump();
 m=await createWorkspaceManager(root);
 assert.equal(await ensureMuyajuWorkspace(m),null);
 assert.deepEqual(m.deleted(),[saved]);
 assert.equal((await m.importMuyajuModels()).status,'unbound');
 const w2=await m.save(null,{name:'第二家店',employeeBindings:w.employeeBindings});
 await assert.rejects(m.restore(w.id,saved),/已绑定/);
 await m.save(w2.id,{...w2,employeeBindings:[]});
 const again=await m.restore(w.id,saved);
 assert.equal(again.id,w.id);
 await assert.rejects(p.workforce.saveModel(null,{...chat,name:'迟到的写入'}),{status:404});
 assert((await m.get(w.id)).workforce.view().models.some(x=>x.name===chat.name));
});
test('delete restrictions protect references and archive summaries never reveal secrets, skill code or dispatch payloads',async t=>{
 const root=await folder(t);
 let p=await createPlatform(root);
 const fallback=p.workforce.view().employees.find(e=>e.id==='employee-growth');
 const base=await p.records.remove('employees',fallback.id,version(1));
 p=await createPlatform(root);
 assert(!p.workforce.view().employees.some(e=>e.id===fallback.id));
 await p.records.restore(base.token);
 const model=await p.workforce.saveModel(null,chat);
 const employee=await p.workforce.saveEmployee(null,{name:'门店分析师',mode:'model',modelId:model.id,
  roleId:'analysis',skillIds:[],maxSteps:3,enabled:true,instructions:'测试读取'});
 await assert.rejects(p.records.remove('models',model.id,version(1)),/门店分析师/);
 const staff=await p.records.remove('employees',employee.id,version(1));
 const bin=await p.records.remove('models',model.id,version(1));
 assert(p.workforce.view().models.length===0);
 await assert.rejects(p.records.restore(staff.token),/恢复.*模型/);
 assert(!/MODEL_SECRET|https:|测试读取/.test(JSON.stringify(p.records.list())));
 await p.records.restore(bin.token);
 await p.records.restore(staff.token);
 assert.equal(p.workforce.view().models[0].revision,2);
 assert.equal(p.workforce.view().employees.find(e=>e.id===employee.id).revision,2);
 await assert.rejects(p.records.remove('employees',employee.id,version(1)),{status:409});
 await assert.rejects(p.records.remove('models',model.id,version(1)),{status:409});
 const code=await p.workforce.saveEmployee(null,{mode:'code',name:'定制脚本',codeLanguage:'javascript',codeSource:'export const customPrivate = 123;'});
 const archived=await p.records.remove('employees',code.id,version(1));
 assert.throws(()=>p.workforce.employeeCode(code.id));
 assert(!JSON.stringify(p.records.list()).includes('customPrivate'));
 await p.records.restore(archived.token);
 assert.match(p.workforce.employeeCode(code.id).codeSource,/customPrivate/);
});
test('templates, image profiles, shops, connectors, materials, and synchronized sources are removable and restorable',async t=>{
 const root=await folder(t);
 const p=await createPlatform(root);
 const base=p.flows.view().templates.find(x=>x.id==='content');
 const tpl=await p.flowTemplatesManager.save(null,{name:'上新工作',nodes:base.nodes});
 const image=await p.images.saveModel(null,picture);
 const mcp=await p.connectors.save(null,{name:'外部报表',provider:'mcp',enabled:true,endpoint:'https://example.org/mcp',timeoutMs:30000,secretEnv:''});
 const store=await p.integrations.saveStore(null,{name:'花洒店',platform:'taobao',shopId:'889',url:'https://shop.example.org',enabled:false});
 const source=await p.sources.saveSource(null,{name:'试销',kind:'knowledge',mode:'manual',enabled:true});
 const material=await p.sources.saveMaterial(null,{sourceId:source.id,type:'document',body:'不得出现在回收站列表内',title:'走访记录',rights:'reference'});
 await assert.rejects(p.records.remove('sources',source.id,version(1)),/走访记录/);
 await assert.rejects(p.records.remove('flows/templates',base.id,version(1)),{status:404});
 const cases=[
  ['flows/templates',tpl,()=>p.flows.view().templates],
  ['images/models',image,()=>p.images.view().models],
  ['connectors',mcp,()=>p.connectors.view().connectors],
  ['integrations/stores',store,()=>p.integrations.view().stores],
  ['materials',material,()=>p.sources.view().materials],['sources',source,()=>p.sources.view().sources]
 ];
 for(const [kind,obj,items] of cases){
  const id=obj.id;
  assert(items().some(r=>r.id===id),kind);
  const del=recordRoute(kind+'/'+id,'DELETE',null,p);
  const changes=await Promise.allSettled([del(version(obj.revision)),del(version(obj.revision))]);
  assert.deepEqual(changes.map(r=>r.status),['fulfilled','rejected']);
  assert(!items().some(r=>r.id===id),kind);
 }
 const bin=p.records.list();
 assert(!/不得出现在|SECRET|example.org/.test(JSON.stringify(bin)));
 assert.equal(bin.length,cases.length);
 const another=await p.images.saveModel(null,{...picture,name:'主图草稿',model:'other'});
 assert(another.revision>image.revision);
 for(const item of bin)await recordRoute('recycle/'+item.token+'/restore','POST',null,p)();
 assert(p.images.view().models.find(r=>r.id===image.id).revision>another.revision);
 await assert.rejects(p.flowTemplatesManager.save(tpl.id,{...tpl,name:'过期的编辑'}),{status:409});
 await assert.rejects(p.sources.saveSource(source.id,{...source,name:'过期的编辑'}),{status:409});
 for(const [kind,obj,items] of cases)assert(items().some(r=>r.id===obj.id),kind);
 assert(!p.records.list().length);
});
test('a custom analysis skill is removed with its entire history and can be restored intact',async t=>{
 const dir=await folder(t);
 await createPlatform(dir);
 const path=dir+'/platform.json';
 const d=JSON.parse(await readFile(path));
 const id='analysis.custom_test';
 d.analysisMethods=[1,2].map(version=>({id,version,name:'试销口径',method:'核对不同价格区间的试销量和退款原因',purpose:'核对试销',questions:['口径一致吗']}));
 d.discoveredSkills=[{id:'public-abc',name:'收录方法',revision:'sha-example',source:'https://example.org',snapshot:'private copy',scopes:[]}];
 await writeFile(path,JSON.stringify(d));
 const p=await createPlatform(dir);
 const entries=[await p.records.remove('methods',id,version(2)),await p.records.remove('library','public-abc',version('sha-example'))];
 assert(!p.workforce.view().skills.some(s=>s.id===id));
 assert(!p.workforce.view().learnedMethods.length);
 for(const {token} of entries)await p.records.restore(token);
 assert.equal(p.workforce.view().skills.find(s=>s.id===id).version,2);
 assert.equal(p.workforce.view().learnedMethods.length,1);
});

test('restoring a derived analysis checks its original base version first',async t=>{
 const dir=await folder(t);
 await createPlatform(dir);
 const path=dir+'/platform.json',d=JSON.parse(await readFile(path));
 const baseId='analysis.custom_origin',id='analysis.custom_derived';
 d.analysisMethods=[{id:baseId,name:'原分析',version:1},{id,name:'衍生分析',version:1,baseId,baseVersion:1}];
 await writeFile(path,JSON.stringify(d));
 const p=await createPlatform(dir);
 await assert.rejects(p.records.remove('methods',baseId,version(1)),{status:409});
 const child=await p.records.remove('methods',id,version(1));
 const parent=await p.records.remove('methods',baseId,version(1));
 await assert.rejects(p.records.restore(child.token),/基础版本/);
 await p.records.restore(parent.token);
 await p.records.restore(child.token);
 assert.deepEqual(p.records.list(),[]);
});
