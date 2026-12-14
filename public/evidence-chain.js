import {safeEvidenceText,safeEvidenceLink} from './deliberation.js';

// A replan invalidates the previous findings. Neither the chat nor the
// diagnostic text can supply a missing citation.
function currentItems(goal){
 const chain=goal.flow?.evidenceChain;
 if(!Number.isSafeInteger(goal.version)||chain?.version!==goal.version||!Array.isArray(chain.items))return [];
 return chain.items.filter(item=>typeof item?.conclusion==='string'&&item.conclusion.trim());
}

export function evidenceCount(goal){
 return currentItems(goal).length;
}

const localTime=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',hourCycle:'h23',
 year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
function citation(source){
 const url=safeEvidenceLink(source.url);
 const title=safeEvidenceText(source.title)||(url?new URL(url).hostname:'');
 const id=safeEvidenceText(source.id);
 const location=[safeEvidenceText(source.location),/^[\w.-]{1,40}$/.test(id)?'编号 '+id:''].filter(Boolean).join(' · ');
 const quote=safeEvidenceText(source.quote);
 const time=typeof source.observedAt==='string'&&Number.isFinite(Date.parse(source.observedAt))?
  '采集于 '+localTime.format(new Date(source.observedAt))+'（北京时间）':'';
 return {title,quote,location,url,time};
}

export function evidenceFindings(goal){
 return currentItems(goal).map(item=>{
  const sources=(Array.isArray(item.sources)?item.sources:[]).filter(Boolean).map(citation)
   .filter(source=>source.title&&source.quote&&!/^（(?:已省略|.*已隐藏)）$/.test(source.quote));
  return {
   id:item.id,step:safeEvidenceText(item.step),conclusion:safeEvidenceText(item.conclusion),sources,
   limitations:(Array.isArray(item.limitations)?item.limitations:[]).map(safeEvidenceText).filter(Boolean),
   pending:!sources.length||item.status==='unverified'
  };
 });
}

export function evidencePanel(goal,esc,disclosure){
 const items=evidenceFindings(goal);
 if(!items.length)return '';
 const key=goal.id+'/'+goal.version+'/evidence/';
 const pending=items.filter(item=>item.pending).length;
 const renderSource=({title,quote,location,url,time},i)=>{
  const link=url?'<a target="_blank" rel="noopener noreferrer" href="'+esc(url)+'">'+esc(new URL(url).hostname)+' ↗</a>':'';
  return '<li><div><strong>依据 '+(i+1)+' · '+esc(title)+'</strong>'+link+'</div>'+
   (location||time?'<small>'+[location,time].filter(Boolean).map(value=>'<span>'+esc(value)+'</span>').join('')+'</small>':'')+
   '<blockquote>'+esc(quote)+'</blockquote></li>';
 };
 const rows=items.map(({id,step,conclusion,sources,limitations,pending},i)=>
  '<details class="evidence-finding" '+disclosure(key+(id||i))+'>'+
   '<summary><span class="evidence-index">'+(i+1)+'</span><span>'+
   '<span class="evidence-caption">'+esc(step||'分析结论')+
    (sources.length?' · '+sources.length+' 条依据':'')+(pending?'<b>待核实</b>':'')+'</span>'+
    '<span class="evidence-conclusion">'+esc(conclusion)+'</span></span></summary>'+
   '<div class="evidence-record">'+(sources.length?'<ol>'+sources.map(renderSource).join('')+'</ol>':
    '<p>本次未取得能支持这条结论的原文或数据。</p>')+
   (limitations.length?'<p><strong>适用范围与限制</strong>　'+limitations.map(esc).join('<br>')+'</p>':'')+'</div></details>');
 return '<section class="evidence-chain" tabindex="-1" aria-label="本轮证据链"><header>'+
   '<h3>证据链</h3><small>'+items.length+' 条结论'+(pending?' · '+pending+' 条待核实':'')+'</small>'+
   '<button type="button" class="text-button" data-evidence-export="'+esc(goal.id)+'" title="下载 Markdown 文件，分享前请复核">导出证据链</button></header>'+
   (rows.length>3?'<div class="evidence-search"><input data-evidence-filter type="search" placeholder="搜索结论、来源、SKU 或原文" aria-label="搜索证据链"><span role="status"></span></div>':'')+
   rows.slice(0,3).join('')+(rows.length>3?'<details class="evidence-more" '+disclosure(key+'more')+'><summary>另有 '+(rows.length-3)+' 条结论</summary>'+rows.slice(3).join('')+'</details>':'')+'</section>';
}

// Escape untrusted quotes, including Markdown images and link definitions.
// Only the explicitly approved source links below are clickable in the file.
function markdownText(value){
 return value.replace(/[\r\n]+/g,' ').replace(/([\\`*_{}\[\]<>#!|~&])/g,'\\$1');
}
export function evidenceMarkdown(goal){
 const items=evidenceFindings(goal);
 if(!items.length)return '';
 const lines=['# 分析证据链','','任务 '+markdownText(safeEvidenceText(goal.id))+' · 第 '+goal.version+' 版 · '+items.length+' 条结论',
  '','仅列出本轮引用的资料。报表可能需要登录，页面数据可能随时间变化。分享前请复核。'];
 items.forEach(({step,conclusion,sources,pending,limitations},i)=>{
  lines.push('','## '+(i+1)+'. '+markdownText(step||'分析结论')+(pending?'（待核实）':''),'','**结论**　'+markdownText(conclusion));
  if(!sources.length)lines.push('','本次未取得能支持这条结论的原文或数据。');
  sources.forEach(({title,location,time,url,quote},j)=>{
   lines.push('','### 依据 '+(j+1)+' · '+markdownText(title));
   if(location||time)lines.push('',markdownText([location,time].filter(Boolean).join(' · ')));
   if(url)lines.push('','<'+url+'>');
   lines.push('','> '+quote.split(/\r\n?|\n/).map(markdownText).join('\n> '));
  });
  if(limitations.length)lines.push('','**适用范围与限制**','',...limitations.map(text=>'- '+markdownText(text)));
 });
 return lines.join('\n')+'\n';
}
