import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorkforceUI} from '../public/workforce.js';

test('工作空间技能目录按分类和正文检索收录的方法，详情显示版本和来源',t=>{
 const previousDocument=globalThis.document,previousFrame=globalThis.requestAnimationFrame;
 const events=new EventTarget();
 globalThis.document={
  addEventListener:(type,fn)=>events.addEventListener(type,fn),
  querySelector:()=>null,
  createElement:()=>({content:{querySelector:()=>({textContent:''})}})
 };
 globalThis.requestAnimationFrame=()=>{};
 t.after(()=>{globalThis.document=previousDocument;globalThis.requestAnimationFrame=previousFrame;});

 const workforce={roles:[],capabilities:[],models:[],employees:[],
  skills:[{id:'selection.score',name:'候选评分',description:'核对候选商品'}]};
 const state={workforce,view:'ai-config',configTab:'skills'};
 const esc=value=>String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
 const ui=createWorkforceUI({state,esc});
 const directory=()=>ui.capabilityPage();
 const tbody=()=>directory().match(/<tbody>([\s\S]+?)<\/tbody>/)[1];
 function filter(id,value){
  const panel={querySelector:()=>({replaceWith(){},textContent:''})};
  const field={id,value,dataset:{catalog:'skills'},matches:()=>false,closest:s=>s==='.ability-directory'?panel:null};
  // The catalog listeners consume the same DOM events as the shared select and search input.
  const event=new Event(id==='ability-filter'?'change':'input');
  Object.defineProperty(event,'target',{value:field});
  events.dispatchEvent(event);
 }
 assert.match(tbody(),/候选评分/);
 const method={id:'public-123',name:'供应报价复核',sourceUrl:'https://skills.example.org/SKILL.md',
  revision:'123abcdef',categories:['选品采购','经营分析'],methods:['阶梯价比较'],
  guidance:['逐项核对运费和起订量。']};
 workforce.learnedMethods=[method];
 assert.match(directory(),/href="#ai-config\/skills\/public-123"/);
 assert.match(directory(),/总控收录/);
 filter('ability-filter','category/选品采购');
 assert.match(tbody(),/供应报价复核/);
 assert.doesNotMatch(tbody(),/候选评分|data-skill-test|data-launch-skill/);
 filter('ability-search','起订量');
 assert.match(tbody(),/供应报价复核/);
 filter('ability-search','不存在的词');
 assert.match(tbody(),/没有匹配的能力/);
 filter('ability-search','');
 filter('ability-filter','内置');
 assert.match(tbody(),/候选评分/);
 assert.doesNotMatch(tbody(),/供应报价复核/);

 state.skillDetail=method.id;
 assert.match(directory(),/skills\.example\.org\/SKILL\.md/);
 assert.match(directory(),/123abcdef/);
 assert.match(directory(),/选品采购、经营分析/);
 assert.match(directory(),/逐项核对运费和起订量/);
 assert.doesNotMatch(directory(),/data-skill-test|data-launch-skill/);
 method.sourceUrl='javascript:alert(1)';
 assert.doesNotMatch(directory(),/javascript:/);
 delete workforce.learnedMethods;
 assert.match(directory(),/找不到这项技能/);
});
