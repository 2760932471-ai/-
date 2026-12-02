import test from 'node:test';
import assert from 'node:assert/strict';
import {createKnowledgeManager,initialKnowledge} from '../src/knowledge.js';
import {inspectKnowledgeFile} from '../src/knowledge-import.js';
import {createOfficeExport} from '../public/office-export.js';

function fixture(){
 let data={knowledge:initialKnowledge(),goals:[],employeeExperiences:[]};
 const files=new Map();
 const manager=createKnowledgeManager({getData:()=>data,transaction:async run=>{const next=structuredClone(data),result=await run(next);data=next;return structuredClone(result);},mediaFiles:{put:async(id,value)=>files.set(id,value),get:async id=>files.get(id),remove:async id=>files.delete(id)},configuration:()=>({configured:true,signature:'test',model:'fixture'}),embed:async texts=>texts.map(()=>[1,0])});
 return {manager,files,getData:()=>data};
}
const fields={baseId:'kb-default',title:'售后政策',source:'测试资料',body:'损坏售后需要提供订单与物流照片。',size:700,overlap:100,enabled:true,confirmed:true};
const upload=(name,text)=>({name,base64:Buffer.from(text).toString('base64')});

test('moving a document changes recall scope and invalidates old references and vectors',async()=>{
 const {manager}=fixture();const doc=await manager.saveDocument(null,fields);
 await manager.index(doc.id,{revision:doc.revision});
 const recall=await manager.search({baseIds:['kb-default'],query:'售后'});
 const target=await manager.saveBase(null,{name:'客服',description:'客服资料',enabled:true});
 const moved=await manager.saveDocument(doc.id,{...fields,baseId:target.id,revision:doc.revision});
 assert.equal(moved.baseId,target.id);assert.equal(moved.revision,2);assert.equal(moved.index.status,'not_indexed');
 assert.throws(()=>manager.assertRecall(recall),/已更新/);
 assert.equal((await manager.search({baseIds:['kb-default'],query:'售后'})).hits.length,0);
 assert.equal((await manager.search({baseIds:[target.id],query:'售后'})).hits[0].documentId,doc.id);
 await assert.rejects(()=>manager.saveDocument(doc.id,{...fields,revision:1}),/版本/);
});

test('CSV import preserves original bytes and indexes parsed text with explicit partial status',async()=>{
 const {manager,files}=fixture();const media=upload('报价.csv','商品,成本\n保温杯,18.5\n');
 const doc=await manager.saveDocument(null,{...fields,body:'',media});
 assert.equal(doc.media.kind,'table');assert.equal(doc.media.readStatus,'ready');assert.equal(files.size,1);
 assert.equal((await manager.media(doc.id)).base64,media.base64);
 assert.equal((await manager.search({baseIds:['kb-default'],query:'保温杯'})).hits[0].documentId,doc.id);
 const detail=manager.document(doc.id);assert.match(detail.body,/成本/);
 const edited=await manager.saveDocument(doc.id,{...fields,body:detail.body,revision:doc.revision});
 assert.deepEqual(edited.media,doc.media);
 await manager.deleteDocument(doc.id,{confirmed:true,revision:edited.revision});assert.equal(files.size,0);
 const partial=await inspectKnowledgeFile(upload('长报价.csv','商品,成本\n'+'保温杯,18.5\n'.repeat(12000)));
 assert.equal(partial.media.readStatus,'partial');assert(partial.text.length<=60000);assert.match(partial.media.readNote,/完整 CSV 行/);
});

test('Word and Excel imports use the shared Office readers and keep download originals',async()=>{
 const {manager}=fixture();
 const exports=[
  createOfficeExport('document.outline',{status:'succeeded',artifacts:[{title:'质检说明',body:'保温杯质检要核对密封和包装。',evidence:'测试'}]}),
  createOfficeExport('table.profile',{status:'succeeded',artifacts:[{title:'报价',body:'采购分析'}],metrics:{rowCount:2,columns:[{name:'保温杯报价',present:2,missing:0,min:12,max:18,mean:15}]}})
 ];
 for(const file of exports){
  const base64=Buffer.from(await file.blob.arrayBuffer()).toString('base64');
  const saved=await manager.saveDocument(null,{...fields,title:file.filename,body:'',media:{name:file.filename,base64}});
  assert.equal(saved.media.readStatus,'ready');assert(saved.chunkCount>0);
  assert.match(manager.document(saved.id).body,/保温杯/);
  assert.equal((await manager.media(saved.id)).base64,base64);
 }
 assert.deepEqual(new Set(manager.view().documents.map(doc=>doc.media.kind)),new Set(['document','table']));
});

test('unreadable PDF retains the original and has no fabricated searchable chunks',async()=>{
 const {manager}=fixture();const media=upload('扫描件.pdf','%PDF-1.7\nnot a readable document');
 const inspected=await inspectKnowledgeFile(media,{readPdf:async()=>({text:'',readStatus:'original_only',readNote:'测试扫描件'})});
 assert.equal(inspected.media.readStatus,'original_only');assert.equal(inspected.text,'');
 const doc=await manager.saveDocument(null,{...fields,title:'空白扫描件',body:'',media});
 assert.equal(doc.chunkCount,0);assert.equal(doc.media.readStatus,'original_only');
 assert.equal((await manager.media(doc.id)).base64,media.base64);
 assert.equal((await manager.search({baseIds:['kb-default'],query:'空白扫描件',mode:'hybrid'})).hits.length,0);
 await assert.rejects(()=>manager.index(doc.id,{revision:doc.revision}),/尚无可检索文字/);
 const described=await manager.saveDocument(doc.id,{...fields,revision:doc.revision,body:'补充说明：售后损坏需要核查物流。'});
 assert.equal(described.media.readStatus,'original_only');assert(described.chunkCount>0);
 assert.equal((await manager.search({baseIds:['kb-default'],query:'物流'})).hits.length,1);
});

test('failed imports and reviewed strategy edits preserve existing documents and originals',async()=>{
 const {manager,files,getData}=fixture();
 const doc=await manager.saveDocument(null,{...fields,body:'',media:upload('政策.txt','售后政策正文')});
 const original=manager.document(doc.id);
 await assert.rejects(()=>manager.saveDocument(doc.id,{...fields,revision:doc.revision,media:upload('坏文件.docx','not a zip')}));
 assert.deepEqual(manager.document(doc.id),original);assert.equal(files.size,1);
 getData().employeeExperiences.push({id:'strategy-test',knowledgeDocumentId:doc.id,status:'active',review:{decision:'accept'}});
 const target=await manager.saveBase(null,{name:'策略',description:'',enabled:true});
 await assert.rejects(()=>manager.saveDocument(doc.id,{...fields,revision:doc.revision,baseId:target.id}),/运营工作台/);
 assert.equal(manager.document(doc.id).baseId,'kb-default');
});
