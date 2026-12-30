// A factual risk is reviewable work. Keep a clean, structured draft, never
// forward an unresolved claim to a renderer or treat geometry as proof.
function sfClaimFlags(text,quote=''){
 const flags=[];
 const add=(term,why)=>{if(!flags.some(f=>f.term===term))flags.push({term,why})};
 const quantity=/(?:[¥￥]\s*\d+(?:\.\d+)?|(?:\d+(?:\.\d+)?|[零一二三四五六七八九十百千万两]+(?:点[零一二三四五六七八九]+)?)\s*(?:平方[米]|立方米|厘米|毫米|公分|万元|元(?!素)|%|％|米(?!色|白|灰|黄)|人次|万次|mm|cm|㎡|公斤|千克|kg|升(?!级|起|降)|年保修|倍)|百分之[一二三四五六七八九十百零点]+|\d+\s*(?:套|单|户|件|名))/ig;
 for(const [n] of String(text).matchAll(quantity)){
  if(!quote.includes(n))add(n,'数字或单位缺少同镜原文。请删除具体数值，或重新选择有依据的资料。');
 }
 for(const [term] of String(text).matchAll(/官方认证|百分之百|绝对安全|全网第一|保证.{0,8}效果|实测证明|销量第一|零甲醛/g))
  add(term,'含绝对化承诺。请改成画面里可以观察到的动作或状态。');
 // An independent suggestion to check in person reports no finding.
 // Keep measurements, quantities and all attributed results subject
 // to the original same-shot evidence check.
 const reported=String(text).replace(/(^|[，。；：？！,;:!?\n])\s*(?:这点|这个|具体情况)?(?:还得|还需|仍需|需要|要|建议|请|最好|不妨)(?:你|您)?(?:自己|亲自|到店|现场)?(?:去|再)?实测(?:一下|看看)?(?=\s*(?:[，。；？！,;!?\n]|$))/gu,'$1');
 for(const [term] of reported.matchAll(/数据显示|市场调查|调研发现|近期.{0,8}最|同比|环比|销量|销售额|市场份额|转化率|官方价格|官方参数|售价|今年热销|用户反馈|根据官网|实测|承重|排名|调查显示/g)){
  if(!quote||!/^(?:数据显示|根据官网|调查显示)$/.test(term)&&!quote.includes(term))
   add(term,'需要同镜引用。可以改成使用建议或示意画面，避免当成调查结论。');
 }
 return flags;
}
function sfClaimProblem(text,quote=''){return sfClaimFlags(text,quote).length>0}
function sfReviewChecks(task,board){
 const checks=[];
 const check=(index,field,label,text,quote)=>{
  const where=(index?'第 '+index+' 镜 · ':'')+label;
  for(const {term,why} of sfClaimFlags(text,quote)){
   checks.push({index,field,term,why,message:where+'「'+term+'」'+why});
  }
 };
 if(task.script){
  check(0,'title','标题',task.script.title);
  check(0,'idea','创意',task.script.idea);
 }
 for(const shot of board.shots){
  check(shot.index,'caption','字幕',shot.caption,shot.quote);
  check(shot.index,'visual','画面',shot.visual,shot.quote);
  if(task.invalidSources?.includes(shot.index))checks.push({index:shot.index,field:'basis',
   term:'引用',why:'引文与来源不一致',message:'第 '+shot.index+' 镜 · 引文无法与来源对应。请改成无事实断言的创意示意并确认。'});
 }
 task.checks=checks;
 return checks;
}
function sfReviewTitle(data,body){
 if(data.board.version!==4)fail('该版本不支持修改标题。',422);
 for(const [k,max] of [['title',65],['idea',360]]){
  const v=body[k];
  if(typeof v!=='string'||!v.trim()||v.length>max||sfBlocked.test(v)||sfClaimProblem(v))fail('请移除标题或创意中的无依据表述。',422);
 }
 if(body.title===data.script.title&&body.idea===data.script.idea)fail('标题和创意没有变化。');
 const old={title:data.script.title,idea:data.script.idea};
 data.script.title=sfWords(body.title,65);data.script.idea=sfWords(body.idea,360);
 return old;
}
function sfAudit(data,step,note,at=Date.now()){
 const log=data.timeline||[];
 data.timeline=[...log.slice(-95),{at,step,note:sfWords(note,190)}];
}
