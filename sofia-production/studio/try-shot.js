// A no-write sandbox for the exact same deterministic matcher as the Worker.
// No stored task, assistant request, image generation or paid station call.
import {sfIndex,sfCastTimeline} from './studio-casting.js';
import {sfMount,sfPrevis,sfShotCard} from './studio-panels.js';

export function trialBoard(book,value,view='wide',move='push',pinned=''){
 const description=String(value||'').trim().slice(0,220);
 if(!description)throw Error('请先写下想看的家具和画面。');
 if(!['wide','medium','detail'].includes(view)||!['hold','slide','push'].includes(move))throw Error('请重新选择机位。');
 const [shot]=sfCastTimeline(sfIndex([...book.rows,...book.made||[]]),[{index:1,start:0,frames:96,view,move,
   subject:description,visual:description,props:[],phase:'镜头预览',caption:''}],{overrides:pinned?{1:pinned}:{}});
 return {fps:24,frames:96,shots:[shot]};
}
export function connectTrial(root,book,open){
 const area=root.querySelector('#sf-trial');
 if(!area)return;
 const field=k=>area.querySelector('#sf-test-'+k);
 const panel=root.querySelector('#sg-audition');
 area.innerHTML=`<p class="note">预览 4 秒画面，仅供内部参考。不会保存到任务或产生费用。</p>
 <div class="sf-test-fields pad"><label>画面描述<input id="sf-test-text" maxlength="220" autocomplete="off" placeholder="例如，双列联动储物高柜，两扇柜门同步打开"></label>
 <label>景别<select id="sf-test-view"><option value="wide">全景</option><option value="medium">中景</option><option value="detail">特写</option></select></label>
 <label>运镜<select id="sf-test-move"><option value="push">推进</option><option value="slide">横移</option><option value="hold">固定</option></select></label>
 <button type="button" class="primary" id="sf-test-run">预览镜头</button></div>
 <p role="status" id="sf-test-hint" class="note pad">可输入名称或编号，最多搭配三件模型。</p><div id="sf-test-result"></div>`;
 const result=field('result'),desc=field('text'),hint=field('hint');
 const catalogue=[...book.rows.map(x=>x.casting),...sfIndex(book.made||[])];
 let dispose=null,pinned='';
 function stop(){
  if(dispose){dispose();dispose=null}
 }
 function clear(){
  stop();result.replaceChildren();hint.textContent='点击「预览镜头」查看调整后的画面。';
 }
 function play(){
  stop();result.replaceChildren();
  let board;
  try{board=trialBoard(book,desc.value,field('view').value,field('move').value,pinned)}
  catch(e){hint.textContent=e.message;return}
  const s=board.shots[0];
  hint.textContent=s.gap?'当前画面有待核对项。':'匹配 '+s.assets.length+' 件。点击播放，或拖动进度查看动作。';
  result.innerHTML='<div class="sf-test-answer">'+sfShotCard(s,catalogue)+'</div>'+(s.gap?'':sfPrevis({board},catalogue));
  if(!s.gap)dispose=sfMount(board,result);
 }
 desc.onkeydown=e=>{if(!e.isComposing&&e.key==='Enter'){e.preventDefault();play()}};
 desc.oninput=()=>{pinned='';clear()};
 field('move').onchange=field('view').onchange=clear;
 field('run').onclick=play;
 // These are local motion checks. Resolve each description via the normal matcher.
 area.openTrial=()=>{
  if(panel&&!panel.open)panel.showModal();
  desc.focus({preventScroll:true});
 };
 area.previewFit=(code,name='',id='')=>{
  const spec=name?[name,'wide']:{
   'SINK.01':['厨房水槽和水龙头','detail'],
   'FAYVEN.K01':['双炉背光收纳墙，拉开餐具抽屉','medium'],
   'FAYVEN.X02':['双门冷藏柜，两扇门同步开合','medium'],
   'FAYVEN.I01':['从厨房水槽移向浮光格栅岛台切配板','medium']
  }[code];
  if(!spec)return;
  pinned=id;area.openTrial();
  desc.value=spec[0];field('view').value=spec[1];field('move').value='push';
  play();if(panel)panel.scrollTop=0;
 };
 if(panel)panel.onclose=()=>{
  stop();result.replaceChildren();hint.textContent='可输入名称或编号，最多搭配三件模型。';
 };
 if(open&&!root.querySelector('#sg-dialog')?.open)area.openTrial();
 window.addEventListener('pagehide',stop,{once:true});
 return ()=>{window.removeEventListener('pagehide',stop);stop();if(panel)panel.onclose=null;delete area.previewFit;delete area.openTrial};
}
