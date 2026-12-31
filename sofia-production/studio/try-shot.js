// A no-write sandbox for the exact same deterministic matcher as the Worker.
// No stored task, assistant request, image generation or paid station call.
import {sfIndex,sfCastTimeline} from './studio-casting.js';
import {sfMount,sfPrevis,sfShotCard} from './studio-panels.js';

export function trialBoard(book,value,view='wide',move='push'){
 const description=String(value||'').trim().slice(0,220);
 if(!description)throw Error('请先写下想看的家具和画面。');
 if(!['wide','medium','detail'].includes(view)||!['hold','slide','push'].includes(move))throw Error('请重新选择机位。');
 const [shot]=sfCastTimeline(sfIndex([...book.rows,...book.made||[]]),[{index:1,start:0,frames:96,view,move,
   subject:description,visual:description,props:[],phase:'试选镜头',caption:''}]);
 return {fps:24,frames:96,shots:[shot]};
}
export function connectTrial(root,book,open){
 const area=root.querySelector('#sf-trial');
 if(!area)return;
 const field=k=>area.querySelector('#sf-test-'+k);
 area.innerHTML=`<details class="box" ${open?'open':''}><summary>试选一镜 <small>输入画面描述，预演三维动作</small></summary>
 <p class="note pad">使用与正式分镜相同的选材规则。只在当前页面预演，不写入任务，不调用付费模型或云 GPU。</p>
 <div class="sf-test-fields pad"><label>画面描述<input id="sf-test-text" maxlength="220" autocomplete="off" placeholder="例如，双列联动储物高柜，两扇柜门同步打开"></label>
 <label>景别<select id="sf-test-view"><option value="wide">全景</option><option value="medium">中景</option><option value="detail">特写</option></select></label>
 <label>运镜<select id="sf-test-move"><option value="push">推进</option><option value="slide">横移</option><option value="hold">固定</option></select></label>
 <button type="button" class="primary" id="sf-test-run">试选并预演</button></div>
 <p role="status" id="sf-test-hint" class="note pad">可写品名或资产编号。一个镜头最多放三件。</p><div id="sf-test-result"></div></details>`;
 const result=field('result'),desc=field('text'),hint=field('hint');
 const catalogue=[...book.rows.map(x=>x.casting),...sfIndex(book.made||[])];
 let dispose=null;
 function stop(){
  if(dispose){dispose();dispose=null}
 }
 function clear(){
  stop();result.replaceChildren();hint.textContent='修改后请重新试选。';
 }
 function play(){
  stop();result.replaceChildren();
  let board;
  try{board=trialBoard(book,desc.value,field('view').value,field('move').value)}
  catch(e){hint.textContent=e.message;return}
  const s=board.shots[0];
  hint.textContent=s.gap?'当前画面有待核对项。':'匹配 '+s.assets.length+' 件。点击播放，或拖动进度查看动作。';
  result.innerHTML='<div class="sf-test-answer">'+sfShotCard(s,catalogue)+'</div>'+(s.gap?'':sfPrevis({board},catalogue));
  if(!s.gap)dispose=sfMount(board,result);
 }
 desc.onkeydown=e=>{if(!e.isComposing&&e.key==='Enter'){e.preventDefault();play()}};
 desc.oninput=clear;
 field('move').onchange=field('view').onchange=clear;
 field('run').onclick=play;
 // These are local motion checks. Resolve each description via the normal matcher.
 area.previewFit=(code,made='')=>{
  const spec=made?[made,'wide']:{
   'SINK.01':['厨房水槽和水龙头','detail'],
   'FAYVEN.K01':['双炉背光收纳墙，拉开餐具抽屉','medium'],
   'FAYVEN.X02':['双门冷藏柜，两扇门同步开合','medium'],
   'FAYVEN.I01':['从厨房水槽移向浮光格栅岛台切配板','medium']
  }[code];
  if(!spec)return;
  area.querySelector('details').open=true;
  desc.value=spec[0];field('view').value=spec[1];field('move').value='push';
  play();area.scrollIntoView({block:'start'});
 };
 area.querySelector('details').ontoggle=e=>{if(!e.target.open&&dispose)clear()};
 window.addEventListener('pagehide',stop,{once:true});
 return ()=>{window.removeEventListener('pagehide',stop);stop();delete area.previewFit};
}
