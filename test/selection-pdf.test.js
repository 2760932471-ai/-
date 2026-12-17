import test from 'node:test';
import assert from 'node:assert/strict';
import {canvasPdf} from '../public/selection-pdf.js';

// Small, offline JPEG fixture with the same binary delimiters as a real page.
const bytes=Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAEBAQEBAQEBAQEBAQECAgMCAgICAgQDAwIDBQQFBQUEBAQFBgcGBQUHBgQEBgkGBwgICAgIBQYJCgkICgcICAj/2wBDAQEBAQICAgQCAgQIBQQFCAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAj/wAARCAAtACADASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAr/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwC9ABYTwAAAAAAAAAH/2Q==','base64');
function page(){
 return {width:32,height:45,toBlob(save,type,quality){
  assert.equal(type,'image/jpeg');
  assert.ok(quality>=.94);
  save(new Blob([bytes],{type}));
 }};
}

test('downloadable A4 report preserves page order, image bytes, xref and optional searchable text',async()=>{
 const pdf=await canvasPdf([page(),page(),page()],[
  [{text:'花洒 A4',x:2,y:2,size:2,width:15}],[],[{text:'继续条件 🚿',x:4,y:6,size:1}]
 ]);
 assert.equal(pdf.type,'application/pdf');
 const buffer=Buffer.from(await pdf.arrayBuffer());
 const data=buffer.toString('latin1');
 assert.ok(data.startsWith('%PDF-1.5'));
 assert.match(data,/\/Count 3\b/);
 assert.equal(data.match(/\/Type \/Page\b/g).length,3);
 assert.equal(data.match(/\/MediaBox \[0 0 595\.28 841\.89\]/g).length,3);
 assert.equal(data.match(/\/Filter \/DCTDecode/g).length,3);
 assert.equal(data.split(bytes.toString('latin1')).length,4);
 assert.equal(data.match(/3 Tr /g).length,2);
 assert.match(data,/\/ToUnicode \d+ 0 R/);
 assert.match(data,/<82b1>/);
 assert.match(data,/<d83ddebf>/i);
 const offset=Number(data.match(/startxref\n(\d+)\n%%EOF\n$/)[1]);
 const xref=data.slice(offset).split('\n');
 assert.equal(xref[0],'xref');
 const count=Number(xref[1].split(' ')[1]);
 for(let i=1;i<count;i++){
  const start=Number(xref[i+2].slice(0,10));
  assert.ok(data.startsWith(i+' 0 obj\n',start));
 }
 for(const stream of data.matchAll(/\/Length (\d+) >>\nstream\n/g)){
  const end=stream.index+stream[0].length+Number(stream[1]);
  assert.ok(data.startsWith('\nendstream',end));
 }
});

test('single page requires no network or fonts, and invalid canvas pages cannot produce a partial PDF',async()=>{
 const pdf=await canvasPdf([page()]);
 const data=Buffer.from(await pdf.arrayBuffer()).toString('latin1');
 assert.match(data,/\/Count 1\b/);
 assert.doesNotMatch(data,/\/Font|\/URI|\/JavaScript|\/OpenAction/);
 await assert.rejects(canvasPdf([]),/报告页/);
 await assert.rejects(canvasPdf([page(),{width:0,height:0}]),/第 2 页/);
 await assert.rejects(canvasPdf([{...page(),toBlob:done=>done(null)}]),/转图片失败/);
});
