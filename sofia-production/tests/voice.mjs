// Test timing, continuity, text and sample safety without generating speech.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {speechCues,speechLines,renderSpeech,voiceRate,timeFit,placeVoice,phonemes,spokenForm} from '../studio/voice-track.js';
const mod=readFileSync(new URL('../studio/voice-film.js',import.meta.url),'utf8')
 .replace("'./studio-voice.js'",JSON.stringify(new URL('../studio/voice-track.js',import.meta.url).href));
const {assertAudible,checkDecodedVoice,paintChapter,paintCaption,edgePrefix,frontGuides}=await import('data:text/javascript;base64,'+Buffer.from(mod).toString('base64'));
const board={fps:24,frames:48,shots:[
 {caption:'开。',start:0,frames:19,cast:[{}]},
 {caption:'关。',start:19,frames:29,cast:[{}]}
]};
const cues=speechCues(board);
assert.deepEqual(cues,[{text:'开。',start:0,frames:19},{text:'关。',start:19,frames:29}]);
assert.deepEqual(speechCues({...board,readingTrack:[{text:'开。关。',start:0,frames:48}]}),
 [{text:'开。关。',start:0,frames:48}]);
for(const readingTrack of [[{text:'换了文字',start:0,frames:48}],[{...cues[0],frames:18},cues[1]]]){
 assert.deepEqual(speechCues({...board,readingTrack}),cues);
}
for(const change of [{fps:23},{frames:49},{shots:[]},{shots:[{...board.shots[0],gap:'缺件'},board.shots[1]]}]){
 assert.throws(()=>speechCues({...board,...change}),/校验/);
}
const samples=new Float32Array(voiceRate*2),testBuffer=new Float32Array(voiceRate*.83).fill(.16);
assert.throws(()=>assertAudible(board,samples),/旁白/);
assert.throws(()=>placeVoice(samples,new Float32Array(voiceRate),cues[0],24),/未检出/);
assert.throws(()=>timeFit(testBuffer,1000),/过密/);
assert.equal(timeFit(testBuffer,30000).length,30000);
placeVoice(samples,testBuffer,cues[0],24);
const cut=Math.round(19*voiceRate/24);
assert(samples.subarray(cut).every(v=>v===0));
assert.throws(()=>assertAudible(board,samples),/旁白/);
placeVoice(samples,testBuffer,cues[1],24);
assertAudible(board,samples);
assert.equal(samples[cut],0);
assert.throws(()=>assertAudible(board,samples.slice(1)),/时长/);
samples[cut]=NaN;
assert.throws(()=>assertAudible(board,samples),/异常/);
const words=Object.fromEntries(Array.from('开关年一二三十五零百分之点',(s,i)=>[s,[i+1,2]]));
const dict={phones:{',':30,'.':31,'?':32},words};
for(const [number,text] of [['10','十'],['15','十五'],['2025年','二零二五年'],['50%','百分之五十'],['1.5','一点五']]){
 assert.deepEqual(phonemes('“开'+number+'。”',dict),phonemes('开'+text+'。',dict));
}
assert.throws(()=>phonemes('开x',dict),/离线音库/);
assert.equal(spokenForm('宽 120cm、高 12.50㎜、转 90°、约 10 ㎡、12℃。'),'宽 一百二十厘米、高 十二点五零毫米、转 九十度、约 十平方米、十二摄氏度。');
assert.equal(spokenForm('B2B、1metric、cm'),'B二B、一metric、cm');
const letters={...dict,words:{...words,a:[1,1],b:[2,2]}};
assert.deepEqual(phonemes('开AB',letters),phonemes('开a b',letters));
assert.throws(()=>phonemes('开AX',letters),/离线音库/);
assert.throws(()=>phonemes('开abb',letters),/离线音库/);
// A terminal side visible only at the end must not make a front-edge
// cue turn up the side. The first frame uses the same stable span.
const boundary=Array.from({length:87},(_,i)=>[.05+i*.01,.65]);
const slope=boundary.map(([x,y],i)=>[x,y-(i===86?.19:i===85?.013:0)]);
const guides=[{line:boundary,headroom:.3},{line:slope,headroom:.27}];
const fixed=frontGuides(guides,540,960);
assert.deepEqual(fixed.map(v=>v.line.length),[85,85]);
assert.deepEqual(fixed.map(v=>v.headroom),[.3,.27]);
assert.equal(guides[0].line.length,87);
assert.deepEqual(frontGuides([{line:slope.map(([x,y])=>[1-x,y]).reverse()}],1080,1920)[0].line.length,85);
assert.ok(frontGuides([...guides,{line:[]}],540,960).every(v=>!v.line.length));
const notch=boundary.map(([x,y],i)=>[x,y-(i>24?.31:0)]);
assert.deepEqual(frontGuides([{line:notch}],540,960)[0].line,notch);
assert.deepEqual(edgePrefix([[0,0],[.5,0],[.5,.75]],.5,1,2),[[0,0],[.5,0],[.5,.25]]);
assert.deepEqual(edgePrefix(notch,0,540,960),[]);
assert.deepEqual(edgePrefix(notch,1,540,960),notch);
console.log('PASS · stable terminal span, preserved inner corner and arc-length marker');
const writes=[],arcs=[];
let depth=0;
const canvas={canvas:{width:540,height:960},save:()=>depth++,restore:()=>depth--,
 measureText:v=>({width:v.length*26}),fillRect(){},fillText:v=>writes.push(v),createLinearGradient:()=>({addColorStop(){}}),
 beginPath(){},stroke(){},fill(){},moveTo(){},lineTo(){},arc:(x,y)=>arcs.push([x,y])};
paintCaption(canvas,'选的时候，要看清两端的位置。');
assert.equal(writes.join(''),'选的时候，要看清两端的位置。');
const guide={headroom:.31,line:[[.2,.6],[.5,.55],[.8,.6]]};
paintChapter(canvas,2,5,'试制物件',guide,0);
assert.equal(arcs.length,0);assert.ok(writes.includes('试制物件')&&writes.includes('02  /  05'));
paintChapter(canvas,2,5,'试制物件',guide,1);
assert.deepEqual(arcs,[[108,576],[432,576],[108,576],[432,576]]);
paintChapter(canvas,3,5,'不应遮挡',{...guide,headroom:.15,line:[]},1);
assert.ok(!writes.includes('不应遮挡'));assert.equal(arcs.length,4);assert.equal(depth,0);
console.log('PASS · chapter, empty headroom, projected edge and caption composition');
console.log('PASS · narration timeline, text integrity, boundaries, silence, sample safety and pronunciation input');
{
 writes.length=0;
 const boxes=[],screen={...canvas,fillRect:(...args)=>boxes.push(args)};
 paintChapter(screen,2,5,'重复品名',guide,1,1,'',true);
 assert.deepEqual(writes,['三维示意']);
 assert.equal(depth,0);
 assert.ok(!boxes.some(([,y])=>y>800),'no editor timeline in delivery');
 assert.equal(arcs.length,8,'projected outline kept');
 writes.length=0;
 paintChapter(screen,3,5,'重复品名',null,1,1,'试走示意 · 请到现场核对',true);
 assert.deepEqual(writes,['试走示意 · 请到现场核对']);
 writes.length=0;
 paintChapter(screen,1,2,'对照物品',guide,1,2,'',true);
 assert.deepEqual(writes,['三维示意 · 仅对比片中 2 款','对照物品']);
 assert.equal(depth,0);
 writes.length=0;
 const text='挑选的时候别急着定，先把摆放的位置找出来。';
 paintCaption(screen,text,false,true);
 assert.deepEqual(writes,['挑选的时候别急着定，','先把摆放的位置找出来。']);
 assert.equal(writes.join(''),text);
 console.log('PASS · caption break, clean export with mandatory notice, no editor numbers, comparison retained');
}
const closed=[];
async function* decoded({silent=false,missing=false}={}){
 for(let offset=0;offset<voiceRate*2;offset+=1024){
  if(missing&&offset>voiceRate)break;
  yield {sampleRate:voiceRate,numberOfChannels:1,numberOfFrames:1024,timestamp:offset/voiceRate,
   copyTo:(v,fmt)=>{assert.equal(fmt.format,'f32-planar');v.fill(silent&&offset>=voiceRate*.75?0:.095)},
   close:()=>closed.push(offset)};
 }
}
await checkDecodedVoice(board,decoded());
assert.equal(closed.length,Math.ceil(2*voiceRate/1024));
await assert.rejects(checkDecodedVoice(board,decoded({silent:true})),/旁白/);
await assert.rejects(checkDecodedVoice(board,decoded({missing:true})),/回读/);
await assert.rejects(checkDecodedVoice(board,decoded(),AbortSignal.abort()),/停止/);
console.log('PASS · audio playback validation, incomplete decode and silent cue rejection');

const fragments=[{text:'从这里，',start:0,frames:24},{text:'往外看。',start:24,frames:24},{text:'再看看。',start:48,frames:24}];
const lines=speechLines(fragments,24);
assert.equal(lines.length,2);
assert.equal(lines[0].text,'从这里，往外看。');
assert.equal(lines[0].frames,48);
assert.equal(lines[1].start,48);
assert.equal(fragments[0].frames,24);
assert.equal(speechLines([{...fragments[0],text:'看。'},fragments[1]],24).length,2);
assert.equal(speechLines([fragments[0],{...fragments[1],frames:182}],24).length,2);
const before=globalThis.Worker;
let instance;
try{
 globalThis.Worker=class{
  constructor(src){instance=this;assert.equal(src,'/studio-narration.js')}
  postMessage(p){this.params=p}
  terminate(){this.terminated=true}
 };
 const sd=new AbortController(),pieces=[];
 const pcm=renderSpeech(board,()=>{},sd.signal,'calm',chunk=>pieces.push(chunk.samples));
 assert.equal(instance.params.style,'calm');
 const stream=Float32Array.from({length:voiceRate*2},(_,i)=>i/(voiceRate*2));
 instance.onmessage({data:{part:{start:0,samples:stream.slice(0,voiceRate)}}});
 instance.onmessage({data:{part:{start:voiceRate,samples:stream.slice(voiceRate)}}});
 instance.onmessage({data:{audio:stream}});
 assert.equal(await pcm,stream);
 assert.deepEqual(stream.slice(0,voiceRate),pieces[0]);assert.deepEqual(stream.slice(voiceRate),pieces[1]);
 assert.ok(instance.terminated);
 const cancelled=renderSpeech(board,()=>{},sd.signal);sd.abort();
 await assert.rejects(cancelled,/取消/);assert.ok(instance.terminated);
}finally{if(before)globalThis.Worker=before;else delete globalThis.Worker}
console.log('PASS P19 · speech phrases respect punctuation and time, single take feeds listener and export, cancellation');

const readingDict={phones:{},words:{'多':[10,1],'边':[14,1],'长':[11,3],'常':[11,2],'大':[12,4],'生':[13,1],'成长':[15,11,2,3]}};
for(const t of ['多长','长边'])assert.deepEqual(phonemes(t,readingDict),phonemes(t.replace('长','常'),readingDict));
for(const t of ['长大','生长','成长'])assert.ok(phonemes(t,readingDict).tones.includes(3));
console.log('PASS P19 · contextual length reading, growth and compound entries unchanged');

// Empty images are checked before any labels are painted. A valid hold is
// allowed even if every pixel is identical to the preceding frame.
{
 const {sfPictureCheck}=await import('data:text/javascript;base64,'+Buffer.from(mod).toString('base64'));
 const source={},target={canvas:{width:540,height:960},clearRect(){},drawImage(s){assert.equal(s,source)}};
 const shot={index:3,frames:49};
 function run(looks,after=()=>{}){
  let draw=0,reads=0,clock=[];
  const stage={draw(s,t){assert.equal(s,shot);clock.push(t);draw++;if(looks[draw-1]==='lost')throw Error('lost')}};
  const create=()=>({getContext(){return {clearRect(){},drawImage(c){assert.equal(c,target.canvas)},getImageData(x,y,w,h){
   reads++;const kind=looks[Math.min(draw-1,looks.length-1)];
   if(kind==='denied')throw Error('denied');
   const data=new Uint8ClampedArray(w*h*4);
   for(let i=0;i<data.length;i+=4){
    const n=kind==='empty'?255:kind==='black'?0:kind==='faint'?178+(i%8===0?2:0):i%12?110:132;
    data.set([n,n,n,kind==='clear'?0:255],i);
   }
   return {data};
  }}}});
  const audit=sfPictureCheck({stage,screen:source,ctx:target,fps:24,create,check:()=>after(draw)});
  return {audit,clock,reads:()=>reads};
 }
 const still=run(['image']);
 for(let i=0;i<shot.frames;i++)await still.audit.draw(shot,i);
 assert.equal(still.clock.length,49);assert.ok(still.reads()>=5&&still.reads()<15);
 for(const fault of ['lost','empty','clear','black']){
  const healed=run([fault,'image']);
  await healed.audit.draw(shot,24);
  assert.deepEqual(healed.clock,[.5,.5]);assert.equal(healed.audit.recovered,1);
  const failed=run([fault,fault]);
  await assert.rejects(failed.audit.draw(shot,0),/第 3 镜/);
  assert.equal(failed.clock.length,2);
 }
 const faint=run(['faint']);await faint.audit.draw(shot,48);assert.deepEqual(faint.clock,[1]);
 const stop=run(['empty','image'],d=>{if(d)throw Error('操作取消')});
 await assert.rejects(stop.audit.draw(shot,0),/取消/);assert.equal(stop.clock.length,1);
 const denied=run(['denied']);await assert.rejects(denied.audit.draw(shot,0),/读取|检查/);
 assert.equal(denied.clock.length,1);
 console.log('PASS · sampled frames before labels, redraw once, no static false positives, cancellation and read errors');
}
