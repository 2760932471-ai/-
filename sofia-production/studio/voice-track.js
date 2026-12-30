// Audio is assembled against locked, integer frame boundaries. Only fixed
// same-origin code and model files are used. No remote speech service.
export const voiceRate=44100;
export function speechCues(board){
 const {frames,fps,shots}=board;
 const valid=Number.isInteger(fps)&&fps===24&&frames>0&&frames<=24*90&&shots?.length>0&&
  shots.every((s,i)=>!s.gap&&s.cast?.length&&s.caption?.trim()&&Number.isInteger(s.frames)&&s.frames>0&&
   s.start===(i?shots[i-1].start+shots[i-1].frames:0))&&shots.at(-1).start+shots.at(-1).frames===frames;
 if(!valid)throw Error('请先完成本版分镜校验。');
 const track=board.readingTrack;
 const exact=track?.length&&track.map(c=>c.text).join('')===shots.map(s=>s.caption).join('')&&
  track.every((c,i)=>c.text?.trim()&&Number.isInteger(c.frames)&&c.frames>0&&c.start===(i?track[i-1].start+track[i-1].frames:0))&&
  track.at(-1).start+track.at(-1).frames===frames;
 return (exact?track:shots).map(c=>({text:c.text||c.caption,start:c.start,frames:c.frames}));
}

function numbers(s){
 const digits='零一二三四五六七八九';
 return s.replace(/[0-9]+(?:\.[0-9]+)?/g,(v,at)=>{
  if(v.includes('.')){
   const [whole,part]=v.split('.');
   return numbers(whole)+'点'+part.replace(/[0-9]/g,d=>digits[+d]);
  }
  if(v.length>4||v.startsWith('0')||s[at+v.length]==='年')return v.replace(/[0-9]/g,d=>digits[+d]);
  let out='',zero=false;
  for(const [i,n] of [...v].entries()){
   const e=v.length-i-1;
   if(n==='0'){zero=!!out;continue}
   if(zero)out+='零';
   out+=e===1&&!out&&n==='1'?'':digits[+n];
   out+=['','十','百','千'][e];zero=false;
  }
  return out;
 });
}

// Resolve unambiguous spoken forms before lexical lookup. These changes
// never touch the locked captions or task record. Unknown words still fail
// closed, rather than becoming partial words or silent gaps in a sentence.
const units={mm:'毫米',cm:'厘米',km:'千米',m:'米',kg:'千克',g:'克',ml:'毫升',l:'升',
 '°':'度','°c':'摄氏度',m2:'平方米',m3:'立方米'};
export function spokenForm(text){
 return numbers(text.normalize('NFKC')
  .replace(/(\d+(?:\.\d+)?)\s*%/g,'百分之$1')
  .replace(/(\d+(?:\.\d+)?)\s*(mm|cm|km|m2|m3|m|kg|g|ml|l|°c?)(?![a-z0-9])/gi,
   (_,value,unit)=>value+units[unit.toLowerCase()]));
}

export function phonemes(text,dict){
 const {phones,words}=dict;
 const ids=[0],tones=[0];
 const add=(id,tone=0)=>{ids.push(id,0);tones.push(tone,0)};
 const s=spokenForm(text).replace(/[“”‘’「」『』《》【】"'（）()]/g,'')
  .replace(/[、;:—…·]/g,',').replace(/[。]/g,'.')
  .replace(/[a-zA-Z]+/g,word=>/^[A-Z]{2,12}$/.test(word)&&!Object.hasOwn(words,word.toLowerCase())?
   [...word].join(' '):word).toLowerCase();
 for(let i=0;i<s.length;){
  if(/\s/.test(s[i])){i++;continue}
  if(',.?!-'.includes(s[i])){add(phones[s[i++]]);continue}
  const english=/^[a-z]+/.exec(s.slice(i))?.[0];
  let key=english||s.slice(i,i+8);
  if(!english)key=key.split(/[a-z,.?!-]/)[0];
  while(key&&!Object.hasOwn(words,key))key=key.slice(0,-1);
  if(!key||english&&key!==english)throw Error('离线音库暂不能完整读出「'+(english||s[i])+'」，没有跳字导出。');
  const row=words[key],h=row.length/2;
  for(let j=0;j<h;j++)add(row[j],row[h+j]);
  i+=key.length;
 }
 if(ids.length<5)throw Error('本段没有可朗读的文字。');
 return {ids,tones};
}

// Keep the tone of a voice intact. A limited overlap search smooths the
// junctions if a spoken segment runs slightly longer than its cue.
export function timeFit(src,n,rate=voiceRate){
 if(src.length<=n)return src;
 if(n<rate*.20||src.length/n>1.42)throw Error('这一段口播过密，无法在片长内完整配音。');
 const hop=Math.floor(rate*.023),overlap=Math.floor(rate*.011),radius=Math.floor(rate*.006);
 const out=new Float32Array(n),ratio=(src.length-hop-overlap)/(n-hop-overlap);
 for(let t=0;t<n;t+=hop){
  const ideal=Math.max(0,Math.min(src.length-hop-overlap,Math.round(t*ratio)));
  let a=ideal,best=-Infinity;
  if(t&&t+hop+overlap<n){
   for(let j=Math.max(0,ideal-radius);j<=Math.min(ideal+radius,src.length-overlap-hop);j+=2){
    let dot=0,power=1e-7;
    for(let k=0;k<overlap;k+=5){const v=src[j+k];dot+=v*out[t+k];power+=v*v}
    const score=dot/Math.sqrt(power);
    if(score>best){best=score;a=j}
   }
  }
  const take=Math.min(hop+overlap,n-t);
  if(t+take===n)a=src.length-take;
  for(let k=0;k<take;k++){
   const x=t&&k<overlap?k/overlap:1;
   out[t+k]+=x*(src[a+k]-out[t+k]);
  }
  if(t+take===n)break;
 }
 return out;
}

export function placeVoice(target,signal,cue,fps){
 let peak=0;
 for(const v of signal)peak=Math.max(peak,Math.abs(v));
 if(!(peak>.002&&Number.isFinite(peak)))throw Error('未检出有效语音，未导出静音文件。');
 const mark=Math.max(.0008,peak*.009),margin=Math.floor(voiceRate*.028);
 let a=0,b=signal.length;
 while(a<b&&Math.abs(signal[a])<mark)a++;
 while(b>a&&Math.abs(signal[b-1])<mark)b--;
 const raw=signal.subarray(Math.max(0,a-margin),Math.min(signal.length,b+margin));
 if(raw.length<.075*voiceRate)throw Error('配音片段过短。');
 const start=Math.round(cue.start*voiceRate/fps),end=Math.round((cue.start+cue.frames)*voiceRate/fps);
 const pad=Math.min(Math.floor((end-start)*.02),Math.round(voiceRate*.055));
 const samples=timeFit(raw,end-start-2*pad);
 const gain=.86/peak;
 for(let k=0;k<samples.length;k++)target[start+pad+k]=samples[k]*gain*Math.min(1,k/180,(samples.length-1-k)/180);
 return samples.length;
}

export const voicePath='/sofia-media/v1/';
export async function renderSpeech(board,progress,signal){
 const units=speechCues(board);
 return new Promise((resolve,reject)=>{
  const worker=new Worker('/studio-narration.js',{type:'module'});
  const cleanup=()=>{worker.terminate();signal?.removeEventListener('abort',stop)};
  const fail=why=>{cleanup();reject(Error(why))};
  const stop=()=>fail('已取消本机配音。');
  if(signal?.aborted)return stop();
  signal?.addEventListener('abort',stop,{once:true});
  worker.onmessage=({data:m})=>{
   if(m.note)progress(m.note);
   if(m.error)fail(m.error);
   if(m.audio){cleanup();resolve(m.audio)}
  };
  worker.onerror=()=>fail('本机无法启动离线配音组件，请使用新版浏览器。');
  worker.postMessage({units,frames:board.frames,fps:board.fps});
 });
}
