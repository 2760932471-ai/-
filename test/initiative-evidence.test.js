import test from 'node:test';
import assert from 'node:assert/strict';
import {snapshotEvidence,checkEvidence,createEvidenceValidator} from '../src/initiative/evidence.js';
import {createInitiativeConnectorReader} from '../src/initiative/connector-evidence.js';

const before='2026-04-01T00:00:00.000Z', today='2026-04-02T00:00:00.000Z', later='2026-04-03T00:00:00.000Z';
function doc(id,title,body,updatedAt=before) {
  return {id,title,body,updatedAt,enabled:true,revision:1,baseId:'confirmed',source:'访谈记录'};
}
function fixtures() {
  return {knowledge:{bases:[{id:'confirmed',name:'已核准',enabled:true},{id:'blocked',enabled:false}],
    documents:[doc('first','读者回访','已售书箱用户询问搬家后重新组装。'),doc('second','工艺备注','冷压保护件要放在包装内。'),
      doc('tomorrow','未来资料','次日才公开',later),{...doc('confidential','旧版说明','已撤销'),baseId:'blocked'}]},
    sources:[{id:'internal',enabled:true,name:'实地登记'}],materials:[
      {id:'site',title:'工艺验证',body:'包装一周后保护件仍在。',sourceId:'internal',status:'approved',rights:'reference',updatedAt:today,revision:1},
      {id:'unchecked',title:'未核对',body:'不公开',sourceId:'internal',status:'pending',rights:'unknown',updatedAt:before,revision:1}]
  };
}

test('snapshots can replay at availability time, rotate within a stable version, and exclude revoked or unreviewed evidence',()=>{
  const data=fixtures();
  // A calendar replay uses the source expiry at that historical date.
  data.materials[0].expiresAt='2026-04-02';
  for(let i=0;i<12;i++)data.knowledge.documents.push(doc('k'+i,'记录'+i,'某一位独立访谈者的原话'));
  const at=rotation=>snapshotEvidence(data,{now:today,rotation,limit:4});
  const a=at(0),b=at(5);
  assert.equal(a.fingerprint,b.fingerprint);
  assert.notDeepEqual(a.records.map(r=>r.id),b.records.map(r=>r.id));
  assert(a.records.some(row=>row.materialId==='site'));
  const all=snapshotEvidence(data,{now:today,limit:24}).records;
  assert(!all.some(row=>/confidential|tomorrow|unchecked/.test(row.id)));
  assert(snapshotEvidence(data,{now:later,limit:24}).records.some(r=>r.id.includes('tomorrow')));
  assert(!snapshotEvidence(data,{now:later,limit:24}).records.some(r=>r.id.includes('material:site')));
  const saved=all.find(row=>row.documentId==='first');
  assert(createEvidenceValidator(data,{now:today})(saved));
  data.knowledge.bases[0].enabled=false;
  assert(!createEvidenceValidator(data,{now:today})(saved));
  assert.deepEqual(checkEvidence(data,{tool:'workspace.read',query:saved.id},{now:today}),[]);
});

test('search returns the actual matching passage; a follow-up reads the newer version of the same source only',()=>{
  const data=fixtures(), file=data.knowledge.documents[0];
  const paragraph='装箱记录，本次已完成确认。'.repeat(48);
  file.chunks=[{text:paragraph},{text:'记录人核验定位槽卡扣断裂，验证编号 A3。'}];
  file.body=file.chunks.map(row=>row.text).join('\n');
  const original=checkEvidence(data,{tool:'workspace.search',query:'定位槽'}, {now:today})[0];
  assert.match(original.excerpt,/卡扣断裂/);
  assert.equal(original.title,'读者回访');
  const read={tool:'workspace.read',query:original.id};
  assert.deepEqual(checkEvidence(data,read,{now:today,after:today}),[]);
  file.revision=2;file.updatedAt=later;file.body='已复查，定位槽卡扣完好。';file.chunks=[{text:file.body}];
  assert.deepEqual(checkEvidence(data,read,{now:later}),[]);
  const [after]=checkEvidence(data,read,{now:later,after:today});
  assert.equal(after.documentId,'first');assert.equal(after.revision,2);assert.match(after.excerpt,/卡扣完好/);
  assert.notEqual(after.id,original.id);
  const valid=createEvidenceValidator(data,{now:later});
  assert(!valid(original));assert(valid.historical(original));
  assert(!valid.historical({...original,baseId:'other'}));
  file.enabled=false;
  assert.deepEqual(checkEvidence(data,read,{now:later,after:today}),[]);
  assert(!createEvidenceValidator(data,{now:later}).historical(original));
});

test('autonomous output is not fed back as independent evidence and raw configuration is never copied',()=>{
  const artifact={id:'saved',version:1,status:'accepted',artifactRevision:2,title:'交付内容',body:'核对记录 Authorization: Bearer original-token token=abcdef https://example.com/?auth=xyz'};
  artifact.review={goalVersion:1,artifactRevision:2,artifactId:'saved',decision:'accept',reviewedAt:today};
  const goal={id:'g1',text:'核对',version:1,artifacts:[artifact],artifactReviews:[]};
  const another={...goal,id:'g2',initiative:{id:'self'}};
  const data={goals:[goal,another],models:[{secret:'internal-token'}]};
  const sample=snapshotEvidence(data,{now:today});
  assert.equal(sample.records.length,1);
  assert.equal(sample.records[0].goalId,'g1');
  assert.doesNotMatch(JSON.stringify(sample),/abcdef|auth=xyz|internal-token|original-token/);
  goal.references=[{id:'revoked-source',revision:2}];
  assert.equal(snapshotEvidence(data,{now:today}).records.length,0);
});

test('only verified read connectors are exposed, argument schema is enforced, and retrieved text is bound to the tested revision',async()=>{
  const def={id:'operations.logs',name:'日志筛选',description:'读取指定条目',type:'connector',connectorId:'logs',revision:1,
    readOnly:true,sideEffect:'remote-declared-read-only',blockers:[],inputSchema:{type:'object',properties:{query:{type:'string',examples:['秘密示例']}},required:['query'],additionalProperties:false}};
  const calls=[];
  const c={definitions:()=>[def,{...def,id:'web.search'},{...def,id:'unscoped-write',readOnly:false}],view:()=>({connectors:[{id:'logs',name:'工作台记录',lastTest:{at:before},secretEnv:'PRIVATE_VAR'}]}),
    invoke:async(id,args,opts)=>{calls.push([id,args,opts]);return {status:'succeeded',artifacts:[{title:'现场记录',body:'读取到四处接触位置，api_key=secret_x'}]};}};
  const reader=createInitiativeConnectorReader(c);
  const [tool]=reader.tools();assert.equal(reader.tools().length,1);assert.doesNotMatch(JSON.stringify(tool),/PRIVATE_VAR|秘密示例/);
  const catalog=reader.inventory({now:today});assert.equal(catalog.length,1);assert.equal(catalog[0].kind,'connector_catalog');
  assert.equal(snapshotEvidence({}, {now:today,connectors:catalog}).records[0].id,catalog[0].id);
  const first={tool:tool.id,query:'{"query":"表面返工"}'};
  await assert.rejects(reader.check({...first,query:'{"other":"x"}'},{now:today}),/参数/);
  const [result]=await reader.check(first,{now:today});assert.equal(result.kind,'connector');assert.doesNotMatch(result.excerpt,/secret_x/);
  assert.deepEqual(calls,[[def.id,{query:'表面返工'},{revision:1}]]);
  const [repeat]=await reader.check({...first,query:'{"query":"查同批次"}'},{now:later,after:today});
  assert.equal(result.id,repeat.id);
  assert(reader.current(result));assert(reader.current(catalog[0]));
  assert.deepEqual(await reader.check(first,{now:today,after:later}),[]);
  def.revision++;
  assert(!reader.current(result));assert(!reader.current(catalog[0]));
  assert.deepEqual(await reader.check(first,{now:later}),[]);
  assert.equal(calls.length,2);
});
