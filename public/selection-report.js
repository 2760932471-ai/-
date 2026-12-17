import {customerBrief,customerPlan} from './selection-customer.js';
import {reportCanvases} from './selection-layout.js';
import {canvasPdf} from './selection-pdf.js';
import {selectionVisuals} from './selection-visuals.js';
import {selectionExampleState,legacyOpenSelection,draftSelectionExample} from './selection-example.js';
import {selectionBriefSections,reviewedSelectionPlan} from './selection-brief.js';
import {researchProgress} from './research-progress.js';
import {currentMainPlan,referencesPlan} from './selection-design.js';
import {evidenceFindings} from './evidence-chain.js';
import {exampleReviewLabel,safeEvidenceText} from './deliberation.js';

// Export only current, attributed findings. Do not serialize goal messages,
// raw prompts, arbitrary attachment content, browser data or model replies.
const esc=value=>safeEvidenceText(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
 .replaceAll('"','&quot;').replaceAll("'",'&#39;');
const list=value=>Array.isArray(value)?value:[];
const present=(g,f)=>f.goalId===g.id&&f.version===g.version&&!['superseded','revision_requested'].includes(f.status)&&!f.partial;
const decisions={advance:'建议交采购核实',verify:'先补证据',hold:'暂缓推进'};
export function currentSelection(goal){
 const flow=goal?.flow,chain=flow?.evidenceChain;
 if(!flow?.plan?.dispatch?.muyajuProcess||flow.refreshNodes?.length||chain?.version!==goal.version)return;
 const node=flow.nodes?.find(n=>n.capability==='analysis.opportunity'&&n.status==='succeeded'&&n.runId);
 if(!node)return;
 const card=goal.artifacts?.find(f=>present(goal,f)&&f.runId===node.runId&&f.taskId===node.id&&node.artifactIds?.includes(f.id)&&
  Object.hasOwn(decisions,f.opportunity?.decision));
 if(!card||!list(chain.items).some(item=>item.id===card.id+'-1'))return;
 return card;
}
function heroFor(g){
 const plan=currentMainPlan(g);
 if(!plan)return;
 return g.artifacts.findLast(file=>present(g,file)&&file.imageJobId&&referencesPlan(file.selectionPlan,plan));
}

// A single, newly authorized generated main image may accompany a report.
// Never embed the reference, prior versions, third-party URLs or a cached
// preview after the operator revoked access to its material.
function pngUrl(blob){
 return new Promise((ok,fail)=>{
  const reader=new FileReader();
  reader.onload=()=>ok(reader.result);
  reader.onerror=fail;
  reader.readAsDataURL(blob);
 });
}
async function authorizedPicture(file,api){
 if(!file)return '';
 const result=await api('images/jobs/'+encodeURIComponent(file.imageJobId)+'/image',{responseType:'image'});
 if(result.blob?.type==='image/png'&&result.blob.size<=24*1024*1024)return pngUrl(result.blob);
 if(result.mime==='image/png'&&result.base64?.length<=32*1024*1024)return 'data:image/png;base64,'+result.base64;
 return '';
}

export async function selectionDocument(goal,{api}={}){
 const card=currentSelection(goal);
 if(!card)throw Error('任务结果已变化，请重新核对本轮证据链。');
 const published=evidenceFindings(goal),o=card.opportunity,scope=goal.flow.plan.dispatch.muyajuProcess;
 const byId=new Map(published.map(item=>[item.id,item]));
 const reviewed=['review','completed'].includes(goal.stage)?reviewedSelectionPlan(goal,card,byId):null;
 // Do not reintroduce stale or unreviewed copy via the generic findings list.
 // Older handoffs without a structured plan retain their original export.
 const planned=new Set(goal.artifacts.filter(f=>f.planning).map(f=>f.id));
 const items=o.handoff?published.filter(item=>!planned.has(item.id?.replace(/-\d+$/,''))||reviewed?.ids.has(item.id)):published;
 const hero=o.handoff&&!reviewed?null:heroFor(goal);
 const example=selectionExampleState(goal),legacy=legacyOpenSelection(goal);
 const readPicture=async file=>{
  try{
   const data=await authorizedPicture(file,api);
   if(data.startsWith('data:image/png;base64,iVBORw0KGgo')&&!/[^a-zA-Z0-9+/=]/.test(data.slice(22)))return data;
  }catch{/* A missing or revoked picture must stay omitted. */}
  return '';
 };
 const draft=draftSelectionExample(goal,example);
 const [picture,illustration]=await Promise.all([readPicture(hero),
  !legacy&&!draft&&example?.status==='succeeded'?readPicture({imageJobId:example.jobId}):'']);
 const pending=['queued','running'].includes(example?.status);
 const missingExample=pending||!!example?.jobId&&!illustration;
 const scene=legacy?'':draft?'<aside>构图示例尚未完成主体复核，暂不附图。</aside>':illustration?'<figure class="scenario"><img alt="内容方案示例图" src="'+illustration+'">'+
  '<figcaption>'+(example.subject?'所选商品 · '+esc(example.subject)+'。':'')+
  (example.visualReview?esc(exampleReviewLabel[example.visualReview]||'待核对画面主体')+'。':'')+
  'AI 生成的构图示例 · 非商品实拍。外观与使用条件待实物核对。</figcaption></figure>':
  pending?'<aside>导出时示例图还在生成。生成后可重新导出带图版本。</aside>':
  missingExample&&example.visualReview?'<aside>'+esc(exampleReviewLabel[example.visualReview]||'待核对画面主体')+'。本次保留文字方案。</aside>':
  missingExample?'<aside>本次未附示例图，请在工作台核对图片状态。</aside>':'';
 const missingPicture=!!hero&&!picture;
 const samples=/模拟数据|演示数据|仅供演示/.test(goal.text)||items.some(item=>item.sources.some(s=>/（模拟）|模拟采购回执/.test(s.title+s.location)));
 const qualitative=o.qualitative===true;
 const title=esc(scope.category||'商品')+(qualitative?'定性选品报告':'选品报告');
 const progress=researchProgress(goal);
 const decision=decisions[progress?.partial&&o.decision==='advance'?'verify':o.decision];
 const refs=[],identity=new Map();
 const linkTo=source=>{
  // The planning step numbers its own "ref-1", "ref-2" etc. These are
  // presentation offsets, not extra independent receipts.
  const location=source.location.replace(/ · 编号 ref-\d+$/,'');
  const key=JSON.stringify([source.title,location,source.quote,source.url,source.time]);
  if(!identity.has(key))identity.set(key,refs.push({...source,location}));
  const id=identity.get(key);
  return '<a class="ref" href="#r'+id+'" aria-label="查看依据 '+id+'">['+id+']</a>';
 };
 const unique=values=>[...new Set(list(values).map(esc).filter(Boolean))];
 const bullets=values=>'<ul>'+unique(values).map(text=>'<li>'+text+'</li>').join('')+'</ul>';
 const tagged=(text,item,pending='待核实')=>{
  const links=item?.sources.map(linkTo)||[];
  return '<p>'+esc(text)+(item?.pending||!links.length?' <mark>'+(links.length?pending:'待核实')+'</mark>':'')+' '+[...new Set(links)].join(' ')+'</p>';
 };
 const checks=qualitative?[]:list(o.crossChecks);
 const comparisons=checks.map((check,i)=>'<article>'+tagged(check.text,byId.get(card.id+'-'+(i+1)))+
  '<small>后续核查　'+esc(check.followUp)+'</small></article>').join('');
 const reasons=qualitative?'':list(o.reasons).map((reason,i)=>'<li>'+tagged(reason.text,byId.get(card.id+'-'+(checks.length+i+1)))+'</li>').join('');
 // Qualitative reports bind one published evidence item per direction.
 const directions=qualitative?list(o.directions):[];
 const route=d=>d.pathLabel?'<p><b>'+esc(d.pathLabel)+'</b>　'+esc(d.pathBasis)+'</p>':'';
 const detail=(label,value)=>value?'<p><b>'+esc(label)+'</b>　'+esc(value)+'</p>':'';
 const candidates=directions.map((d,i)=>{
  const evidence=byId.get(card.id+'-'+(i+1));
  return `<article><h3>${esc(d.priority)}　${esc(d.name)}</h3>${route(d)}<p>${esc(d.scenario)}</p>
   ${tagged('样本观察　'+d.observation,evidence,'假设待验证')}<p><b>可能的需求</b>　${esc(d.hypothesis)}</p>
   <p><b>其他解释</b>　${esc(d.alternative)}</p>
   ${detail('更简单的做法',d.simpler)}${detail('取舍理由',d.tradeoff)}${detail('独立复核',d.reviewReason)}</article>`;
 }).join('');
 const trials=directions.map(d=>`<article><h3>${esc(d.name)}</h3>${detail('建议负责',d.owner)}<p>${esc(d.test)}</p>
  <p><b>继续条件</b>　${esc(d.goWhen)}</p><p><b>停止条件</b>　${esc(d.stopWhen)}</p>
  ${detail('参考竞品',list(d.competitors).join('、'))}${detail('产品要求',d.requirement)}${detail('供给待核实项',d.supplyQuestion)}</article>`).join('');
 const brief=selectionBriefSections(o,reviewed);
 const briefNav=brief.map(s=>'<a href="#'+s.id+'">'+s.title+'</a>').join('');
 const plans=brief.map(s=>'<section class="plan" id="'+s.id+'"><h2>'+s.title+'</h2><aside>'+esc(s.note)+'</aside>'+
  s.rows.map(r=>'<article><h3>'+r.label+'</h3><div>'+(r.label==='形成内容方案'?scene:'')+bullets(r.lines)+'</div>'+'</article>').join('')+'</section>').join('');
 const sections=new Map();
 for(const item of items){
  if(item.id?.startsWith(card.id+'-'))continue;
  // Keep references navigable even when a section was shown in full above.
  if(reviewed?.ids.has(item.id)){
   const label='策划引用的产品资料';
   const group=sections.get(label)||{items:[],limits:[]};
   group.items.push(...item.sources.map(linkTo));
   sections.set(label,group);
   continue;
  }
  const label=esc(item.step)||'分析记录';
  const group=sections.get(label)||{items:[],limits:[]};
  group.items.push(tagged(item.conclusion,item));
  group.limits.push(...item.limitations);
  sections.set(label,group);
 }
 const findings=[...sections].map(([name,{items,limits}])=>'<article><h3>'+name+'</h3>'+[...new Set(items)].join('')+
  (limits.length?'<small>范围与限制　'+unique(limits).join(' ')+'</small>':'')+'</article>').join('');
 const sources=refs.map(({title,quote,location,time,url},index)=>'<article id="r'+(index+1)+'"><h3>['+(index+1)+']　'+esc(title)+'</h3><small>'+
  [location,time].filter(Boolean).map(esc).join('　')+
  (url?'　<a target="_blank" rel="noreferrer noopener" href="'+url.replaceAll('&','&amp;').replaceAll('"','&quot;')+'">查看来源网页 ↗</a>':'')+
  '</small><blockquote>'+esc(quote)+'</blockquote></article>').join('');
 const meeting=list(o.meeting);
 const opening=meeting.length?'<dl class="meeting">'+meeting.map(row=>
  '<dt>'+esc(row.label)+'</dt><dd>'+esc(row.value)+'</dd>').join('')+'</dl>':'<p class="briefing">'+esc(o.briefing)+'</p>';
 const summary=qualitative?
  `<strong class="choice">${progress?.partial?'依据待补充':'定性判断'}</strong>
  <h2>1. 选品建议</h2>${opening}<small>本次仅对所引样本作判断，不能据此外推市场规模或批准采购。</small>`:
  `<strong class="choice">${decision}</strong>
  <h2>${esc(o.direction)}</h2>${route(o)}<p>${esc(o.scenario)}</p>
  <h3>选品依据</h3><ol>${reasons}</ol>`;
 const head=`<div><small>选品评审　·　第 ${esc(goal.version)} 版　·　${esc(scope.priceBand||'目标价带待确认')}</small>
  <h1>${title}</h1>${summary}</div>`;
 const limits=`<h3>适用范围与限制</h3>${bullets(o.limits)}
 ${progress?'<h3>调研与复核记录</h3><p>'+esc(progress.status)+'</p>'+progress.rows.filter(([label])=>label!=='业务记忆').map(([label,value])=>'<p><b>'+esc(label)+'</b>　'+esc(value)+'</p>').join(''):''}`;
 const products=`<h3>我方现有商品</h3><p>${esc(o.ownFit)}</p>
 ${o.competitors?.length?'<h3>参考竞品</h3>'+bullets(o.competitors):qualitative?'<p>同场景替代品尚待核对，不能认定存在供给空白。</p>':''}`;
 const questions=qualitative?list(o.crossChecks).map(c=>'<p>'+esc(c.text)+'　'+esc(c.followUp)+'</p>').join(''):'';
 const html=`<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline';img-src data:;base-uri 'none';form-action 'none'">
<title>${samples?'模拟数据 · ':''}${title}</title><style>${style}</style></head>
<body><main>
${legacy?'<aside>原计划未限定经营品类，所列方向与主营范围尚待核实。原示例图仅保留在工作台。</aside>':''}
<header id="start"><strong>慕雅居　/　内部评审</strong><span>${samples?'模拟数据 · 仅供演示':'仅限本轮资料 · 分享前复核'}</span></header>
<section class="decision">${head}
${picture?'<figure><img alt="商品主图，发布前核对实物和图位" src="'+picture+'"><figcaption>'+esc(hero.sku)+' 主图　·　发布前请对照实物</figcaption></figure>':''}
</section>
${hero?'<aside>'+(picture?esc(hero.imageReport||'使用前核实款号、文字、配件和渠道规格。'):'本文件未附主图，请在工作台核对这张图片的读取权限和状态。')+'</aside>':''}
<nav>${qualitative?'<a href="#directions">候选方向</a><a href="#compare">替代方案</a><a href="#supply">打样验证</a><a href="#limits">判断边界</a>':'<a href="#compare">交叉核对</a><a href="#supply">采购交接</a>'}${briefNav}<a href="#analysis">员工汇报与策划</a><a href="#sources">依据原文（${refs.length}）</a></nav>
${qualitative?`<section id="directions"><h2>2. 候选方向</h2>${candidates||'<p>当前证据不足以提出具体方向。</p>'}</section>
<section id="compare"><h2>3. 与现有商品和替代品的比较</h2>${products}</section>
<section id="supply"><h2>4. 打样验证与供给核对</h2>${trials||'<p>没有通过逐款复核的方向。请先核对上面的暂缓理由，暂不安排打样或询价。</p>'}`:`<section id="compare"><h2>总控交叉核对</h2>
${comparisons||'<p>尚缺同款、同期、同口径的对照。不能把单一来源视为交叉验证。</p>'}
<p>同一底层数据可能出现在多张报表中。即使数值一致，仍需核对活动、退款与流量变化。</p>
${limits}</section>
<section id="supply"><h2>产品方向与采购交接</h2>
${o.decision!=='advance'?'<p><mark>暂不推进采购</mark> 以下内容用于补查。</p>':''}
${products}`}
${o.handoff||qualitative&&!trials?'':(qualitative?'':'<h3>拟验证的产品要求</h3>'+bullets(o.requirements))+'<h3>采购需核实</h3>'+bullets(o.supplyChecks)}
<p>这份报告仅记录建议与依据。下单、发布和实物验收须另行确认。</p></section>
${qualitative?`<section id="limits"><h2>5. 依据与判断边界</h2>${questions}${limits}</section>`:''}
${plans}
<section id="analysis"><h2>员工汇报与策划</h2><p>仅列出本轮已形成的结论。点击方括号内的编号查看原文。</p>${findings}</section>
<section id="sources"><h2>原始依据</h2><p>共 ${items.length} 条结论，按来源、位置、时间和引文去重后保留 ${refs.length} 条依据。原网页可能需要登录。</p>
${sources||'<p>尚无可公开的引文。</p>'}</section>
<a href="#start">返回选品判断 ↑</a>
</main></body></html>`;
 return {html,missingPicture,missingExample};
}

const style=`
*{box-sizing:border-box}body{margin:0;background:#f3f3f4;color:#20232b;font:14px/1.75 system-ui,"PingFang SC","Microsoft YaHei",sans-serif}
main{max-width:1000px;margin:24px auto;background:white;padding:32px 48px;border-radius:10px;overflow-wrap:anywhere}
header,nav{display:flex;align-items:center;flex-wrap:wrap;gap:8px 24px}
header{padding-bottom:16px;justify-content:space-between;border-bottom:1px solid #dcdde1}
header span,mark{background:#fff1e6;color:#954500;font-weight:500;padding:2px 8px;border-radius:4px}
h1,h2,h3,p,ul,ol,figure{margin:0}
h1{font-size:28px;line-height:36px;margin:8px 0 16px}h2{font-size:20px;line-height:28px;margin-bottom:12px}h3{font-size:16px;line-height:24px;margin-top:16px}
.choice{display:inline-block;color:#0052d9;background:#edf4ff;border-radius:4px;padding:4px 12px;margin-bottom:12px}
.briefing{white-space:pre-line}
section{padding:24px 0;border-top:1px solid #dcdde1}
.decision{border-top:none;display:flex;gap:32px;align-items:flex-start}
.decision>div{flex:1}figure{width:32%;text-align:center}img{width:100%;max-height:460px;object-fit:contain;border-radius:6px}
small,figcaption,aside{color:#535d6d;font-size:13px;line-height:22px}
aside,blockquote{background:#f7f8fa;border-radius:6px;padding:12px 16px;margin:8px 0 0;white-space:pre-line}
nav{margin:20px 0}a{color:#0052d9;text-underline-offset:3px}a.ref{white-space:nowrap;text-decoration:none;font-weight:600}
ul,ol{padding-left:20px}
.meeting{display:grid;grid-template-columns:minmax(6em,auto) 1fr;gap:9px 20px;margin:16px 0;padding:18px;background:#f5f8fd;border-left:3px solid #0052d9;border-radius:0 6px 6px 0}
.meeting dt{color:#435571;font-weight:600}.meeting dd{margin:0}.meeting dd:first-of-type{font-size:16px;font-weight:650;color:#133e82}
@media(max-width:600px){.meeting{display:block;padding:12px}.meeting dt:not(:first-child){margin-top:12px}}
@media print{.meeting{break-inside:avoid}.meeting dt,.meeting dd{break-inside:avoid}}
p,li{margin:8px 0}article{padding:8px 0 16px;scroll-margin:24px}
article+article{border-top:1px solid #f0f1f3}article:target{background:#eef6ff;outline:8px solid #eef6ff}
.plan figure.scenario{width:100%;max-width:none;margin:12px 0;break-inside:avoid}.scenario img{display:block;width:100%;height:auto;object-fit:contain}.scenario figcaption{margin:6px 0}.plan h3{color:#21416c}.plan li{white-space:pre-line}.plan article{display:grid;grid-template-columns:10em minmax(0,1fr);align-items:baseline;gap:10px}
.plan ul{margin:0}.plan article:last-child{padding-bottom:0}
@media(max-width:720px){.plan article{display:block}}
@media(max-width:720px){main{padding:16px 20px;margin:0}.decision{display:block}figure{max-width:320px;width:100%;margin:16px auto 0}h1{font-size:24px}}
@media print{.plan article{display:block;break-inside:auto}.plan li{break-inside:avoid}body{background:white}main{padding:0;margin:0}nav,main>a{display:none}h2,h3{break-after:avoid}article,figure,li{break-inside:avoid}.decision{display:flex}.decision figure{width:30%}article:target{background:transparent;outline:0}}
`;

// A customer copy is built from one frozen decision and its own sources.
// It never recollects data, dispatches a model or generates a paid image.
export function customerSelection(goal){
 const card=currentSelection(goal),o=card?.opportunity;
 if(!o||goal.paused||goal.runtimeAttention||legacyOpenSelection(goal)||!['review','completed'].includes(goal.stage)||
    !['draft','accepted'].includes(card.status)||o.qualitative&&!o.directions?.length)return;
 const facts=evidenceFindings(goal);
 if(/模拟数据|演示数据|仅供演示/.test(goal.text)||facts.some(f=>f.sources.some(s=>/（模拟）|模拟采购回执|模拟数据|仅供演示/.test(s.title+s.location+s.quote))))return;
 const items=new Map(facts.map(f=>[f.id,f]));
 const scope=goal.flow.plan.dispatch.muyajuProcess;
 const reviewed=reviewedSelectionPlan(goal,card,items);
 const partial=goal.flow.supervision?.verdict?.state==='partial';
 try{
  const report=customerBrief({o,scope,items,cardId:card.id,partial,reviewed});
  const example=selectionExampleState(goal);
  const canIllustrate=!report.held&&!partial&&example?.status==='succeeded'&&example.visualReview==='passed'&&
   !!example.jobId&&!draftSelectionExample(goal,example)&&(!example.subject||example.subject===report.subject);
  const plan=customerPlan({o,report,reviewed,partial,planning:goal.flow.plan.dispatch.planning});
  return {report,plan,cardId:card.id,jobId:canIllustrate?example.jobId:null};
 }catch{return;}
}


// One printable, offline companion to the three-page decision PDF. Text is
// always escaped, and only the approved PNG can be embedded as a data URL.
function contentDocument({report:b,plan:p},picture){
 const {draft}=p;
 const rows=(items,label,notes=[])=>items.length?items.map((s,i)=>
  '<div class="row"><b>'+esc(label(i))+'</b><div>'+esc(s)+(notes[i]?'<small>'+esc(notes[i])+'</small>':'')+'</div></div>'
 ).join(''):'<p class="empty">本轮没有已复核的此项内容，暂不制作。</p>';
 const block=(n,title,body)=>'<section><h2><span>0'+n+'</span>'+title+'</h2>'+body+'</section>';
 const detailNotes=draft&&p.detail.length===3?['首屏只讲一个购买问题，主体与实际选款一致。','标出拍摄条件，保留前后两段原始素材。','放大选项差别，给出不适用情况。']:[];
 const shotNotes=draft&&p.video.length===3&&!p.video.some(t=>/\d\s*(?:秒|s\b|:\d\d)/i.test(t))?['建议 0–3 秒 · 用场景提问，字幕点出操作难点。','建议 3–11 秒 · 同步讲解动作，注明测试条件，不剪掉失败片段。','建议 11–15 秒 · 以实物规格和适用限制收尾。']:[];
 const image=picture?'<figure><img alt="方形概念主图" src="'+picture+'"><figcaption>概念样图 · 非实物，发布前以同款实拍替换。</figcaption></figure>':'';
 const body=[
  block(1,'详情页逐屏策划',rows(p.detail,i=>'第 '+(i+1)+' 屏',detailNotes)),
  block(2,'主图',image+rows(p.main,i=>'构图 '+(i+1))),
  block(3,'SKU 选择',rows(p.sku,i=>'选款 '+(i+1),draft?['逐项核对规格、配件、适配范围和实际售价。未确认的组合不作为在售款。']:[])),
  block(4,'视频分镜',rows(p.video,i=>'镜头 '+(i+1),shotNotes)),
  block(5,'消费者答疑',rows(p.faq,i=>'问答 '+(i+1))),
  block(6,'待核实清单',rows(p.pending,i=>'□　'+(i+1)))
 ].join('');
 return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline';img-src data:;base-uri 'none';form-action 'none'">
<title>${esc(b.subject)} · 形成内容方案</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#eff4f2;color:#153643;font:15px/1.75 system-ui,"PingFang SC","Microsoft YaHei",sans-serif}
main{max-width:920px;margin:24px auto;padding:42px 50px;overflow-wrap:anywhere;background:#fff}
header,.row{display:flex;gap:14px}header{justify-content:space-between;color:#096c69;font-weight:600;flex-wrap:wrap}
h1,h2,p,figure{margin:0}h1{font-size:30px;line-height:1.4;margin:4px 0 10px}
aside{background:#113241;color:white;padding:24px 28px;margin:18px 0;border-radius:10px}
aside p{color:#bdece4}section{margin-top:30px;display:flow-root}h2{font-size:20px;padding-bottom:7px;border-bottom:2px solid #143b49}
h2 span{color:#087b74;padding-right:14px}b{flex:0 0 8em;color:#106863}.row,.empty{padding:12px 0;border-bottom:1px solid #dfe8e6}
small,figcaption,footer{display:block;color:#4b686d;font-size:13px;margin-top:6px}
figure{float:right;width:34%;margin:15px 0 0 20px}img{display:block;width:100%}footer{background:#e8f5f1;padding:12px 16px;margin-top:24px}
@media(max-width:620px){main{margin:0;padding:20px}.row{display:block}figure{float:none;margin:12px auto;width:90%}h1{font-size:23px}}
@page{size:A4;margin:16mm}@media print{body{font-size:10.5pt;background:white}main{margin:0;padding:0}h2{break-after:avoid}.row,figure,aside{break-inside:avoid}aside{border:1px solid #113241}aside,aside p{background:white;color:#113241}}
</style></head><body><main><header><span>慕雅居　/　形成内容方案</span><span>${esc(p.status)}</span></header>
<aside><p>${esc(b.subject)}　·　${esc(b.route)}</p><h1>${esc(b.name)}</h1>${draft?'以下是供回样和拍摄讨论的设想。实物、规格与效果尚待核实，请勿直接发布。':'按本轮确认的产品资料编排。发布前须复核适用条件和待核事项。'}</aside>
${rows(p.summary.map(r=>r[1]),i=>p.summary[i][0])}${body}
<footer>与同轮选品决策报告配套使用。竞品表现仅供对照，不能用来证明我方产品的功能或效果。</footer></main></body></html>`;
}

async function squareGraphic(report,jobId,api){
 const picture=await authorizedPicture({imageJobId:jobId},api);
 const {main}=await selectionVisuals({picture,subject:report.subject,headline:report.name,boundary:report.boundary});
 return main;
}

export async function customerDownload(goal,format,api){
 const data=customerSelection(goal);
 if(!data)throw Error('本轮首选方向、类目或引文尚未核实。请先查看内部评审报告。');
 const {report,jobId}=data;
 if(format==='pdf'){
  const {pages,textPages}=reportCanvases(report);
  return canvasPdf(pages,textPages);
 }
 if(format==='plan'){
  if(!data.plan)throw Error('本轮暂缓推进或内容策划尚未通过复核。');
  let picture='';
  if(jobId&&data.plan.main.length&&api){
   try{
    const url=await pngUrl(await squareGraphic(report,jobId,api));
    if(/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/=]+$/.test(url))picture=url;
   }catch{/* Revoked, missing or undecodable art must not block the written plan. */}
  }
  return new Blob([contentDocument(data,picture)],{type:'text/html;charset=utf-8'});
 }
 if(format!=='main'||!jobId)throw Error('本轮没有通过商品主体复核的概念图。');
 return squareGraphic(report,jobId,api);
}
