import test from 'node:test';
import assert from 'node:assert/strict';
import {selectionVisuals} from '../public/selection-visuals.js';

const picture='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/S1sAAAAASUVORK5CYII=';

test('拒绝缺图、网络地址、截断与伪装 PNG，不能触发网络请求',async()=>{
 for(const source of [undefined,'https://example.org/item.png','data:image/jpeg;base64,abc','data:image/png;base64,iVBORw0KGgo','data:image/png;base64,iVBORw0KGgoAAAAAAAAAAAAAAAAAAAAA'])
  await assert.rejects(selectionVisuals({picture:source}),/商品概念图/);
});

test('导出一张方形主图，保留概念标识和完整商品，长文字不覆盖产品',async t=>{
 const lines=[],pictures=[];
 const canvas={
  getContext:()=>context,
  toBlob(fn,type){fn(new Blob(['png'],{type}));}
 };
 const context={
  fillRect(){},
  measureText(text){return {width:Array.from(text).length*parseInt(this.font.split(' ')[1])};},
  fillText(text,x,y){lines.push({text,x,y,w:this.measureText(text).width});},
  drawImage(image,x,y,w,h){pictures.push({x,y,w,h});}
 };
 for(const [name,value] of Object.entries({
  Image:class {set src(data){assert.equal(data,picture);this.naturalWidth=800;this.naturalHeight=1200;this.onload();}},
  document:{createElement(tag){assert.equal(tag,'canvas');return canvas;}}
 })){
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,name);
  t.after(()=>{if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];});
  Object.defineProperty(globalThis,name,{configurable:true,value});
 }
 const result=await selectionVisuals({picture,subject:'浴室置物架',headline:'架子怎么放，先量墙面宽度',boundary:'长文'.repeat(600)});
 assert.deepEqual(Object.keys(result),['main']);
 assert.equal(result.main.type,'image/png');
 assert.equal(canvas.width,1254);
 assert.equal(canvas.height,1254);
 assert.equal(pictures.length,1);
 const [photo]=pictures;
 assert.equal(photo.w/photo.h,2/3);
 assert.ok(photo.x+photo.w<=1254&&photo.y+photo.h<=1254);
 assert.ok(lines.every(l=>l.x>=0&&l.x+l.w<photo.x&&l.y>=0&&l.y<1254));
 const copy=lines.map(l=>l.text).join('');
 assert.match(copy,/概念样图 · 非实物/);
 assert.match(copy,/架子怎么放，先量墙面宽度/);
 assert.match(copy,/浴室置物架/);
 assert.match(copy,/规格与适用范围待实物核验/);
});
