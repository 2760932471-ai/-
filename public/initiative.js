const modes = {off:'暂停', observe:'只观察', active:'自动立项'};
const agendaStates = {checking:'查证中', assessing:'判断中', watching:'持续观察', launching:'正在立项', running:'任务执行中', observed:'已记录', closed:'已结束', refuted:'已推翻', delivered:'已交付',attention:'待处理'};
const findingStates = {pending:'待确认', adopted:'已采纳', implemented:'待复查', reviewed:'已复查', dismissed:'已搁置'};
const verdicts = {improved:'有改善', worse:'效果变差', unchanged:'未见变化', inconclusive:'证据不足'};
const when = value => value && Number.isFinite(new Date(value).getTime()) ? new Date(value).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}) : '';
const segment = value => encodeURIComponent(String(value));
const readKey = row => `${row.id}/${row.revision}`;
const workspaceId = () => globalThis.sessionStorage?.getItem('workspaceId') || 'default';

export function createInitiativeUI({state,api,esc,render,goalPhaseLabel}) {
  const endpoint = 'operations/initiative';
  const visible = () => state.view === 'operations' && state.operationsTab === 'initiative';
  let workspace, data, busy, loading, error, notice, lastRead, lastCount, counter, opened, readOutcomes;
  let sequence = 0,focusDraft;

  function resetWorkspace() {
    const current = workspaceId();
    if (workspace === current) return;
    workspace = current;
    sequence++;
    data = null;
    focusDraft=undefined;
    busy = loading = false;
    error = notice = opened = '';
    lastRead = lastCount = 0;
    counter = {pending:0,reviewed:[]};
    readOutcomes = new Set();
    try { readOutcomes = new Set(JSON.parse(globalThis.localStorage?.getItem('initiative:read:'+current) || '[]')); } catch {}
  }

  function count() {
    resetWorkspace();
    return counter.pending + counter.reviewed.filter(row=>!readOutcomes.has(readKey(row))).length;
  }
  function updateBadges() {
    const n = count();
    for (const badge of document.querySelectorAll('[data-initiative-count]')) {
      badge.textContent = n ? String(n) : '';
      badge.hidden = !n;
      badge.setAttribute('aria-label', n+' 条待确认发现或新复查结果');
      badge.title = badge.getAttribute('aria-label');
    }
  }
  function updateCount(result) {
    counter = {pending:result.pending,reviewed:result.reviewed};
    updateBadges();
  }
  function rememberRead(row) {
    if (row?.status !== 'reviewed') return;
    readOutcomes.add(readKey(row));
    const current = counter.reviewed.map(readKey).filter(key=>readOutcomes.has(key));
    try { globalThis.localStorage?.setItem('initiative:read:'+workspace,JSON.stringify(current)); } catch {}
    updateBadges();
  }
  function route() {
    resetWorkspace();
    if (!visible()) { opened = ''; notice = ''; }
  }
  async function load() {
    resetWorkspace();
    const current = workspace, seq = ++sequence;
    loading = true;
    lastRead = Date.now();
    try {
      const latest = await api(endpoint);
      if (seq !== sequence || workspaceId() !== current) return;
      const changed = error || JSON.stringify(data) !== JSON.stringify(latest);
      data = latest;
      error = '';
      updateCount({pending:latest.findings.filter(row=>row.status==='pending').length,
        reviewed:latest.findings.filter(row=>row.status==='reviewed').map(({id,revision})=>({id,revision}))});
      if (changed && visible()) render(true);
    } catch (problem) {
      if (seq !== sequence || workspaceId() !== current) return;
      const changed = error !== problem.message;
      error = problem.message;
      if (changed && visible()) render(true);
    } finally { if (seq === sequence) loading = false; }
  }
  async function refresh() {
    resetWorkspace();
    if (busy || loading) return;
    if (visible()) {
      if (Date.now()-lastRead > 8000 && !document.activeElement?.matches?.('[data-initiative-focus]') && !document.querySelector('.select-trigger[aria-expanded=true]')) await load();
    } else if (Date.now()-lastCount > 15000) {
      const current = workspace, seq = sequence;
      lastCount = Date.now();
      try {
        const result = await api(endpoint+'/count');
        if (seq === sequence && workspaceId() === current) updateCount(result);
      } catch { /* Opening the findings page shows any actionable read error. */ }
    }
  }
  function evidenceRows(rows,label='来源依据') {
    if (!rows?.length) return '';
    const records = rows.map(row=>{
      let href = '';
      if (row.documentId) href = '#knowledge/document/'+segment(row.documentId);
      else if (row.goalId) href = '#overview/goal/'+segment(row.goalId)+(row.artifactId?'/artifacts/'+segment(row.artifactId):'');
      else if (row.connectorId) href = '#ai-config/connectors';
      const title = esc(row.title || row.source || '查证依据');
      const location = href ? `<a href="${href}">${title} ↗</a>` : title;
      const source = [row.source !== row.title && row.source,row.revision&&'版本 '+row.revision,when(row.at)].filter(Boolean).map(esc).join(' · ');
      return `<li><strong>${location}</strong>${source?`<small>${source}</small>`:''}${row.excerpt?`<p>${esc(row.excerpt)}</p>`:''}${row.materialId?'<a class="text-button" href="#knowledge/sources">查看资料来源 ↗</a>':''}</li>`;
    });
    return `<section class="initiative-evidence"><h4>${label}</h4><ul>${records.join('')}</ul></section>`;
  }
  function status(value,labels) {
    return `<span class="ops-status" data-status="${esc(value)}">${esc(labels[value] || '处理中')}</span>`;
  }
  function detailField(label,value) {
    return value ? `<div><dt>${label}</dt><dd>${esc(value)}</dd></div>` : '';
  }
  function taskLink(id) {
    return id ? `<a class="text-button" href="#overview/goal/${segment(id)}">查看关联任务 ↗</a>` : '';
  }
  function toggleLine(row,key,labels,title,date,badgeState=row.status) {
    const expanded = opened === key+row.id;
    const unread = row.status === 'reviewed' && !readOutcomes.has(readKey(row));
    return `<button type="button" class="initiative-toggle" data-initiative-toggle="${esc(key+row.id)}" aria-expanded="${expanded}">
      <span class="initiative-row-title">${esc(title)}${unread?'<small class="initiative-unread">新复查结果</small>':''}</span>
      ${status(badgeState,labels)}<small class="initiative-row-date">${esc(date)}</small><span class="initiative-caret" aria-hidden="true">›</span></button>`;
  }
  function finding(row) {
    const head = toggleLine(row,'f/',findingStates,row.title,when(row.updatedAt || row.createdAt));
    if (opened !== 'f/'+row.id) return `<article>${head}</article>`;
    const links = row.goalId ? (row.artifacts || []).map(file=>`<a class="text-button" href="#overview/goal/${segment(row.goalId)}/artifacts/${segment(file.id)}">${esc(file.title || '交付文件')} ↗</a>`).join('') : '';
    const outcome = row.outcome;
    const inquiry = data.agenda.find(item=>item.id===row.id);
    const detail = `<dl>${detailField('发现',row.summary)}${detailField('复查标准',inquiry?.outcomeCheck?.criterion)}${detailField('采纳时间',when(row.adoptedAt))}${detailField('实施时间',when(row.implementedAt))}${detailField('复查时间',when(row.reviewedAt || row.reviewAt))}${detailField('复查结果',outcome && (verdicts[outcome.verdict] || '已记录'))}${detailField('判断依据',outcome?.conclusion)}${detailField('复查进展',row.lastError)}${detailField('下次重试',when(row.retryAt))}</dl>`;
    const actions = row.status === 'pending' ? [['adopt','采纳建议'],['dismiss','搁置']] : row.status === 'adopted' ? [['implemented','标记已实施']] : [];
    const controls = data.canReview ? actions.map(([action,label],i)=>`<button type="button" class="${i?'secondary':'primary'}" data-initiative-action="${action}" data-initiative-id="${esc(row.id)}" data-revision="${esc(row.revision)}" ${busy?'disabled':''}>${label}</button>`).join('') : '';
    const implementedHint = row.status === 'adopted' && data.canReview ? '<p class="field-hint">实际变更生效后标记已实施，复查从标记时间开始。</p>' : '';
    return `<article>${head}<div class="initiative-detail">${detail}${evidenceRows(row.outcomeEvidence,'实施后的依据')}${evidenceRows(row.evidence,'立项依据')}<div class="initiative-links">${links}${taskLink(row.goalId)}</div>${implementedHint}${controls?`<div class="initiative-actions">${controls}</div>`:''}</div></article>`;
  }
  function observation(row) {
    const head = toggleLine(row,'o/',agendaStates,row.topic || row.question,when(row.updatedAt),row.nextAction?'attention':row.status);
    if (opened !== 'o/'+row.id) return `<article>${head}</article>`;
    const detail = [detailField('待查问题',row.question),detailField('为何关注',row.whyNow),detailField('经营假设',row.hypothesis),detailField('其他解释',row.alternative),detailField('何时推翻假设',row.falsifier),detailField('调查判断',row.summary || row.reason),detailField('关联任务状态',row.goalPhase && goalPhaseLabel(row.goalPhase)),detailField('待处理事项',row.nextAction),detailField('调查进展',row.lastError),detailField('下次重试',when(row.retryAt)),detailField('下次查看',when(row.nextCheckAt))].join('');
    return `<article>${head}<div class="initiative-detail"><dl>${detail}</dl>${evidenceRows(row.evidence)}${taskLink(row.goalId)}</div></article>`;
  }
  function panel(label,rows,empty,draw) {
    return `<section class="panel initiative-panel"><h2>${label}<small>${rows.length}</small></h2>${rows.length?rows.map(draw).join(''):`<p class="emp-empty">${empty}</p>`}</section>`;
  }
  function page() {
    resetWorkspace();
    if (!data && !loading && !error) load();
    const issue = error ? `<p class="exp-feedback" role="alert">${esc(error)} <button class="text-button" data-initiative-reload>重试</button></p>` : '';
    if (!data) return issue || '<p class="emp-empty" role="status">正在读取总控发现…</p>';
    const mode = data.mode;
    const hint = data.previewOnly ? '此预览使用本地记录。开启主动观察需要在完整工作台配置总控模型。' : !data.ready ? '总控模型待配置。请在任务流的总控执行设置中选择已通过测试的模型。' : {off:'已暂停后台调查。',observe:'总控会记录假设和查证结果。',active:'查证通过后，总控会创建任务并在交付物就绪时提醒你。'}[mode];
    const options = Object.entries(modes).map(([value,label])=>`<option value="${value}" ${value===mode?'selected':''}>${label}</option>`).join('');
    const control = data.canReview ? `<label class="ops-filter initiative-mode">观察模式<select data-initiative-mode aria-label="观察模式" ${data.previewOnly || busy?'disabled':''}>${options}</select></label>` : `<span>${esc(modes[mode])}</span>`;
    const controls=data.canReview&&!data.previewOnly;
    const topic=controls?'<div class="initiative-focus"><label>观察方向<input type="text" maxlength="180" data-initiative-focus value="'+esc(focusDraft??data.focus??'')+
      '" placeholder="例如，关注花洒退货原因是否变化。留空时由总控选题" '+(busy?'disabled':'')+'></label>'+
      '<button class="secondary" data-initiative-save '+(busy?'disabled':'')+'>保存方向</button>'+
      '<button class="secondary" data-initiative-scan '+(mode==='off'||!data.ready||busy||data.scanQueued||data.remaining===0?'disabled':'')+'>'+
      (data.scanQueued?'已排队':'立即检查')+'</button></div>'+
      '<small>仅作为选题提示，不增加网站权限。改变方向会结束旧方向中尚未立项的调查，已立项任务保留。关闭自动立项会暂停尚未交付的自动任务，需在任务页手动恢复。</small>':'';
    const summary=mode==='off'?'':[data.focus?'当前关注「'+data.focus+'」':'自主选题',data.scanQueued?'等待检查':data.lastScan,
      Number.isInteger(data.remaining)?'今日剩余 '+data.remaining+' 次主动观察操作':''].filter(Boolean).join(' · ');
    const findings = [...data.findings].sort((a,b)=>Number(b.status==='pending')-Number(a.status==='pending') || String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt)));
    const next = mode!=='off' && data.ready && data.nextRunAt ? ` · 下次观察 ${when(data.nextRunAt)}` : '';
    return `${issue}${notice?`<p class="exp-feedback" role="status">${esc(notice)}</p>`:''}<div class="initiative-page"><section class="panel initiative-settings"><div><h2>主动观察</h2><p>${esc(hint)}${!data.ready&&!data.previewOnly?' <a class="text-button" href="#flows">前往任务流 ↗</a>':''}</p>${data.lastRunAt?`<small>上次观察 ${esc(when(data.lastRunAt))}${esc(next)}</small>`:''}</div>${control}${topic}${summary?'<small role="status">'+esc(summary)+'</small>':''}</section>
      ${data.lastError?`<p class="exp-feedback" role="alert">调查暂缓 · ${esc(data.lastError)}</p>`:''}
      ${panel('经营发现',findings,'查证后的任务完成时，将在这里呈现交付物与依据。',finding)}
      ${panel('观察议程',data.agenda,'总控开始调查后，这里会记录关注的问题和查证进展。',observation)}</div>`;
  }
  async function write(path,method,payload,message) {
    if (workspaceId() !== workspace) { resetWorkspace(); await load(); return; }
    if (busy || !visible() || !data?.canReview) return;
    const current = workspaceId();
    busy = true;
    sequence++;
    loading = false;
    notice = '';
    let problem = '';
    render(true);
    try {
      await api(path,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
      if (current === workspaceId()){
        notice=message;
        if(Object.hasOwn(payload,'focus'))focusDraft=undefined;
      }
    } catch (err) { problem = err.message; }
    finally {
      if (current === workspaceId()) {
        await load();
        busy = false;
        if (problem) error = problem;
        if (visible()) render(true);
      }
    }
  }
  document.addEventListener('input',event=>{
    if(visible()&&event.target.matches?.('[data-initiative-focus]'))focusDraft=event.target.value;
  });
  document.addEventListener('change',event=>{
    if (visible() && event.target.matches('select[data-initiative-mode]')) {
      const mode = event.target.value;
      if (Object.hasOwn(modes,mode) && mode !== data?.mode) write(endpoint+'/mode','PUT',{mode,generation:data.generation,...(focusDraft!==undefined?{focus:focusDraft}:{})},'观察模式已更新。');
    }
  });
  document.addEventListener('click',event=>{
    if (!visible()) return;
    const button = event.target.closest('button');
    if (!button) return;
    if (button.hasAttribute('data-initiative-reload')) { load(); return; }
    if(button.hasAttribute('data-initiative-save')){
      write(endpoint+'/mode','PUT',{mode:data.mode,generation:data.generation,focus:focusDraft??data.focus??''},'观察方向已保存。');
      return;
    }
    if(button.hasAttribute('data-initiative-scan')){
      if(focusDraft!==undefined&&focusDraft.trim()!==(data.focus||'')){notice='请先保存新的观察方向。';render(true);return;}
      write(endpoint+'/scan','POST',{generation:data.generation},'已请求检查，进展会显示在观察议程中。');
      return;
    }
    const key = button.dataset.initiativeToggle;
    if (key) {
      opened = opened === key ? '' : key;
      if (opened.startsWith('f/')) rememberRead(data?.findings.find(row=>row.id === opened.slice(2)));
      render(true);
      for (const toggle of document.querySelectorAll('[data-initiative-toggle]')) if (toggle.dataset.initiativeToggle===key) toggle.focus({preventScroll:true});
      return;
    }
    const action = button.dataset.initiativeAction;
    if (!action) return;
    const message = {adopt:'已记录采纳。',dismiss:'已搁置这项发现。',implemented:'已登记实施，复查时间已更新。'}[action];
    if (message) write(endpoint+'/'+segment(button.dataset.initiativeId)+'/decision','POST',{action,revision:Number(button.dataset.revision)},message);
  });
  return {page,refresh,route,count};
}
