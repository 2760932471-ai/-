import test from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {previewInDocument,runCdpPreview} from '../browser-connector/cdp-preview.js';
import {prepareCdpControls} from '../public/cdp-preview-rules.js';

const entryUrl='https://cdp.example/#/audiences/preview';
const mapping={fields:[
 {field:'tag',operator:'eq',input:'#tag',appliedText:'会员标签：{value}'},
 {field:'spendMetric',operator:'eq',input:'#metric',appliedText:'口径：{value}',values:{netPaid:{control:'metric1',label:'净实付'}}}
],previewButton:'#preview',resultVersion:'#version',appliedRows:'.applied',logic:'#logic',count:'#count',dataUpdatedAt:'#updated'};
const conditions=[{field:'tag',operator:'eq',value:'银卡'},{field:'spendMetric',operator:'eq',value:'netPaid'}];

async function runPage({caption='预览人群',join='且',refresh=true,extra=[],count='0',registeredUrl=entryUrl,href=registeredUrl,pageMapping=mapping,requestedConditions=conditions}={}){
 let clicks=0,time=0;
 class Element{constructor(text=''){this.innerText=text;}checkVisibility(){return true;}getAttribute(){return null;}}
 class Input extends Element{type='text';get value(){return this.selected;}set value(v){this.selected=v;}dispatchEvent(){}}
 class Select extends Input{get value(){return this.selected;}set value(v){this.selected=v;}}
 const rows=[];
 const token=new Element('run1'),tag=new Input(),metric=new Select();
 // Simulate results from a page, independently of the in-page verification.
 class Button extends Element{type='button';click(){
  clicks++;
  if(refresh)token.innerText='run2';
  if(metric.value==='metric1')rows.push(new Element('口径：净实付'));
  if(tag.value==='银卡')rows.push(new Element('会员标签：银卡'));
  if(tag.value==='age_1')rows.push(new Element('会员标签：年轻'));
  if(metric.value==='office')rows.push(new Element('会员标签：白领'));
  rows.push(...extra.map(row=>new Element(row)));
 }}
 const selectors={'#preview':[new Button(caption)],'#tag':[tag],'#metric':[metric],'#age':[tag],'#profession':[metric],'[name=age]':[tag],'#logic':[new Element(join)],
  '#count':[new Element(count)],'#updated':[],'.applied':rows,'#version':[token]};
 const self={};
 const result=await runInNewContext('('+previewInDocument.toString()+')(entryUrl,mapping,controls)',{
  document:{querySelectorAll:selector=>selectors[selector]||[]},location:{href},top:self,self,
  HTMLButtonElement:Button,HTMLInputElement:Input,HTMLSelectElement:Select,Event,entryUrl:registeredUrl,mapping:pageMapping,
  Date:class extends Date{static now(){return time+=1500;}},
  setTimeout:resolve=>resolve(),controls:prepareCdpControls(pageMapping,requestedConditions)
 });
 return {result,clicks,tag,metric};
}

test('preview applies dictionary values, reads back the complete result and preserves a real zero',async()=>{
 const {result,clicks}=await runPage();
 assert.equal(clicks,1);assert.equal(result.count,0);assert.equal(result.dataUpdatedAt,null);
 assert.deepEqual(Array.from(result.conditions),[conditions[1],conditions[0]]);
 assert.match(result.observedAt,/^\d{4}-/);
});

test('two audience tags use distinct native controls and cannot overwrite the same form field',async()=>{
 const requestedConditions=['年轻','白领'].map(value=>({field:'tag',operator:'eq',value}));
 const values={'年轻':{input:'#age',control:'age_1',label:'年轻'},'白领':{input:'#profession',control:'office',label:'白领'}};
 const pageMapping={...mapping,fields:[{field:'tag',operator:'eq',appliedText:'会员标签：{value}',values}]};
 const preview=()=>runPage({pageMapping,requestedConditions});
 const ok=await preview();
 assert.equal(ok.clicks,1);assert.equal(ok.result.count,0);
 assert.deepEqual(Array.from(ok.result.conditions),requestedConditions);
 values['白领'].input='#age';
 await assert.rejects(preview,/使用同一页面控件/);
 values['白领'].input='[name=age]';
 const alias=await preview();
 assert.equal(alias.clicks,0);assert.match(alias.result.error,/同一个页面控件/);
 assert.equal(alias.tag.value,undefined);
});

test('a write action or changed target page stops before manipulating a form',async()=>{
 for(const options of [{caption:'保存并预览人群'},{href:'https://cdp.example/login'}]){
  const {result,clicks,tag}=await runPage(options);
  assert.ok(result.error);assert.equal(clicks,0);assert.equal(tag.value,undefined);
 }
});

test('hashbang preview routes require the exact registered page, including the exclamation mark',async()=>{
 const registeredUrl='https://cdp.example/#!/audiences/preview';
 const valid=await runPage({registeredUrl});
 assert.equal(valid.clicks,1);assert.equal(valid.result.count,0);
 const changed=await runPage({registeredUrl,href:registeredUrl.replace('#!','#')});
 assert.equal(changed.clicks,0);assert.ok(changed.result.error);
});

test('an old result, unexpected extra condition, OR operator or estimated range never becomes a verified count',async()=>{
 for(const options of [{refresh:false},{extra:['城市：广州']},{join:'OR'},{count:'10-20'}]){
  const {result,clicks}=await runPage(options);
  assert.equal(clicks,1);assert.ok(result.error);assert.equal(result.count,undefined);
 }
});

test('a bound tab only runs one preview and disconnecting discards an in-flight receipt',async t=>{
 const oldChrome=globalThis.chrome;
 t.after(()=>{if(oldChrome)globalThis.chrome=oldChrome;else delete globalThis.chrome;});
 const pair={entryUrl,windowId:5,workspace:'demo',doc:'workbench',target:{id:42,doc:'cdp'}};
 const sender={tab:{windowId:5}},cmd={entryUrl,mapping,conditions};
 let finish;
 globalThis.chrome={tabs:{get:async()=>({windowId:5,url:entryUrl})},
  scripting:{executeScript:({target})=>{
   assert.deepEqual(target,{tabId:42,documentIds:['cdp']});
   return new Promise(resolve=>{finish=()=>resolve([{result:{count:1}}]);});
  }},storage:{session:{get:async()=>({})}}};
 await assert.rejects(runCdpPreview(pair,{...cmd,entryUrl:'https://other.example/'},sender),/绑定/);
 const pending=runCdpPreview(pair,cmd,sender);
 await assert.rejects(runCdpPreview(pair,cmd,sender),/另一项预览/);
 finish();
 await assert.rejects(pending,/连接已变更/);
});
