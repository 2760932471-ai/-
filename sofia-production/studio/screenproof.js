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
   /(?:说|问|喊|回了句|回答|低声|小声|对话|笑着|说道|开口)(?:了|道|了一句|一声)?[：:]?\s*[‘“「『"']|(?:他|她|孩子|小孩|大人|老人|家人|顾客|客人|妈妈|爸爸|男生|女生|男孩|女孩|对方)(?:正|在|一起|突然|已经|一边|慢慢|转身|弯腰|边){0,3}(?:蹲|玩耍|哭|拥抱|走了过来|拉(?:住|他|她)|摔|滑落|跌倒|伸手(?:拉|拿|去|进))|(?:身体|身子|双脚|双腿)(?:会|总|慢慢|一直)?(?:往下|向前|向后|突然)(?:滑|靠|仰|弯|倾)/u.test(s)||
   /(?:真人|演员|模特|人物|角色)(?:入镜|出镜|演示|演绎|动作|走|说|对话|互动|坐|表演)|(?:眼神|目光)(?:交流|相对|交汇|对上)|(?:面部|脸部)(?:特写|表情)|(?:侧|转|扭|仰|抬|低)(?:过|一下|着|起|下)?(?:脸|头|身子)(?:来|去|听|看向|问|说|笑|对|望|向)|(?:忍着|忍不住|憋着|相视|对视|抿嘴|会心一|互相一|冲.{1,5})笑|(?:附耳|耳语|交头接耳|窃窃私语|说悄悄话|拥抱|对视|握手|击掌|亲吻|拥吻|嘴型|口型同步)|(?:俩人|两人|二人|两个人|彼此|对方|他俩|她俩|夫妻|情侣).{0,8}(?:相拥|依偎|并肩坐|挨着坐|相视|交谈|低声说|聊起|一人一边|互看|表情|笑脸)|(?:伸手|双手|手部特写|手指).{0,5}(?:推开|取出|敲|碰|拉|拧|指向|按下|拿起|抚摸|捏住)/u.test(s)));
 }
 function route(value){
  return /(?:挡住|堵住|截断|堵死|占了|占住|让出|卡住|腾出).{0,4}(?:通道|过道|去路|走道|走廊|通路|路口)|(?:路|通道|过道|走道).{0,4}(?:堵了|被挡|被堵|走不通|被截)|(?:路线|动线|路径).{0,5}(?:标出|标记|穿过|绕过|被挡)|(?:画出|标出|显示|对照|演示|展示).{0,6}(?:动线|路线|路径|绕行)|(?:不得不|需要|必须|只能|得)绕(?:路|过去|开|一圈)/u.test(String(value||''));
 }
 function direction(caption){
  const sides=sfOrderedActs(caption);
  return sides.length>1?'cycle':sides[0]===1?'open':sides[0]===0?'close':'';
 }
 function story(script,goal,logic){
  const original=script.lines||[],lines=original.map(sfSpokenContent);
  const first=lines[0]||'',last=lines.at(-1)||'',middle=lines.slice(1,-1).join('。');
  const body=lines.join('。'),opening=text(logic?.opening),proof=text(logic?.proof),answer=text(logic?.answer);
  // Quoted text is still literal. Only use the substance of a quote to
  // decide if two parts of the story actually have anything in common.
  const traced=original.length>0&&[opening,proof,answer].every(t=>t.length>=2&&t.length<=32)&&
   original[0]?.includes(opening)&&(original.length>2?original.slice(1,-1):original).some(v=>v.includes(proof))&&
   original.at(-1).includes(answer);
  const leads=related(first,middle||last)||related(first,script.title);
  const closes=related(last,middle||first)||related(first,last)||related(last,script.title);
  const topical=related(goal,body)||related(goal,script.title);
  const chain=traced&&first.includes(opening)&&(middle||body).includes(proof)&&last.includes(answer)&&
   related(opening,proof+'。'+answer)&&related(answer,proof+'。'+opening)&&related(proof,opening+'。'+answer);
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
   return at<0?[]:[{...link,start:start+at,end:link.lineSpan?offset:start+at+link.anchor.length}];
  });
  offset=0;
  return fragments.map(f=>{
   const start=offset;offset+=f.caption.length;
   return anchors.filter(p=>p.start<offset&&p.end>start);
  });
 }
 return {story,map,actor,actorMsg,related,route,routeMsg,direction};
})();

// Let the writer inspect what a model actually shows. These hints come from
// nominal geometry, not promised sizes, features, comfort or sales copy.
function sfOutlineHint(name){
 const model=sfBuiltLayout(name);
 if(!model?.parts?.length)return [];
 const boxes=model.parts.filter(([kind])=>kind!=='bar').map(([,x,y,z,w,h,d])=>[x-w/2,x+w/2,z-d/2,z+d/2,y-h/2,y+h/2]);
 if(!boxes.length)return [];
 const low=i=>Math.min(...boxes.map(b=>b[i])),high=i=>Math.max(...boxes.map(b=>b[i]));
 const x=low(0),width=high(1)-x,z=low(2),depth=high(3)-z;
 if(!(depth>0&&width>0))return [];
 const outline=[];
 if(model.mount==='wall')outline.push('墙上固定');
 else if(model.mount==='counter')outline.push('底部落在台面');
 // Sample the footprint, not the material description or a color name.
 const ends=[.15,.5,.85].map(r=>Math.max(...boxes.filter(b=>b[0]<=x+r*width&&b[1]>=x+r*width).map(b=>b[3])));
 if(ends.every(Number.isFinite)){
  const near=ends.map(v=>(v-z)/depth);
  if(Math.max(...near)-Math.min(...near)<.09&&width>depth*1.65)outline.push('横向延伸，从上方看前沿近似齐平');
  else if(near[0]-Math.max(near[1],near[2])>.29||near[2]-Math.max(near[0],near[1])>.29)outline.push('从上方看一端向前伸出，另一端较浅');
 }
 const floor=low(4),total=high(5)-floor;
 const feet=boxes.filter(b=>b[4]<floor+.02*total&&b[1]-b[0]<width*.13);
 // Parts buried under a deep overhang are not reliable evidence in a
 // portrait shot. Only advertise supports with a clear sightline.
 if(feet.length>=3&&feet.every(b=>b[5]-floor>total*.18)&&
    feet.filter(b=>b[3]>=z+depth*.91).length>=2)outline.push('底部可见分开的支脚');
 return outline;
}
// Only offer a movement after the current index can actually stage this
// subject. Some attachments have a joint the base model does not possess.
function sfAvailableMotion(row,inventory,plan){
 const mode=row.fit?sfKitRoles[row.id]:row.rig;
 if(!mode||mode==='still'||!sfRigNames[mode])return null;
 const shot={index:1,subject:row.name,caption:row.name,visual:row.name,props:[],frames:96,
  view:'wide',move:'hold',motion:mode,pose:'cycle'};
 const [test]=sfCastTimeline(inventory,[shot],{goal:plan.goal,series:plan.series,reconcile:true});
 if(!test||test.gap||test.actor!==row.id||test.motion!==mode||
    !test.cast?.some(c=>c.id===row.id&&c.rig===mode))return null;
 return {mode,description:sfRigNames[mode]};
}
function sfVisibleResources(task,stock,brief){
 const subject=sfNormalize(task.plan.goal);
 const ranked=sfRank(stock,subject,{series:task.plan.series});
 const scoped=task.plan.selection;
 const hits=scoped?sfCommissionRows(stock,scoped,subject).slice(0,12):ranked.slice(0,10).map(v=>v.row);
 if(!scoped&&!hits.length&&task.plan.guidance?.preferred==='remodel'&&!sfConcepts(subject).length)
  hits.push(...stock.filter(r=>sfAvailableMotion(r,stock,task.plan)).slice(0,10));
 const types=new Set(ranked.map(r=>r.row.type));
 const relevant=sfCraftTypes.filter(([name,rx,family])=>family&&types.has(family)||rx.test(brief)||sfScreen.related(subject,name));
 const focus=hits.map(r=>{
  // Key observations by the actual geometry. Old bundles, replaced
  // assemblies, and personal models cannot inherit a name-only match.
  const traits=r.made?sfObjectTraits(r.name,[r]):typeof SF_VERIFIED_OUTLINES==='undefined'||r.fit?[]:SF_VERIFIED_OUTLINES[r.sha];
  const action=sfAvailableMotion(r,stock,task.plan);
  return {name:r.name,source:r.made?'我的模型':'库内',...(scoped?{series:r.series}:{}),...(action?{action}:{}),visible:[r.fit?.label,action&&action.description,
    ...Array.isArray(traits)?traits:[]].filter(Boolean)};
 });
 if(!scoped)for(const [name] of relevant)focus.push({name,source:'可当场装配的示意件',visible:sfOutlineHint(name)});
 return focus;
}
// Use only positive geometry witnesses. A name, product category or
// absence of a measurement never substantiates a shape. Limit to a single
// subject: differently shaped objects may intentionally share a sentence.
function sfObjectTraits(name,stock){
 const r=stock.find(r=>r.name===name);
 if(r?.made)return typeof SF_VERIFIED_LAYOUTS!=='undefined'&&SF_VERIFIED_LAYOUTS[name]===r.sha?sfOutlineHint(name):[];
 if(r)return typeof SF_VERIFIED_OUTLINES==='undefined'||r.fit?[]:SF_VERIFIED_OUTLINES[r.sha]||[];
 return sfOutlineHint(name);
}
// The sign of a horizontal projection gives no evidence of a vertical
// difference. A question about viewpoint is not a claimed measurement.
export function sfSourcePhrase(value,traits){
 // Bind to the measured sentence, never store free-form model descriptions
 // in the evidence slot. Allow harmless differences in spaces/punctuation.
 if(typeof value!=='string'||value.length>120||!Array.isArray(traits))return '';
 const canonical=s=>s.normalize('NFKC').replace(/[\p{Z}\p{P}\s]/gu,'');
 const key=canonical(value);
 if(!key)return '';
 const exact=traits.filter(s=>canonical(s)===key);
 if(exact.length===1)return exact[0];
 const matching=traits.filter(s=>key.length>=6&&canonical(s).includes(key));
 return matching.length===1?matching[0]:'';
}
// The writer may cite a true measurement of the right item while
// discussing a different feature. Prefer the one matching observation
// only if the model's original source was valid and the subject is fixed.
// Never manufacture an observation from the narration.
export function sfMatchingObservation(caption,value,traits){
 const original=sfSourcePhrase(value,traits);
 if(!original||traits.length<2)return original;
 const features=[
  /(?:弧形|弧度|弧线|曲面|曲线|弯曲)/u,
  /(?:前沿|边缘|边线|齐平|对齐|平齐|平直|直线)/u,
  /(?:两端|两头|一头|一端|两侧)/u,
  /(?:朝前|向前|靠前|前伸|伸出|前后|深浅|较浅)/u,
  /(?:宽度|横向展开|横向延伸|比.{1,3}宽|宽大于|宽于)/u,
  /(?:高度|高于|比.{1,3}高|高大于|竖向延伸)/u,
  /(?:支脚|底脚|底座|支腿|底部)/u,
  /(?:固定|安装|挂在|放在|落在|安装位置)/u,
 ];
 const active=features.filter(re=>re.test(caption));
 if(!active.length)return original;
 const exact=traits.filter(s=>active.every(re=>re.test(s)));
 return exact.length===1?exact[0]:original;
}
export function sfUnsupportedAxis(text,traits){
 const known=Array.isArray(traits)?traits.join('，'):'';
 if(!/(?:从上方|从上面|俯视|前沿|进深|前伸|靠前)/u.test(known)||/(?:上下|高低差|不一样高|两端.{0,6}高度)/u.test(known))return false;
 // Equality is a measurement too. A horizontal projection cannot
 // establish even a zero vertical difference between two endpoints.
 if(String(text||'').split(/[，,。！；;!\n]/).some(c=>
  !/(?:未必|可能|看不出|难以|无法|不确定|没法|不代表|并非|不能|没有证据|是否|是不是|有没有|[？?])/u.test(c)&&
  /(?:两端|一端|两头|两侧|两边|中间|边缘|前沿|前端).{0,8}(?:(?:没有|毫无|不存在)(?:任何|一点)?(?:高低差|高度差|落差)|(?:翘|抬|垫|抬起)(?:得|的|起来)?(?:最|偏|太|更)?高|(?:完全|一样|一般|都是|等|同样)高(?!度)|高度(?:相同|一致|一样|齐平))/.test(c)))return true;
 return String(text||'').split(/[，,。！；;!\n]/).some(clause=>
  !/(?:没有|无明显|看不出|不能|是否|还需|是不是|分不清|不一定|不代表|不要|并非|不是|未必|不能确定|[？?])/u.test(clause)&&
  /(?:(?:一端|两端|一头|两头|两边|一边|一侧|中间|前端)(?:明显|略微|会|比(?:中间|两头|另一端|两侧))?(?:很|更|最|略|偏)?(?:低|高|矮)(?!度)|高低(?:起伏|差|位置|错落|不同|不一|明显|变化|落差|先后|不齐)|(?:一端|两端|端部|一边|一侧|两头|前沿|前端).{0,6}(?:高低|更高|更矮|更低|一样高|不等高|一高一低|高度差))/u.test(clause));
}
export function sfContraryShape(text,traits){
 if(!Array.isArray(traits)||!traits.length)return false;
 const known=traits.join('，');
 const curve=/两端比中间更靠前/.test(known),flat=/前沿近似齐平/.test(known),offset=/一端向前伸出，另一端较浅/.test(known);
 if(Number(curve)+Number(flat)+Number(offset)!==1)return false;
 return String(text||'').split(/[。！；;!\n]/).some(clause=>{
  if(/[?？]|是否|有没有|不一定|未必|如果|假如|相比|对比|并非|并不|不是|不像|不要|不能|看不出|高低|高度/.test(clause))return false;
  const straight=/(?:前沿|前缘|前边缘|前端|最前面|前边线).{0,7}(?:笔直|一条直线|齐平|在同一条线上)/.test(clause);
  const step=/(?:一端|一侧|一头|一边).{0,9}(?:前伸|伸出|靠前|更深|长出).{0,8}另(?:一端|一侧|一头|一边).{0,6}(?:浅|短|后|不伸|平齐)/.test(clause);
  const bow=/(?:两端|两头|两侧).{0,8}(?:向前伸|向前弯|比中间.{0,3}(?:靠前|更深|突出))|(?:前沿|前缘|前边缘).{0,5}(?:弧线|弯曲|弧形)/.test(clause);
  const inward=/(?:两端|两边|两头|两侧).{0,5}(?:更靠后|往后|内收|向内凹|向后缩|向后收)|(?<!比)中间(?:部分)?(?:明显|更|比两端更)?(?:靠前|向前凸|最突出)/u.test(clause);
  return curve&&(inward||straight||step)||flat&&(step||bow)||offset&&(bow||straight);
 });
}
// An assertion about height needs a vertical witness. An outline measured
// in plan is no such witness. Use the generated mesh recipe, never its name.
function sfGeometryIssue(line,subject){
 const parts=sfBuiltLayout(subject||'')?.parts;
 if(!parts?.length)return '';
 const boxes=parts.filter(p=>p[0]!=='bar');
 if(!boxes.length)return '';
 const bottom=Math.min(...boxes.map(p=>p[2]-p[5]/2));
 const top=Math.max(...boxes.map(p=>p[2]+p[5]/2));
 const l=Math.min(...boxes.map(p=>p[1]-p[4]/2)),r=Math.max(...boxes.map(p=>p[1]+p[4]/2));
 const side=[l+(r-l)*.15,r-(r-l)*.15].map(x=>boxes.filter(p=>Math.abs(p[1]-x)<=p[4]/2));
 if(!side.every(a=>a.length))return '';
 const span=(axis,i)=>Math.max(...side[i].map(p=>p[axis]+p[axis+3]/2));
 const height=Math.abs(span(2,0)-span(2,1))/(top-bottom);
 const depth=Math.abs(span(3,0)-span(3,1))/(Math.max(...boxes.map(p=>p[3]+p[6]/2))-Math.min(...boxes.map(p=>p[3]-p[6]/2)));
 for(const clause of String(line||'').split(/[，。；！,;!]/)){
  if(/没有|无明显|看不出|是否|吗|[?？]|未必|无法|不一定|不代表/.test(clause))continue;
  if(height<.05&&/(?:两端|两边|左右|一头|一侧|一端|一边|两侧).{0,9}(?:(?:高度|高低)(?:有|不|差)|(?:更|较|偏)[高矮低]|高.{0,5}[矮低]|[矮低].{0,5}高)|明显(?:的)?高低差/.test(clause))
   return '模型两端没有口播所说的明显高度差。请区分前后深度与上下高度。';
  if(depth<.06&&/(?:一头|一侧|一端|一边).{0,6}(?:靠前|前伸|向前延伸|向前伸|更深|更浅|凸出|突出)/.test(clause)||
     depth>.3&&/(?:前沿|前缘|前边|两端).{0,6}(?:平直|齐平|一条直线|一样深)/.test(clause))
   return '口播的前后关系与模型俯视轮廓不符。';
 }
 return '';
}
// A model may return a single nested list or two aligned lists. Missing
// camera suggestions are recoverable only when their indices are known.
// Keep all words from one source. Never guess an ambiguous pairing.
// An atomic beat links the spoken words to their requested evidence.
// A response with two conflicting sources of narration is inadmissible.
export function sfBeatDraft(entry,textOnly=false){
 if(entry?.beats==null)return entry;
 const rows=entry.beats;
 if(textOnly||['lines','voice','narration','show','shots'].some(k=>entry[k]!=null)||
    !Array.isArray(rows)||rows.length<2||rows.length>16||
    rows.some(r=>typeof r?.caption!=='string'||!r.caption.trim()||typeof r?.subject!=='string'||!r.subject.trim()))return null;
 return {...entry,lines:rows.map(r=>r.caption),show:rows.map((r,i)=>({
  line:i+1,anchor:r.caption.trim().slice(0,32),subject:r.subject,mode:r.mode||'shape',zone:r.zone,...(['appearance','check','process','result'].includes(r.witness)?{witness:r.witness}:{})
 }))};
}
export function sfCorrectedDraft(prior,screen,revised){
 const words=t=>String(t||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
 const lines=revised.script.lines,body=words(lines.join(''));
 return screen?.pending?.length>0&&revised.readiness===3&&revised.screen.pending.length===0&&
  revised.screen.links.length===lines.length&&screen.pending.every(({line})=>{
   const bad=words(prior.lines[line-1]);
   return !!bad&&!body.includes(bad);
  });
}
// A set of complete alternative directions must never become a bag of
// interchangeable lines. Retain original positions when rejecting a take.
// Split only inside a linked utterance. A long caption can use more
// than one wire slot, but a neighbouring shot must never inherit its words.
export function sfUtteranceCuts(lines,segment){
 if(!Array.isArray(lines)||lines.length<2||lines.length>16)return null;
 const pieces=[];
 for(const [i,line] of lines.entries()){
  if(typeof line!=='string'||!line||line.length>512)return null;
  const n=Math.ceil(line.length/32);
  if(pieces.length+n>16)return null;
  const parts=n===1?[line]:segment({lines:[line]},n);
  if(!parts||parts.join('')!==line||parts.some(t=>!t||t.length>32||!/[\p{Script=Han}]/u.test(t)))return null;
  for(const caption of parts)pieces.push({sourceLine:i+1,caption});
 }
 return pieces;
}
export function sfWholeSentence(line){
 if(typeof line!=='string')return false;
 const end=line.trim();
 if(!end||/[，,、：:；;…]$/u.test(end))return false;
 if(/[。！？!?][”’」』"']?$/.test(end))return !/(?:是不是比|比中间更|所以才|因为它|还是要|这就|如果是)[。！？!?][”’」』"']?$/u.test(end);
 return !/(?:是不是比|比中间更|所以才|因为它|还是要|这就|如果是|的|和|比|还要|跟|而且|所以|因为|从|先看这|没有|但是|然后|以及|比前后|前后)$/u.test(end)&&end.length<26;
}
export function sfTakeOptions(doc){
 if(!doc||Object.keys(doc).length!==1||!Array.isArray(doc.takes)||doc.takes.length<1||doc.takes.length>2)return [];
 return doc.takes.flatMap((item,i)=>{
  if(!item||Object.keys(item).some(k=>!['title','idea','shots','angleId','storyId','direction'].includes(k))||
     [item.storyId,item.angleId].some(id=>id!=null&&(typeof id!=='string'||id.length>48)))return [];
  const draft=sfLinkedDraft(item);
  if(!draft||!item.shots.every(s=>typeof s?.visual==='string'&&s.visual.trim()&&
    sfWholeSentence(s.caption)&&s.caption.trim().length<=180&&typeof s.subject==='string'&&s.subject.trim()))return [];
  return [{position:i+1,draft}];
 });
}
export function sfVisibleCount(value){
 // Use only explicit simultaneous comparisons; "three things to check"
 // is a list, not an instruction to place three models in the scene.
 const v=String(value||'');
 const n=/(?:这|把|将|用|拍|展示|对比|看)?([两二三四五六2-6])(?:款|件|台|组|把|种)(?!事|方法|办法|选择|问题|看法|情况|重点|地方|角度|细节)/u.exec(v);
 if(!n||!/(?:同框|同时|一起|并排|左右对照|同屏|俯拍[二两三四五六2-6]款)/u.test(v))return 1;
 return ({两:2,二:2,三:3,四:4,五:5,六:6})[n[1]]||Number(n[1]);
}
export function sfLinkedDraft(doc){
 if(!doc||doc.candidates!=null||!Array.isArray(doc.shots))return null;
 const rows=doc.shots;
 const lines=doc.lines??rows.map(s=>s?.caption);
 if(!Array.isArray(lines)||lines.length<2||lines.length>16||!rows.length||rows.length>lines.length||
   lines.some(t=>typeof t!=='string'||!t.trim()))return null;
 const marked=rows.some(s=>s?.index!=null);
 if(!marked&&rows.length!==lines.length)return null;
 const show=[];
 for(const [i,row] of rows.entries()){
  const n=marked?row?.index:i+1;
  if(!Number.isInteger(n)||n<1||n>lines.length||show.some(v=>v.line===n)||
    typeof row?.subject!=='string'||(row.caption!=null&&row.caption!==lines[n-1]))return null;
  const mode=['doors','chair','tray','drawer'].includes(row.motion)?row.motion:
   row.view==='detail'?'detail':row.mode==='compare'?'compare':'shape';
  show.push({line:n,anchor:lines[n-1].slice(0,32),subject:row.subject,mode});
 }
 return {...doc,lines,show};
}

// Do not convert a plan view to a conclusion about the viewer's house.
// A prompt to check clearance is different from asserting that it fits.
export function sfClearanceClaim(text){
 // Separate questions, reservations and instructions to measure from
 // assertions about the result. Check each clause independently.
 const open=/(?:[？?]|是否|能否|会不会|有没有|放不放得下|能不能|吗[呢呀]?$|看看|检查|确认|核对|试试|未必|不一定|不能判断|不能保证|不代表|无法判断|可能|也许|要实测|说不准|担心|不确定|无法确定|不保证)/u;
 const advice=/(?:还要|需要|最好|记得|务必|应该|请|要给|要在|要为|要先|要留出|别忘|预先|提前|量一量|试着|要不要|要看|如何|怎么|看下|^留出|^腾出|^预留|^要摆|^若|^如果|^假如|^当|^万一|^一旦|^怕|(?:的?时候|时|的话)[呀呢啊]?[”’」』"']?\s*$)/u;
 const result=/(?:刚好|正好|恰好|足够|刚巧|轻松|足以|完美|不再|能|可以|就|还|刚)(?:能|可|可以|再|还|多){0,2}(?:(?:摆|放|塞|容|装)(?:进|下|得下|得进)|留出|空出)|挡路|碍事|堵路|占地方|不占地|不占空间|节省空间|腾出空间|摆不下|放不下|放得下|摆得下|容得下/u;
 const cleared=/(?:留出|腾出|让出|空出|省下|省出).{0,8}(?:走道|过道|通道|通路|走廊|动线|空间|位置|地方)/u;
 const change=/(?:挤占|侵占|堵死|挤压|压缩|拓宽|挤窄|挡住|占满|堵住|留出更多|省出更多).{0,5}(?:走道|过道|通道|通路|门口|入口|出入口|走廊|活动空间)|(?:过道|通道|走道|走廊|进门|出入|门口|入口|活动空间|房间|客厅).{0,7}(?:更窄|变窄|宽敞了|更宽敞|变宽|过不去|挤不下|走不了|堵住了)/u;
 // Shape measurements do not establish passage through an actual room or extra storage capacity.
 const access=/(?:肯定|一定|必然|就能|保证|绝对|比.{1,10}(?:更|还|好)|明显更).{0,15}(?:好转身|转身|通行(?!证)|走动|出入|进出|侧过身|侧着身|侧身|让路|绕行|绕路|错身|够走|容得下|摆得下)|(?:转身|出入|经过|通行|进出|过人|走动).{0,5}(?:(?:必[须需]|[都就还]得|[不无][必需用]).{0,4}(?:侧|绕|挪|转|让|躲|走|过|身)|更(?:容易|方便|轻松|顺畅|困难))|(?:可以|还能|就能|足以|能|可)(?:再|额外)?多(?:摆|放|收纳|塞|装)(?!少|得下吗)/u;
 const guaranteed=/(?:肯定|一定|绝对|保证|就能|才会|再也不|完全不会).{0,4}(?:放得下|放得进|摆得下|装得下|挤占|挡路|堵路)/u;
 // A conditional request to repeat a check does not promise its
 // outcome. Always evaluate the following clause on its own.
 return String(text||'').split(/[，,。；;！!\n]/).some((v,i,parts)=>{
  if(/^\s*(?:要是|如果|若|假如|一旦|万一)/u.test(v)&&
     !/一定|保证|必然|绝对|肯定|就能|才会|再也不|完全不会/u.test(v)&&
     /(?:试|量|测|对照|确认|检查|核对|重来|走一遍)/u.test(parts[i+1]||''))return false;
  return !open.test(v)&&
  (guaranteed.test(v)||access.test(v)||!advice.test(v)&&(change.test(v)||result.test(v)||cleared.test(v)));
 });
}

// The director proposes a duration. In an untimed commission allow
// audible speech and pauses, even if all proposed cuts were two seconds.
// An explicit total and the fixed durations of revisions remain binding.
export function sfSpokenSeconds(caption,suggested,flexible){
 const text=String(caption||''),base=Number(suggested)||text.length/4.5;
 const count=(text.match(/[\p{L}\p{N}]/gu)||[]).length;
 const pauses=(text.match(/[，、,；。？！?!](?=.+)/gu)||[]).length;
 const speech=flexible&&count?count/4.65+Math.min(.54,pauses*.14)+.39:0;
 return Math.max(2,Math.min(6,Math.max(base,speech)));
}
function sfWholeShape(value){
 return /前沿|前缘|前边缘|两端|两头|一端|一头|轮廓|横向延伸|沿一条|前伸|向前伸|伸出去|弧线|弧度|排成|全貌|整体外形|占地|占位|进深|深浅|一字排开|连成一条|从上往下看|从上方看|俯身看|俯瞰|俯看|俯视图|前后对齐|整体形状|两边都|伸出来的部分/.test(value);
}
// A rhetorical question followed by a product suggestion can imply
// efficacy just as strongly as a literal promise. Read the adjacent
// sentences together. A warning to verify an unproven claim is different.
function sfImpliedOutcome(lines,cited=[]){
 const exempt=new Set(cited.map(c=>c.line));
 const symptom=/腰酸|腰疼|腰痛|脊椎|颈椎|腿麻|背痛|肩酸|腰背|头痛|关节痛|失眠|不舒服|不舒适|伤腰|过敏|疼痛|坐垮|塌陷|压垮|一坐就塌|会变形|会断裂|会打滑|会摔倒|会倾倒|易翻倒|不结实/;
 const relief=/试试|换(?:成|个|一|种)|[优首挑选]选|就选|可以选|建议选|不妨选|你选|选它|试一试|挑这|买这|带回家|用这|推荐|解决|改善|减轻|不压|支撑|防止|缓解|有效|靠它|用它/;
 const boundary=/不代表|不意味|不等于|别只看|没法判断|不能判断|判断不了|不能靠|看不出|无法|需要.{0,8}(?:验证|试|测)|亲自.{0,6}试|请.{0,3}(?:核实|咨询)|不保证|未必|不能保证|不能证明/;
 for(const [i,line] of lines.entries()){
  if(!symptom.test(line)||exempt.has(i+1))continue;
  const window=line+(lines[i+1]||'');
  if(!boundary.test(window)&&relief.test(window))return i+1;
 }
 return 0;
}
// A model can disclose a visible feature. It cannot diagnose why a
// failure occurred, or prove that a different size fixes it. Check the
// asserted relationship, not just the nouns mentioned in the two halves.
export function sfUnsupportedInference(line,quote=''){
 const compact=s=>String(s||'').normalize('NFKC').replace(/[^\p{L}\p{N}]/gu,'');
 const source=compact(quote);
 return String(line||'').split(/[。！？；!?\n]/u).some(sentence=>{
  if(!sentence||source&&source.includes(compact(sentence)))return false;
  // Keep checks, preferences and explicit limits intact. A qualifying
  // disclaimer in another sentence must not mask a later assertion.
  const denial=/(?:不能|不可|不足以|无法|未必|难以|看不出|判断不了).{0,8}(?:判断|证明|推断|说明|断定|认定|原因|意味着|能否|效果)|(?:不代表|不意味着|不等于|不一定|不说明|并非因为|未必是因为)/u;
  const assertion=sentence.split(/[，,]/u).filter(t=>!denial.test(t)).join('，');
  const result=/(?:卡(?:住|顿|死|涩)|失灵|故障|损坏|坏掉|磨损|漏水|打滑|变形|受阻|松动|失效|断裂|错位|不拥挤|没留余地|挤不下|摆不下|装不下|不够放|放不下|容不下|放得下|装得下|更顺手|更省力|更从容|更耐用|更费劲|手感|容积|容量|效率|寿命|承重|性能|稳定性|噪声|噪音|故障率|能耗)/u;
  const bridge=/(?:造成|导致|引起|源自|源于|根源|归根结底|原因(?:是|在)|就是因为|是因为|这说明|意味着|决定了|所以|就会|就能|才不会|才不|就不会|说明|带来|换成|换个|换上|减少|降低|提高|提升|改善|解决|可能|只要)/u;
  if(!bridge.test(assertion))return false;
  if(/(?:能否|能不能|会不会|是否|有没有|是不是|未必|并非|取决于实际|需要实测)/u.test(assertion)&&
    !/(?:就能|就会|就不会|一定|肯定|必然|说明|导致|造成|引起|意味着)/u.test(assertion))return false;
  // "Not aligned" is an observable condition. "It failed because it
  // was not aligned" is a new claim requiring a verified source.
  return result.test(assertion)||/(?:其实|根本|总是|之所以|真正|根本原因).{0,16}(?:是因为|原因是|原因在)/u.test(assertion);
 });
}
export function sfUnprovenEffect(line){
 // A visible change of viewpoint does not substantiate a promised result.
 // Reject unsubstantiated performance or health claims even if the
 // response calls its own evidence a simple static close-up.
 const assertions=String(line||'').split(/[，。；！？,;!?\n]/).filter(v=>v&&
  !/(?:吗|么|能不能|是不是|稳不稳|好不好|可以吗)[呀呢啊]?[”’」』"']?\s*$/u.test(v)&&
  !/(?:不能|不代表|不意味|不证明|并不|不等于|无法|未必|能否|能不能|是否|可能|请先|不要|别看|别只看|试试|有待|要实测)/u.test(v));
 // A measurable feature does not establish the viewer's reach or
 // everyone’s taste. Preserve personal preferences and invitations to try.
 const personal=/(?:我(?:个人)?(?:喜欢|觉得|更爱|偏爱|偏好)|对我来说|因人而异|各有喜好|如果|假如|假设|万一|你更喜欢|偏爱|按自己的|亲自试|试试看|核对|量一量)/u;
 const reach=/(?:够不着|够不到|伸不到|伸不进去|手伸不进|手够不进|摸不到|(?:肯定|就能|保证|一定|都能|轻松|毫不费力).{0,6}(?:伸手够|够到|够得着|拿到最|摸到最))/u;
 const taste=/(?:真正|公认|唯一|标准|最完美)(?:的)?(?:好看|美观|漂亮|高级感|美感|美学|审美|美的标准).{0,7}(?:是|得|靠|要|必须)|(?:必须|只有|就得|才会|才算|才是|绝对|一定|保证).{0,8}(?:好看|美观|漂亮|有美感|显高级|更高级|上档次)/u;
 if(assertions.some(v=>!personal.test(v)&&(reach.test(v)||taste.test(v))))return true;
 // A preference can inform a choice, not guarantee a purchase.
 if(assertions.some(v=>/(?:挑|选|买|入手|下单).{0,10}(?:准|保证|肯定|一定|绝对|包你)(?:没错|不会错|没问题|不会后悔|不会踩雷|不后悔|不会失望)/u.test(v)))return true;
 // An item's shape cannot establish the intended buyer or how the
 // person's body will feel in contact with it. Leave neutral choices
 // and invitations to check the fit in person alone.
 if(assertions.some(v=>
  !/(?:试过|试了才|亲自试|试一试|感受一下|自己试|会不会|什么感觉|舒不舒服|适不适合|得先试)/u.test(v)&&
  (/(?:特意|专门|量身|专属)(?:为|给|替).{1,14}(?:准备|设计|打造|研发|定制)|专为.{1,12}(?:人|家庭|用户|孩子|长辈|你|我|朋友|群体|顾客)(?:而|所)?(?:准备|设计|打造|研发|定制)/u.test(v)||
   /(?:坐|躺|靠|穿|握|摸|拿|背|踩|戴|睡|用|闻|吃|喝)(?:进去|下来|下去|上去|起来|在上面|在里面|到手|在手里|在身上|上|着|下).{0,14}(?:包裹|拥抱|环抱|包围|环绕|贴身|放松|贴合|自在|舒服|舒适|轻盈|暖和|清凉|舒展|透气|省力|减压|轻松|柔软|不累)/u.test(v))))return true;
 // Geometry does not prove a sensory experience, or guarantee the
 // viewer will reach a purchase decision in a particular time.
 if(assertions.some(v=>!/(?:什么感觉|感觉如何|感受如何|感觉怎样|会不会)/u.test(v)&&/(?:坐|躺|靠|穿|握|摸|拿|背|踩|戴|睡|用|闻|吃|喝)(?:上去|下去|起来|上后|上以后).{0,7}(?:像|仿佛|好比|犹如|好似|感觉|感到|觉得|如同|让人)|(?:就能|保证|一定|肯定|绝对|轻松|让你).{0,10}(?:秒选|秒懂|一下就挑|一眼选中|一秒选|立即选对|马上选对|选得最准)/u.test(v)))return true;
 if(assertions.some(v=>/(?:防|防止|免|避免|不怕|不易|减少|消除|杜绝|远离|不再|无须担心|解决).{0,7}(?:磕|碰|撞|隐患|风险|摔|伤|夹手|烫|过敏|发霉)|(?:好|方便|容易|易于|轻松)(?:清洁|打理|清理|维护)|(?:不用|不必|无需|没必要).{0,4}(?:侧身|绕路|弯腰|踮脚|避让)|(?:节省|省|不占用|不占|腾出|不浪费)(?:地方|空间|过道|走道|通道|缝隙|面积)|(?:进出|走动|经过|通行).{0,4}(?:自如|方便|宽敞|顺畅|轻松)/u.test(v)))return true;
 if(assertions.some(v=>/(?:最|更|超级|特别|非常|很|足够|都能)(?:节省|省|不占|省下|省出)(?:地方|空间|过道|走道|通道|面积)/.test(v)))return true;
 if(assertions.some(v=>/(?:适合|适用|适配|专为|很搭|尤其适合).{0,7}(?:户型|公寓|小空间|大空间|狭窄|宽敞|所有人|所有家庭|任何家庭)|(?:让|显得|变得|看起来|看上去|视觉上|使).{0,8}(?:更宽敞|更显大|显得大|显大一圈|更通透|宽了不少)|(?:拉伸|扩展|扩大|增加|放大|延伸|拓宽|提升).{0,4}视觉(?:上|的|空间|宽度|纵深|高度|面积)|视觉(?:上|空间)?.{0,6}(?:拉伸|增大|放大|扩展|显大|显宽)/u.test(v)))return true;
 if(assertions.some(v=>/(?:符合|贴合|保护|支撑|矫正|改善|呵护|减轻|缓解|稳住).{0,6}(?:身姿|身形|身体|脊背|脊柱|颈椎|腰椎|骨骼|压力|疼痛|疲劳)|(?:不滑不晃|不摇不晃|久坐不累|不会(?:滑落|侧翻|倾倒|绊倒|摔倒)|不怕(?:绊倒|滑倒|磕碰)|(?:坐|站|躺|睡|用|玩)(?:得|着)(?:更|很|特别)?(?:稳|舒服|舒适|安心|踏实|放心|安全)|(?:孩子|家人|大人|小孩|老人|使用|活动|走动).{0,7}(?:很安全|更安全|安全无忧|玩得安全|也省心)|(?:保证|保障|确保|绝对).{0,7}(?:安全|省力|效果|舒适))/u.test(v)))return true;
 return assertions.some(v=>/(?:选对|用上|买回|摆上|装上|换上|拥有|只要|就能|立刻|瞬间|马上|从此|一定|保证|直接).{0,12}(?:更舒服|变舒服|更舒适|更高级|更省力|更安全|更高效|更省钱|变得整洁|焕然一新|告别烦恼|一劳永逸|再也不用|翻倍|事半功倍)/u.test(v))||/(?:选对|用上|买回|摆上|装上|换上|拥有|只要).{0,8}[，,](?:就|马上|立刻|一定).{0,6}(?:更安全|更舒服|更省力|变得整洁|翻倍)/u.test(line);
}

function sfStoryResources(task,made){
 const brief=sfNormalize([task.plan.goal,task.source.title,task.source.excerpt,task.script?.idea].join(' '));
 const scope=task.plan.selection;
 const personal=made.filter(r=>scope?scope.products.some(p=>p.id===r.id):brief.includes(sfNormalize(r.name))).slice(0,12);
 const stock=sfIndex([...SF_LIBRARY.rows,...scope?personal:[]]).filter(r=>scope?sfStockInRange(r,scope):!task.plan.series||task.plan.series==='auto'||r.series===task.plan.series||r.series==='COMMON');
 return {focus:sfVisibleResources(task,stock,brief),stock:stock.map(r=>[r.name,r.rig,...(r.fit?[r.fit.label]:[])]),shapes:scope?[]:sfCraftTypes.map(r=>r[0]),
  personal:personal.map(r=>r.name),
  available:['静态外观、轮廓、整体与局部','已登记的部件运动','同一角度对照可见差异','可设计普通新静物',...(task.editorial?.directionPolicy===1?['单件落地模型可选现场试走示意，只提示如何检查，不证明通行效果']:[])],
  unavailable:['真人、表情、交互表演、台词对口型','特效、实测、任意可动零件','未经装配验证的环境关系或路线']};
}
function sfFrameNeed(caption){
 const {explicit}=sfMotionIntent({visual:caption});
 return explicit||'still';
}
// A verb can describe a required transition, its visible endpoint, or a
// check for the viewer. Infer constraints from the approved words. A model
// suggestion alone never establishes a capability or waives an action.
const sfPartActs={
 doors:['打开柜门','合上柜门','柜门'],drawer:['拉出抽屉','推回抽屉','抽屉'],
 chair:['拉出餐椅','推回餐椅','餐椅'],tray:['提起托盘','放回托盘','托盘']
};
function sfActionGoal(task,caption,mode,subject,stock,link){
 const intent=sfMotionIntent({visual:caption}),literal=intent.explicit||'still';
 const positions=[...new Set([...intent.open,...intent.closed])];
 const single=positions.length===1?positions[0]:'';
 const rig=literal!=='still'?literal:single||(Object.hasOwn(sfPartActs,mode)?mode:'still');
 if(!Object.hasOwn(sfPartActs,rig))return {motion:rig,direction:''};
 const requested=[task.plan.goal,...(task.editorial?.rounds||[]).filter(r=>!r.automatic).map(r=>r.feedback)].join('。');
 const forbidden=/全程|始终|不许|不得|不要|禁止|只许|只拍|只能|不能(?:再|先)?(?:打开|拉|关|收|提)|不准/;
 const blocked=forbidden.test(requested+'。'+caption);
 const strict=blocked||/过程|现场演示|动作演示|动态|特效|动效|动画展示|慢动作|实拍|真人|特写演示|必须拍|完整演示|连续展示|从.{0,6}(?:打开|闭合|拉开).{0,6}到|一步步|逐步|缓慢|慢慢|看我|看它怎么|同步|接着|然后/u.test(requested+'。'+caption)||
  sfFrameNeed(requested)!=='still'||task.plan.research?.need?.hard||
  task.plan.research?.restricted||link?.witness==='process';
 // A description of the starting position is not a preceding movement.
 // A real two-way instruction ("first close, then open") stays ordered.
 const described=strict?caption:caption.replace(/(?:关上|合上|关闭|推回|收回|放回|拉出|打开|展开)(?=时|着看|看起来|看着|的状态|的样子)/gu,'');
 const order=sfOrderedActs(described).join('');
 const direction=literal==='still'?'':sfScreen.direction(described);
 const poseOnly=literal==='still'&&single&&intent.closed.has(rig)!==intent.open.has(rig);
 const end=poseOnly?Number(intent.open.has(rig)):direction==='open'?1:direction==='close'?0:null;
 const row=stock.find(r=>r.name===subject);
 const resting=typeof SF_INSPECTION_ANCHORS==='undefined'||!row||row.fit||row.made?null:SF_INSPECTION_ANCHORS[row.sha]?.rest?.[rig];
 const contact=/(?:亲自|自己去|到店|去店|来店|门店|挑样|看样|现场|试一试|不妨|挑选时|选购时|挑的时候|可以去|买之前|你可以|建议你|你去)/u.test(caption);
 const result=/(?:[以后之]后|之后|以后|[开上拢回放好门屉柜盘椅]后|状态|已经|保持|处于|仍然|依然|还能|还会|关了|也能|就能|就会|就看|就不|才知道|看得见|看不见|留意|注意看|再看|看看|再观察|再检查|再确认|能不能|能否|是不是|了吗[？?])/u.test(caption);
 const asks=contact&&/(?:看|试|检查|留意|观察|确认|对照|感受|量)/u.test(caption);
 const needsMotion=/(?:动作|速度|顺滑|阻尼|轨迹|运动|滑动|撞|卡住|旋转|联动|碰到|回弹|响声|无声|静音|角度变化|会不会碰|开合时|过程中|的时候|演示|用力)/u.test(caption);
 const known=!!row&&!!(row.rig===rig||row.fit&&sfKitRoles[row.id]===rig);
 const grounded=known||end===0&&resting?.closed===true;
 // The director can suggest an interaction for a passive line. Where the
 // actual model can only be observed, prefer that view to inventing motion.
 if(literal==='still'&&!single&&!strict&&!needsMotion&&!known&&resting?.closed&&order===''&&
    (result||asks||link?.witness==='appearance'||/(?:外观|轮廓|形状|材质|颜色|表面|看见|看清|看出)/u.test(caption)))
  return {motion:'still',direction:''};
 if((poseOnly||!strict)&&!needsMotion&&grounded&&end!==null&&(poseOnly||result||asks)&&
    (!/透过|透光|玻璃|看得见里面/.test(caption)||resting?.transparent===true)){
  const witness={rig,end,id:row.id,sha:row.sha,by:known?'rig':'mesh',purpose:asks?'check':'result',locked:!!(poseOnly&&blocked)};
  return {motion:'still',direction:'',witness};
 }
 return {motion:rig,direction,ordered:order,restricted:blocked||strict||/(?:只(?:许|能|准|要|拍|可|展示|看|允许)|保持|一直|始终|停在|别再|先别|不能|静止)/.test(caption)};
}
// Event order is retained. A forward-and-back clip cannot depict the
// opposite order. Repeated references to the same position are one goal.
function sfOrderedActs(text){
 return sfActPath(text);
}
function sfAcceptPose(g,pose){
 if(!g.direction)return true;
 if(g.ordered?.startsWith('01')||g.ordered?.length>2)return false;
 if(g.direction===pose)return true;
 return pose==='cycle'&&!g.restricted&&(g.direction==='open'||g.direction==='close');
}
function sfEndpoint(g,s,cast){
 const w=g.witness;
 if(!w)return '';
 const primary=cast[0],actor=s.cast?.find(v=>v.id===w.id);
 if(primary?.id!==w.id||primary.sha!==w.sha||!actor||actor.sha!==w.sha)
  return '未能从指定物件核实目标位置。';
 if(w.locked&&actor.from!==w.end)return '要求全程保持同一位置，不能加入动作。';
 if(w.by==='mesh'){
  const anchor=typeof SF_INSPECTION_ANCHORS==='undefined'?null:SF_INSPECTION_ANCHORS[primary.sha];
  if(!anchor?.rest?.[w.rig]?.closed||w.end!==0||s.motion!=='still'||actor.from||actor.to)return '缺少可验证的静态位置。';
 }else if(actor.rig!==w.rig||actor.to!==w.end||s.actor&&s.actor!==actor.id)
  return '部件没有停在口播需要检查的位置。';
 return '';
}
function sfObservationText(g){
 const w=g.witness;
 const noun=sfPartActs[w.rig][2],where=w.end?'展开位置':'原位';
 const see=w.by==='mesh'&&w.rig==='doors'?'从正面观察闭合的门板、边框与后方层板的相对位置。':
  '从正面观察'+noun+'在'+where+'时的外观和相邻结构。';
 return g.subject+'。'+see+
  (g.counterpart?'与'+g.counterpart+'同框对照，展示两边轮廓。实际尺寸另行核对。':
   w.purpose==='check'?'此处指示现场检查的位置，实际表现请到店确认。':'留出时间观察这一状态。');
}
function sfStageVariant(g,base,pose,prior){
 const w=g.witness,rig=w?.rig||g.motion;
 const [open,close]=sfPartActs[rig];
 const active=!['show','hold'].includes(pose),held=pose==='hold';
 const movement=pose==='cycle'?open+'，稍停后'+close:pose==='open'?open:pose==='close'?close:'';
 const visual=active?g.subject+'。'+movement+'。'+(w?sfObservationText(g):'让主体和部件全程入画。'):
  sfObservationText(g);
 return {...base,subject:g.subject,visual,motion:active||held?rig:'still',pose:active||held?pose:'show',
  phase:w?(w.purpose==='check'?'现场检查位置':'观察目标状态'):sfRigNames[rig],
  ...(prior?.move&&['push','hold','slide'].includes(prior.move)?{move:prior.move}:{})};
}

// Use actual state transitions for the entire sequence, including valid
// adjacent shots. Only a genuine conflict can displace a valid choice.
function sfActionRoutes(task,plan,rows,issues,scope,rebuild=false){
 const shots=plan.goals;
 if(!rebuild&&!shots.some(g=>g.witness||Object.hasOwn(sfPartActs,g.motion)))return [];
 const paths=outcomeSupervisor.sequences(shots,(g,state,i)=>{
  const raw=rows[i],row=plan.stock.find(r=>r.name===g.subject);
  const role=g.witness?.rig||g.motion;
  const key=row?.id;
  const before=key?state.get(key):undefined;
  const options=[];
  const frozen=scope&&scope!==g.index||task.overrides?.[g.index]||raw?.lockAction;
  const add=(s,cost,reason)=>{
   if(!s||sfFrameFormat(s,g)||s!==raw&&(frozen||raw?.missing||g.route||g.kind))return;
   const effects=[];
   if(key){
    const driven=s.motion!=='still'&&s.motion!==undefined;
    const edge=!driven?null:({open:[0,1],close:[1,0],cycle:[0,0],hold:[1,1]})[s.pose];
    if(driven&&!edge)return;
    const end=edge?edge[1]:before??0;
    if(g.witness&&g.witness.end!==end)return;
    if(g.witness?.fromIndex&&(before!==end||edge&&edge[0]!==edge[1]))return;
    effects.push({key,...(edge?{from:edge[0]}:{}),to:end});
   }
   options.push({choice:{s,reason,index:g.index},effects,allowed:true,local:true,cost});
  };
  if(!rebuild||frozen||!issues.has(g.index))add(raw,0,'');
  if(frozen||!row||raw?.missing||g.kind||g.route||
     !g.focus.length&&!shots.some(t=>t.focus.includes(g.subject))&&g.subject!==plan.general.names[0])return options;
  // A name elsewhere in the story is not an obligation to put that prop
  // in every shot. Only a local reference or explicit co-presence is binding.
  const confirmed=rebuild?g.caption+'。'+(sfTogether(task)?task.plan.goal:''):[task.plan.goal,task.script.idea,...task.script.lines].join('。');
  const exact=(Array.isArray(raw?.props)?raw.props:[]).filter(n=>typeof n==='string'&&n&&confirmed.includes(n));
  const required=[...new Set([...g.required,...exact])];
  const base=sfLayoutFrame({...g,required},null,plan.stock,'重新核对');
  if(!base)return options;
  if(Object.hasOwn(sfPartActs,role)){
   const actual=row.fit?sfKitRoles[row.id]:row.rig;
   const witness=g.witness;
   const states=witness?.fromIndex?(witness.end===1?['hold','show']:['show']):witness?(witness.end===1?
     (rebuild&&before===undefined?['hold','open']:['show','open']):['show','close']):
    g.direction?[g.direction,...(g.direction!=='cycle'&&!g.restricted?['cycle']:[])]:['cycle','open','close'];
   for(const pose of states){
    if(witness?.locked&&before!==undefined&&before!==witness.end)continue;
    if(pose!=='show'&&actual!==role)continue;
    if(pose==='show'&&!witness)continue;
    const s=sfStageVariant(g,base,pose,raw);
    const why=witness?(witness.purpose==='check'?'给出现场检查位置':'按原稿展示部件位置'):
     pose==='cycle'?'补齐动作的起始条件':'按前镜位置衔接部件';
    add(s,(issues.has(g.index)?1:6)+(pose==='cycle'?2:pose==='open'&&witness&&before===undefined&&rebuild?1:0),why);
   }
  }else if(issues.has(g.index)||rebuild&&(!raw||sfFrameFormat(raw,g)))add(base,1,issues.get(g.index)||'按本镜需要重新构图');
  return options;
 });
 const seen=new Set(),outputs=[];
 for(const path of paths){
  const fixed=path.filter(v=>v.reason).map(({index,reason})=>({index,reason}));
  const id=JSON.stringify(path.map(v=>[v.s.motion,v.s.pose,v.reason]));
  if(!fixed.length||seen.has(id))continue;
  seen.add(id);outputs.push({fixed,shots:path.map(v=>v.s)});
 }
 return outputs;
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
  const {anchor,mode,zone}=item;
  const entities=keep&&Array.isArray(item.entities)?item.entities:sfViewParts(item.subject);
  const subject=entities?.[0]||item.subject;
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
  const purpose=['process','result','check','appearance'].includes(item.witness)?{witness:item.witness}:{};
  links.push({line:i+1,anchor,subject,mode,...(entities?{entities}:{}),...region,...purpose,...(candidate.shots?.[i]?.caption===line&&line.length>32?{lineSpan:true}:{})});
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
 const requests=script.lines.map((caption,i)=>{
  const link=screen.links.find(r=>r.line===i+1);
  const subject=link?.subject||caption;
  const route=link?.mode==='route'||sfScreen.route(caption);
  const g=sfActionGoal(task,caption,link?.mode,subject,inventory,link);
  return {index:i+1,subject,caption,props:[],visual:g.witness?sfObservationText({...g,subject}):caption,frames:96,view:'wide',move:'hold',
   motion:g.motion,pose:g.motion==='still'?'show':g.direction||'cycle',route};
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
function sfUserConstraints(task){
 return [task.plan.goal,...(task.editorial?.rounds||[]).filter(r=>!r.automatic).map(r=>r.feedback)].join('。');
}
function sfTogether(task){
 return /同框|放在一起|同时展示|并排|一个画面|不能拆|同一镜|同屏/.test(sfUserConstraints(task));
}
// A visual reference is part of the signed script. Keep it intact. A
// different demonstrator is admissible only for an unnamed category when
// a specific missing capability is proved and a compatible rig is known.
// Recompute this mapping both when building and when validating a take.
function sfDemonstrators(task,goals,stock){
 const d=task.editorial,change=new Map();
 if(!d?.recast||d.recast!==d.hash||!task.plan.automaticAssets||task.plan.manual||
    d.citations?.length||task.plan.research?.restricted||task.plan.research?.need?.hard||
    Object.keys(task.overrides||{}).length)return change;
 const intent=sfUserConstraints(task),spoken=[intent,task.script.title,...task.script.lines].join('。');
 if(sfAssetCodes(spoken).length||sfFindFamily(spoken)||/原件|指定|同款|同一件|同一款|这个型号|本款|这款|原款|实测|实物|原厂|不能换|只能用|必须用|不能替换|禁止替换|固定型号/.test(spoken))return change;
 for(const g of goals){
  const {subject,motion}=g,src=stock.find(r=>r.name===subject);
  if(!src||src.made||src.fit||g.witness||g.kind||g.route||g.restricted||
    !Object.hasOwn(sfPartActs,motion)||src.rig===motion||!g.required.includes(subject)||
    sfNormalize(spoken).includes(sfNormalize(subject)))continue;
  const related=goals.filter(v=>v.required.includes(subject)||v.subject===subject);
  if(related.some(v=>v.observed||v.kind||v.route||v.witness||v.required.some(n=>n!==subject&&stock.find(r=>r.name===n)?.type===src.type)||
      v.motion!=='still'&&v.motion!==motion))continue;
  // Do not transfer directions tied to a named finish, a count or a
  // distinguishing feature of either exemplar. Require a unique match.
  const pool=stock.filter(x=>x.type===src.type&&x.rig===motion&&!x.fit&&!x.made&&x.id!==src.id&&
   !goals.some(v=>v.subject===x.name||v.required.includes(x.name)));
  if(pool.length!==1)continue;
  const dst=pool[0];
  const words=related.map(v=>v.caption).join('。')+'。'+intent;
  if(/(?:[一二两三四五六七八九十双单\d]+(?:扇|层|格|组|门板|根|列|把手)|玻璃|透明|不透|透光|木纹|金属|皮质|颜色|推拉|折叠|侧开|对开|平开|上翻|下翻)/u.test(words))continue;
  const own=sfNormalize(src.name);
  if([...own].slice(1).some((_,i)=>{const pair=own.slice(i,i+2);return !dst.name.includes(pair)&&words.includes(pair)}))continue;
  change.set(subject,dst.name);
 }
 return change;
}
// Resolve a comparison such as “compare the first item's edge to the
// opening” from already linked shots. Do not infer scale or invent a fit.
// When a pronoun could refer to several products, leave it unresolved.
function sfComparisonTarget(task,g,prior,stock){
 if(g.kind||g.route||g.observed||g.mode==='detail'||!g.subject||g.required.length>1||
    !task.plan.automaticAssets||task.plan.manual||task.overrides?.[g.index]||
    /分开拍|不(?:要|能|许)?同框|分别(?:展示|看|拍)|单独(?:展示|看|拍)/u.test(sfUserConstraints(task)+g.caption))return;
 const cmp=g.caption.match(/(.{2,40})(?:跟|和|与|对着|对照)(.{2,40})(?:比一比|比较|一比|对照|对比|核对|比比|比一下)/u);
 if(!cmp)return;
 const group=new Map();
 for(const v of prior){
  if(!v.subject||!v.required.includes(v.subject)||v.kind||v.route)continue;
  if(!group.has(v.subject))group.set(v.subject,[]);
  group.get(v.subject).push(v);
 }
 const lhs=cmp[1].replace(/(?:距离|宽度|长度|高度|尺寸|最外面|最外端|两边|两侧|中间|这个|那个|两个)/gu,'');
 const peers=[...group].filter(([name,seen])=>name!==g.subject&&(
  sfScreen.related(lhs,name)||seen.filter(x=>sfScreen.related(x.caption,lhs)).length>=2));
 if(peers.length!==1)return;
 const other=stock.find(r=>r.name===peers[0][0]),self=stock.find(r=>r.name===g.subject);
 if(!self||!other||other.type===self.type||other.made||other.fit||self.fit||self.made||
    !(g.witness||g.motion!=='still'||sfScreen.related(cmp[2],self.name)||
     group.get(g.subject)?.some(v=>sfScreen.related(v.caption,cmp[2]))))return;
 return other.name;
}
// A result shot immediately after a demonstrated movement may ask to
// inspect the endpoint. A suggested rig is not an instruction to move it
// back. Bind to the previous physical actor, not an interchangeable part.
function sfCarryEndpoint(goals,stock,task){
 if(!task.editorial?.motionPolicy)return;
 const goal=[task.plan.goal,...(task.editorial.rounds||[]).filter(r=>!r.automatic).map(r=>r.feedback)].join('。');
 if(/必须演示|全程|始终|每.{0,3}镜.{0,6}(?:都|运动)|实拍|同步|现场演示/u.test(goal))return;
 for(let i=1;i<goals.length;i++){
  const g=goals[i],last=goals[i-1],row=stock.find(r=>r.name===g.subject);
  if(!row||row.made||!row.sha||!g.subject||g.subject!==last.subject||g.witness||g.kind||g.route||
    g.direction||g.ordered||sfOrderedActs(g.caption).length||sfFrameNeed(g.caption)!=='still'||
    /过程|同时|动作|慢慢|接着|又一次|重新|退回|收起|移动|演示|联动|换成|换一/u.test(g.caption)||
    !/(?:看看|留意|核对|注意|对照|看清|检查|有没有|是否|还剩|能不能|够不够|还会|这时|此时|刚才|上一镜|保持)/u.test(g.caption))continue;
  const r=last.witness?.rig||last.motion;
  if(!Object.hasOwn(sfPartActs,r)||row.rig!==r&&(!row.fit||sfKitRoles[row.id]!==r)||
     g.motion!=='still'&&g.motion!==r)continue;
  const end=last.witness?.end??(last.direction==='open'?1:last.direction==='close'?0:null);
  if(end===null)continue;
  // A round trip ends at rest. Preserve any explicit single-direction
  // constraint, but only add one if the next cut needs the open endpoint.
  if(!last.witness&&end===1)last.restricted=true;
  g.motion='still';g.direction='';
  g.witness={id:row.id,sha:row.sha,rig:r,by:'rig',end,locked:true,fromIndex:last.index,purpose:'result'};
 }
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
  const rig=sfFrameNeed(caption);
  // A generated block may use a broad noun in the caption and a
  // precise, verified visible feature as the witness for its camera.
  const observed=task.editorial?.framing===3&&tagged&&(!direct||direct===tagged)&&rig==='still'&&
   parts.length===1&&link?.observed?sfSourcePhrase(link.observed,sfObjectTraits(tagged,stock)):'';
  const whole=task.editorial?.framing===3&&rig==='still'&&(sfWholeShape(caption)||observed&&sfWholeShape(observed))&&
   (!link||['shape','detail','compare'].includes(link.mode));
  const mode=whole&&link?.mode==='detail'?'shape':link?.mode||'';
  // Mentions of a part can match a catalogue category accidentally.
  // Before changing subjects, check whether the script's linked object
  // already has the part. An explicit model or product still wins.
  const component=Object.hasOwn(sfPartActs,rig)&&!hits.exact&&row&&
   (row.rig===rig||row.fit&&sfKitRoles[row.id]===rig||
    stock.some(x=>!x.made&&x.type===row.type&&x.rig===rig)||
    typeof SF_INSPECTION_ANCHORS!=='undefined'&&SF_INSPECTION_ANCHORS[row.sha]?.rest?.[rig])&&
   !sfConcepts(caption.replace(/(?:柜门|门板|抽屉|滑轨|托盘|首饰盘|餐椅|椅子)/gu,'')).length;
  const agree=tagged&&(component||!hits.type||row?.type===hits.type||sfConcepts(tagged).some(t=>t.type===hits.type));
  // A fully named reference in a second clause is still required, but it
  // cannot perform the first clause's verb. Keep the named model in frame
  // alongside the linked, verified actor. Never swap two plausible actors.
  const reference=direct&&direct!==tagged&&stock.find(v=>v.name===direct);
  const separate=direct&&direct!==tagged&&row&&parts.length===1&&mode===rig&&
   Object.hasOwn(sfPartActs,rig)&&(row.rig===rig||row.fit&&sfKitRoles[row.id]===rig)&&
   (reference?reference.rig==='still'&&!reference.fit&&reference.type!==row.type:offered.includes(direct))&&
   !sfAssetCodes(caption).length&&caption.includes(direct)&&
   caption.split(/[，,。！？!?；;\n]/u).some(clause=>!clause.includes(direct)&&sfFrameNeed(clause)===rig)&&
   !sfConcepts(direct).some(x=>x.type===row.type);
  const subject=separate?tagged:direct||(agree?tagged:'')||variants[i]?.name||hits.names[0]||'';
  const required=[...new Set([...(hits.exact?hits.names:[]),...parts.map(v=>v.subject)
   .filter(n=>separate||!direct||n===direct||caption.includes(n))])];
  const focus=[...new Set([subject,...required].filter(Boolean))];
  const feature=!whole&&(mode==='detail'||/局部|细节|特写|近看|看清/.test(caption));
  const route=mode==='route'||sfScreen.route(caption);
  return {index,caption,subject,required,focus,type:component?row.type:hits.type,route,feature,whole:!!whole,mode,observed,
   traits:task.editorial?.framing===3&&subject&&required.length<=1?sfObjectTraits(subject,stock):[],
   kind:mode==='performance'||performances[i].length||sfScreen.actor(caption)?'performance':mode==='effect'?'effect':'',
   why:link?.anchor||caption};
 });
 const first=goals.find(g=>g.subject)?.subject;
 let previous='';
 for(const g of goals){
  g.subject||=previous||general.names[0]||first;
  previous=g.subject;
  Object.assign(g,sfActionGoal(task,g.caption,g.mode,g.subject,stock,links[g.index-1]?.find(x=>x.subject===g.subject)));
  const other=sfComparisonTarget(task,g,goals.slice(0,g.index-1),stock);
  if(other){
   g.counterpart=other;
   g.required=[...new Set([g.subject,other])];
   g.focus=[...g.required];g.mode='compare';g.whole=true;
  }
 }
 const changes=sfDemonstrators(task,goals,stock);
 if(changes.size)for(const g of goals){
  const old=g.subject;
  if(changes.has(old)){
   g.subject=changes.get(old);g.example=old;
   const link=links[g.index-1]?.find(x=>x.subject===old);
   for(const key of ['witness','ordered','restricted'])delete g[key];
   Object.assign(g,sfActionGoal(task,g.caption,g.mode,g.subject,stock,link));
  }
  if(g.counterpart&&changes.has(g.counterpart))g.counterpart=changes.get(g.counterpart);
  for(const key of ['required','focus'])g[key]=g[key].map(n=>changes.get(n)||n);
 }
 sfCarryEndpoint(goals,stock,task);
 return {goals,stock,general,changes};
}

// Pictorial instructions are suggestions, never additional evidence.
// A top view cannot establish height, dimensional precision or the
// coincidence of two unrelated parts. Repair just the direction.
export function sfProjectionOverreach(visual,traits){
 if(!Array.isArray(traits)||!traits.length)return false;
 if(sfUnsupportedAxis(visual,traits))return true;
 const exact=/(?:完全|精确|严格|绝对|分毫不差|百分之百)(?:地)?(?:重合|一致|平行|垂直|相等|等宽|等长|相同|齐平|对齐|对称)/;
 return !traits.some(v=>exact.test(v))&&String(visual||'').split(/[，。；,;!！]/).some(v=>
  !/[?？]|是否|不能|没有|不代表|不要|无法|不一定|未必|并不|看不出|不完全|不严格|并非/.test(v)&&exact.test(v));
}
// Tie-break comparable, filmable model drafts only. A recurring subject
// can carry a new observation. A second paraphrase of the same point in
// the body is weaker than an actual progression. Keep the opener and
// the final callback distinct from the body.
export function sfEvidenceProgress(lines,links,purpose='open'){
 if(!Array.isArray(lines)||!Array.isArray(links)||lines.length<2||!links.some(l=>l.observed))return 0;
 const seen=new Set();
 let score=0;
 const sequence=lines.map((_,i)=>{
  const row=links.find(l=>l.line===i+1&&l.observed);
  return row&&row.subject+'\n'+row.observed;
 });
 // A full second pass over the same witnesses is only a tie-break.
 // Differences in evidence, even on the same subject, are not repeats.
 const half=sequence.length/2;
 if(Number.isInteger(half)&&half>=2&&sequence.slice(0,half).every((key,i)=>key&&key===sequence[i+half]))
  score-=2;
 for(const [index,raw] of lines.entries()){
  const v=sfSpokenContent(raw);
  if(/^(?:[一二三四五六七八九十\d]+[、.]|(?:旁白|画外音|选购核对|总结|镜头\s*\d+|结论|第一步|第二步|第三步)[：:])/u.test(v))score-=3;
  if(/(?:一定|肯定|绝对|唯一|标准款|标准的|标准矩形|百分之百)/u.test(v)&&!/(?:不一定|不肯定|未必|不是|并非|无法)/u.test(v))score-=2;
  // One observed example cannot establish a universal classification.
  // Do not penalize a question, a negative or a claim confined to the examples.
  if(/(?:只要|凡是|凡有|一律|但凡)[^。！？?!]{1,28}(?:就(?:都)?是|都(?:属于|是)|便是|一定(?:能|会)|必然)/u.test(v)&&
     !/[?？]|并非|不是|不一定|未必|不代表|别以为|不能说|(?:图中|本片|示例|这几|这两|这三|本次对照)/u.test(v))
   score-=3;
  if(index===0){
   if(/[？?]|总以为|分不清|看不出|怎么辨|容易看错/u.test(v))score+=2;
   continue;
  }
  if(index===lines.length-1){
   if(/(?:拍|问|比|对照|试|带|翻|打开|站|看|量|检查|核对)/u.test(v))score++;
   const method=/(?:对照|核对|比一比|比较|再看|下次|挑之前|选之前|拿出|找找|去店|到店|门店|现场|拍[个张下])/u.test(v);
   if(method)score++;
   // A short, complete tip can beat a longer list. Repeating a single
   // feature and ending on an empty observation is less informative.
   const variety=new Set(links.filter(l=>l.observed).map(l=>l.subject+'\n'+l.observed));
   if(!method&&variety.size===1&&/(?:能|就|一眼|很容易).{0,6}(?:看出|认出|发现|分辨|辨认|明白)/u.test(v))score-=3;
   if(!['appeal','learn'].includes(purpose)&&method&&/(?:带|拿|找|选|看|拍|核对|比较|对照|试|留意|记住|问)/u.test(v)&&
       !/(?:替你|才适合|准没错|一定对|随便挑)/u.test(v))score++;
   if(/(?:才适合你|才是对的|才是最佳|闭眼买|直接下单|无脑选|听我的)/u.test(v))score-=3;
   continue;
  }
  const item=links.find(l=>l.line===index+1&&l.observed);
  if(!item)continue;
  const key=item.subject+'\n'+item.observed;
  score+=seen.has(key)?-2:1;
  seen.add(key);
 }
 return Math.max(-6,Math.min(6,score));
}
// A title and closing line can repeat one topic while isolated middle
// lines describe unrelated things. Evaluate each transition independently.
// Word overlap is only a ranking signal; a visual list or a metaphor may
// be quite coherent without any overlapping words.
export function sfDigressionCost(lines,links=[]){
 if(!Array.isArray(lines)||lines.length<4)return 0;
 lines=lines.map(sfSpokenContent);
 const subject=i=>links?.find(r=>r.line===i+1)?.subject;
 let cost=0;
 for(let i=1;i<lines.length-1;i++){
  const context=[lines[0],lines[i-1],lines[i+1],lines.at(-1)].join('。');
  if(lines[i].length<6||sfScreen.related(lines[i],context))continue;
  const changed=subject(i)&&subject(i-1)&&subject(i)!==subject(i-1)&&subject(i)!==subject(i+1);
  cost+=changed?3:1;
 }
 return Math.min(cost,6);
}
// A presentational cue supplies no information by itself. Remove only
// standalone cues. "量一量柜口" keeps both the verb and what to measure.
function sfSpokenContent(line){
 return line.trim().replace(/^(?:(?:最后|然后|记得|接着|请|再|别忘了|我们|一定要|先|你可以|不妨|务必|大家|来){0,3}(?:确认|检查|试试|试一试|核对|看一看|看看|注意|记住|想一想|对照|比一比)(?:清楚|一点|一下|下|看|吧|哦)?[，,、：:。！？!\s]+)+/u,'');
}
// A purpose chooses what to look for. It never authorizes rewriting, a
// factual claim, a camera, a presenter or an extra model request.
export function sfViewerPurpose(goal='',angle='auto'){
 const request=String(goal).normalize('NFKC').replace(/(?:不要|不用|无须|无需|(?<![区分差类特识辨鉴个])别(?![人致处墅家名的样])|禁止|不必|避免|不想|不希望|不需要|不做)[^，,。！？!?\n；;]{0,24}/gu,'');
 if(angle==='experience'||/(?:沉浸|氛围|慢镜|安静|留白|舒缓|无声短片|治愈|纯欣赏|第一视角体验|体验短片|意境)/u.test(request))return 'experience';
 if(/(?:情感|故事|剧情|叙事短片|微电影|回忆|纪念片|情节|人物志)/u.test(request))return 'story';
 if(/(?:术语|定义|科普|名词|入门|辨认|教学|教程|概念|字面|怎么区分|如何区分|分别指|什么意思|什么是|怎么分辨|怎么看|辨别|识别|讲解.{0,12}(?:方向|方位|尺寸)|区别是什么)/u.test(request))return 'learn';
 // A viewer choosing between options wants an answer. A commission to
 // spark interest may leave a question or an image in the viewer's mind.
 if(/(?:选购|挑选|怎么选|买哪|选哪|怎么挑|避坑|选型|决策|选对|选款|怎么买|怎么购买|如何买|如何选|购买建议|购买指南)/u.test(request))return 'decision';
 if(/(?:种草|购买欲|想买|想要拥有|心动|向往|带货|(?:吸引|促使|希望|激发|引起|引导|让).{0,14}(?:下单|购买|想要|感兴趣|爱上|喜欢上))/u.test(request))return 'appeal';
 if(/(?:购买|下单|购物|买前)/u.test(request))return 'decision';
 return 'open';
}
function sfViewerPayoff(lines,mode){
 if(lines.length<2||mode==='learn'||mode==='experience'||mode==='story')return {value:0,applied:false};
 const content=lines.map(sfSpokenContent),end=content.at(-1),before=content.slice(0,-1).join('。');
 const context=/(?:每次|平时|经常|最常|手边|日常|总得|总要|正在|想把|打算|的时候|刚要|却|偏偏|来不及|不好拿|容易漏|再也|还得|一到|下次|拿到|明明|你家|你手上|准备把|刚进|出门|回家|到家|下班|一手|腾不出|每当|常用|拎着)/u.test(before);
 const linked=sfScreen.related(before,end);
 // A test has an object or criterion and an observable operation. A
 // generic imperative, even after repeating a keyword, is not a test.
 const step=/(?:拿出|拿着|贴出|沿着|走一|比一比|摆在|放在|排在|试试|试着|留出|找一找|量一量|量量|记下|画出|问清|拍下|圈出|标出|带上|对着|对照|挪到|选前|按你|按平常|从.{1,7}量到|量.{1,8}(?:宽|高|长|深|距离)|[把用拿量贴].{2,12}[摆贴放量比走试看拍]|(?:如果|要是|习惯).{2,13}(?:就|先|再|选)|再决定|再选)/u.test(end);
 const empty=/(?:很重要|要注意|别忘了|赶快下单|还在等什么|记得关注|喜欢就好|你学会了吗|关注我|你值得拥有|总有一款|准没错|闭眼买|值得一试)/u.test(end);
 const explains=t=>/(?:指的是|就是|叫做|才是|看的是|称为|叫作|方向是|从左到右|从前往后|从上到下)/u.test(t);
 const middle=content.slice(1,-1);
 const naming=middle.length>=2&&middle.every(explains)&&!context;
 const applied=!empty&&step&&end.length>=7&&(linked||context&&/(?:你家|家里|常用|习惯|位置|实际|自己|尺寸|现场|轮廓|平时)/u.test(end))&&
  !/(?:只要|凡是).{1,16}(?:就是|一定|绝对)/u.test(end);
 if(mode==='appeal'){
  const pitch=empty||/(?:赶紧|抓紧|马上|现在就|立即|快来|放心|冲鸭|快去|快点).{0,3}(?:下单|抢|买|入手)|(?:手慢无|买它|赶快入手|错过就没)/u.test(end);
  // A meaningful callback can work as well as an actionable ending.
  // Exact repetitions and commands do not earn the callback bonus.
  const echo=content.slice(0,-1).some(t=>t.replace(/\p{P}/gu,'')===end.replace(/\p{P}/gu,''));
  const callback=!pitch&&!echo&&context&&linked&&end.length>=6;
  return {applied:!pitch&&applied,value:(context?1:0)+(pitch||!end?-4:callback||applied?3:0)};
 }
 return {applied,value:(context?1:0)+(applied?3:0)-(naming&&!applied?5:0)-(empty||!end?3:0)};
}
export function sfAudienceValue(lines,goal=''){
 if(!Array.isArray(lines)||lines.length<2)return 0;
 const mode=sfViewerPurpose(goal);
 if(!['decision','open','appeal'].includes(mode))return 0;
 const echo=new Set(lines.map(v=>sfSpokenContent(v).toLowerCase().replace(/[^\p{L}\p{N}]/gu,''))).size!==lines.length;
 return sfViewerPayoff(lines,mode).value-(echo?3:0);
}
// Count contiguous repeated runs, including a loop inside a longer
// story. A repeated object alone is not a repeated observation.
function sfStoryCycles(lines,links){
 const keys=lines.map((_,i)=>{
  const l=links.find(r=>r.line===i+1);
  return l?.observed&&[l.subject,l.observed,l.witness||'appearance',l.zone||''].join('\n');
 });
 let repeated=0;
 for(let n=2;n<=Math.floor(keys.length/2);n++){
  for(let start=0;start+2*n<=keys.length;start++){
   const run=keys.slice(start,start+n);
   if(new Set(run).size>1&&run.every((v,i)=>v&&v===keys[i+start+n]))repeated=Math.max(repeated,n);
  }
 }
 return repeated;
}
// Free text supplied as a brief is never copied. Only a literal excerpt of
// the approved line can identify a beat. Ranking does not read this hint.
// Each narrative role needs actual words in reading order. Hints can
// identify an excerpt, never award a role, a score, or a production fact.
export function sfGuideReview(lines,links=[],hints=null){
 const rows=lines.flatMap((line,i)=>(line.match(/[^，,。！？!?；;\n]+/gu)||[]).map(t=>({line:i+1,words:t.trim()})))
  .filter(v=>v.words.length>=3);
 const n=lines.length;
 const obstacle=/(?:挡|撞|碰|卡住|够不到|拿不到|看不[到见清]|不便|打不开|没法|看漏|漏掉|忽略|少算|漏算|算漏|没算|忘了|占[了去用着]|多占|挤|绕路|侧身|碍事|太[窄高矮低小深]|还剩|却|反而|才发现|只量|看不出|塞不|放不|总得|麻烦在|到不了|移了|后移|后退|往.{0,6}退|容易.{1,8}(?:错|漏)|白跑|重来|遮住|露出来|多走)/u;
 const stop=/(?:别只|别再|别把|不再|不要|先别|不能只|不算|问题出在|错在|漏了|误把|只看|只按|别照|别急|只算|没算|换掉|拆|撤|取消|放弃|挪开|去掉|移开|少了|拿掉|收起|先把.{1,10}(?:拿|移|挪)|别漏)/u;
 const change=/(?:换(?:成|到|个|为|一)|挪|改(?:成|到|用|在|为|放|从)|重[新排]|移到|调(?:到|整|低|高|换)|拉到|往.{0,8}(?:挪|移|退)|摆到|放到|装在|挪到|留出|预留|贴出|加上|也算|也量|连同|算进去|算上|补上|标出|画出|标上|往外拉|拉开|摆上|隔开|让出|添上|装上|加一|放进|分开|收进|合并|转过|加进|重新量)/u;
 const test=/(?:再|重新|按平时|按原|照着|同样|同一|现场|到店|回家|试着|试试|自己|拿着|比一比|量一量|实际|走一|打开|试一).{0,16}(?:量|推|比|拉|摆|放|走|试|开|关|核对|看|碰|挡|对照|伸|转|拿|测|一遍|一次|一趟)|(?:量量|对照|试一试|核对|比一比|试走|走一趟|走一遍|检查|碰不碰|挡不挡|试着|动手试|能不能|够不够|是否还)/u;
 const outcome=/(?:如果|要是|还是|再|就|才|否则|决定|确认|适合|根据|对照|记下|记住|取决于|留给|选[好对定]|哪[一边种个]|不用|能否|能不能|看.{1,8}(?:还|能|有)|留出|多[宽远高]|为准|按.{1,8}定|合适|不合适|看清|落在|这才|剩下)/u;
 const pitch=/(?:赶快下单|关注我|值得拥有|记得关注|喜欢就好|看懂了吗|学会了吗|千万别错过|闭眼买|准没错|买它|立刻下单)/u.test(lines.at(-1));
 const early=rows.filter(r=>r.line<=Math.ceil(n*.6));
 const issue=early.find(r=>obstacle.test(r.words));
 const action=rows.find(r=>change.test(r.words)&&!stop.test(r.words));
 const check=rows.find(r=>test.test(r.words));
 const same=sfScreen.related(lines.slice(0,Math.ceil(n/2)).join('。'),lines.slice(Math.ceil(n/2)).join('。'));
 const anchored=!links.length||lines.every((_,i)=>links.some(v=>v.line===i+1&&v.subject));
 const recurring=links.some(l=>l.subject&&links.some(r=>r.line>l.line&&r.subject===l.subject));
 const connected=same||recurring;
 const practical=!!issue&&!!check&&anchored&&connected&&!pitch&&new Set(lines).size===n;
 const tests=[
  r=>r.line<=Math.ceil(n/3)&&r.words.length>=4,
  r=>r.line<=Math.ceil(n*.6)&&obstacle.test(r.words),
  r=>stop.test(r.words),
  r=>change.test(r.words)&&!stop.test(r.words),
  r=>test.test(r.words),
  r=>r.line>=n-1&&outcome.test(r.words)
 ];
 function find(cues){
  let pos=-1;
  const trace=[];
  for(const check of tests){
   pos=cues.findIndex((r,i)=>i>pos&&check(r));
   if(pos<0)return [];
   trace.push(cues[pos]);
  }
  return trace;
 }
 let trace=[];
 if(practical&&action){
  if(Array.isArray(hints)&&hints.length===6){
   let start=0,offset=0;
   const quotes=[];
   for(const words of hints){
    if(typeof words!=='string'||words.length<3||words.length>32)break;
    while(start<n&&lines[start].indexOf(words,offset)===-1){start++;offset=0}
    if(start>=n)break;
    offset=lines[start].indexOf(words,offset)+words.length;
    quotes.push({line:start+1,words});
   }
   if(quotes.length===6)trace=find(quotes);
  }
  if(!trace.length)trace=find(rows);
 }
 return {level:trace.length?3:practical?2:!pitch&&check&&connected?1:0,trace};
}

export function sfAssessStory({lines,goal='',links=[],raw,angle='auto'}){
 const mode=sfViewerPurpose(goal,angle),n=lines.length;
 if(!n)return {brief:null,cycles:0,value:0};
 const cue=(hint,i)=>{
  const line=lines[i];
  const valid=typeof hint==='string'&&hint.trim().length>=3&&hint.length<=32&&line.includes(hint.trim());
  const words=valid?hint.trim():[...line].slice(0,32).join('');
  return {line:i+1,words};
 };
 const experiential=mode==='experience'||mode==='story';
 const content=lines.map(sfSpokenContent);
 const {applied,value}=sfViewerPayoff(lines,mode);
 const cycles=sfStoryCycles(lines,links);
 const clean=content.map(t=>t.normalize('NFKC').replace(/[^\p{L}\p{N}]/gu,'').toLowerCase());
 let repeats=0,turn=0,weight=-Infinity;
 const reminder=/(?:记得关注|赶快下单|值得拥有|还在等什么|关注我|你学会了吗|很重要)[呀了吗呢哦！。？?]*$/u;
 for(const [i,t] of content.entries()){
  const item=links.find(l=>l.line===i+1);
  const earlier=clean.slice(0,i);
  const ref=clean[i];
  const echo=ref.length>=5&&earlier.some(other=>other===ref||
   (ref.length>=9&&other.length>=9&&(other.includes(ref)||ref.includes(other))&&Math.abs(other.length-ref.length)<=4));
  if(echo&&!(experiential&&i===n-1))repeats++;
  if(n>2&&(!i||i===n-1))continue;
  const bridge=+(sfScreen.related(t,content[0]))+(+sfScreen.related(t,content.at(-1)));
  const score=bridge+(item?.observed?2:0)+(item&&/^(?:detail|compare|drawer|chair|doors|tray|route)$/.test(item.mode)?2:0)+
   (/(?:却|发现|换成|原来|直到|反而|才发现|突然|悄悄|这时|再看|拐|挪|挡|露出|移到|转过|留下|渐渐)/u.test(t)?2:0)-
   (echo?4:0)-Math.abs(i-(n-1)*.5)/n;
  if(score>weight){weight=score;turn=i}
 }
 const turnIndices=typeof raw?.turn==='string'&&raw.turn.trim().length>=3&&raw.turn.length<=32?
  lines.flatMap((v,i)=>(n<=2||i>0&&i<n-1)&&v.includes(raw.turn.trim())?[i]:[]):[];
 if(turnIndices.length===1)turn=turnIndices[0];
 const brief={version:1,mode,opening:cue(raw?.opening,0),turn:cue(raw?.turn,turn),ending:cue(raw?.ending,n-1)};
 // Purpose is about the request. An immersive or narrative piece may
 // revisit its first image and is never rewarded for adding a sales tip.
 const penalty=experiential?0:cycles*(applied?1:3);
 return {brief,cycles,repeats,applied,value:value-penalty-Math.min(8,repeats*4)-
  ((experiential||mode==='learn')&&reminder.test(lines.at(-1))?4:0)};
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
 if(goal.subject===s.subject&&!s.props?.length&&(sfContraryShape(s.visual,goal.traits)||sfProjectionOverreach(s.visual,goal.traits)))
  return '画面说明与实测外形冲突';
 if(goal.required.length&&!goal.required.every(n=>[s.subject,...s.props||[]].includes(n)))return '画面缺少口播点名的物件';
 if(goal.required.includes(goal.subject)&&goal.subject!==s.subject&&['detail','compare'].includes(goal.mode))return '本镜应聚焦口播所说的主体';
 if(goal.type&&sfConcepts(s.subject).length&&!sfConcepts(s.subject).some(t=>t.type===goal.type)&&!goal.required.includes(s.subject))
  return '主体和口播不一致';
 if(goal.motion!=='still'&&goal.motion!==s.motion&&goal.motion!==sfFrameNeed(s.visual))return '缺少口播要求的动作';
 if(goal.witness){
  if(s.subject!==goal.subject)return '应当聚焦待检查的物件';
  const rig=sfFrameNeed(s.visual);
  if(goal.witness.by==='mesh'&&(rig!=='still'||s.motion&&s.motion!=='still'))return '按原稿核对静态位置';
  if(s.motion&&s.motion!=='still'&&s.motion!==goal.witness.rig)return '待核对的部件与口播不符';
 }
 if(s.pose&&!sfAcceptPose(goal,s.pose))return '部件运动方向与口播不符';
 if(goal.mode==='detail'&&s.view!=='detail')return '缺少对应的局部画面';
 if((goal.mode==='compare'||goal.whole)&&s.view!=='wide')return '缺少可比较的全貌';
 return '';
}
// Distinguish a bare category from a specified product. For example, a
// catalog item can demonstrate its category, but two variants of that
// category are not interchangeable when the script names a specific one.
function sfCoversSubject(row,name,stock){
 if(!row||!name)return false;
 if(row.name===name||row.made&&row.keywords.includes(sfNormalize(name)))return true;
 if(row.made||stock.some(r=>r.name===name)||sfAssetCodes(name).length||sfFindFamily(name))return false;
 const concepts=sfConcepts(name);
 return concepts.length===1&&concepts[0].word===sfNormalize(name)&&row.type===concepts[0].type;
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
   const missing=g.required.filter(n=>!cast.some(r=>sfCoversSubject(r,n,plan.stock)));
   const driver=actors.find(a=>a.id===s.actor);
   if(!actors.length||!s.camera||s.camera.span<=0||cast.length!==actors.length)reason='缺少可显示的主体或镜头。';
   else if(missing.length)reason='实际画面缺少「'+missing.join('、')+'」。';
   else if(g.required.includes(g.subject)&&['detail','compare'].includes(g.mode)&&!sfCoversSubject(cast[0],g.subject,plan.stock))reason='镜头没有对准口播指定的主体。';
   else if(g.type&&!cast.some(r=>r.type===g.type||sfConcepts(r.name).some(t=>t.type===g.type))&&!g.required.length)reason='实际选材与口播对象不一致。';
   else if(g.motion!=='still'&&(!driver||s.motion!==g.motion||driver.rig!==g.motion||
      (s.pose==='cycle'?driver.from!==0||driver.to!==0:driver.from===driver.to)))reason='当前部件没有完成口播要求的动作。';
   else if(g.motion!=='still'&&g.required.includes(g.subject)&&cast.some(r=>r.name===g.subject&&
     (r.rig===g.motion||r.fit&&sfKitRoles[r.id]===g.motion)&&r.id!==driver.id))reason='动作发生在另一个物件上。';
   else if(!sfAcceptPose(g,s.pose))reason='部件运动方向与口播不符。';
   else if(g.witness){
    reason=sfEndpoint(g,s,cast);
    const w=g.witness;
    if(!reason&&w.fromIndex&&(!shots[w.fromIndex-1]?.cast?.some(a=>a.id===w.id&&a.sha===w.sha&&a.to===w.end)||
       s.actor&&s.pose!=='hold'))reason='检查时须保留前一镜同一物件的终点。';
   }
   if(!reason&&(((g.mode==='compare'||g.whole)&&s.view!=='wide')||g.mode==='detail'&&s.view!=='detail'))reason='构图没有展示口播要求的范围。';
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
 const compare=g.mode==='compare',detail=!compare&&!g.whole&&(g.mode==='detail'||g.feature&&!active);
 const view=detail?'detail':compare||needed.length?'wide':active?'medium':'wide';
 const phase=active?sfRigNames[g.motion]:detail?'核对局部':compare?'对照外形':'看清主体';
 const visual=g.witness?sfObservationText(g):keep?s.visual:focus+'。'+(active?g.caption:g.observed&&g.whole&&!needed.length?g.observed+'。':detail?'靠近主体观察局部结构。':compare?'同侧展示完整轮廓，便于对照。':'展示主体全貌'+(needed.length?'，与'+needed.join('、')+'同框':'')+'。');
 return {subject:focus,index:g.index,props:needed,phase,visual,view,
  move:compare?'hold':detail?'push':active?'hold':'slide',motion:g.motion,pose:active?g.direction||'cycle':'show',
  ...(s?.missing?{missing:s.missing}:{}),...(own&&s?.seconds?{seconds:s.seconds}:{})};
}

// Compile in isolation. The search below never sends a request, creates an
// asset or updates a job. Only a chosen proposal gets the normal commit path.
function sfHasDirection(d,r){
 if(r?.phase==='diagnose_board')return sfConsultReceipt(d,r);
 if(r?.phase==='direct_approved_script')return true;
 const first=d?.receipts?.[0];
 return !!(r?.phase==='rewrite_and_direct'&&d.redraft&&d.delegated&&d.receipts.length===2&&
   d.receipts[1]===r&&first?.phase==='write_script'&&first.operation===r.operation&&
   first.status==='received'&&first.finish==='stop'&&first.sha256&&r.sha256&&
   d.combined?.revision===d.revision&&d.combined.source===first.sha256&&d.combined.sha256===r.sha256&&
   d.approval?.by==='delegated'&&d.approval.hash===d.hash&&
   (d.combined.initialRejected===true?
    d.combined.reason&&d.limit===2&&(d.revision===1&&d.rounds?.length===0||
      d.revision===2&&d.rounds?.length===1&&d.rounds[0].automatic&&
      d.rounds[0].approval?.by==='delegated'&&d.rounds[0].approval.hash===d.rounds[0].hash&&
      d.autoChoice?.layout==='paired'&&d.autoChoice.extraCalls===0&&d.autoChoice.source===r.sha256&&
      d.autoChoice.from===d.rounds[0].hash&&d.autoChoice.to===d.hash&&
      [1,2].includes(d.combined.take)&&d.combined.previousTake===3-d.combined.take):
    d.rounds?.at(-1)?.automatic===true));
}
function sfDirectSafely(task,raw,fragments,made,scope=null,legacy=false,input=null){
 const d=task.editorial,receipt=d.receipts.at(-1),approval=d.approval;
 const result=outcomeSupervisor.parse(raw)||{};
 const proposed=Array.isArray(result.shots)?result.shots.slice(0,32):[];
 const marked=proposed.some(s=>s?.index!=null);
 const rows=fragments.map(({index},i)=>{
  const matches=marked?proposed.filter(v=>Number(v?.index)===index):[proposed[i]];
  const v=matches.length===1&&matches[0];
  return v&&typeof v==='object'&&!Array.isArray(v)?v:null;
 });
 const designs=sfKeepDesigns(result.designs);
 const plan=sfFramePlan(task,fragments,made,designs);
 const rowsInScope=task.plan.selection?sfIndex([...SF_LIBRARY.rows,...made]):[];
 const approved=[task.plan.goal,task.script.title,task.script.idea,...task.script.lines,...d.rounds.map(v=>v.feedback)].join('，');
 const committed=p=>typeof p==='string'&&!!p&&sfInFrame(approved).includes(sfNormalize(p));
 const issues=new Map(),feedback=new Map();
 const reject=(i,why)=>{
  if(!issues.has(i))issues.set(i,why);
  const kind=/配件|同框|重叠|相交/.test(why)?'composition':
   /动作|展开|运动|复位|方向|部件|位置/.test(why)?'continuity':'layout';
  feedback.set(i+':'+kind,{step:i,code:kind});
 };
 const risk=sfLegacyIssue(task.script.lines)||sfDraftRisk(d)||sfScreen.actor(task.plan.goal)&&sfScreen.actorMsg;
 if(risk)sfDraftError(risk);
 function compile(proposal){
  const draft=structuredClone(task);
  if(proposal.recast)draft.editorial.recast=d.hash;
  const proof=proposal.recast?sfFramePlan(draft,fragments,made,designs):plan;
  if(proposal.recast&&!proof.changes.size)return false;
  if(proposal.recompose&&proposal.shots.some((s,i)=>sfFrameFormat(s,proof.goals[i])))return false;
  try{
   const blueprints=sfFixedBoard(draft,{shots:proposal.shots,designs:result.designs},fragments);
   const due=sfAskShapes(draft,made,blueprints);
   const problems=sfProofProblem(draft,proof,false,due);
   for(const s of draft.board.shots){
    const g=proof.goals[s.index-1],raw=proposal.shots[s.index-1];
    if(s.gap&&!raw?.missing&&(g.witness||g.motion!=='still')&&!due.some(shape=>shape.shots.includes(s.index))){
     problems.push({index:s.index,reason:s.gap});continue;
    }
    if(!s.gap||raw?.missing||g.route||g.kind||g.motion!=='still'||!g.subject||!raw?.props?.length||
      raw.props.every(p=>committed(p)||g.required.includes(p))||due.some(shape=>shape.shots.includes(s.index)))continue;
    problems.push({index:s.index,reason:'额外配件与画面不匹配'});
   }
   for(const {index,reason} of problems)reject(index,reason);
   if(problems.length)return false;
   if(draft.board.shots.map(s=>s.caption).join('')!==sfCreative.voice(task.script))return false;
   if(proposal.recompose){
    if(draft.plan.timingGap||draft.board.shots.some(s=>s.gap&&!due.some(f=>f.shots.includes(s.index))))return false;
    if(!due.length){
     const remaining=sfProofProblem(draft,proof,true);
     if(remaining.length){
      for(const item of remaining)reject(item.index,item.reason);
      return false;
     }
    }
   }
   Object.assign(proposal,{draft,blueprints});
   return true;
  }catch(e){
   if(e.code!=='SF_SHOTS')throw e;
   const n=/^第 ([1-9]|1[0-6]) 镜/.exec(e.message);
   if(n)reject(Number(n[1]),'未通过分镜校验');
   return false;
  }
 }
 const approvalOK=approval?.hash&&approval.hash===d.hash&&approval.revision===d.revision&&approval.scope==='script';
 // Offline repair may consume the earlier *writing* receipt only. It
 // neither adopts an unverified response nor fabricates a direction receipt.
 const local=input&&legacy&&raw===null&&!scope&&d.interruption?.hash===d.hash&&
  d.interruption.source===input.sha256&&d.interruption.from===d.current&&
  input.status==='received'&&input.finish==='stop'&&['write_script','revise_script'].includes(input.phase)&&
  d.receipts.some(r=>r.operation===input.operation&&r.sha256===input.sha256&&r.phase===input.phase&&r.status==='received');
 if(!approvalOK||!local&&(receipt?.status!=='received'||!sfHasDirection(d,receipt)||receipt.finish!=='stop'||
   !receipt.sha256||!legacy&&receipt.operation!==d.current||d.receipts.some(r=>r.status==='pending')))
  sfDraftError('原回执或定稿授权不完整，未继续分镜。');
 for(const [i,g] of plan.goals.entries()){
  if(scope&&scope!==g.index)continue;
  const rawShot=rows[i];
  const reason=sfFrameFormat(rawShot,g)||sfProductProblem(task.plan.selection,rowsInScope,{
   text:rawShot?.visual,subjects:[rawShot?.subject,...Array.isArray(rawShot?.props)?rawShot.props:[]],
   ids:Array.isArray(rawShot?.assets)?rawShot.assets:null,complete:false
  });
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
    const keepVisual=!clean&&!/指定范围|核准的产品/.test(reason)&&reason!=='额外配件与画面不匹配'&&typeof s?.visual==='string';
    shots[index-1]=sfLayoutFrame({...g,required},keepVisual?s:null,plan.stock,reason);
    if(s?.missing&&shots[index-1])shots[index-1].missing=s.missing;
   }
   // A verified whole-object view replaces the stale close-up direction too.
   // A valid camera move belongs to the same subject even after restaging.
   const staged=shots[index-1];
   if(staged&&g.whole&&g.motion==='still'&&
    !staged.props?.length&&staged.subject===g.subject&&staged.view==='wide'){
    if(s?.subject===g.subject&&['push','slide','hold'].includes(s.move))staged.move=s.move;
    if(reason==='摄影参数无效'||reason.includes('全貌')||reason.includes('画面说明')||
       s?.view!==staged.view||s?.move!==staged.move){
     const range=/俯视|俯看|从上方|俯拍|从上往下/.test(s?.visual||'')?'从上方展示整体轮廓':'展示主体全貌';
     staged.visual=g.subject+'。'+(g.observed||range)+'。';
     staged.phase=g.mode==='compare'?'对照外形':'观察整体轮廓';
    }
   }
   if(!staged||sfFrameFormat(staged,g))return null;
   fixed.push({index,reason});
  }
  return {shots,fixed};
 };
 const adapter=(key,build,opts={})=>({key,build,local:true,cost:0,authorized:true,preserve:true,verified:true,
  changes:['cast','timeline','framing'],...opts});
 // Rebuild the affected dependency chain in one pass. A contradictory
 // optional item in an otherwise valid shot must not win at cost zero.
 const multi=!scope&&task.plan.automaticAssets&&!task.pendingAssembly&&!Object.keys(task.overrides||{}).length;
 let other;
 function recompose(context,recast=false,path=0){
  if(!multi)return;
  let target=plan;
  if(recast){
   const temp={...task,editorial:{...d,recast:d.hash}};
   target=other??=sfFramePlan(temp,fragments,made,designs);
   if(!target.changes.size)return;
  }
  const change=new Map(issues);
  for(const {step} of context.issues)if(step&&!change.has(step))change.set(step,'复查关联步骤');
  for(const g of target.goals){
   if(g.example)change.set(g.index,'按原稿选择同类可动示例');
   if(d.continuation?.views?.some(v=>v.index===g.index))change.set(g.index,'按讨论中的构图建议复核');
  }
  const selected=sfActionRoutes(task,target,rows,change,null,true)[path];
  if(!selected)return;
  const proposal=structuredClone(selected);
  for(const entry of proposal.fixed){
   const s=proposal.shots[entry.index-1],g=target.goals[entry.index-1],old=rows[entry.index-1];
   if(g.example)entry.reason='按原稿选择同类可动示例';
   if(g.motion==='still'&&!g.witness&&s.subject===old?.subject&&['push','slide','hold'].includes(old.move))s.move=old.move;
   const view=d.continuation?.views?.find(v=>v.index===entry.index);
   if(g.counterpart)entry.reason='按口播找回前镜的对照物件';
   if(view?.move)s.move=view.move;
   if(s.motion==='still'&&!g.witness&&s.view!=='detail'&&!g.feature&&!g.observed&&!s.props.length&&
      !old?.visual&&!g.kind&&!g.route&&!task.overrides?.[g.index]){
    // Rebuild the angle from the actual request when the discarded board
    // supplied no footage. Keep whole outlines intact when changing angle.
    const last=proposal.shots[entry.index-2],line=g.caption;
    const repeat=last?.subject===s.subject&&last.motion==='still';
    const above=view?.top||/俯看|俯拍|顶视|从上(?:方|面|往下)看/.test(line);
    const side=/侧面|侧方|侧边|进深/.test(line);
    const edges=/两头|两端|两边|左右|最外|外侧|最宽|边线|轮廓/.test(line);
    const straight=/正面|正对|平视/.test(line);
    const angle=above&&!side&&!straight?'从正上方俯看':side?'从斜侧面看':
     straight||edges?'正面平视':repeat&&s.visual===last.visual?'从侧前方看':'';
    if(angle){
     s.visual=s.subject+'。'+angle+'整体轮廓。'+(edges?'让两端完整入画。':'');
     s.view='wide';
    }
    if(!view?.move&&repeat&&s.move===last.move)s.move=edges?'hold':'push';
   }else if(view?.top&&s.motion==='still'&&!g.witness&&!g.feature&&!g.observed&&!s.props.length&&
     !/侧面|正面|平视|仰拍/.test(g.caption)){
    s.visual=s.subject+'。从正上方俯看整体轮廓。';s.view='wide';
   }
  }
  return {...proposal,recompose:true,recast};
 }
 const structural={handles:['composition','continuity'],when:({issues:reasons})=>
  multi&&(!!d.continuation||reasons.some(r=>r.code==='composition')||
   new Set(reasons.map(v=>v.step)).size>1||legacy)};
 const fresh={when:()=>multi&&plan.goals.some(g=>Object.hasOwn(sfPartActs,g.motion)&&!g.restricted&&
   plan.stock.some(r=>r.name===g.subject&&r.rig!==g.motion&&!r.fit))};
 let paths;
 const sequence=n=>(paths??=sfActionRoutes(task,plan,rows,issues,scope))[n];
 // The same inspection protocol drives field repairs and later decisions
 // after assembly. A clean field check is only provisional until the
 // entire scene has been assembled and checked against the narration.
 const roots=new Map();
 const signals=[...feedback.values()].map(({step,code})=>{
  const g=plan.goals[step-1],source=g?.subject||rows[step-1]?.subject||'step-'+step;
  if(!roots.has(source))roots.set(source,'part_'+(roots.size+1));
  return {step,code,dependency:roots.get(source),assumption:code==='composition'?'cast':
   code==='continuity'?'timeline':'framing'};
 });
 const repaired=outcomeSupervisor.investigate({steps:fragments.map(f=>f.index),
  receipt:local?input:receipt,version:d.hash,operation:local?input.operation:legacy?receipt.operation:d.current,
  authorized:task.plan.automaticAssets===true,intact:approvalOK,
  limit:plan.goals.some(g=>g.restricted&&plan.stock.some(r=>r.name===g.subject&&r.rig!==g.motion&&!r.fit))?4:8,
  fingerprint:p=>JSON.stringify([!!p.recast,p.shots])
 },signals,[adapter('recompose',ctx=>recompose(ctx),structural),
   adapter('repair_fields',()=>patch()),adapter('align_to_voice',()=>patch(true)),
   adapter('sequence',()=>sequence(0)),adapter('second_path',()=>sequence(1)),
   adapter('recast',ctx=>recompose(ctx,true),fresh),
   adapter('recompose_next',ctx=>recompose(ctx,false,1),{when:ctx=>structural.when(ctx)&&!plan.goals.some(g=>g.restricted)}),
   adapter('recast_next',ctx=>recompose(ctx,true,1),fresh)],proposal=>{
  feedback.clear();
  const ok=compile(proposal);
  const covered=proposal.draft?.board.shots.filter((s,i)=>s.index===fragments[i].index&&s.caption===fragments[i].caption).map(s=>s.index);
  return {ok,covered,version:proposal.draft?.editorial.approval.hash,issues:[...feedback.values()]};
 });
 if(!repaired.ok){
  const gaps=[...issues].map(([index,r])=>{
   const g=plan.goals[index-1],part=sfPartActs[g?.motion];
   const row=g&&plan.stock.find(v=>v.name===g.subject);
   const rig=row?.fit?sfKitRoles[row.id]:row?.rig;
   const explicit=part&&g.direction&&!g.witness;
   const reason=explicit&&row&&rig!==g.motion&&g.required.includes(row.name)&&g.required.length===1?
    '口播要求展示'+part[2]+'动作，「'+row.name+'」没有对应的可动部件。静态画面无法说明这个过程':
    g?.ordered?.startsWith('01')||g?.ordered?.length>2?'当前部件无法在一镜内按口播顺序完成动作':r.replace(/。$/,'');
   return {index,reason};
  });
  d.replan={gaps,attempts:repaired.attempts,groups:repaired.groups,extraCalls:0};
  const reasons=gaps.map(x=>'第 '+x.index+' 镜 · '+x.reason).join('。');
  sfDraftError(reasons+'。已核对定稿和可用能力，不能在保留原意的前提下自动修复。没有追加调用。');
 }
 const {draft,blueprints,fixed}=repaired.value;
 delete draft.editorial.replan;
 draft.editorial.repairs={route:repaired.decision.key,fixed,attempts:repaired.attempts,groups:repaired.groups,extraCalls:0};
 sfAudit(draft,'local','已按原稿在本地调整'+fixed.map(f=>'第 '+f.index+' 镜（'+f.reason+'）').join('、')+'。口播不变，没有额外调用。');
 Object.assign(task,draft);
 return blueprints;
}

function sfWitness(task){
 const shots=task.board.shots;
 const plan=sfFramePlan(task,shots,task.workshop?.rows||[]);
 const problems=sfProofProblem(task,plan,true);
 const positions=sfScreen.map(task.script,shots,task.editorial?.screen?.links||[]);
 const observations=plan.goals.map((g,i)=>{
  const s=shots[i],ids=s.cast?.map(c=>c.id)||[];
  const names=ids.map(id=>plan.stock.find(r=>r.id===id)?.name).filter(Boolean);
  const why=problems.find(p=>p.index===s.index)?.reason||s.gap||'';
  const driver=s.cast?.find(a=>a.id===s.actor),pose=({open:'展开',close:'复位',cycle:'往返',hold:'保持'})[s.pose];
  const action=g.witness&&!why?(g.witness.purpose==='check'?'现场检查示意':'核对部件位置')+
   ' · '+(g.witness.by==='mesh'?'已核对模型位置':'已核对动作终点'):
   (sfRigNames[s.motion]||'待核对')+(driver&&pose?' · '+pose:'');
  const proof=positions[i].find(v=>v.observed&&names.includes(v.subject));
  return {index:s.index,anchor:g.why,names,action,...(proof?{observed:proof.subject+' · '+proof.observed}:{}),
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
function sfMeasuredView(s,b,marks,zone){
 const v=s.visual||'';
 const left=/左(?:边|门|半|手边|端|部|侧(?!面))/.test(v),right=/右(?:边|门|半|手边|端|部|侧(?!面))/.test(v);
 const side=zone==='left'||zone==='right'?zone:left!==right?(left?'left':'right'):'';
 const vertical=/竖(?:直|向|着|装|杆|条|拉)|纵向/.test(v),horizontal=/横(?:向|着|装|杆|条|拉)/.test(v);
 const axial=vertical!==horizontal;
 if(!axial&&!side)return false;
 const sign=side==='left'?-1:1;
 const hits=(marks||[]).filter(([x,y,z,w,d,h])=>(!side||sign*x>0)&&(!axial||vertical===(h>w)));
 const low=/低机位|下方|仰视|低角度/.test(v);
 if(hits.length===1){
  const [x,y,z,w,d,h]=hits[0];
  const span=Math.max(120,Math.ceil(Math.max(w*2.5,h*1.62,d*3.1)));
  s.camera={...s.camera,look:[b.x+x,b.y+y,b.z+z].map(Math.round),span,lens:62,
   azimuth:/侧面|斜侧|露出|空隙|开口|间隙|入口/.test(v)?28:12,pitch:low?0:9};
  return true;
 }
 if(!side||zone==='top'||zone==='base')return false;
 const [x,y,z]=s.camera.look;
 s.camera={...s.camera,look:[Math.round(b.x+sign*b.w*.24),y,z],...(low?{pitch:0}:{})};
 return true;
}
function sfAimEvidence(task,board){
 const links=task.editorial?.screen?.links||[],oriented=task.editorial?.framing===3,measured=oriented||task.editorial?.framing===2;
 if(!links.length&&!measured||!task.script?.lines)return;
 const index=sfIndex([...SF_LIBRARY.rows,...task.workshop?.rows||[]]);
 const anchors=sfScreen.map(task.script,board.shots,links),compare=[];
 const directed=task.editorial?.directionPolicy===1;
 const held=directed&&/(?:同一|固定|不换|保持|锁定|沿用|别动|不要改变).{0,5}(?:构图|机位|视角|镜头)|(?:构图|角度|镜头|视角|机位).{0,4}(?:不变|一致|固定|别动)/u
  .test([task.plan.goal,...task.editorial.rounds.map(r=>r.feedback)].join('。'));
 for(const [i,s] of board.shots.entries()){
  if(s.gap||(s.assembly&&!(directed&&sfSingleFitting(s)))||!s.cast?.length||!s.camera||s.camera.path||s.camera.end||task.overrides?.[s.index])continue;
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
  if(oriented&&(!held||sfRequestedView({...s,caption:''}))){
   const view=directed&&sfSingleFitting(s)?{...s,assembly:null}:s;
   s.camera=sfObserveAngle(view,sfCastBounds(s,index));
  }
  if(s.cast.length!==1)continue;
  const row=index.find(r=>r.id===s.cast[0].id);
  if(!row)continue;
  const hints=anchors[i].filter(v=>sfCoversSubject(row,v.subject,index));
  const [b]=sfCastBounds(s,index);
  if(measured&&s.view==='detail'&&row.made&&hints.length<=1&&(!oriented||s.camera.pitch<35)){
   const marks=task.workshop?.rows.find(v=>v.id===row.id&&v.sha===row.sha)?.marks;
   if(sfMeasuredView(s,b,marks,hints[0]?.zone))continue;
  }
  if(hints.length!==1)continue;
  const [{mode,zone}]=hints;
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
 const match=oriented?sfCompareView(compare.map(v=>v.s)):compare[0].s.camera;
 if(!match)return;
 const sizes=compare.map(({s})=>s.camera.span);
 if(Math.max(...sizes)>Math.min(...sizes)*2.5)return;
 const {lens,pitch,azimuth}=match;
 const common={lens,pitch,azimuth,span:Math.max(...sizes)};
 for(const {s,b} of compare){
  const [x,y,z]=s.camera.look;
  common.span=Math.ceil(sfWideSpan(s,[b],{...common,x,y,z}));
 }
 if(common.span<=38000)for(const {s} of compare)s.camera={...s.camera,...common};
}
