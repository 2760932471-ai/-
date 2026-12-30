// Optional, local-only MeloTTS mode for future tasks. First use downloads
// the versioned engine and acoustic model. Text never leaves the worker.
import {voiceRate,phonemes,voicePath,placeVoice,speechLines} from './studio-voice.js';
const note=text=>postMessage({note:text});
const load=async name=>{
 const r=await fetch(voicePath+name,{credentials:'same-origin',redirect:'error',signal:AbortSignal.timeout(120000)});
 if(!r.ok)throw Error('配音资源读取失败。');
 return r;
};
async function speak({units:cues,frames,fps,style}){
 const units=speechLines(cues,fps);
 // One speaker and one pace for the whole take. The default matches the
 // standalone recording. Speed up only an utterance that would overrun.
 const base=style==='calm' ? .89 : style==='brisk'?1.055:1/1.01;
 const target=new Float32Array(Math.round(frames*voiceRate/fps));
 note('正在读取本机配音组件，首次约 62 MB…');
 const [ort,packed,dict]=await Promise.all([
  import(voicePath+'ort.mjs'),
  load('voice.onnx').then(r=>r.arrayBuffer()),
  load('dict.gz').then(r=>new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json())
 ]);
 const lines=units.map(cue=>phonemes(cue.text,dict));
 ort.env.wasm.numThreads=1;
 ort.env.wasm.proxy=false;
 ort.env.wasm.wasmPaths=new URL(voicePath,location.href).href;
 note('正在准备普通话音色…');
 const engine=await ort.InferenceSession.create(new Uint8Array(packed),{executionProviders:['wasm'],graphOptimizationLevel:'basic'});
 const f=a=>new ort.Tensor('float32',new Float32Array([a]),[1]);
 const i=(values,shape)=>new ort.Tensor('int64',BigInt64Array.from(values,BigInt),shape);
 const one=a=>i([a],[1]);
 try{
  for(const [j,cue] of units.entries()){
   note('本机配音 · 第 '+(j+1)+' / '+units.length+' 段');
   const {ids,tones}=lines[j],n=ids.length;
   const generate=async speed=>{
    const result=await engine.run({x:i(ids,[1,n]),tones:i(tones,[1,n]),sid:one(1),
     x_lengths:one(n),noise_scale:f(.5),noise_scale_w:f(.52),length_scale:f(1/speed)});
    const samples=new Float32Array(result.y.data);
    result.y.dispose?.();
    return samples;
   };
   let samples=await generate(base);
   const scale=samples.length*fps/(cue.frames*voiceRate);
   if(scale>1.045){
    note('第 '+(j+1)+' 句稍长，正在核对停顿与片长…');
    samples=await generate(Math.min(1.16,base*scale*1.035));
   }
   if(samples.length*fps>cue.frames*voiceRate*1.18)
    throw Error('这一段口播过密，第 '+(j+1)+' 句完整读出需要更长时间。可缩短口播或延长片长，原稿和分镜已保留。');
   placeVoice(target,samples,cue,fps,true);
   const start=Math.round(cue.start*voiceRate/fps);
   const clip=target.slice(start,Math.round((cue.start+cue.frames)*voiceRate/fps));
   postMessage({part:{start,samples:clip}},[clip.buffer]);
  }
 }finally{await engine.release()}
 return target;
}
onmessage=async e=>{
 try{
  const audio=await speak(e.data);
  postMessage({audio},[audio.buffer]);
 }catch(err){
  postMessage({error:/^(这一段|配音资源|未检出|配音片段|离线音库|本段)/.test(err.message)?err.message:
   '本机未完成配音。请检查网络与浏览器内存。已保留分镜，没有导出无声文件。'});
 }
};
