// Run without a network, station, credentials or private files.
import {sfBuiltLayout} from '../studio/forge-recipes.js';
import {sfMakeGeometry,sfRepairJoin,sfStackParts} from '../studio/forge-mesh.js';
import {sfIndex,sfCastTimeline} from '../studio/shot-library.js';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const sha=b=>createHash('sha256').update(b).digest('hex');
const models=[];
function register(r,internal=false){
 const obj=sfMakeGeometry(r,internal);
 const hash=sha(obj.bytes),key='MAKE-'+sha(hash+'|'+r.name).slice(0,24);
 assert.equal(sha(sfMakeGeometry(r,internal).bytes),hash);
 const b=Buffer.from(obj.bytes);
 assert.equal(b.readUInt32LE(8),b.length);
 const doc=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)));
 assert.ok(!JSON.stringify(doc).includes('uri'));
 assert.equal(doc.meshes.length,1);
 assert.ok(doc.meshes[0].primitives.length>0);
 assert.ok(!/(?:script|href|foreignObject|NaN|Infinity)/i.test(obj.svg));
 models.push({id:key,made:true,name:r.name,file:'made/'+key+'.glb',mount:r.mount,sha:hash,dims:obj.dims,
  support:({wall:'墙面',counter:'台面',floor:'地面'})[r.mount]});
 return obj;
}
for(const name of ['花洒','黄铜花洒','哑黑方形花洒','台灯','毛巾架','壁灯','洗手液瓶','墙面置物架']){
 const asset=register(sfBuiltLayout(name),true);
 if(name==='花洒')assert.ok(asset.dims[2]>1.3&&asset.pieces>80);
}
const layers=[['底盘','cy',153,13,125,'walnut'],['中柱','cy',16,235,16,'black'],['横托','cx',114,37,37,'ash']];
const stack=sfStackParts(layers);
assert.deepEqual(stack.map(a=>a[2]),[6.5,130.5,266.5]);
assert.deepEqual(sfMakeGeometry({parts:stack,mount:'counter'}).dims,[.153,.125,.285]);
for(const bad of [[],layers.slice(1),[layers[2],layers[1],layers[0]],layers.map(()=>layers[0]),
 [['<b>','box',170,10,170,'black'],...layers],[[1,'box',30,10,50,'ash'],...layers],
 [['底座','cy',20,-2,30,'steel'],...layers], [['底','box',12,21,30,'unknown'],...layers]])
 assert.throws(()=>sfStackParts(bad));
const orientations=[];
const oriented=sfStackParts([layers[0],['金属立柱','cx',20,220,16,'black'],layers[2],['银色嵌条','box',8,72,3,'chrome']],orientations);
assert.deepEqual(orientations,[1,3]);assert.equal(oriented[1][0],'cy');assert.deepEqual(oriented[3].slice(4,7),[72,3,8]);
assert.equal(sfStackParts([layers[0],['直立饰件','cx',21,120,30,'ash'],layers[2]])[1][0],'cx');
const original={name:'玄关钥匙树',mount:'counter',parts:[
 ['cy',0,11,0,170,22,170,'ash'],['cy',0,144,0,18,244,18,'brass'],
 ['bar',0,126,0,-73,214,0,6,'brass'],['bar',0,159,0,76,222,0,6,'brass'],
 ['ball',0,266,0,29,29,29,'walnut']]};
assert.equal(sfBuiltLayout(original.name),undefined);
register(original);
const shifted=structuredClone(original);shifted.parts[1][2]+=8;
assert.throws(()=>sfMakeGeometry(shifted),/脱离/);
sfMakeGeometry(sfRepairJoin(shifted));
shifted.parts[1][2]+=1200;
assert.throws(()=>sfRepairJoin(shifted),/间距/);
for(const change of [['box',0,0,0,2,2,2,'url'],['script',0,0,0,1,1,1,'ash'],
 ['box',0,0,1,NaN,4,5,'ash'],['bar',0,0,0,0,0,0,3,'ash'],['cx',0,0,0,8000,40,45,'steel'],original.parts[0]]){
 assert.throws(()=>sfMakeGeometry({...original,parts:[...original.parts,change]}));
}
const entry={id:'CALE.E01',name:'玄关柜',file:'glb/CALE.E01.glb',dims:[1,.6,2],sha:'e'.repeat(64)};
const all=sfIndex([...models,entry]);
const select=(subject,visual=subject,props=[])=>sfCastTimeline(all,[{index:1,subject,visual,props,view:'wide',move:'hold',motion:'still'}])[0];
for(const entry of all){
 const s=select(entry.name);
 assert.deepEqual(s.assets,[entry.id],entry.name);assert.ok(!s.gap);
}
assert.ok(select('花洒','打开花洒喷水').gap);
assert.equal(select('玄关钥匙树','放在桌面',['桌面']).cast.length,1);
assert.equal(select('玄关钥匙树','放在桌面',['桌面']).gap,'');
assert.equal(select('花洒','安装在墙面',['墙面']).gap,'');
assert.ok(select('花洒','安装在桌面',['桌面']).gap);
assert.ok(select('玄关钥匙树','旁边放着台式机',['台式机']).gap);
assert.equal(select('花洒','花洒旁边有毛巾架',['毛巾架']).cast.length,2);
assert.ok(select('玄关木头钟').gap);
assert.ok(select('浴缸').gap);
assert.equal(new Set(models.map(x=>x.sha)).size,models.length);
assert.throws(()=>sfIndex([{...models[0],file:'../outside.glb'}]));
console.log('PASS · new geometry, deterministic GLB, limits, repair, real subject matching, unsupported motion');
