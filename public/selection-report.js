import {customerBrief,customerPlan} from './selection-customer.js';
import {reportCanvases} from './selection-layout.js';
import {canvasPdf} from './selection-pdf.js';
import {productImage,selectionVisuals} from './selection-visuals.js';
import {selectionExampleState,legacyOpenSelection,draftSelectionExample} from './selection-example.js';
import {selectionBriefSections,reviewedSelectionPlan} from './selection-brief.js';
import {researchProgress} from './research-progress.js';
import {currentMainPlan,referencesPlan,readableSelection} from './selection-design.js';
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

// Resolve each generated image through the workspace's current permissions.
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

// Retain useful observations even when the decision is to wait. Read only
// cited cells with an exact match in the same run. Never include browser
// handles, unrelated account columns, page bodies or another goal's work.
function stationNotes(goal){
 const rows=[];
 for(const n of goal.flow.nodes){
  if(n.capability!=='browser.investigate'||n.status!=='succeeded'||!n.runId)continue;
  const groups=new Map();
  const group=name=>{
   if(!groups.has(name))groups.set(name,{name,lines:new Set(),items:new Set()});
   return groups.get(name);
  };
  if(n.reportResearch?.runId===n.runId)for(const site of list(n.reportResearch.sites)){
   if(!site?.name)continue;
   const part=group(site.name);
   part.count=site.status==='skipped'?'本次未查':site.status==='pending'?'待取数':
    '已读 '+(Number.isSafeInteger(site.rows)?site.rows:0)+' 行'+(site.resumed?' · 续用已核对记录':'');
   for(const v of [site.summary,site.review])if(v)part.lines.add(esc(v));
  }
  for(const f of list(goal.artifacts)){
   const ob=f.browserObservation;
   if(!ob?.supervised||!ob.siteName||!present(goal,f)||!n.artifactIds?.includes(f.id)||f.taskId!==n.id||f.runId!==n.runId)continue;
   const part=group(ob.siteName);
   for(const [i,ref] of list(ob.citations).entries()){
    if(!Number.isSafeInteger(ref?.table)||!Number.isSafeInteger(ref?.row)||ref.table<1||ref.row<1)continue;
    const table=ob.tables?.[ref.table-1],head=table?.[0],cells=table?.[ref.row];
    if(!Array.isArray(head)||!Array.isArray(cells)||head.length!==cells.length||cells.join('\t')!==ob.quotes?.[i])continue;
    const values=head.flatMap((h,j)=>{
     if(!cells[j]&&cells[j]!==0||typeof h!=='string'||/联系|姓名|收货|电话|买家|地址|订单|手机|身份证|会员|用户|账号|密码|会话|密钥|cookie|token|标识|链接|网址|二维码|图片|URL/i.test(h)||
      !/商品|产品|宝贝|名称|标题|店铺|品牌|类目|分类|规格|型号|款号|SKU|日期|时间|上新|上架|成交|价格|价带|售价|单价|销量|销售|已售|支付|排名|排行|增速|环比|转化|搜索|人数|访客|评价数|件数|点击|指标/i.test(h))return [];
     return [esc(h)+' '+esc(cells[j])];
    });
    if(values.length)part.items.add((ob.sync?.clueOnly?'仅为线索　':'')+values.join('　'));
   }
  }
  for(const part of groups.values()){
   const items=[...part.items];
   rows.push('<article><h3>'+esc(part.name)+'　<small>'+esc(part.count||'本轮可核对的原文')+'</small></h3>'+
    [...part.lines].filter(Boolean).map(v=>'<p>'+v+'</p>').join('')+
    (items.length?'<details><summary>查看去重后的 '+items.length+' 条原始记录</summary><ol>'+items.map(s=>'<li>'+s+'</li>').join('')+'</ol></details>':'')+'</article>');
  }
  for(const gap of list(n.reportGaps))rows.push('<aside>'+esc(gap)+'</aside>');
 }
 return rows.length?'<section id="stations"><h2>各站取证结果</h2><p>行数按各站已读范围统计。上新数、榜单成交件数和商品页已售分别记录，不能相加。</p>'+rows.join('')+'</section>':'';
}
export async function selectionDocument(goal,{api,reading=false,includeConcepts=false}={}){
 const verified=currentSelection(goal);
 const card=verified||(reading&&readableSelection(goal));
 if(!card)throw Error('任务结果已变化，请重新核对本轮证据链。');
 const published=evidenceFindings(goal),o=card.opportunity,scope=goal.flow.plan.dispatch.muyajuProcess;
 const byId=new Map(published.map(item=>[item.id,item]));
 const reviewed=verified&&['review','completed'].includes(goal.stage)?reviewedSelectionPlan(goal,card,byId):null;
 // Do not reintroduce stale or unreviewed copy via the generic findings list.
 // Older handoffs without a structured plan retain their original export.
 const planned=new Set(goal.artifacts.filter(f=>f.planning).map(f=>f.id));
 const items=o.handoff?published.filter(item=>!planned.has(item.id?.replace(/-\d+$/,''))||reviewed?.ids.has(item.id)):published;
 const hero=!verified||o.handoff&&!reviewed?null:heroFor(goal);
 const example=selectionExampleState(goal),legacy=legacyOpenSelection(goal);
 const readPicture=async file=>{
  try{
   const data=await authorizedPicture(file,api);
   if(data.startsWith('data:image/png;base64,iVBORw0KGgo')&&!/[^a-zA-Z0-9+/=]/.test(data.slice(22)))return data;
  }catch{/* A missing or revoked picture must stay omitted. */}
  return '';
 };
 const pair=verified?[example,selectionExampleState(goal,'detail')].filter(Boolean):[];
 const delivery=includeConcepts&&selectionDelivery(goal);
 const canEmbed=item=>{
  if(item.kind==='detail'&&item.jobId&&item.jobId===example?.jobId)return false;
  if(reading||!draftSelectionExample(goal,item))return true;
  return delivery&&item.jobId&&(item.kind==='detail'?delivery.detailJobId:delivery.jobId)===item.jobId;
 };
 const [picture,...pictures]=await Promise.all([readPicture(hero),...pair.map(item=>
  !legacy&&!['uncertain','mismatch'].includes(item.visualReview)&&canEmbed(item)&&item.status==='succeeded'?readPicture({imageJobId:item.jobId}):'')]);
 const missingExample=!legacy&&pair.some((item,i)=>!pictures[i]&&canEmbed(item)&&
  (item.jobId||['queued','running','waiting','blocked','unavailable'].includes(item.status)));
 const scene=legacy||!pair.length?'':'<div class="artwork">'+pair.map((item,i)=>{
  const label=item.kind==='detail'?'商品详情页图 · 三屏长图':item.kind==='main'?'商品主图 · 1:1':'内容方案示例图';
  const draft=delivery?.conceptOnly||draftSelectionExample(goal,item);
  const review=item.visualReview?esc(exampleReviewLabel[item.visualReview]||'待核对画面主体')+'。':'';
  const caption=(item.subject?'所选商品 · '+esc(item.subject)+'。':'')+review+
   (draft?'仅供内部评审，暂不对外使用。':'')+'AI 生成的构图示例 · 非商品实拍。外观与使用条件待实物核对。';
  if(pictures[i])return '<figure class="scenario"><b>'+label+'</b><img alt="'+label+'" src="'+pictures[i]+'"><figcaption>'+caption+'</figcaption></figure>';
  if(item.status==='idle')return '';
  const notice=draft&&!canEmbed(item)?'构图示例尚未完成主体复核，暂不附图。':
   item.status==='waiting'?'主图生成后将以它为参考生成详情页图。':
   item.status==='blocked'?'需先取得本轮主图。':
   ['queued','running'].includes(item.status)?'示例图还在生成。生成后可重新查看或导出带图版本。':
   item.status==='unknown'?'上次生成结果未确认。请在核对用量后决定是否补图。':
   review+'本次未附示例图，请在工作台核对图片状态。';
  return '<aside><b>'+label+'</b><br>'+notice+'</aside>';
 }).join('')+'</div>';
 const missingPicture=!!hero&&!picture;
 const samples=/模拟数据|演示数据|仅供演示/.test(goal.text)||items.some(item=>item.sources.some(s=>/（模拟）|模拟采购回执/.test(s.title+s.location)));
 const qualitative=o.qualitative===true;
 const title=esc(scope.category||'商品')+(qualitative?'定性选品报告':'选品报告');
 const progress=researchProgress(goal);
 const station=reading?stationNotes(goal):'';
 const gap=qualitative&&(o.decision==='hold'||!verified||!list(o.directions).length);
 const issues=gap?[...new Set([goal.flow.supervision?.verdict?.reason,...list(goal.flow.supervision?.verdict?.issues).map(i=>i?.message||i?.reason||i)].filter(Boolean))]:[];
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
 const brief=verified?selectionBriefSections(o,reviewed):[];
 const briefNav=brief.map(s=>'<a href="#'+s.id+'">'+s.title+'</a>').join('');
 const plans=brief.map(s=>'<section class="plan" id="'+s.id+'"><h2>'+s.title+'</h2><aside>'+esc(s.note)+'</aside>'+
  s.rows.map(r=>'<article><h3>'+r.label+'</h3><div>'+(r.label==='形成内容方案'?scene:'')+bullets(r.lines)+'</div>'+'</article>').join('')+'</section>').join('');
 const sections=new Map();
 for(const item of items){
  if(item.id?.startsWith(card.id+'-')&&(!qualitative||directions.length))continue;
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
  `<strong class="choice">${gap?'暂缓打样 · 依据待补充':progress?.partial?'依据待补充':'定性判断'}</strong>
  <h2>1. 选品建议</h2>${opening}${gap?'<aside><b>本轮需要补什么</b>'+(
   issues.length?bullets(issues):'<p>核对商品名称、原始引文及可比规格，再判断是否打样。</p>')+
   '<p>核实前保留现有记录，不安排采购或生成商品图。</p></aside>':''}<small>本次仅对所引样本作判断，不能据此外推市场规模或批准采购。</small>`:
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
<nav>${station?'<a href="#stations">各站取证</a>':''}${qualitative?'<a href="#directions">候选方向</a><a href="#compare">替代方案</a><a href="#supply">打样验证</a><a href="#limits">判断边界</a>':'<a href="#compare">交叉核对</a><a href="#supply">采购交接</a>'}${briefNav}<a href="#analysis">员工汇报与策划</a><a href="#sources">依据原文（${refs.length}）</a></nav>
${station}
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
 return {html,missingPicture,missingExample,...(reading?{
  body:html.slice(html.indexOf('<body>')+6,html.lastIndexOf('</body>')),
  css:style.replaceAll('body{',':host{'),pictures:pair.map((e,i)=>[e.jobId,pictures[i]]).filter(([id])=>id)
 }:{})};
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
details{margin:12px 0;border-left:2px solid #c4e2dc;padding:0 12px}summary{color:#066963;cursor:pointer;font-weight:600}details li{padding:7px 0;border-bottom:1px solid #e6eeea}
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
.artwork{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(240px,100%),1fr));gap:18px;align-items:start}
.artwork:empty{display:none}.artwork .scenario b{display:block;text-align:left;color:#146962;margin:0 0 10px}
.plan figure.scenario{width:100%;max-width:none;margin:12px 0;break-inside:avoid}.scenario img{display:block;width:100%;height:auto;max-height:none;object-fit:contain}.scenario figcaption{margin:6px 0}.plan h3{color:#21416c}.plan li{white-space:pre-line}.plan article{display:grid;grid-template-columns:10em minmax(0,1fr);align-items:baseline;gap:10px}
.plan ul{margin:0}.plan article:last-child{padding-bottom:0}
@media(max-width:720px){.plan article{display:block}}
@media(max-width:720px){main{padding:16px 20px;margin:0}.decision{display:block}figure{max-width:320px;width:100%;margin:16px auto 0}h1{font-size:24px}}
@media print{.plan article{display:block;break-inside:auto}.plan li{break-inside:avoid}body{background:white}main{padding:0;margin:0}nav,main>a{display:none}h2,h3{break-after:avoid}article,figure,li{break-inside:avoid}.decision{display:flex}.decision figure{width:30%}article:target{background:transparent;outline:0}}
`;

// A customer copy is built from one frozen decision and its own sources.
// It never recollects data, dispatches a model or generates a paid image.
export function customerSelection(goal){return decisionCopy(goal,false);}
// The discussion can deliver an internal concept edition even when a
// customer copy must omit artwork. The concept edition cannot be used to
// promote a sample into a reviewed decision or authorize public use.
export function selectionDelivery(goal){return decisionCopy(goal,false,true);}
function decisionCopy(goal,internal,concepts=false){

 const card=currentSelection(goal),o=card?.opportunity;
 if(!o||goal.paused||goal.runtimeAttention||legacyOpenSelection(goal)||!['review','completed'].includes(goal.stage)||
    !['draft','accepted'].includes(card.status)||o.qualitative&&!o.directions?.length)return;
 const facts=evidenceFindings(goal);
 const simulation=/模拟数据|演示数据|仅供演示/.test(goal.text)||facts.some(f=>f.sources.some(s=>/（模拟）|模拟采购回执|模拟数据|仅供演示/.test(s.title+s.location+s.quote)));
 if(simulation&&!internal)return;
 const items=new Map(facts.map(f=>[f.id,f]));
 const scope=goal.flow.plan.dispatch.muyajuProcess;
 const reviewed=reviewedSelectionPlan(goal,card,items);
 const partial=goal.flow.supervision?.verdict?.state==='partial';
 try{
  const report=customerBrief({o,scope,items,cardId:card.id,partial,reviewed});
  const main=selectionExampleState(goal),detail=selectionExampleState(goal,'detail');
  const eligible=item=>{
   if(report.held||item?.status!=='succeeded'||!item.jobId||item.subject&&item.subject!==report.subject||
      ['uncertain','mismatch'].includes(item.visualReview))return false;
   if(!partial&&item.visualReview==='passed'&&!draftSelectionExample(goal,item))return true;
   // Only a current, explicitly identified model output may be attached as
   // an unverified concept. Never fill in an unknown product from its category.
   return (internal||concepts)&&item.kind&&item.subject&&item.subject===report.subject&&
    ['passed','unavailable'].includes(item.visualReview);
  };
  const jobId=eligible(main)?main.jobId:null;
  const detailJobId=jobId&&eligible(detail)&&detail.jobId!==jobId?detail.jobId:null;
  const unchecked=!!(jobId&&main.visualReview!=='passed'||detailJobId&&detail.visualReview!=='passed');
  const conceptOnly=!!jobId&&(partial||unchecked);
  if(conceptOnly)report.internal=unchecked?'内部评审 · 画面主体待核':'内部评审 · 样本待补证';
  if(internal)report.internal=simulation?'模拟数据 · 仅供演示':report.internal||'内部评审';
  const plan=customerPlan({o,report,reviewed,partial,planning:goal.flow.plan.dispatch.planning});
  return {report,plan,cardId:card.id,jobId,detailJobId,paired:main?.kind==='main',conceptOnly};
 }catch{return;}
}


// One printable, offline companion to the three-page decision PDF. Text is
// always escaped. The selected edition determines which PNGs can be embedded.
function contentDocument({report:b,plan:p},picture,detail){
 const {draft}=p;
 const caution=b.internal?'仅用于内部评审，发布前须核对商品主体、实际规格与适用条件。':'发布前须以同款实物核对。';
 const rows=(items,label,notes=[])=>items.length?items.map((s,i)=>
  '<div class="row"><b>'+esc(label(i))+'</b><div>'+esc(s)+(notes[i]?'<small>'+esc(notes[i])+'</small>':'')+'</div></div>'
 ).join(''):'<p class="empty">本轮没有已复核的此项内容，暂不制作。</p>';
 const block=(n,title,body)=>'<section><h2><span>0'+n+'</span>'+title+'</h2>'+body+'</section>';
 const detailNotes=draft&&p.detail.length===3?['首屏只讲一个购买问题，主体与实际选款一致。','标出拍摄条件，保留前后两段原始素材。','放大选项差别，给出不适用情况。']:[];
 const shotNotes=draft&&p.video.length===3&&!p.video.some(t=>/\d\s*(?:秒|s\b|:\d\d)/i.test(t))?['建议 0–3 秒 · 用场景提问，字幕点出操作难点。','建议 3–11 秒 · 同步讲解动作，注明测试条件，不剪掉失败片段。','建议 11–15 秒 · 以实物规格和适用限制收尾。']:[];
 const illustrated=(url,alt,copy)=>{
  if(!url)return copy;
  const caption=esc(b.subject)+' · AI 概念图，非商品实拍。'+caution;
  return '<div class="illustration"><figure><img alt="'+alt+'" src="'+url+'"><figcaption>'+caption+
   '</figcaption></figure><div>'+copy+'</div></div>';
 };
 const body=[
  block(1,'详情页逐屏策划',illustrated(detail,'商品详情页图 · 三屏长图',rows(p.detail,i=>'第 '+(i+1)+' 屏',detailNotes))),
  block(2,'主图',illustrated(picture,'方形概念主图',rows(p.main,i=>'构图 '+(i+1)))),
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
.illustration{display:grid;grid-template-columns:minmax(0,40%) minmax(0,1fr);gap:22px;margin-top:16px;align-items:start}
.illustration .row{display:block;padding:0 0 12px;margin-bottom:12px}.illustration b{display:block;margin-bottom:4px}
figure{margin:0}img{display:block;width:100%;height:auto;object-fit:contain}footer{background:#e8f5f1;padding:12px 16px;margin-top:24px}
@media(max-width:620px){main{margin:0;padding:20px}.row,.illustration{display:block}figure{margin:12px auto 20px;width:100%}h1{font-size:23px}}
@page{size:A4;margin:16mm}@media print{body{font-size:10.5pt;background:white}main{margin:0;padding:0}h2{break-after:avoid}.illustration{display:block}.illustration figure{width:37%;float:right;margin:0 0 16px 20px}.row,figure,aside{break-inside:avoid}aside{border:1px solid #113241}aside,aside p{background:white;color:#113241}}
</style></head><body><main><header><span>慕雅居　/　形成内容方案</span><span>${b.internal?esc(b.internal)+'　/　':''}${esc(p.status)}</span></header>
<aside><p>${esc(b.subject)}　·　${esc(b.route)}</p><h1>${esc(b.name)}</h1>${draft?'以下是供回样和拍摄讨论的设想。实物、规格与效果尚待核实，请勿直接发布。':'按本轮确认的产品资料编排。发布前须复核适用条件和待核事项。'}</aside>
${b.artNotice?'<p class="empty">'+esc(b.artNotice)+'</p>':''}${rows(p.summary.map(r=>r[1]),i=>p.summary[i][0])}${body}
<footer>与同轮选品决策报告配套使用。竞品表现仅供对照，不能用来证明我方产品的功能或效果。</footer></main></body></html>`;
}

async function squareGraphic(report,jobId,api){
 const picture=await authorizedPicture({imageJobId:jobId},api);
 const {main}=await selectionVisuals({picture,subject:report.subject,headline:report.name,boundary:report.boundary});
 return main;
}

// Workbench and PDF share the same drawing commands and image permissions.
// During one read, reuse only PNGs fetched in that read. Never persist a data URL.
async function reportArt(data,api,pictures){
 const art={},urls={};
 await Promise.all([['main',data.jobId],['detail',data.detailJobId]].map(async([role,id])=>{
  if(!id||!api&&!pictures)return;
  try{
   const url=pictures?pictures.get(id):await authorizedPicture({imageJobId:id},api);
   const img=await productImage(url);
   if(data.paired&&Math.abs(img.naturalWidth-img.naturalHeight*(role==='main'?1:9/16))>1)return;
   urls[role]=url;art[role]=img;
  }catch{/* A failed or revoked image does not invalidate the text. */}
 }));
 const missing=[data.jobId&&!art.main&&'商品主图',data.detailJobId&&!art.detail&&'商品详情页图'].filter(Boolean);
 if(missing.length)data.report.artNotice=missing.join('、')+'未能载入。请在工作台核对图片和读取权限，再重新打开报告。';
 return {art,urls};
}

// The reading copy may carry explicitly labelled internal concepts. It
// never relaxes the customer-facing export criteria.
export async function readingPages(goal,{pictures,api}){
 const data=decisionCopy(goal,true);
 if(!data)return;
 const {art}=await reportArt(data,api,pictures&&new Map(pictures));
 return reportCanvases(data.report,undefined,art);
}
export async function customerDownload(goal,format,api){
 return renderDownload(customerSelection(goal),format,api);
}
export async function deliveryDownload(goal,format,api){
 return renderDownload(selectionDelivery(goal),format,api);
}
async function renderDownload(data,format,api){
 if(!data)throw Error('本轮首选方向、类目或引文尚未核实。请先查看内部评审报告。');
 const {report,jobId,detailJobId}=data;
 if(format==='pdf'){
  const {art}=await reportArt(data,api);
  const {pages,textPages}=reportCanvases(report,undefined,art);
  return canvasPdf(pages,textPages);
 }
 if(format==='plan'){
  if(!data.plan)throw Error('本轮暂缓推进或内容策划尚未通过复核。');
  let picture='',detail='';
  if(data.paired){
   // The generated pair is bound to the chosen product. The presence of
   // supporting copy for a particular shot is not a second image grant.
   const {urls}=await reportArt(data,api);
   picture=urls.main;detail=urls.detail;
  }else if(jobId&&data.plan.main.length&&api){
   try{
    const url=await pngUrl(await squareGraphic(report,jobId,api));
    if(/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/=]+$/.test(url))picture=url;
   }catch{/* Older tasks retain the original square cover. */}
  }
  return new Blob([contentDocument(data,picture,detail)],{type:'text/html;charset=utf-8'});
 }
 if(!['main','detail'].includes(format)||!(format==='main'?jobId:detailJobId))throw Error('本轮没有通过商品主体复核的概念图。');
 if(data.paired){
  const {urls}=await reportArt({...data,jobId:format==='main'?jobId:null,detailJobId:format==='detail'?detailJobId:null},api);
  if(!urls[format])throw Error('图片暂不可用，请核对本轮图片和读取权限。');
  const bytes=Uint8Array.from(atob(urls[format].split(',')[1]),c=>c.charCodeAt(0));
  return new Blob([bytes],{type:'image/png'});
 }
 return squareGraphic(report,jobId,api);
}
