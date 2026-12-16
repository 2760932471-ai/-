// Render only the public findings and the entirely synthetic case inputs.
// Do not serialize runtime objects, model prompts or any workspace state.
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {evidenceMarkdown} from '../../../public/evidence-chain.js';
import {readBusinessTable} from '../../../public/business-csv.js';
import {supervisorVersion} from '../../../public/deliberation.js';
import {estimate,estimateBalance,period,prior,sampleFacts} from './data.mjs';
import {cardFor} from './verify.mjs';

const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const get=(name,format='utf8')=>readFile(new URL(name,import.meta.url),format);
const decisions={advance:'建议打样核实',verify:'先补证据',hold:'暂缓打样'};
const status=d=>'<span class="tag '+d+'">'+decisions[d]+'</span>';
const tableLink=(index,text)=>'<button type="button" class="link" data-table="'+index+'">'+esc(text)+' <span aria-hidden="true">↗</span></button>';
const findingLink=(index,text)=>'<button type="button" class="link" data-jump="'+index+'">'+esc(text)+' <span aria-hidden="true">→</span></button>';
const title=(id,label,sub)=>'<h2><span class="num">'+id+'</span>'+label+'</h2><p class="sub">'+sub+'</p>';
function evidence(items,files){
 return items.map((item,i)=>{
  const sources=item.sources.map(ref=>{
   const index=files.findIndex(f=>f.name===ref.title);
   const n=index===-1?sampleFacts.facts.indexOf(ref.quote)+2:ref.location.match(/第 (\d+) 行/)?.[1];
   const label=index===-1?'模拟采购回执 MYJ-11':ref.title.replace('（模拟）.csv','')+' · 第 '+n+' 行';
   return `<div class="source"><button type="button" class="link" data-table="${index}" data-line="${n||0}">${esc(label)} <span aria-hidden="true">↗</span></button>
   <p>${esc(ref.quote)}</p>${n?'<small>'+esc(ref.location.split(' 行 · ').at(-1))+'</small>':''}</div>`;
  }).join('');
  return `<details class="finding" id="finding-${i}"><summary><small>${String(i+1).padStart(2,'0')}　${esc(item.step)} · ${item.sources.length} 处引用</small>
   <b>${esc(item.conclusion)}</b></summary><div class="inside">${sources}
   <div class="bounds"><strong>适用范围</strong>${item.limitations.map(s=>'<p>'+esc(s)+'</p>').join('')}</div></div></details>`;
 }).join('');
}
function printAppendix(items,files){
 const citations=items.flatMap(item=>item.sources);
 const groups=[...files.map(f=>f.name),sampleFacts.source];
 return groups.map(name=>{
  const lines=new Map();
  for(const ref of citations){
   if(ref.title===name)lines.set(Number(ref.location.match(/第 (\d+) 行/)[1]),ref.quote);
   if(ref.location===name)lines.set(sampleFacts.facts.indexOf(ref.quote)+2,ref.quote);
  }
  return '<article><b>'+esc(name.replace('（模拟）.csv',''))+'</b>'+
   [...lines].sort(([a],[b])=>a-b).map(([i,s])=>'<p>第 '+i+' 行　'+esc(s)+'</p>').join('')+'</article>';
 }).join('');
}
function sheets(files){
 return [...files,{name:sampleFacts.source,csv:'款号,模拟回执内容\n'+sampleFacts.facts.map(s=>'M11,'+s).join('\n')}].map(({name,csv},i)=>{
  const t=readBusinessTable(csv);
  return `<template id="table-${i===files.length?-1:i}"><h3>${esc(name)}</h3><div class="table-wrap" tabindex="0"><table>
   <thead><tr><th scope="col">行</th>${t.header.map(s=>'<th scope="col">'+esc(s)+'</th>').join('')}</tr></thead><tbody>${t.rows.map((row,n)=>
    '<tr data-tr="'+(n+2)+'"><th scope="row">'+(n+2)+'</th>'+row.map(s=>'<td>'+esc(s)+'</td>').join('')+'</tr>').join('')}
   </tbody></table></div><p>仅为流程演示编制。表头计第 1 行，保留筛选前行序。</p></template>`;
 }).join('');
}


function collaboration(exhibit){
 if(!exhibit)return '';
 const entries=[
  ['试跑上架','新岗位已上架','总控发现现有方法只能分析款式，无法按型号确认装箱范围。',exhibit.source,
   '试跑「'+exhibit.skill+'」',exhibit.first,'通过独立复核，在当前空间新增「'+exhibit.name+'」。'+exhibit.scope+'。'],
  ['再次交办','已有岗位已复用','第二次提出相同的问题，工作台从当前空间查找可用的岗位和方法。',exhibit.source,
   '交给「'+exhibit.reused+'」',exhibit.first,'重新核对本次清单。两次任务合计保留一个新岗位和一个新技能。'],
  ['清单缺失','等待补证','把同一款花洒的配件栏改成“未注明”，看历史经验能否代替原始依据。','M11 手持花洒，装箱内容未注明。',
   '核对当前清单',exhibit.missing,'停止重复查询。请采购补充对应型号的装箱清单，不能沿用上次的结论。'],
  ['主动观察','等待经营者确认','关注方向为“'+exhibit.focus+'”。新资料里出现消费者关于软管的询问。',exhibit.source,
   '只观察时记录问题，自动立项时重新查证',exhibit.followup,'复用「'+exhibit.reused+'」核对清单。系统只交付建议，商品说明保持原样。']
 ];
 const controls=entries.map(([name],i)=>'<button type="button" data-scenario="'+i+'" aria-pressed="'+(i===0)+'">'+name+'</button>').join('');
 const panels=entries.map(([,outcome,context,original,act,review,decision],i)=>
  '<div class="case" data-scenario-panel="'+i+'" '+(i?'hidden':'')+'><div class="case-heading"><span class="tag '+(i<2?'advance':'')+'">'+
  esc(outcome)+'</span><strong>'+esc(act)+'</strong></div><p>'+esc(context)+'</p><div class="compared"><div><b>本次资料</b>'+
  esc(original)+'</div><div><b>独立复核</b>'+esc(review)+'</div></div><p><strong>处理结果</strong>　'+esc(decision)+'</p></div>').join('');
 return '<section id="collaboration" class="chapter">'+title('05','总控怎样处理新问题','配件核对 · 模拟资料与模型回放，展示工作台实际运行的结果。')+
  '<h3>'+esc(exhibit.decision)+'</h3><div class="choices" role="group" aria-label="切换协作情形">'+controls+'</div>'+
  '<div aria-live="polite">'+panels+'</div></section>';
}

export async function renderReport(result,checks,counts,exhibit){
 const {goal,files,visual}=result;
 const o=cardFor(goal).opportunity,items=goal.flow.evidenceChain.items;
 const {supervision,plan}=goal.flow;
 const txt=async f=>get(f);
 const [client,css,theme,logo,white,hero]=await Promise.all([txt('report-ui.js'),txt('report.css'),txt('../../../public/style.css'),
  txt('../../../public/favicon.svg'),get('white.png','base64'),get('hero.png','base64')]);
 const hash=createHash('sha256').update(client).digest('base64');
 const source=label=>files.findIndex(x=>x.name.includes(label));
 const rows=label=>readBusinessTable(files[source(label)].csv).rows;
 const sales=(sku,when)=>Number(rows('达摩盘').find(row=>row[1]===sku&&row[2]===when)[4]);
 const a=sales('A17',period),b=sales('B26',period),oldA=sales('A17',prior),oldB=sales('B26',prior);
 const searches=rows('搜索词');
 const find=(label,match='')=>items.findIndex(x=>x.step.includes(label)&&x.conclusion.includes(match));
 const steps=goal.flow.nodes.map(n=>{
  const target=items.findIndex(item=>item.step===n.title);
  const link=target>=0?findingLink(target,n.title):'<a href="#decision" class="link">'+esc(n.title)+' ↑</a>';
  return '<li>'+link+'<span>'+esc(n.assignment.employeeName)+'</span></li>';
 }).join('');
 const sourceName=f=>esc(f.name.replace('（模拟）.csv',''));
 const summary=(sku,label,now,before,code)=>`<tr><th scope="row">${findingLink(find('市场趋势',sku),sku+' '+label)}</th>
   <td>¥${rows('达摩盘').find(row=>row[1]===sku)[3]}</td><td class="paired">${before} <span>→</span> <strong>${now}</strong></td>
   <td><div class="plot"><span class="bar" style="width:${now/Math.max(a,b)*100}%"></span></div></td>
   <td><strong>+${Math.round(1000*(now-before)/before)/10}%</strong></td><td>${code}</td></tr>`;
 const controls=checks.map((check,i)=>`<button type="button" data-show="${i}" aria-pressed="${!i}">${esc(check.name)}</button>`).join('');
 const outcomes=checks.map((check,i)=>`<div class="case" data-case="${i}" ${i?'hidden':''}>
   <div class="case-heading">${status(check.decision)}<strong>${esc(check.note)}</strong></div>
   <div class="compared">${check.readings.map(r=>`<div><small>${esc(r.name)}</small><b>${esc(r.value)}</b><span>${esc(r.range)}</span></div>`).join('')}</div>
   <p>${esc(check.reason)}</p>
   <div class="review-details">
    <div><b>员工异议</b><p>${esc(plan.dispatch.proposal.objection)} ${esc(check.answer)}</p></div>
    <div><b>独立复核 · ${check.state==='enough'?'依据足够':'尚需补证'}</b><p>${esc(check.review)} ${esc(check.stopReason||'')}</p></div>
   </div></div>`).join('');
 const scheme=goal.artifacts.filter(r=>r.planning);
 const costs={retail:'试售价',landed:'含包到仓',shipping:'出库履约',channel:'平台费用',returns:'售后预留',marketing:'获客费用',required:'目标结余'};
 const inputs=Object.entries(costs).map(([key,name])=>`<label>${name}<span><em>¥</em><input name="${key}" aria-label="${name}" type="number" value="${estimate[key]}" min="0" max="9999" step="0.01" required inputmode="decimal"></span></label>`).join('');
 const file='# 慕雅居选品演示 · 手持花洒\n\n模拟数据。来自工作台自动回放，未登录商家后台，未经过实物测试。所有金额仅为测算。\n\n'+
  o.briefing+'\n\n'+evidenceMarkdown({...goal,id:'MYJ-DEMO-11'});
 const html=`<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; img-src data:; form-action 'none'; base-uri 'none'">
<title>慕雅居 · 花洒选品报告（模拟数据）</title>
<style>${theme.match(/^:root\s*\{[^}]*\}/m)[0]}
${css}</style></head>
<body>
<header class="top"><div class="wrap">
 <a class="brand" href="#decision">${logo}<strong>慕雅居</strong><span>选品报告</span></a><span class="tag demo">模拟数据</span>
 <nav aria-label="报告章节"><a href="#decision">选品结论</a><a href="#compare">交叉核对</a><a href="#costs">采购测算</a><a href="#creative">产品策划</a><a href="#proof">证据链</a>${exhibit?'<a href="#collaboration">总控协作</a>':''}</nav>
 <button class="secondary" type="button" id="print">打印报告</button>
 </div></header>
<main class="wrap">
 <section id="decision" class="chapter">
  <div class="opening">
   <div class="brief">
    <div class="meta"><b>天猫 · 手持花洒</b><span>目标价带 ¥99–199</span><span>2026.11.17 – 11.30</span></div>
    <h1>先打样可拆面盖花洒</h1>
    <p class="lead">保留现有三挡款 M10。先验证新品能否让用户洗到花洒内侧，以及反复拆装后能否保持密封。</p>
    <div class="score"><div><strong>${a}<small> 件</small></strong><span>A17 后一周销量</span></div>
      <div><strong>2<small> / 5 条</small></strong><span>评价提及清洁问题</span></div>
      <div><strong>¥${estimateBalance()}<small> / 件</small></strong><span>假设费用下的结余</span></div>
    </div>
    <h3>为什么不追销量更高的三挡款</h3>
    <p>三挡款 B26 后一周卖出 ${b} 件，功能与 M10 重合。可拆款 A17 比上期多卖了 ${a-oldA} 件，面盖可拆，正好对应两条清洁反馈。先试这个差异点。</p>
    <div class="actions"><a class="primary" href="#compare">核对选品依据 <span>↓</span></a>${findingLink(find('消费者洞察','清洁或水垢'),'看消费者原话')}</div>
   </div>
   <figure class="visual">
    <button id="zoom" type="button" aria-label="放大主图"><img id="hero" alt="象牙白可拆面盖手持花洒，3:4 带字主图样稿" src="data:image/png;base64,${hero}">
     <img id="white" hidden alt="象牙白可拆面盖手持花洒，1:1 白底概念稿" src="data:image/png;base64,${white}"></button>
    <figcaption><button type="button" data-view="hero" aria-pressed="true">带字竖图</button><button type="button" data-view="white" aria-pressed="false">白底方图</button><a id="save-picture" href="#" download>下载样稿 ↓</a></figcaption>
   </figure>
  </div>
  <aside class="scope"><b>演示范围</b><p>6 份模拟表由工作台实际处理，分析模型使用本地规则回放，图片为 AI 概念稿。未登录商家后台，未核实实物。所有结论只适用于本案例。</p></aside>
 </section>
 <section id="compare" class="chapter">
  ${title('01','两款商品，三类证据','上期为 11 月 17–23 日，本期为 11 月 24–30 日。窗口等长，销量按件计。')}
  <div class="table-wrap summary-table"><table><thead><tr><th>竞品样本</th><th>标价</th><th>上期 → 本期</th><th>本期销量</th><th>变化</th><th>搜索人数</th></tr></thead><tbody>
  ${summary('A17','可拆款',a,oldA,searches[0][2])}${summary('B26','三挡款',b,oldB,searches[1][2])}</tbody></table></div>
  <p class="caption">搜索人数对应「可拆洗花洒」和「三挡花洒」，只说明词的热度。排除价带外的 799 元套装和非花洒类目记录。${tableLink(source('达摩盘'),'看筛选前数据')}</p>
  <div class="judgements">
   <article><b>趋势</b><p>三挡款的搜索人数和销量更高，可拆款的销量变化更快。两周数据尚不足以判断持续增长，需回查活动和流量。</p>${tableLink(source('搜索词'),'搜索原词')}</article>
   <article><b>款式</b><p>M10 面盖固定，已有三挡。监测到 A17 和 B26 两种上新方向。未附真实商品链接，需再核对实物、成交价和配件。</p>${tableLink(source('边界 BI'),'对标店铺')}</article>
   <article><b>体验</b><p>5 条使用评价中有 2 条提到内侧清洁，1 条偏好切换挡位。另有 2 条购前提问，已剔除 1 条重复评价。</p>${tableLink(source('评价与问答'),'原始反馈')}</article>
  </div>
  <h3>换一组数据，总控还会推荐吗</h3>
  <p class="caption"><b>本次停止条件</b>　${esc(supervision.finishWhen)}</p>
  <p class="caption">以下是同一任务在不同输入下的实际校验结果。两张表可能共用底层交易数据，数值一致也不能证明热销。</p>
  <div class="choices" role="group" aria-label="切换核对情形">${controls}</div>
  <div aria-live="polite">${outcomes}</div>
  <div class="alternatives">${checks.slice(1).map(c=>'<p><b>'+esc(c.name)+' · '+decisions[c.decision]+'</b>　'+esc(c.note)+'</p>').join('')}</div>
 </section>
 <section id="costs" class="chapter">
  ${title('02','多少钱可以做','按单件测算，可直接调整金额。所有数值均为演示假设，真实报价、起订量和交期仍需采购核实。')}
  <form id="budget"><div class="cost-grid">${inputs}<button type="reset" class="secondary">还原假设</button></div>
   <div class="calculation" aria-live="polite"><div><small>单件结余</small><strong id="balance">¥${estimateBalance()}</strong></div>
    <div><small>可接受的到仓价上限</small><strong id="ceiling">¥${estimateBalance()+estimate.landed-estimate.required}</strong></div>
    <div><strong id="cost-result"></strong><p id="formula"></p></div></div>
  </form>
  <p class="caption">结余未扣税费、固定人力和仓租，不能作为净利润。平台费用按示例固定金额计算。试售价移出 ¥99–199 时需重新筛选市场样本。</p>
  <h3>采购拿样后，按这三项决定去留</h3>
  <ol class="checklist">
   <li><strong>清洗与复装</strong><p>在同一水压下，与 M10 对照清洗时间、可触及范围和复装渗漏。只要复装后渗水，暂停推进并复查密封。</p></li>
   <li><strong>挡位取舍</strong><p>让偏好三挡的使用者试用单模式样品，记录是否愿为可拆洗换款。如仍依赖多挡，保留 M10，改评多挡可拆版本。</p></li>
   <li><strong>交付条件</strong><p>核实同规格到仓价、最小起订量、补货周期、软管接口和包装清单。费用或起订量无法承受时先重新询价。</p></li>
  </ol>
 </section>
 <section id="creative" class="chapter">
  ${title('03','从采购回执到产品策划','缺少采购回执时，流程停在产品定位前。本次用模拟回执继续，策划内容只引用 M11 的样例事实。')}
  <div class="handoff"><b>M11　象牙白可拆面盖手持花洒</b>${tableLink(-1,'查看回执')}</div>
  <div class="plan">${scheme.map(s=>`<article><strong>${esc(s.title)}</strong><p>${esc(s.body.split('\n\n待核事项')[0].split('\n').filter(v=>v&&!v.startsWith('产品依据 ')).join('　'))}</p></article>`).join('')}</div>
  <aside class="scope"><b>样稿用途</b><p>带字图 ${visual.job.width} × ${visual.job.height} 像素，用于讨论手机端版式。白底图 1254 × 1254 像素，用于核对轮廓。定稿前需同款实拍、拆洗验证，并确认目标图位允许叠字。未下单、未发布。</p></aside>
  <a class="link back" href="#decision">回到主图 ↑</a>
 </section>
 <section id="proof" class="chapter">
  <div class="head-actions"><h2><span class="num">04</span>从结论查到原始记录</h2><button id="export" type="button" class="secondary">导出证据链 ↓</button></div>
  <p class="sub">${counts.items} 条结论，共 ${counts.references} 处引用。合并重复引用后，对应 ${counts.distinct} 条原表记录及回执事实。</p>
  <div class="appendix">${printAppendix(items,files)}<p>表头计第 1 行。上表列出被引原文或字段，详情见交互版「证据链」。</p></div>
  <details class="workflow"><summary>查看 ${goal.flow.nodes.length} 步任务分工</summary><ol>${steps}</ol></details>
  <div class="sources">${files.map((f,i)=>tableLink(i,sourceName(f))).join('')}</div>
  <div class="search"><input id="search" type="search" placeholder="搜索结论、SKU、来源或原话" aria-label="查找证据"><span role="status" id="matched">${counts.items} 条</span></div>
  ${evidence(items,files)}
  <textarea hidden id="markdown">${esc(file)}</textarea>
 </section>
 ${collaboration(exhibit)}
 <footer>慕雅居 · 选品流程演示　|　工作台 v${esc(supervisorVersion)}　|　仅限模拟数据</footer>
</main>
${sheets(files)}
<dialog id="sheet" aria-label="原始数据"><div class="close-row"><b>原始记录 · 模拟数据</b><button type="button" data-close>关闭</button></div><div class="contents"></div></dialog>
<dialog id="photo" aria-label="查看图片样稿"><div class="close-row"><b>设计样稿 · 用前需实拍核对</b><button type="button" data-close>关闭</button></div><img alt="当前选中的商品概念稿"></dialog>
<script>${client}</script>
</body></html>`;
 return {html,file};
}
