import {modelRoles} from './model-routing.js';
// The dialog lives outside the polling view, preserving unfinished edits while
// the underlying task changes. Every write uses the displayed version.
const labels={
 active:'推进中',reviewing:'复核中',waiting_input:'待处理',accepted:'已验收',review:'待验收',review_required:'待核对',partial:'阶段交付',
 blocked:'遇到阻碍',paused:'已暂停',authorization:'等待授权',planning_failed:'规划待修复',
 adopted:'已采纳',declined:'未采纳',purchasing_rejected:'采购否决',sample_started:'开始打样',sample_passed:'样品通过',
 sample_returned:'退样',cost:'核定成本',launched:'已上市',result:'上市表现',retract:'已撤回',retracted:'已撤回',
 expired:'已过期',historical:'仅供追溯',unknown:'未知',estimated:'估算',actual:'实付',duplicate:'重复回执',
 returned:'已返回',sent:'已提交',failed:'未成功',parameter_retry:'调整参数重试',rejected:'未采用',resolved:'已解决',
 status:'步骤进展',registered:'接受委托',planned:'确认计划',goal_changed:'委托变化',gap:'证据缺口',review_request:'发起复核',review_retired:'判断已替换',
 evidence:'新增依据',proposal:'员工意见',supplement:'补充调查',revision:'调整计划',review_failed:'复核待处理',
 arbitration:'处理意见',consulted:'岗位协查',reconsider:'复查申请',reassign:'转派',cancel:'跳过',replace:'换方法',
 refresh:'重新分析',consult:'协查',dependencies:'调整依赖',reviewer:'独立复核',supervisor:'总控',open:'待核对',
 preference:'业务取舍',quality:'产品质量',supply:'供应条件',analysis:'判断错误',other:'其他',superseded:'已替代'
};
const kindList=['adopted','declined','purchasing_rejected','sample_started','sample_passed','sample_returned','cost','launched','result'];
const roleLabels={reasoning:'规划决策',routine:'常规分析',extract:'提取',page:'网页判断',vision:'看图',review:'独立复核',image:'生图'};
const scopeLabels={workspace:'空间资料',public:'公开内容',visual:'图片输入',image:'生图素材'};
const waitLabel=h=>[
 h.kind==='manual'?'等待接管':'自动恢复',
 ({verification:'登录或验证',permission:'授权',automation:'浏览器故障或恢复',unclassified:'待分类'})[h.cause],
 '× '+h.count,Number.isFinite(h.waitMs)?'等待 '+Math.round(h.waitMs/1000)+' 秒':null,h.reason].filter(Boolean).join(' · ');
const siteLabels={dmp:'达摩盘',sycm:'生意参谋',bi:'边界 BI',chanmama:'蝉妈妈',workspace:'空间内资料'};
const displayTime=at=>at?new Date(at).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}):'—';
const price=group=>Object.entries(group||{}).map(([k,v])=>Number(v.toFixed(8))+' '+k).join('、')||'暂无';
const id=()=>globalThis.crypto?.randomUUID?.()||'request-'+Date.now()+'-'+Math.random().toString(36).slice(2);
const money=v=>Number.isFinite(v.amount)?v.amount+' '+v.currency:'';
const formatList=(rows,render)=>rows.map(render).join('');
const request=(method,body)=>({method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});

export function createRuntimePanel({api,esc,state,act,refresh,toast}){
 const dialog=document.createElement('dialog');
 dialog.className='runtime-dialog';
 dialog.setAttribute('aria-labelledby','rt-title');
 document.body.append(dialog);
 const pick=name=>dialog.querySelector(name);
 const option=(v,t,selected=false)=>`<option value="${esc(v)}"${selected?' selected':''}>${esc(t)}</option>`;
 const button=(op,caption,style='secondary')=>`<button class="${style}" type="button" data-rt="${op}">${esc(caption)}</button>`;
 const field=(name,title,value='',attrs='')=>`<label>${esc(title)}<input name="${name}" value="${esc(value)}" ${attrs}></label>`;
 const form=(type,body,caption)=>`<form data-rt-form="${type}">${body}<button type="submit" class="primary">${esc(caption)}</button></form>`;
 const feedback=(key,title,defaultValue='',max=360)=>`<label>${esc(title)}<textarea required rows="2" maxlength="${max}" name="${key}">${esc(defaultValue)}</textarea></label>`;
 const note=s=>`<p class="rt-note">${esc(s)}</p>`;
 const reason=()=>feedback('reason','请说明理由');
 const kpi=(name,value,detail)=>`<div><span>${esc(name)}</span><strong>${esc(value)}</strong><small>${esc(detail)}</small></div>`;
 let key=0,goalId,tab,details,settings,policy,usage,root,working=false,filter='';
 const task=()=>state.goals.find(g=>g.id===goalId);
 const issueStatus=i=>esc(labels[i.state]||i.state);
 const quoteCards=rows=>formatList(rows,r=>`<article id="rt-${esc(r.id)}"><h4>${esc(r.source)} ${r.limited?'<em>线索</em>':''}</h4>
  <blockquote>${esc(r.quote)}</blockquote>${note([r.location,r.subject,r.scope,r.observedAt&&'记录时间 '+displayTime(r.observedAt)].filter(Boolean).join(' · '))}
  ${note('用于 '+r.consumers.map(x=>x.nodeId+' / v'+x.revision).join('、'))}</article>`);
 function refs(ids=[]){
  const rows=details.evidence.filter(r=>ids.includes(r.id));
  return rows.length?`<details><summary>核对 ${rows.length} 条原文</summary>${quoteCards(rows).replaceAll(/ id="rt-[^"]+"/g,'')}</details>`:
   ids.length?note('该版本原文已经替换或访问授权已变化。'):'';
 }
 function overview(){
  const {budget:b,progress:v,state:s,gaps,constraints,criteria,issues,sites}=details;
  const bill=usage.summary;
  const warning=details.accessChanged?note('来源或岗位权限已变动，本轮原文已隐藏。'):'';
  const checks=issues.filter(i=>i.phase!=='retired');
  const open=checks.filter(i=>i.state==='open').length;
  return `<div class="rt-state"><strong>${esc(labels[s]||s)}</strong><p>${esc(details.reason)}</p>${warning}</div>
   <section class="rt-stats">${kpi('本轮执行',b.used+(b.limit!=null?' / '+b.limit:''),b.mode==='progress'?'按证据进展判断':'剩余 '+b.remainingSteps+' 个步骤')}
    ${kpi('有效引文',details.evidence.length,'复用 '+v.reused+' 个已完成步骤')}
    ${kpi('模型请求',bill.attempts??'—','含生图 '+(bill.images??'—')+' 次')}
    ${kpi('已核费用',price(bill.actual),'未计价 '+(bill.unknown??'—')+' 次')}</section>
   ${gaps.length?'<h3>还缺什么</h3>'+formatList(gaps,line=>`<p>${esc(line)}</p>`):''}
   ${checks.length?'<h3>异议与复核 · '+open+' 项待核对</h3>'+formatList(checks,i=>`<article>
    <h4>${esc(i.name)} · ${esc(i.subject)} <em>${issueStatus(i)}</em></h4>
    <p>${esc(i.observation)}</p>${i.counterexample?note('反例　'+i.counterexample):''}
    ${i.peer?note('协查意见　'+i.peer.answer):''}${i.verdict?note('独立复核　'+i.verdict.reason):''}
    <p>${esc(i.reason)}</p>${refs(i.refs)}
    ${i.phase==='held'&&details.canManage&&details.canRevise&&(i.refs.length||(i.type==='preference'||i.preference))?
      form('issue',`<input type="hidden" name="issueId" value="${esc(i.id)}">`+((i.type==='preference'||i.preference)?reason():''),(i.type==='preference'||i.preference)?'确认业务决定':'重新复核'):''}
   </article>`):''}
   ${sites.length?'<h3>分站进度</h3>'+formatList(sites,r=>`<article><h4>${esc(r.name)} <em>${r.complete?'已确认完整':r.end?'看到表尾，待确认覆盖':'未确认读完'}</em></h4>
    <p>点击 ${r.clicks} · 滚动 ${r.scrolls} · 去重观察 ${r.rows} 行 · 有效样本 ${r.used} 行 · 复用 ${r.reused} 行</p>
    ${note(r.summary||r.reason||'等待回执')}${formatList(r.handoffs,h=>note(waitLabel(h)))}</article>`):''}
   <h3>执行依据</h3><p>${esc(details.objective)}</p>${formatList([...constraints,...criteria],note)}
   <h3>为什么调整</h3>${formatList([...details.events].reverse(),e=>`<div class="rt-line"><time>${esc(displayTime(e.at))}</time><div>
    <strong>${esc(e.type==='review'?'独立复核':labels[e.type]||e.type)}</strong> · 计划 ${e.revision}
    <p>${esc(e.reason)}</p>${e.changes?note(e.changes.map(c=>(labels[c.type]||c.type)+' '+c.id+(c.to?' → '+c.to:'')).join('、')):''}
    ${e.kept?.length?note('保留 '+e.kept.join('、')):''}${refs(e.refs)}</div></div>`)}`;
 }
 function usageView(){
  const {summary:s,rows,next}=usage;
  return `<section class="rt-stats">${kpi('全部请求',s.attempts??'—','重复回执 '+(s.duplicates??'—'))}
   ${kpi('实付',price(s.actual),'已核账单及服务回执')+kpi('估算',price(s.estimated),'按请求时的价格版本')+kpi('未计价',s.unknown??'—','结果未确认 '+(s.unconfirmed??'—'))}</section>
   ${note('每次尝试单独记录。实付、估算不相加，结果未知的请求不会当作免费。明细自升级日起记录。')}
   ${formatList(rows,r=>{
    const m=r.info,u=m.units||{};
    return `<details><summary>${esc(displayTime(r.started))}　${esc(m.phase||roleLabels[r.role]||r.role)} · ${esc(m.model||r.kind)}　${esc(labels[r.status]||r.status)} · ${esc(labels[r.charge]||r.charge)} ${esc(money(r))}</summary>
    ${note('任务 v'+(r.version||'—')+' · 步骤 '+(r.node_id||'独立请求')+' · 尝试 '+r.attempt+' · '+(r.finished?r.finished-r.started+' ms':'进行中'))}
    ${note([r.kind==='image'?'图片 '+(u.images??'未知'):'输入 '+(u.input??'未知')+' / 输出 '+(u.output??'未知')+' tokens',
     '采用情况 '+(labels[r.adoption]||r.adoption||'待确认'),m.price?.version&&'价格 '+m.price.version].filter(Boolean).join(' · '))}
    ${note('请求 '+r.id+' · 连接版本 '+r.model_rev)}${m.fallback?note('换用原因 '+m.fallback):''}${m.failure?note(m.failure):''}
    ${settings.canManage&&!['actual','duplicate'].includes(r.charge)&&r.status!=='sent'?
     form('receipt',`<input name="id" type="hidden" value="${esc(r.id)}"><div class="rt-grid">${field('receiptId','服务回执编号','','required minlength="6" maxlength="180"')+field('amount','实付金额','','required type="number" min="0" step="any"')+field('currency','币种','','required maxlength="3" placeholder="CNY"')}</div><label class="rt-check"><input type="checkbox" required>已核对本次请求对应的服务商账单</label>`,'登记实付'):''}
    </details>`;
   })||note('尚无模型请求。')}${next?button('more','加载更早的请求'):''}`;
 }
 function changes(){
  const {target,editable,canRevise}=details;
  if(!settings.canManage||!canRevise)return note('当前任务不支持直接改派。已确认的历史交付保留在原任务。');
  const rows=editable.filter(r=>/^(analysis\.|table\.profile|document\.outline|finance\.profit|service\.evidence|product\.compare)/.test(r.capability)&&r.capability!=='analysis.opportunity');
  return (target?`<h3>否决当前建议</h3>${note('沿用已核实的依据，只重新分析相关结论。暂停该方向的自动示例图。')}
    ${form('veto',field('subject','不再推荐的方向',target.subject,'required maxlength="180"')+reason(),'用原始依据重判')}`:'')+
   (rows.length?`<h3>调整分析步骤</h3>${note('保留已确认的无关步骤。系统会检查交付要求、在岗版本、操作权限与循环依赖。')}
   ${form('change',`<label>选择步骤<select name="node">${formatList(rows,r=>option(r.id,r.title+(r.required?' · 必交':'')))}</select></label>
   <label>调整方式<select name="intent">${formatList(['reassign','replace','cancel'],v=>option(v,labels[v]))}</select></label>
   <div data-rt-change></div>${reason()}`,'核对并更新计划')}`:note('没有可调整的分析步骤。'));
 }
 function updateChoices(){
  const slot=pick('[data-rt-change]');
  if(!slot)return;
  const form=slot.closest('form'),type=form.elements.intent.value;
  const current=details.editable.find(r=>r.id===form.elements.node.value);
  const employees=settings.employees.filter(p=>p.id!==current.assignee&&p.skills.includes(current.capability));
  if(type==='reassign')slot.innerHTML=employees.length?
   `<label>接手岗位<select name="employee">${formatList(employees,p=>option(p.id,p.name+' · v'+p.revision))}</select></label>`:note('当前没有其他已获授权且具备此能力的岗位。');
  if(type==='replace')slot.innerHTML=`<label>改用已有分析方法<select required name="skill">${formatList(details.grants.skills.filter(s=>s!==current.capability&&/^analysis\./.test(s)&&s!=='analysis.opportunity'),v=>option(v,state.flows?.capabilities?.find(c=>c.id===v)?.name||v))}</select></label>${feedback('objective','修改后的分析目标')}`;
  if(type==='cancel')slot.innerHTML=note('跳过后，后续步骤将沿用本步的前置依据。必交项不能跳过。');
  form.querySelector('button[type="submit"]').disabled=type==='reassign'?!employees.length:current.required||type==='replace'&&!form.elements.skill.value;
 }

 function outcomes(){
  const candidates=(task()?.artifacts||[]).filter(a=>a.version===details.version&&a.status!=='superseded'&&!a.partial);
  const past=details.history.filter(r=>r.kind!=='retract').reverse();
  return `<h3>业务结果</h3>${note('记录实际发生的决定。相同品类和 SKU 的有效反馈用于提醒，不能替代新证据。可撤回，历史报告会保留。')}
    ${formatList(past,r=>`<article><h4>${esc(labels[r.kind])} · ${esc(r.subject)}　${r.status==='active'?'':esc(labels[r.status])}</h4>
     ${note([r.occurredOn,r.category,r.sku,r.source,r.validUntil&&'有效至 '+r.validUntil,labels[r.cause]].filter(Boolean).join(' · '))}
     <p>${esc(r.reason)}</p>${r.amount!=null?note([r.period,r.metric,r.amount,r.currency,r.unit].filter(v=>v!=null).join(' ')):''}
     ${r.status==='active'&&details.canManage?`<details><summary>撤回这条记录</summary>${form('retract',`<input name="targetId" type="hidden" value="${esc(r.id)}">`+reason(),'确认撤回')}</details>`:''}</article>`)||note('尚未记录采纳、采购或上市反馈。')}
    ${candidates.length&&details.canManage&&!details.accessChanged?
     form('outcome',`<label>关联的方案或交付<select name="artifactId">${formatList(candidates,a=>option(a.id,a.title,details.target?.artifactId===a.id))}</select></label>
      <div class="rt-grid"><label>结果类型<select name="kind">${formatList(kindList,k=>option(k,labels[k]))}</select></label>
      <label>原因分类<select name="cause">${formatList(['unknown','preference','supply','quality','analysis','other'],k=>option(k,labels[k]))}</select></label>
      ${field('category','品类',details.category,'required')+field('sku','SKU',details.sku,'maxlength="100"')}
      ${field('occurredOn','实际发生日','','type="date"')+field('validUntil','提醒有效至（选填）','','type="date"')}</div>
      ${field('subject','方向或对象',details.target?.subject,'required maxlength="180"')}
      ${field('source','核对来源（实际结果必填）','','maxlength="140" placeholder="如采购确认单编号，勿写个人信息"')}
      <div class="rt-grid" data-rt-measure></div>${reason()}`,'记录业务结果'):note('交付产生后可以关联业务反馈。')}
   ${details.reminders.some(r=>r.goalId!==goalId)?'<h3>同类任务的有效提醒</h3>'+formatList(details.reminders.filter(r=>r.goalId!==goalId),r=>note([r.subject,r.sku,labels[r.kind],r.reason].filter(Boolean).join(' · '))):''}`;
 }
 function measurement(){
  const slot=pick('[data-rt-measure]');
  if(!slot)return;
  const form=slot.closest('form'),kind=form.elements.kind.value;
  form.elements.source.required=form.elements.sku.required=!['adopted','declined'].includes(kind);
  slot.innerHTML=['cost','result'].includes(kind)?
   field('amount','数值','','required type="number" step="any"')+field('unit','计量单位','','required')+
    (kind==='cost'?field('currency','币种','CNY','required maxlength="3"'):field('metric','指标','','required')+field('period','统计期间','','required')):'';
 }
 function guide(){
  const g=settings.guide;
  if(!g)return note('当前空间未绑定慕雅居选品负责人。');
  return `<h3>慕雅居选品负责人 · 指引 v${g.revision}</h3>
   ${note('交办时未指定商品或品类，按默认经营品类筛选。指定商品时以本次任务为准。设置只影响新计划，不增加网站权限。')}
   ${!settings.canManage?note('默认经营品类 · '+g.defaultCategory)+formatList(g.rules,r=>`<article><h4>${esc(siteLabels[r.id]||r.id)}</h4>${note(r.condition)}${note(r.focus)}${note(r.counterexample)}</article>`):form('guide',field('defaultCategory','默认经营品类',g.defaultCategory,'required minlength="2" maxlength="18"')+formatList(g.rules,(r,i)=>`<details ${!i?'open':''}><summary>${esc(siteLabels[r.id]||r.id)}</summary>
    ${field('when'+i,'适用条件',r.condition,'required maxlength="180"')+feedback('focus'+i,'具体看什么',r.focus,600)+feedback('counter'+i,'反例和判断边界',r.counterexample,260)}</details>`)+reason(),'保存新版指引')}
   ${g.history.length?`<h3>历史指引</h3>${form('restore',`<label>恢复版本<select name="restore">${option(0,'内置版本')+formatList(g.history.slice(0,-1),x=>option(x.revision,'v'+x.revision+' · '+x.reason))}</select></label>${reason()}`,'按历史版本新建')}`:''}`;
 }
 const checks=(name,entries,selected)=>formatList(entries,([k,label])=>`<label class="rt-check"><input type="checkbox" name="${name}" value="${esc(k)}" ${selected?.includes(k)?'checked':''}>${esc(label)}</label>`);
 function routing(){
  const models=settings.models,t=settings.timings;
  const types={model_wait_ms:'模型排队',model_ms:'模型执行',image_wait_ms:'生图排队',image_ms:'生图执行',
   browser_wait_ms:'浏览器排队',browser_ms:'浏览器执行',transaction_wait_ms:'写入排队',write_ms:'写入状态',write_bytes:'每次写入的逻辑字节'};
  const line=(m,i)=>{
   const old=policy.entries.find(r=>r.id===m.id),img=m.kind==='image';
   const p=old?.revision===m.revision?old.price||{}:{},test=old?.revision===m.revision?old.extraction||{}:{},roles=Object.entries(roleLabels).filter(([k])=>img?k==='image':k!=='image'&&(k!=='vision'||modelRoles.vision.models.includes(m.model)));
   const scopes=img?[['image','生图素材']]:Object.entries(scopeLabels).filter(([k])=>k!=='image');
   const backups=models.filter(o=>o.kind===m.kind&&o.id!==m.id).map(o=>[o.id,o.name||o.model]);
   const priceField=(k,caption,def='')=>field(i+k,caption,p[k]??def,/input|output|image/.test(k)?'type="number" step="any" min="0"':'');
   return `<details><summary>${esc(m.name||m.model)} · ${esc(m.model)} · v${m.revision} ${old&&old.revision!==m.revision?' · 待重新确认':''}</summary>
    <label class="rt-check"><input type="checkbox" name="${i}use" ${old?.revision===m.revision?'checked':''}>应用本条限制和计价</label>
    <h4>允许承担的工作</h4><div class="rt-options">${checks(i+'role',roles,old?.roles||roles.map(r=>r[0]))}</div>
    <h4>允许的数据范围</h4><div class="rt-options">${checks(i+'scope',scopes,old?.scopes||(img?['image']:['workspace','visual']))}</div>
    ${!img&&backups.length?'<h4>以下连接不可用时，本模型可替补</h4><div class="rt-options">'+checks(i+'backup',backups,old?.backupFor?.filter(id=>old.revision===m.revision&&models.some(x=>x.id===id&&x.revision===old.backupRevisions?.[id])))+'</div>':''}
    <h4>计价（选填）</h4><div class="rt-grid">${priceField('version','价格版本')+priceField('currency','币种')+
     (img?priceField('image','每张价格'):priceField('input','输入每百万 tokens')+priceField('output','输出每百万 tokens'))}</div>
    ${img?'':`<details><summary>同批提取评测（选填）</summary><div class="rt-grid">${formatList([['dataset','数据集版本'],['count','案例数'],['correct','通过数'],['critical','严重错误数'],['cost','整批费用'],['currency','币种'],['latencyMs','延迟 ms']],([k,label])=>field(i+'test'+k,label,test[k],['dataset','currency'].includes(k)?'':'type="number" step="any" min="0"'))}</div></details>`}
   </details>`;
  };
  return `<h3>路由目录 · v${policy.revision}</h3>${note('任务指定和空间指定优先。启用评测分流后，仅在只读提取中比较同批质量、费用与等待时间，未授权连接停用。更改连接版本后需重新确认。')}
   ${note('原策略下未配置的连接沿用原有权限。已限定的连接可通过取消所有工作类型禁用。待核对的请求须先查服务回执。')}
   ${policy.cooling.length?note('暂时冷却的连接数 '+policy.cooling.length):''}
   ${models.length?form('routing',`<label>选择策略<select name="mode">${option('legacy','原策略 · 保留已配置的限制',policy.mode==='legacy')+option('measured','评测分流 · 仅使用目录内获准的连接',policy.mode==='measured')}</select></label>${formatList(models,line)}`,'保存路由策略'):note('请先在 AI 基础能力配置中接入并测试模型。')}
   <h3>执行资源</h3>${note('当前空间存储模式　'+({shadow:'JSON 主存，SQLite 对账',sqlite:'SQLite 主存',preview:'离线预览'}[settings.mode]||settings.mode))}
   ${formatList(Object.entries(settings.resources),([name,row])=>note(({browser:'浏览器',image:'生图',model:'模型'}[name]||name)+'　运行 '+row.running+' / '+row.capacity+' · 等待 '+row.waiting))}
   ${t?`<h3>空间性能</h3>${note('运行库占用 '+(t.allocatedBytes/1048576).toFixed(2)+' MiB，最近两万条测量。耗时单位为毫秒。')}
    ${formatList(Object.entries(t.samples),([id,m])=>note((types[id]||id)+'　'+m.count+' 次 · P50 '+m.p50+' · P95 '+m.p95+' · 最长 '+m.max))}`:''}
   <h3>业务结果</h3>${note(settings.outcomes.warning)}<div class="rt-options">${formatList(Object.entries(settings.outcomes.counts),([k,count])=>`<span>${esc(labels[k])}　${count}</span>`)}</div>`;
 }
 function readRouting(f){
  const entries=[];
  for(const [i,m] of settings.models.entries()){
   const prev=policy.entries.find(row=>row.id===m.id);
   if(!f.has(i+'use')){
    if(prev)entries.push({id:m.id,revision:m.revision,kind:m.kind,roles:[],scopes:[],backupFor:[]});
    continue;
   }
   const entry={kind:m.kind,id:m.id,revision:m.revision,roles:f.getAll(i+'role'),scopes:f.getAll(i+'scope'),backupFor:f.getAll(i+'backup')};
   const read=(prefix,names)=>{
    if(!names.some(k=>f.get(prefix+k)))return;
    if(!names.every(k=>f.get(prefix+k)))throw Error('请完整填写「'+(m.name||m.model)+'」的价格或评测信息。');
    return Object.fromEntries(names.map(k=>[k,['version','currency','dataset'].includes(k)?f.get(prefix+k):Number(f.get(prefix+k))]));
   };
   entry.price=read(String(i),m.kind==='image'?['version','currency','image']:['version','currency','input','output']);
   if(m.kind!=='image')entry.extraction=read(i+'test',['dataset','count','correct','critical','cost','currency','latencyMs']);
   entries.push(entry);
  }
  return {entries,mode:f.get('mode'),revision:policy.revision};
 }

 function evidence(){
  const items=details.evidence.filter(r=>!filter||[r.quote,r.source,r.location,...r.consumers.map(c=>c.nodeId)].some(s=>s?.includes(filter)));
  return quoteCards(items)||note(details.accessChanged?'当前授权已变化。':'没有符合条件的本轮有效引用。');
 }
 function growth(){
  const {staff=[],methods=[],trials=[]}=settings.growth||{};
  const item=(row,kind)=>{
   const options=(row.versions||[]).filter(v=>v.version<row.revision);
   const choices=(row.disabled?'':option('suspend','停用当前版本'))+formatList(options,v=>option(v.version,'恢复 v'+v.version+' · '+v.purpose));
   const control=settings.canManage&&choices?`<details><summary>管理版本</summary>${form('growth',
    `<input name="id" type="hidden" value="${esc(row.id)}"><input name="revision" type="hidden" value="${row.revision}">
     <input name="kind" type="hidden" value="${kind}"><label>调整方式<select name="target">${choices}</select></label>`+
    note(kind==='method'?'修改会暂停引用此技能的自动上架岗位。历史结果保留，恢复旧版将生成新版本。':'停用后可在数字员工中重新核对岗位和技能。')+
    reason(),'确认调整')}</details>`:'';
   return `<article><h4>${esc(row.name)} · v${row.revision} <em>${row.disabled?'已停用':'已启用'}</em></h4>
    ${row.benefit?note(row.benefit):''}${row.change?note(displayTime(row.change.at)+' '+row.change.reason):''}${control}</article>`;
  };
  return note('先用现有能力。新方法和岗位须通过原文、字段缺失和反例复测，在另一项任务中用不同样本证明有用，再由独立复核把关。')+
   '<h3>试用中</h3>'+(formatList(trials,r=>`<article><h4>${esc(r.name)}</h4>${note(r.message)}</article>`)||note('没有等待复测的能力。'))+
   '<h3>自建技能</h3>'+(formatList(methods,r=>item(r,'method'))||note('尚无已保存的只读分析方法。'))+
   '<h3>自动上架的岗位</h3>'+(formatList(staff,r=>item(r,'staff'))||note('尚无自动上架的岗位。'));
 }
 function draw(){
  const views=goalId?{overview:'判断与进度',sources:'原始引文',changes:'调整计划',outcomes:'业务反馈',usage:'请求与费用'}:
   {routing:'模型路由',growth:'能力上架',...(settings.guide?{guide:'岗位指引'}:{}),usage:'空间用量'};
  const body={overview,usage:usageView,changes,outcomes,guide,routing,growth,
   sources:()=>field('filter','按来源、原句或步骤筛选',filter,'type="search" autocomplete="off"')+'<div data-evidence>'+evidence()+'</div>'};
  if(!views[tab])tab=Object.keys(views)[0];
  dialog.innerHTML=`<header><div><span>${esc(details?.workspace||'当前工作空间')} ${details?' · 任务 v'+details.version+' · 计划 '+details.revision:''}</span>
   <h2 id="rt-title">${goalId?'依据与用量':'模型路由与岗位指引'}</h2></div>
   <div>${button('refresh','刷新','text-button')}${button('close','关闭')}</div></header>
   <nav aria-label="运行记录">${formatList(Object.entries(views),([k,v])=>`<button type="button" data-rt-tab="${k}" aria-pressed="${k===tab}">${esc(v)}</button>`)}</nav>
   <div role="status" class="rt-alert" hidden></div><div class="rt-body">${body[tab]()}</div>`;
  if(!settings.canManage)for(const f of dialog.querySelectorAll('form'))f.hidden=true;
  measurement();updateChoices();
 }
 function problem(error){
  const panel=pick('.rt-alert');
  if(panel){panel.hidden=false;panel.textContent=error.message||String(error);}
  else toast(error.message);
 }
 async function open(goal,selected){
  const ticket=++key;
  goalId=goal;tab=selected||(!goal?'routing':'overview');
  root='runtime/'+(goal?'goals/'+encodeURIComponent(goal)+'/':'');
  filter='';
  dialog.innerHTML=`<header><h2 id="rt-title">读取运行记录…</h2>${button('close','关闭')}</header><div role="status" class="rt-alert" hidden></div>`;
  if(!dialog.open)dialog.showModal();
  try{
   const [directory,detail,route,all]=await Promise.all([api('runtime/settings'),goal&&api(root.slice(0,-1)),!goal&&api('runtime/routing'),!goal&&api(root+'usage?limit=15')]);
   if(ticket!==key)return;
   settings=directory;details=detail||undefined;policy=route;usage=detail?.usage||all;draw();
  }catch(error){if(ticket===key)problem(error);}
 }
 const changed=()=>{dialog.dataset.dirty='1';};
 const discard=()=>!dialog.dataset.dirty||globalThis.confirm('未保存的修改会丢失，确定继续吗？');
 dialog.addEventListener('close',()=>{key++;delete dialog.dataset.dirty;dialog.replaceChildren();});
 dialog.addEventListener('cancel',e=>{if(working||!discard())e.preventDefault();});
 document.addEventListener('click',e=>{
  const trigger=e.target.closest?.('[data-runtime-goal],[data-runtime-settings]');
  if(trigger&&!working){e.preventDefault();open(trigger.dataset.runtimeGoal,trigger.dataset.runtimeSettings==='guide'?'guide':undefined);}
 });
 dialog.addEventListener('click',async e=>{
  const b=e.target.closest('button');
  if(!b||working)return;
  e.stopPropagation();
  if(b.type==='submit')return;
  if((b.dataset.rt||b.dataset.rtTab)&&!discard())return;
  delete dialog.dataset.dirty;
  if(b.dataset.rtTab){tab=b.dataset.rtTab;draw();pick('[data-rt-tab="'+tab+'"]').focus();return;}
  if(b.dataset.rt==='close')dialog.close();
  if(b.dataset.rt==='refresh')return open(goalId,tab);
  if(b.dataset.rt==='more'&&usage.next){
   const current=key;b.disabled=true;
   try{
    const page=await api(root+'usage?limit=50&before='+usage.next);
    if(key!==current||tab!=='usage')return;
    const offset=pick('.rt-body').scrollTop;
    usage={...page,rows:[...usage.rows,...page.rows]};draw();pick('.rt-body').scrollTop=offset;
   }catch(error){problem(error);}finally{b.disabled=false;}
  }
 });
 dialog.addEventListener('input',e=>{
  if(e.target.name==='filter'){filter=e.target.value.trim();pick('[data-evidence]').innerHTML=evidence();}
  else changed();
 });
 dialog.addEventListener('change',e=>{
  if(['node','intent'].includes(e.target.name))updateChoices();
  if(e.target.name==='kind')measurement();
 });
 dialog.addEventListener('submit',async e=>{
  e.preventDefault();e.stopPropagation();
  if(working||!settings.canManage)return;
  const f=e.target,op=f.dataset.rtForm,values=new FormData(f),fields=Object.fromEntries(values);
  const requestId=f.dataset.request||id();
  f.dataset.request=requestId;
  const common={revision:details?.revision,expectedVersion:details?.version,requestId,reason:fields.reason};
  working=true;dialog.setAttribute('aria-busy','true');
  try{
   if(op==='change'){
    const employee=settings.employees.find(p=>p.id===fields.employee);
    const patch={type:fields.intent,id:fields.node,skill:fields.skill,objective:fields.objective,employeeId:employee?.id,employeeRevision:employee?.revision};
    await act('revisePlan',{...common,changes:[patch]},goalId);
   }else if(op==='veto'){
    await act('vetoDirection',{...common,subject:fields.subject,artifactId:details.target.artifactId},goalId);
   }else if(op==='issue')await act('reviewIssue',{...common,issueId:fields.issueId},goalId);
   else if(['outcome','retract'].includes(op)){
    const data={...fields,requestId,version:details.version,revision:details.history.length};
    if(op==='retract')data.kind=op;
    if(fields.amount!=null)data.amount=Number(fields.amount);
    await api(root+'outcomes',request('POST',data));
   }else if(op==='guide'||op==='restore'){
    const change=op==='restore'?{restore:Number(fields.restore)}:{defaultCategory:fields.defaultCategory,rules:settings.guide.rules.map((r,i)=>({
     id:r.id,condition:fields['when'+i],focus:fields['focus'+i],counterexample:fields['counter'+i]}))};
    await api('runtime/guide',request('PUT',{...change,revision:settings.guide.revision,reason:fields.reason}));
   }else if(op==='growth'){
    await api('runtime/growth',request('POST',{kind:fields.kind,id:fields.id,reason:fields.reason,revision:Number(fields.revision),
     action:fields.target==='suspend'?'suspend':'restore',restore:Number(fields.target)}));
   }else if(op==='routing')await api('runtime/routing',request('PUT',readRouting(values)));
   else if(op==='receipt')await api('runtime/reconcile',request('POST',{...fields,amount:Number(fields.amount),confirmed:true}));
   delete dialog.dataset.dirty;
   await refresh();
   await open(goalId,['veto','issue','change'].includes(op)?'overview':tab);
   const receipt=pick('.rt-alert');
   if(receipt?.hidden){receipt.textContent='修改已保存';receipt.hidden=false;receipt.classList.add('rt-ok');}
  }catch(error){problem(error);}finally{working=false;dialog.removeAttribute('aria-busy');}
 });
}
