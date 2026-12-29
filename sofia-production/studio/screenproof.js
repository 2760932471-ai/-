// Observations are claims to check, never authorizations, executable code or
// model paths. This layer knows about production capabilities, not products.
export const sfScreen=(()=>{
 const text=t=>typeof t==='string'?t.trim():'';
 const grams=t=>{
  const words=text(t).normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu)||[];
  return new Set(words.flatMap(w=>Array.from(w.slice(1),(_,i)=>w.slice(i,i+2)))
   .filter(w=>!['这个','那个','一个','一下','看看','我们','怎么','什么','这样','还是','你的','就是','可以','如何','你会','你想','自己','喜欢','想要','那么','为什么'].includes(w)));
 };
 const related=(a,b)=>{
  const other=grams(b);
  return [...grams(a)].some(x=>other.has(x));
 };
 const actorMsg='这段的关键是人物表演或对话。当前镜头只能拍物件，不能用空镜代替人物反应。';
 const routeMsg='这段要展示路径或通行变化，但画面没有可核对的路径与障碍。';
 const absent=/不(?:再|要|用|需|必|含|拍|展示|表现|出现|加入|依赖)|无需|无须|避免|禁止|没有(?:人物|真人|演员)/;
 function actor(value){
  // An audience or intended use is not a performer. Look for an action,
  // interaction or facial response the viewer would actually need to see.
  const clauses=String(value||'').split(/[，。；？！,;!?\n]/u);
  return clauses.some(s=>!absent.test(s)&&(
   /(?:真人|演员|模特|人物|角色)(?:入镜|出镜|演示|演绎|动作|走|说|对话|互动|坐|表演)|(?:眼神|目光)(?:交流|相对|交汇|对上)|(?:面部|脸部)(?:特写|表情)|(?:侧|转|扭|仰|抬|低)(?:过|一下|着|起|下)?(?:脸|头|身子)(?:来|去|听|看向|问|说|笑|对|望|向)|(?:忍着|忍不住|憋着|相视|对视|抿嘴|会心一|互相一|冲.{1,5})笑|(?:附耳|耳语|交头接耳|窃窃私语|说悄悄话|拥抱|对视|握手|击掌|亲吻|拥吻|嘴型|口型同步)|(?:俩人|两人|二人|两个人|彼此|对方|他俩|她俩|夫妻|情侣).{0,8}(?:相拥|依偎|并肩坐|挨着坐|相视|交谈|低声说|聊起|一人一边|互看|表情|笑脸)|(?:伸手|双手|手部特写|手指).{0,5}(?:推开|取出|敲|碰|拉|拧|指向|按下|拿起|抚摸|捏住)/u.test(s)));
 }
 function route(value){
  return /(?:挡住|堵住|截断|堵死|占了|占住|让出|卡住|腾出).{0,4}(?:通道|过道|去路|走道|走廊|通路|路口)|(?:路|通道|过道|走道).{0,4}(?:堵了|被挡|被堵|走不通|被截)|(?:路线|动线|路径).{0,5}(?:标出|标记|穿过|绕过|被挡)|(?:画出|标出|显示|对照|演示|展示).{0,6}(?:动线|路线|路径|绕行)|(?:不得不|需要|必须|只能|得)绕(?:路|过去|开|一圈)/u.test(String(value||''));
 }
 function direction(caption){
  const opens=/打开|拉出|提起|展开|拉开|滑出|伸出|后撤|后移|向外移|拿起|取出|端起|抬起/.test(caption);
  const closes=/收回|滑入|移回|向前移|合拢|合上|归位|复位|放回|关闭|关上|关门|推回|落下/.test(caption);
  return opens&&closes?'cycle':opens?'open':closes?'close':'';
 }
 function story(script,goal,logic){
  const lines=script.lines||[],first=lines[0]||'',last=lines.at(-1)||'',middle=lines.slice(1,-1).join('。');
  const body=lines.join('。'),opening=text(logic?.opening),proof=text(logic?.proof),answer=text(logic?.answer);
  const traced=[opening,proof,answer].every(t=>t.length>=2&&t.length<=32)&&first.includes(opening)&&
   (middle||body).includes(proof)&&last.includes(answer);
  const leads=related(first,middle||last)||related(first,script.title);
  const closes=related(last,middle||first)||related(first,last)||related(last,script.title);
  const topical=related(goal,body)||related(goal,script.title);
  const chain=traced&&related(opening,proof+'。'+answer)&&related(answer,proof+'。'+opening)&&related(proof,opening+'。'+answer);
  const isolated=lines.length>=3&&first.length>=8&&!leads&&!related(first,last)&&!related(goal,first);
  // Repeating the subject in the title and the last line is weak evidence.
  // Reward a middle section which actually connects the two ends.
  const bridge=!!middle&&related(first,middle)&&related(middle,last);
  const detour=lines.length>=3&&!related(middle,first+'。'+last+'。'+goal+'。'+script.title);
  return {score:(topical?4:0)+(leads?3:0)+(closes?3:0)+(chain?6:traced?1:0)+(bridge?6:0)-(isolated?9:0)-(detour?7:0),
   traced,isolated,leads,closes,bridge,detour,topical,...(traced?{opening,proof,answer}:{})};
 }
 // Map exact source offsets, including repeated words and sentence cuts.
 function map(script,fragments,links){
  let offset=0;
  const anchors=script.lines.flatMap((line,i)=>{
   const start=offset;offset+=line.length;
   const link=links?.find(v=>v.line===i+1);
   if(!link)return [];
   const at=line.indexOf(link.anchor);
   return at<0?[]:[{...link,start:start+at,end:start+at+link.anchor.length}];
  });
  offset=0;
  return fragments.map(f=>{
   const start=offset;offset+=f.caption.length;
   return anchors.filter(p=>p.start<offset&&p.end>start);
  });
 }
 return {story,map,actor,actorMsg,related,route,routeMsg,direction};
})();

function sfStoryResources(task,made){
 const brief=sfNormalize([task.plan.goal,task.source.title,task.source.excerpt,task.script?.idea].join(' '));
 const stock=sfIndex(SF_LIBRARY.rows).filter(r=>!task.plan.series||task.plan.series==='auto'||r.series===task.plan.series||r.series==='COMMON');
 return {stock:stock.map(r=>[r.name,r.rig,...(r.fit?[r.fit.label]:[])]),shapes:sfCraftTypes.map(r=>r[0]),
  personal:made.filter(r=>brief.includes(sfNormalize(r.name))).slice(0,12).map(r=>r.name),
  available:['静态外观、轮廓、整体与局部','已登记的部件运动','同一角度对照可见差异','可设计普通新静物'],
  unavailable:['真人、表情、交互表演、台词对口型','特效、实测、任意可动零件','未经装配验证的环境关系或路线']};
}
function sfFrameNeed(caption){
 const {explicit}=sfMotionIntent({visual:caption});
 return explicit||'still';
}
function sfScriptProof(task,script,candidate,made,previous,change){
 const logic=sfScreen.story(script,task.plan.goal,candidate.logic);
 const links=[],pending=[];
 const inventory=sfIndex([...SF_LIBRARY.rows,...made]);
 const entries=Array.isArray(candidate.show)?candidate.show.slice(0,32):[];
 const choices=['shape','detail','compare','doors','drawer','chair','tray','route','performance','effect'];
 let stock=0;
 for(const [i,line] of script.lines.entries()){
  const keep=previous&&change?.field!=='line:'+(i+1);
  const item=(keep?previous.links:entries)?.find(x=>x?.line===i+1);
  if(!item)continue;
  const {anchor,subject,mode,zone}=item;
  if(typeof anchor!=='string'||!line.includes(anchor)||anchor.length<2||anchor.length>32||!choices.includes(mode))continue;
  if(mode==='performance'||sfScreen.actor(line))pending.push({line:i+1,reason:sfScreen.actorMsg});
  else if(mode==='effect')pending.push({line:i+1,reason:'口播承诺了尚不能验证的特效。'});
  if(typeof subject!=='string'||subject.length>50||sfBlocked.test(subject))continue;
  const named=inventory.find(r=>r.name===subject);
  const inVoice=script.lines.some(s=>sfNormalize(s).includes(sfNormalize(subject)));
  const corroborated=!!named||sfLocalNames(subject).some(r=>r.name===subject);
  if(!corroborated&&(!inVoice||!sfMadeName(subject)))continue;
  if(corroborated)stock++;
  const region=mode==='detail'&&['top','base','left','right','center'].includes(zone)?{zone}:{};
  links.push({line:i+1,anchor,subject,mode,...region});
 }
 for(const [i,line] of script.lines.entries()){
  const reason=sfScreen.actor(line)?sfScreen.actorMsg:sfFrameNeed(line)==='unsupported'?'口播所述动作没有相应的可动部件。':'';
  if(reason&&!pending.some(v=>v.line===i+1))pending.push({line:i+1,reason});
 }
 if(!pending.length&&sfScreen.actor(task.plan.goal))pending.push({line:1,reason:'原委托要求人物出镜。'+sfScreen.actorMsg});
 if(links.length===script.lines.length){
  const missing=sfAbsentFocus(task,inventory,[...links.map(l=>l.subject),...script.lines]);
  if(missing)pending.push({line:1,reason:missing});
 }
 const score=logic.score+Math.round(6*links.length/script.lines.length)+Math.min(4,stock);
 const stageUnproven=!pending.length&&sfNeedsStage(task,script,{links},inventory);
 return {version:1,links,logic,score,pending,stageUnproven};
}
// Check hard-to-stage claims against the same capabilities as the final
// layout. This is a read-only preference before approval. A director may
// still supply a missing design, so unproven here does not mean impossible.
function sfNeedsStage(task,script,screen,inventory){
 const motionModes=new Set(['doors','drawer','tray','chair']);
 const requests=script.lines.map((caption,i)=>{
  const link=screen.links.find(r=>r.line===i+1);
  const subject=link?.subject||caption;
  const route=link?.mode==='route'||sfScreen.route(caption);
  const rig=sfFrameNeed(caption);
  const motion=rig!=='still'?rig:motionModes.has(link?.mode)?link.mode:'still';
  return {index:i+1,subject,caption,props:[],visual:caption,frames:96,view:'wide',move:'hold',
   motion,pose:motion==='still'?'show':sfScreen.direction(caption)||'cycle',route};
 });
 for(const s of requests)if(sfCreative.representation('',s.caption))return true;
 if(!requests.some(s=>s.route||s.motion!=='still'))return false;
 const {goal,series}=task.plan;
 const dry=sfCastTimeline(inventory,requests,{goal,series,reconcile:true});
 return requests.some((s,i)=>{
  const a=dry[i];
  return s.route&&!a.assembly?.marker||s.motion!=='still'&&
   (a.gap||!a.actor||a.motion!==s.motion||!a.cast.some(v=>v.id===a.actor&&v.rig===s.motion));
 });
}
function sfDraftRisk(d){
 const p=d?.screen?.pending?.[0];
 if(p)return '第 '+p.line+' 段口播 · '+p.reason;
 return '';
}
function sfLegacyIssue(lines){
 const n=lines?.findIndex(s=>sfScreen.actor(s))??-1;
 if(n>=0)return '第 '+(n+1)+' 段口播 · '+sfScreen.actorMsg+' 已保留原稿，没有派发渲染。无需手动改镜头。';
 return '';
}

// Derive observable requirements before inspecting the director's output.
// A literal reference in the narration outranks a conflicting suggestion.
// Unnamed follow-up segments may inherit focus, never a fabricated action.
function sfAbsentFocus(task,stock,subjects){
 const goal=sfInFrame(task.plan.goal),codes=sfAssetCodes(goal);
 const known=stock.filter(r=>codes.includes(r.id)||goal.includes(sfNormalize(r.name)));
 const explicit=known.map(r=>r.name).concat(sfLocalNames(goal).map(r=>r.name));
 // An unambiguous named subject may not disappear from the entire piece.
 // A broad topic, multiple references or an implied user goal is not a SKU.
 if(!explicit.length||new Set(explicit).size!==1)return '';
 const [name]=explicit;
 const seen=subjects.some(t=>sfInFrame(t).includes(sfNormalize(name))||
  sfLocalNames(t).some(v=>v.name===name||v.base===name));
 return seen?'':'委托中点名的「'+name+'」没有出现在画面里。';
}
function sfFramePlan(task,fragments,made=[],designs=[]){
 const series=task.plan.series,goal=task.plan.goal;
 const rows=sfIndex([...SF_LIBRARY.rows,...made]);
 const stock=rows.filter(r=>!series||series==='auto'||r.series===series||r.series==='COMMON');
 const links=sfScreen.map(task.script,fragments,task.editorial.screen?.links);
 // An editorial sentence may be split across two cuts. Keep the demand
 // for a performance even if neither cut alone contains the whole phrase.
 const performances=sfScreen.map(task.script,fragments,task.script.lines.flatMap((line,i)=>
  sfScreen.actor(line)?[{line:i+1,anchor:line}]:[]));
 const variants=sfVariantSequence(task,fragments);
 const offered=[...new Set(designs.map(r=>r.name))];
 function match(value){
  const text=sfInFrame(value);
  const named=[...stock.filter(r=>text.includes(sfNormalize(r.name))||sfAssetCodes(value).includes(r.id)).map(r=>r.name),
   ...offered.filter(n=>text.includes(sfNormalize(n)))];
  const local=(!series||series==='auto')&&!sfFindFamily(value)&&!sfAssetCodes(value).length?sfLocalNames(value).map(r=>r.name):[];
  const names=[...new Set([...named,...local])].filter(n=>!named.some(other=>other!==n&&other.includes(n)));
  if(names.length)return {names,exact:true};
  const concepts=sfConcepts(value),picks=sfRank(stock,text,{series});
  if(picks.length&&concepts.length===1){
   const pick=picks[0].row;
   return {names:[pick.name],type:pick.type,exact:false};
  }
  return {names:[],exact:false};
 }
 const general=match(goal);
 const goals=fragments.map(({index,caption},i)=>{
  const hits=match(caption),parts=links[i],link=parts.find(v=>hits.names.includes(v.subject))||parts[0];
  const tagged=link?.subject;
  const row=stock.find(v=>v.name===tagged);
  const direct=hits.exact&&hits.names.length===1?hits.names[0]:'';
  const mode=link?.mode||'';
  const rig=sfFrameNeed(caption);
  const motion=rig!=='still'?rig:['doors','drawer','tray','chair'].includes(mode)?mode:'still';
  const direction=rig!=='still'&&rig!=='unsupported'?sfScreen.direction(caption):'';
  const agree=tagged&&(!hits.type||row?.type===hits.type||sfConcepts(tagged).some(t=>t.type===hits.type));
  const subject=direct||(agree?tagged:'')||variants[i]?.name||hits.names[0]||'';
  const required=[...new Set([...(hits.exact?hits.names:[]),...parts.map(v=>v.subject)
   .filter(n=>!direct||n===direct||caption.includes(n))])];
  const focus=[...new Set([subject,...required].filter(Boolean))];
  const feature=mode==='detail'||/局部|细节|特写|近看|看清/.test(caption);
  const route=mode==='route'||sfScreen.route(caption);
  return {index,caption,subject,required,focus,type:hits.type,motion,direction,route,feature,mode,
   kind:mode==='performance'||performances[i].length||sfScreen.actor(caption)?'performance':mode==='effect'?'effect':'',
   why:link?.anchor||caption};
 });
 const first=goals.find(g=>g.subject)?.subject;
 let previous='';
 for(const g of goals){
  g.subject||=previous||general.names[0]||first;
  previous=g.subject;
 }
 return {goals,stock,general};
}

function sfFrameFormat(s,goal){
 const bad=(v,max)=>typeof v!=='string'||!v.trim()||v.trim().length>max||sfBlocked.test(v)||/[<>{}\\\u0000-\u001f]/.test(v);
 if(!s)return '缺少本镜';
 if(bad(s.visual,220)||!/\p{Script=Han}/u.test(s.visual))return '画面说明无效';
 if(bad(s.subject,50))return '缺少有效主体';
 if(s.props!=null&&(!Array.isArray(s.props)||s.props.some(n=>bad(n,50))))return '同框清单无效';
 if(s.props?.length>2)return '同框配件超限';
 if(!['wide','medium','detail',undefined].includes(s.view)||!['push','hold','slide',undefined].includes(s.move))return '摄影参数无效';
 if(!['still','doors','chair','drawer','tray',undefined].includes(s.motion)||!['show','open','hold','close','cycle',undefined].includes(s.pose))return '动作参数无效';
 if(sfScreen.actor(s.visual))return '分镜额外要求人物表演';
 if(goal.required.length&&!goal.required.every(n=>[s.subject,...s.props||[]].includes(n)))return '画面缺少口播点名的物件';
 if(goal.required.includes(goal.subject)&&goal.subject!==s.subject&&['detail','compare'].includes(goal.mode))return '本镜应聚焦口播所说的主体';
 if(goal.type&&sfConcepts(s.subject).length&&!sfConcepts(s.subject).some(t=>t.type===goal.type)&&!goal.required.includes(s.subject))
  return '主体和口播不一致';
 if(goal.motion!=='still'&&goal.motion!==s.motion&&goal.motion!==sfFrameNeed(s.visual))return '缺少口播要求的动作';
 if(goal.direction&&s.pose&&s.pose!==goal.direction&&!(s.pose==='cycle'&&goal.direction==='open'))return '部件运动方向与口播不符';
 if(goal.mode==='detail'&&s.view!=='detail')return '缺少对应的局部画面';
 if(goal.mode==='compare'&&s.view!=='wide')return '缺少可比较的全貌';
 return '';
}
function sfProofProblem(task,plan,final=false,due=[]){
 const shots=task.board.shots,found=[];
 for(const [i,s] of shots.entries()){
  const g=plan.goals[i],actors=s.cast||[];
  let reason='';
  if(g.kind==='performance'||sfScreen.actor(s.visual))reason=sfScreen.actorMsg;
  else if(g.kind==='effect')reason='画面没有实现口播要求的特效。';
  else if(g.motion==='unsupported')reason='口播要求的动作尚无对应的可动部件。';
  else if(g.route&&!s.assembly?.marker)reason=sfScreen.routeMsg;
  else if(s.caption!==g.caption)reason='口播和画面时间段不对应。';
  else if(final||!s.gap&&!due.some(r=>r.shots.includes(s.index))){
   const cast=actors.map(a=>plan.stock.find(r=>r.id===a.id)).filter(Boolean);
   const missing=g.required.filter(n=>!cast.some(r=>r.name===n||r.made&&r.keywords.includes(sfNormalize(n))));
   const driver=actors.find(a=>a.id===s.actor);
   if(!actors.length||!s.camera||s.camera.span<=0||cast.length!==actors.length)reason='缺少可显示的主体或镜头。';
   else if(missing.length)reason='实际画面缺少「'+missing.join('、')+'」。';
   else if(g.required.includes(g.subject)&&['detail','compare'].includes(g.mode)&&cast[0]?.name!==g.subject&&!cast[0]?.keywords.includes(sfNormalize(g.subject)))reason='镜头没有对准口播指定的主体。';
   else if(g.type&&!cast.some(r=>r.type===g.type||sfConcepts(r.name).some(t=>t.type===g.type))&&!g.required.length)reason='实际选材与口播对象不一致。';
   else if(g.motion!=='still'&&(!driver||s.motion!==g.motion||driver.rig!==g.motion||
      (s.pose!=='cycle'&&driver.from===driver.to)))reason='当前部件没有完成口播要求的动作。';
   else if(g.direction&&s.pose!==g.direction&&!(s.pose==='cycle'&&g.direction==='open'))reason='部件运动方向与口播不符。';
   else if(g.mode==='compare'&&s.view!=='wide'||g.mode==='detail'&&s.view!=='detail')reason='构图没有展示口播要求的范围。';
  }
  if(reason)found.push({index:s.index,reason});
 }
 if(final&&task.editorial?.screen?.links?.length){
  const present=new Set(shots.flatMap(s=>(s.cast||[]).map(a=>a.id)));
  const missing=sfAbsentFocus(task,plan.stock,plan.stock.filter(r=>present.has(r.id)).map(r=>r.name));
  if(missing)found.push({index:1,reason:missing});
 }
 const pairs=plan.goals.filter(g=>g.mode==='compare'&&g.subject);
 if(final&&new Set(pairs.map(g=>g.subject)).size>=2&&new Set(pairs.map(g=>shots[g.index-1].cast?.[0]?.id)).size===1)
  found.push({index:pairs.at(-1).index,reason:'对照两边使用了同一件主体，没有显示出所说的差别。'});
 return found;
}

function sfLayoutFrame(g,s,stock,reason){
 if(!g.subject||g.kind||g.motion==='unsupported'||g.required.length>3)return null;
 const active=g.motion!=='still';
 const focus=g.subject;
 const own=stock.find(r=>r.name===focus);
 const keep=s?.subject===focus&&!/画面说明|人物|方向/.test(reason)&&typeof s.visual==='string'&&s.visual.includes(focus)&&
  !sfScreen.actor(s.visual)&&!sfCreative.representation('',s.visual)&&(!active||sfFrameNeed(s.visual)===g.motion);
 const props=g.required.filter(n=>n!==focus);
 const supported=s?.props&&Array.isArray(s.props)?s.props.filter(n=>typeof n==='string'&&n.length>=2&&n!==focus&&
  (g.caption.includes(n)||g.required.includes(n))):[];
 const needed=[...new Set([...props,...supported])];
 if(needed.length>2)return null;
 const detail=g.feature&&!active,compare=g.mode==='compare';
 const view=detail?'detail':compare||needed.length?'wide':active?'medium':'wide';
 const phase=active?sfRigNames[g.motion]:detail?'核对局部':compare?'对照外形':'看清主体';
 const visual=keep?s.visual:focus+'。'+(active?g.caption:detail?'靠近主体观察局部结构。':compare?'同侧展示完整轮廓，便于对照。':'展示主体全貌'+(needed.length?'，与'+needed.join('、')+'同框':'')+'。');
 return {subject:focus,index:g.index,props:needed,phase,visual,view,
  move:compare?'hold':detail?'push':active?'hold':'slide',motion:g.motion,pose:active?g.direction||'cycle':'show',
  ...(s?.missing?{missing:s.missing}:{}),...(own&&s?.seconds?{seconds:s.seconds}:{})};
}

// Compile in isolation. The search below never sends a request, creates an
// asset or updates a job. Only a chosen proposal gets the normal commit path.
function sfDirectSafely(task,raw,fragments,made,scope=null,legacy=false){
 const d=task.editorial,receipt=d.receipts.at(-1),approval=d.approval;
 const result=outcomeSupervisor.parse(raw)||{};
 const proposed=Array.isArray(result.shots)?result.shots.slice(0,12):[];
 const marked=proposed.some(s=>s?.index!=null);
 const rows=fragments.map(({index},i)=>{
  const matches=marked?proposed.filter(v=>Number(v?.index)===index):[proposed[i]];
  const v=matches.length===1&&matches[0];
  return v&&typeof v==='object'&&!Array.isArray(v)?v:null;
 });
 const designs=sfKeepDesigns(result.designs);
 const plan=sfFramePlan(task,fragments,made,designs);
 const approved=[task.plan.goal,task.script.title,task.script.idea,...task.script.lines,...d.rounds.map(v=>v.feedback)].join('，');
 const committed=p=>typeof p==='string'&&!!p&&sfInFrame(approved).includes(sfNormalize(p));
 const issues=new Map();
 const reject=(i,why)=>{if(!issues.has(i))issues.set(i,why)};
 const risk=sfLegacyIssue(task.script.lines)||sfDraftRisk(d)||sfScreen.actor(task.plan.goal)&&sfScreen.actorMsg;
 if(risk)sfDraftError(risk);
 function compile(proposal){
  const draft=structuredClone(task);
  try{
   const blueprints=sfFixedBoard(draft,{shots:proposal.shots,designs:result.designs},fragments);
   const due=sfAskShapes(draft,made,blueprints);
   const problems=sfProofProblem(draft,plan,false,due);
   for(const s of draft.board.shots){
    const g=plan.goals[s.index-1],raw=proposal.shots[s.index-1];
    if(!s.gap||raw?.missing||g.route||g.kind||g.motion!=='still'||!g.subject||!raw?.props?.length||
      raw.props.every(p=>committed(p)||g.required.includes(p))||due.some(shape=>shape.shots.includes(s.index)))continue;
    problems.push({index:s.index,reason:'额外配件与画面不匹配'});
   }
   for(const {index,reason} of problems)reject(index,reason);
   if(problems.length)return false;
   if(draft.board.shots.map(s=>s.caption).join('')!==sfCreative.voice(task.script))return false;
   Object.assign(proposal,{draft,blueprints});
   return true;
  }catch(e){
   if(e.code!=='SF_SHOTS')throw e;
   const n=/^第 ([1-6]) 镜/.exec(e.message);
   if(n)reject(Number(n[1]),'未通过分镜校验');
   return false;
  }
 }
 const approvalOK=approval?.hash&&approval.hash===d.hash&&approval.revision===d.revision&&approval.scope==='script';
 if(!approvalOK||receipt?.status!=='received'||receipt?.phase!=='direct_approved_script'||receipt.finish!=='stop'||
   !receipt.sha256||!legacy&&receipt.operation!==d.current||d.receipts.some(r=>r.status==='pending'))
  sfDraftError('原回执或定稿授权不完整，未继续分镜。');
 for(const [i,g] of plan.goals.entries()){
  if(scope&&scope!==g.index)continue;
  const reason=sfFrameFormat(rows[i],g);
  if(reason)reject(g.index,reason);
 }
 const original={shots:rows};
 if(!issues.size&&compile(original)){
  Object.assign(task,original.draft);
  return original.blueprints;
 }
 if(!issues.size)sfDraftError('分镜未能通过整稿核对，保留定稿，不会更改口播。');
 const patch=(clean=false)=>{
  const shots=rows.slice(),fixed=[];
  for(const [index,reason] of issues){
   if(scope&&scope!==index)return null;
   const g=plan.goals[index-1],s=rows[index-1];
   if(!g||g.kind||(!g.subject&&!s?.subject))return null;
   const carry=sfWords(s?.subject,50);
   const named=plan.stock.some(r=>r.name===carry)||sfLocalNames(carry).some(r=>r.name===carry)||designs.some(v=>v.name===carry);
   if(!clean&&s&&named&&['摄影参数无效','动作参数无效','同框配件超限','同框清单无效','缺少可比较的全貌','缺少对应的局部画面'].includes(reason)){
    const row={...s};
    if(reason==='同框配件超限'||reason==='同框清单无效'){
     // Extra set dressing may be left out, never a named requirement.
     const props=Array.isArray(s.props)?s.props:[];
     const needed=props.filter(p=>typeof p==='string'&&(g.required.includes(p)||committed(p)||s.visual.includes(p)));
     if(needed.length>2)return null;
     row.props=[...new Set(needed)];
    }
    if(reason==='摄影参数无效'||reason.includes('全貌')||reason.includes('局部')){
     row.view=g.feature?'detail':'wide';
     if(!['push','slide','hold'].includes(s.move))row.move='hold';
    }
    if(reason==='动作参数无效'){
     row.motion=g.motion;row.pose=g.motion==='still'?'show':g.direction||'cycle';
    }
    shots[index-1]=row;
   }else{
    if(s&&Array.isArray(s.props)&&s.props.filter(p=>typeof p==='string'&&(g.caption.includes(p)||task.plan.goal.includes(p)||typeof s.visual==='string'&&s.visual.includes(p))).length>2)return null;
    if(!g.subject||!g.focus.length&&g.subject!==plan.general.names[0]&&
     !plan.goals.some(v=>v.focus.includes(g.subject)))return null;
    const locked=Array.isArray(s?.props)?s.props.filter(committed):[];
    const required=[...new Set([...g.required,...locked])];
    const keepVisual=!clean&&reason!=='额外配件与画面不匹配'&&typeof s?.visual==='string';
    shots[index-1]=sfLayoutFrame({...g,required},keepVisual?s:null,plan.stock,reason);
    if(s?.missing&&shots[index-1])shots[index-1].missing=s.missing;
   }
   if(!shots[index-1]||sfFrameFormat(shots[index-1],g))return null;
   fixed.push({index,reason});
  }
  return {shots,fixed};
 };
 const adapter=(key,build)=>({key,build,local:true,cost:0,authorized:true,preserve:true,verified:true});
 const repaired=outcomeSupervisor.repair({
  receipt,version:d.hash,operation:legacy?receipt.operation:d.current,
  authorized:task.plan.automaticAssets===true,intact:approvalOK,limit:2
 },[adapter('repair_fields',()=>patch()),adapter('align_to_voice',()=>patch(true))],proposal=>({
  ok:compile(proposal),version:proposal.draft?.editorial.approval.hash
 }));
 if(!repaired.ok){
  const reasons=[...issues].map(([i,r])=>'第 '+i+' 镜 · '+r).join('。');
  sfDraftError(reasons+'。已核对定稿和可用能力，不能在保留原意的前提下自动修复。没有追加调用。');
 }
 const {draft,blueprints,fixed}=repaired.value;
 draft.editorial.repairs={route:repaired.decision.key,fixed,attempts:repaired.attempts,extraCalls:0};
 sfAudit(draft,'local','已按原稿在本地修复'+fixed.map(f=>'第 '+f.index+' 镜（'+f.reason+'）').join('、')+'。口播不变，没有额外调用。');
 Object.assign(task,draft);
 return blueprints;
}

function sfWitness(task){
 const shots=task.board.shots;
 const plan=sfFramePlan(task,shots,task.workshop?.rows||[]);
 const problems=sfProofProblem(task,plan,true);
 const observations=plan.goals.map((g,i)=>{
  const s=shots[i],ids=s.cast?.map(c=>c.id)||[];
  const names=ids.map(id=>plan.stock.find(r=>r.id===id)?.name).filter(Boolean);
  const why=problems.find(p=>p.index===s.index)?.reason||s.gap||'';
  const driver=s.cast?.find(a=>a.id===s.actor),pose=({open:'展开',close:'复位',cycle:'往返',hold:'保持'})[s.pose];
  const action=(sfRigNames[s.motion]||'待核对')+(driver&&pose?' · '+pose:'');
  return {index:s.index,anchor:g.why,names,action,
   framing:({wide:'全景',medium:'中景',detail:'特写'})[s.view],reason:why};
 });
 return {problems,observations};
}

function sfOldScreenGap(row,t){
 if(row.state!=='draft'||row.result||t.editorial?.phase!=='previs'||t.editorial.screen&&!t.editorial.reconstructed||
  t.pair||t.production||t.preview||t.acceptedAt)return '';
 return sfLegacyIssue(t.script?.lines);
}

// Apply to the camera marks shared by the preview and the renderer. Use the
// dimensions of the selected mesh. Model responses do not set coordinates.
function sfAimEvidence(task,board){
 const links=task.editorial?.screen?.links;
 if(!links?.length||!task.script?.lines)return;
 const index=sfIndex([...SF_LIBRARY.rows,...task.workshop?.rows||[]]);
 const anchors=sfScreen.map(task.script,board.shots,links),compare=[];
 for(const [i,s] of board.shots.entries()){
  if(s.gap||s.assembly||!s.cast?.length||!s.camera||s.camera.path||s.camera.end||task.overrides?.[s.index])continue;
  // Include both ends of the registered movement, plus the intervening
  // envelope. A static medium crop can cut the actor off as it approaches.
  if(s.motion!=='still'){
   const at=s.cast.findIndex(c=>c.id===s.actor);
   if(at>=0&&s.view==='medium'){
    const [x,y,z]=s.camera.look;
    const span=Math.ceil(sfWideSpan(s,[sfCastBounds(s,index)[at]],{...s.camera,x,y,z}));
    s.camera={...s.camera,span};
   }
   continue;
  }
  if(s.cast.length!==1)continue;
  const row=index.find(r=>r.id===s.cast[0].id);
  if(!row)continue;
  const hints=anchors[i].filter(v=>row.name===v.subject||row.made&&row.keywords.includes(sfNormalize(v.subject)));
  if(hints.length!==1)continue;
  const [{mode,zone}]=hints,[b]=sfCastBounds(s,index);
  if(mode==='compare'&&s.view==='wide')compare.push({s,b});
  if(mode!=='detail'||s.view!=='detail'||!zone)continue;
  const [x,y,z]=s.camera.look;
  const look=[zone==='left'?b.x-b.w*.26:zone==='right'?b.x+b.w*.26:x,y,
   zone==='top'?b.z+b.h*.8:zone==='base'?b.z+b.h*.2:zone==='center'?b.z+b.h*.5:z].map(Math.round);
  if(look.every(v=>Math.abs(v)<=12000))s.camera={...s.camera,look};
 }
 // A shared viewing angle and scale make a comparison meaningful. Never
 // shrink a very small subject for the sake of matching a much larger one.
 if(new Set(compare.map(v=>v.s.cast[0].id)).size<2)return;
 const sizes=compare.map(({s})=>s.camera.span);
 if(Math.max(...sizes)>Math.min(...sizes)*2.5)return;
 const {lens,pitch,azimuth}=compare[0].s.camera;
 const common={lens,pitch,azimuth,span:Math.max(...sizes)};
 for(const {s,b} of compare){
  const [x,y,z]=s.camera.look;
  common.span=Math.ceil(sfWideSpan(s,[b],{...common,x,y,z}));
 }
 if(common.span<=38000)for(const {s} of compare)s.camera={...s.camera,...common};
}
