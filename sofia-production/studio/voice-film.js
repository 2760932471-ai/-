import {voiceRate,speechCues,voicePath} from './studio-voice.js';

// Paint captions from the same cue list used to place samples. The canvas
// comes from the same live stage (3D or labelled local study) as the viewer.
export function paintCaption(ctx,caption,study=false,film=false){
 ctx.save();
 const {width:w,height:h}=ctx.canvas;
 const size=Math.round(w*.053),limit=w*.86;
 ctx.font='600 '+size+'px "PingFang SC","Microsoft YaHei",sans-serif';
 ctx.textAlign='center';ctx.textBaseline='middle';
 const lines=[];
 let current='';
 for(const ch of caption){
  if(current&&ctx.measureText(current+ch).width>limit&&!/[，。？！：、；,.!?”」]/.test(ch)){lines.push(current);current=''}
  current+=ch;
 }
 if(current)lines.push(current);
 if((study||film)&&lines.length===2){
  // Two lines in the caption band. Prefer a phrase boundary over an
  // orphaned glyph, and never move punctuation to the next line.
  const chars=[...caption];
  let score=Infinity;
  for(let i=1;i<chars.length;i++){
   if(/[，。？！：、；,.!?”」]/.test(chars[i])||/[“「（]/.test(chars[i-1]))continue;
   const left=chars.slice(0,i).join(''),right=chars.slice(i).join('');
   const a=ctx.measureText(left).width,b=ctx.measureText(right).width;
   if(Math.max(a,b)>w*.92)continue;
   if(film&&(/[a-zA-Z0-9]/.test(chars[i-1])&&/[a-zA-Z0-9%]/.test(chars[i])||
    Math.min(a,b)<2*size))continue;
   const penalty=Math.abs(a-b)+(/[，。？！：、；,.!?]/.test(chars[i-1])?0:4*size);
   if(penalty<score){score=penalty;lines[0]=left;lines[1]=right}
  }
 }
 const line=size*1.42,bottom=study?h*.86+(lines.length-1)*line*.5:film?h*.836+Math.min(1,lines.length-1)*line*.35:h*.827;
 const fade=ctx.createLinearGradient(0,bottom-lines.length*line-h*.075,0,h);
 fade.addColorStop(0,'rgba(12,15,19,0)');
 if(film){
  fade.addColorStop(.52,'rgba(12,15,19,.60)');fade.addColorStop(1,'rgba(12,15,19,.58)');
 }else{
  fade.addColorStop(.65,'rgba(12,15,19,.69)');fade.addColorStop(1,'rgba(12,15,19,.8)');
 }
 if(!study){ctx.fillStyle=fade;ctx.fillRect(0,0,w,h)}
 ctx.fillStyle='white';ctx.shadowBlur=6;ctx.shadowColor='#0009';
 lines.forEach((text,i)=>ctx.fillText(text,w/2,bottom-(lines.length-i-1)*line,w*.92));
 ctx.restore();
}

// Near a silhouette's extremes the projected front can turn up the
// object's side. Use one common span for the shot to avoid a flickering
// endpoint. The interior, including concave corners, stays intact.
export function frontGuides(guides,w,h){
 if(!guides?.length)return guides;
 const n=guides[0].line.length;
 if(!n||guides.some(v=>v.line.length!==n))return guides.map(v=>({...v,line:[]}));
 const limit=Math.floor((n-1)/10);
 function trim(reverse){
  let cut=0;
  for(const {line} of guides){
   const point=i=>line[reverse?n-1-i:i];
   for(let i=1;i<=limit;i++){
    const [x,y]=point(i),[a,b]=point(i-1);
    const rise=(y-b)*h,run=Math.abs(x-a)*w;
    // Stop at the shoulder of a nearly vertical side. Ignore ordinary
    // curves and small rounding errors in the projected coordinates.
    if(rise>h*.01&&rise>run*4)cut=Math.max(cut,i);
   }
  }
  if(cut)for(let i=cut+1;i<=limit;i++){
   const extendsSide=guides.some(({line})=>{
    const [x,y]=line[reverse?n-1-i:i],[a,b]=line[reverse?n-i:i-1];
    return (y-b)*h>Math.abs(x-a)*w*2;
   });
   if(!extendsSide)break;
   cut=i;
  }
  return cut;
 }
 const left=trim(false),right=trim(true);
 return left||right?guides.map(v=>({...v,line:v.line.slice(left,n-right)})):guides;
}

// Travel a fraction of the actual screen length. A long vertical run
// between two sampled points must take time too.
export function edgePrefix(points,part,w,h){
 if(part<=0||points.length<2)return [];
 if(part>=1)return points;
 let total=0;
 const lengths=points.slice(1).map(([x,y],i)=>{
  const [a,b]=points[i],length=Math.hypot((x-a)*w,(y-b)*h);
  total+=length;
  return length;
 });
 if(!total)return [];
 let left=total*part;
 for(let i=0;i<lengths.length;i++){
  if(lengths[i]>0&&left<=lengths[i]){
   const [x,y]=points[i],[a,b]=points[i+1],t=left/lengths[i];
   return [...points.slice(0,i+1),[x+(a-x)*t,y+(b-y)*t]];
  }
  left-=lengths[i];
 }
 return points;
}

// Draw the observed edge only in the screen coordinates of this frame.
// Overlays do not change the camera, model, script or approval digest.
export function paintChapter(ctx,index,count,name,guide,progress,examples=0,notice='',film=false){
 const {width:w,height:h}=ctx.canvas,x=w*.067,y=h*.067;
 ctx.save();
 const phase=Math.max(0,Math.min(1,(progress-.055)/.63));
 const points=edgePrefix(guide?.line||[],phase*phase*(3-2*phase),w,h);
 const end=points.length-1;
 if(end>=1){
  ctx.lineCap='round';ctx.lineJoin='round';
  for(const [color,size,r] of [['#fffbef',.0105,.015],['#0c6a59',.0058,.0105]]){
   ctx.fillStyle=ctx.strokeStyle=color;ctx.lineWidth=w*size;ctx.beginPath();
   ctx.moveTo(w*points[0][0],h*points[0][1]);
   for(let i=1;i<=end;i++)ctx.lineTo(w*points[i][0],h*points[i][1]);
   ctx.stroke();
   for(const [a,b] of [points[0],points[end]]){
    ctx.beginPath();ctx.arc(w*a,h*b,w*r,0,Math.PI*2);ctx.fill();
   }
  }
 }
 const font='"PingFang SC","Microsoft YaHei",sans-serif',show=guide?.headroom>.205&&name&&(!film||examples>1);
 const wash=ctx.createLinearGradient(0,0,0,h*(show?.242:.127));
 wash.addColorStop(0,'#121a17a2');wash.addColorStop(.35,'#121a1794');wash.addColorStop(1,'#121a1700');
 ctx.fillStyle=wash;ctx.fillRect(0,0,w,h*.245);
 if(!film){ctx.fillStyle='#9bebd3';ctx.fillRect(x,y-w*.003,w*.039,w*.006)}
 ctx.font=Math.round(.033*w)+'px '+font;ctx.textAlign='left';ctx.textBaseline='middle';ctx.fillStyle='#fffef9';
 ctx.fillText(notice||(guide?.line?.length&&examples>1?'三维示意 · 仅对比片中 '+examples+' 款':'三维示意'),film?x:x+w*.061,y);
 if(!film){ctx.textAlign='right';ctx.fillText(String(index).padStart(2,'0')+'  /  '+String(count).padStart(2,'0'),w-x,y)}
 if(show){
  ctx.textAlign='left';ctx.shadowColor='#14191699';ctx.shadowBlur=w*.008;
  for(let size=Math.round((film?.056:.074)*w);size>=.042*w;size--){
   ctx.font='600 '+size+'px '+font;
   if(ctx.measureText(name).width<=w-2*x){ctx.fillText(name,x,h*.132);break}
  }
  ctx.shadowBlur=0;
 }
 if(film){ctx.restore();return}
 const gap=w*.009,span=(w-2*x-gap*(count-1))/count;
 for(let j=0;j<count;j++){
  ctx.fillStyle=j===index-1?'#9bebd3':'#f6f9f270';
  ctx.fillRect(x+j*(span+gap),h*.878,span,Math.max(2,w*.003));
 }
 ctx.restore();
}

export function assertAudible(board,pcm){
 if(!(pcm instanceof Float32Array)||pcm.length!==Math.round(voiceRate*board.frames/board.fps))throw Error('声音与当前版本时长不一致。');
 for(const c of speechCues(board)){
  let n=0;
  const a=Math.round(c.start*voiceRate/board.fps),b=Math.round((c.start+c.frames)*voiceRate/board.fps);
  for(let i=a;i<b;i++){
   if(!Number.isFinite(pcm[i])||Math.abs(pcm[i])>1)throw Error('音频采样异常。');
   if(Math.abs(pcm[i])>.001)n++;
  }
  if(n<voiceRate*.018)throw Error('有一段没有可听见的旁白，已停止导出。');
 }
}

// Decode back to sample boundaries when the browser exposes an AAC
// decoder. A track of silence with a correct duration is not a narration.
export async function checkDecodedVoice(board,samples,signal){
 const pcm=new Float32Array(Math.round(voiceRate*board.frames/board.fps));
 let end=0;
 for await(const sample of samples){
  try{
   if(signal?.aborted)throw Error('已停止合成。');
   if(sample.sampleRate!==voiceRate||sample.numberOfChannels!==1||!Number.isFinite(sample.timestamp)||
      !Number.isInteger(sample.numberOfFrames)||sample.numberOfFrames<=0||sample.numberOfFrames>voiceRate*2)
    throw Error('成片音轨参数与本次配音不同。');
   const offset=Math.round(sample.timestamp*voiceRate);
   if(Math.abs(offset-end)>voiceRate*.1)throw Error('配音片段时序不连续。');
   const part=new Float32Array(sample.numberOfFrames);
   sample.copyTo(part,{format:'f32-planar',planeIndex:0});
   end=offset+part.length;
   for(let n=Math.max(0,-offset);n<part.length&&offset+n<pcm.length;n++){
    if(!Number.isFinite(part[n]))throw Error('音频采样异常。');
    // AAC reconstruction can have brief overshoots near a peak.
    pcm[offset+n]=Math.max(-1,Math.min(1,part[n]));
   }
  }finally{sample.close()}
 }
 if(Math.abs(end-pcm.length)>voiceRate*.105)throw Error('成片旁白回读不完整。');
 assertAudible(board,pcm);
}

// Sample the composition, before subtitles or progress bars are overlaid.
// Deliberate holds, faint pastels and static comparisons have no motion
// requirement. No pixel samples or images are put on the job or uploaded.
export function sfPictureCheck({stage,screen,ctx,fps,create=()=>document.createElement('canvas'),check}){
 const {width,height}=ctx.canvas,period=Math.max(1,Math.round(fps/2));
 function sampler(w,h){
  const canvas=create();canvas.width=w;canvas.height=h;
  const probe=canvas.getContext('2d',{willReadFrequently:true});
  if(!probe)throw Error('浏览器无法检查预演画面，原稿和分镜已保留。');
  return (x,y,b,d)=>{
   try{
    probe.clearRect(0,0,w,h);
    probe.drawImage(ctx.canvas,x*width,y*height,b*width,d*height,0,0,w,h);
    const a=probe.getImageData(0,0,w,h).data;
    let first=-1;
    for(let i=0;i<a.length;i+=4){
     if(a[i+3]<16)continue;
     if(first<0){first=i;continue}
     if(Math.max(Math.abs(a[i]-a[first]),Math.abs(a[i+1]-a[first+1]),Math.abs(a[i+2]-a[first+2]))>1)return true;
    }
    return false;
   }catch{throw Error('无法读取画面进行检查，已保留原稿和分镜。')}
  };
 }
 const center=sampler(24,32);
 let full=null,recovered=0,sampled=0;
 async function draw(shot,i){
  const t=i/Math.max(1,shot.frames-1);
  const inspect=i%period===0||i===Math.floor(shot.frames/2)||i===shot.frames-1;
  for(let attempt=0;attempt<2;attempt++){
   check();
   let drawn=false;
   try{
    // The WebGL drawing buffer can be discarded as soon as we yield.
    stage.draw(shot,t);
    ctx.clearRect(0,0,width,height);
    ctx.drawImage(screen,0,0,width,height);
    drawn=true;
   }catch(e){if(e?.name==='AbortError')throw e}
   if(drawn){
    if(!inspect&&!attempt)return;
    if(center(.08,.20,.84,.48)||(full??=sampler(60,106))(0,0,1,1)){
     sampled++;recovered+=attempt;return;
    }
   }
   check();
   if(!attempt)await new Promise(resolve=>setTimeout(resolve,0));
  }
  throw Error('第 '+shot.index+' 镜重绘后仍没有有效画面，未导出空白视频。原稿和分镜已保留，可重新打开预演。');
 }
 return {draw,get recovered(){return recovered},get sampled(){return sampled}};
}

export async function videoWithVoice({board,pcm,stage,screen,original,signal,progress,catalogue=[],onPictureCheck}){
 assertAudible(board,pcm);
 const m=await import(voicePath+'mediabunny.mjs');
 if(!await m.canEncodeAudio('aac',{sampleRate:voiceRate,numberOfChannels:1,bitrate:112000})){
  const {registerAacEncoder}=await import(voicePath+'aac.mjs');
  registerAacEncoder();
 }
 const cues=speechCues(board),total=board.frames/board.fps;
 const check=()=>{if(signal?.aborted)throw Error('已停止合成。')};
 let input,render,track,config,raw,pictures;
 const width=540,height=960,bitrate=2900000;
 const output=new m.Output({format:new m.Mp4OutputFormat({fastStart:'in-memory'}),target:new m.BufferTarget()});
 const audio=new m.AudioSampleSource({codec:'aac',bitrate:112000});
 let video;
 async function copy(){
  const clip=await input.getPrimaryVideoTrack();
  if(!clip||await clip.getCodec()!=='avc'||Math.abs(await clip.computeDuration()-total)>.1)
   throw Error('原片的格式或时长与本版分镜不同。没有改动原片。');
  track=new m.EncodedPacketSink(clip);config=await clip.getDecoderConfig();
  video=new m.EncodedVideoPacketSource('avc');
  let count=0;
  render=async()=>{
   for await(const packet of track.packets()){
    check();
    await video.add(packet,count++?undefined:{decoderConfig:config});
    if(count%24===1)progress('合成原片与旁白 · '+Math.min(99,Math.round(count*100/board.frames))+'%');
   }
   if(!count)throw Error('原片视频流为空。');
  };
 }
 try{
  check();
  if(original){
   progress('正在核对本版原片…');
   const r=await fetch(original.url,{credentials:'same-origin',redirect:'error',signal});
   if(!r.ok)throw Error('读取原片失败，已保留任务。');
   raw=await r.arrayBuffer();
   const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)),v=>v.toString(16).padStart(2,'0')).join('');
   if(sha!==original.sha)throw Error('站内原片的校验值已变化。请刷新。');
   input=new m.Input({formats:[m.MP4],source:new m.BufferSource(raw)});
   await copy();
  }else{
   if(!stage||!screen)throw Error('预演画面还未加载。');
   const study=board.version===1&&['study','reading'].includes(board.type);
   if(!await m.canEncodeVideo('avc',{width,height,bitrate}))throw Error('当前浏览器不支持 H.264 导出。请用近期版本的 Chrome 或 Edge 打开。');
   const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
   const ctx=canvas.getContext('2d',{alpha:false});
   pictures=sfPictureCheck({stage,screen,ctx,fps:board.fps,check});
   video=new m.CanvasSource(canvas,{codec:'avc',bitrate,keyFrameInterval:2});
   render=async()=>{
    stage.exportSize?.(true);
    const film=!study&&board.version===4&&board.presentation==='film_v1';
    const examples=board.shots.every(s=>s.cast?.length===1)?new Set(board.shots.map(s=>s.cast[0].id)).size:0;
    for(const shot of board.shots){
     check();await stage.load(shot);check();
     // A single subject needs no catalogue heading at each cut. Keep
     // identifying labels when the viewer is comparing different items.
     const repeated=film&&shot.index>1&&board.shots[shot.index-2]?.cast?.[0]?.id===shot.cast[0].id;
     const name=study||repeated?'':catalogue?.find(c=>c.id===shot.cast[0].id)?.name;
     const guides=frontGuides(await stage.guides?.(shot,signal),width,height);
     for(let i=0;i<shot.frames;i++){
      check();
      const frame=shot.start+i;
      await pictures.draw(shot,i);
      const cue=cues.find(c=>frame>=c.start&&frame<c.start+c.frames);
      paintCaption(ctx,cue.text,study,film);
      if(!study)paintChapter(ctx,shot.index,board.shots.length,name,guides?.[i],i/Math.max(1,shot.frames-1),examples,shot.guide?.label,film);
      await video.add(frame/board.fps,1/board.fps,{keyFrame:i===0});
      if(frame%8===0){
       progress((study?'合成有声示意 · 第 ':'合成三维预演 · 第 ')+shot.index+' 镜 · '+Math.floor(100*frame/board.frames)+'%');
       await new Promise(resolve=>setTimeout(resolve,0));
      }
     }
    }
   };
  }
  output.addVideoTrack(video,{frameRate:board.fps});
  output.addAudioTrack(audio);
  await output.start();
  // Run both producers concurrently. The muxer applies interleaving
  // backpressure if one source moves too far ahead of the other.
  const narrate=async()=>{
   for(let i=0;i<pcm.length;i+=voiceRate){
    check();
    const sample=new m.AudioSample({data:pcm.slice(i,i+voiceRate),format:'f32',numberOfChannels:1,sampleRate:voiceRate,timestamp:i/voiceRate});
    try{await audio.add(sample)}finally{sample.close()}
   }
   audio.close();
  };
  await Promise.all([narrate(),render().then(()=>video.close())]);
  check();
  await output.finalize();
  check();progress('正在核对有声文件、音量和片长…');
  const data=output.target.buffer;
  const verify=new m.Input({formats:[m.MP4],source:new m.BufferSource(data)});
  try{
   const a=await verify.getPrimaryAudioTrack(),v=await verify.getPrimaryVideoTrack();
   if(!v||!a||await a.getCodec()!=='aac'||Math.abs(await a.computeDuration()-total)>.105||
    Math.abs(await v.computeDuration()-total)>.105)throw Error('成片的声音或画面未通过时长核对。');
   if(typeof AudioDecoder!=='undefined'&&await a.canDecode()){
    await checkDecodedVoice(board,new m.AudioSampleSink(a).samples(),signal);
   }
  }finally{verify.dispose()}
  check();
  if(pictures)onPictureCheck?.({sampled:pictures.sampled,recovered:pictures.recovered});
  return new Blob([data],{type:'video/mp4'});
 }catch(e){
  try{await output.cancel()}catch{}
  throw e;
 }finally{input?.dispose();if(!original)stage?.exportSize?.(false)}
}
