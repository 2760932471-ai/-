import {modelDirectory,modelStatus,generationLabels,modelRoles,orderedModels} from './model-routing.js';
import {imageRoles} from './image-routing.js';
import {createEmployeeCode} from './employee-code.js';
import {employeeCategories,employeeCategory,selectionOwnerId} from './employee-categories.js';
import {createOperations} from './operations.js';
import {createSkillLibrary} from './skill-library.js';
import {createEmployeeExperiences} from './employee-experiences.js';

export function createWorkforceUI({currentWorkspace,browserSessions,connectorsUI,goalPhaseLabel,logsPage,imagesUI,setupUI,contentUI,businessUI,knowledgeUI,sourcesUI,state,api,esc,badge,toast,refresh,render,openRun,navigate,assignEmployee,legacyPage}){
 const codeDrafts=createEmployeeCode({esc,api,refresh,render,navigate,toast,categories:employeeCategories});
 const skillLibrary=createSkillLibrary({state,api,esc});
 const operations=createOperations({state,api,esc,render,navigate,logsPage,goalPhaseLabel});
 const experiences=createEmployeeExperiences({state,api,esc,render});
 const $=s=>document.querySelector(s),post=(route,data)=>api(route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data||{})});
 let roleFilter='',statusFilter='',query='',editing=null;
 const data=()=>state.workforce||{employees:[],roles:[],capabilities:[],skills:[],models:[]};
 const roleName=id=>data().roles.find(r=>r.id===id)?.name||id;
 const statusName={planned:'规划中',partial:'部分实现',implemented:'已实现限定能力'};
 const head=(title,desc,button)=>`<div class="page-heading"><div><span class="eyebrow">AI WORKFORCE</span><h1>${title}</h1><p>${desc}</p></div>${button||''}</div>`;
 const metric=(label,value)=>`<div><strong>${value}</strong><span>${label}</span></div>`;
 function bridgeCard(m){
  if(!m.bridge)return '';
  const env=m.bridge;
  if(env.host==='静态预览')return '<p class="note">真实模型测试需要打开服务端工作台。</p>';
  const connected=m.lastTest?.status==='succeeded'&&env.enabled&&env.sdkInstalled;
  return `<div class="bridge-check"><strong>${esc(env.host)}环境检查</strong><ul><li>官方 SDK · ${env.sdkInstalled?'已安装':'待安装'}</li><li>桥接开关 · ${env.enabled?'已启用':'待启用'}</li><li>账号调用 · ${connected?'上次测试成功':m.lastTest?.status==='failed'?'上次测试失败':'待测试'}</li></ul><details ${connected?'':'open'}><summary>连接当前服务端</summary><p>在运行工作台的同一个终端操作。Codespaces 请将 3000 端口设为 Private。</p><ol><li>安装项目依赖 <code>npm run setup:codex</code></li><li>检查登录 <code>npx --no-install codex login status</code>。需要登录时执行 <code>npx --no-install codex login --device-auth</code>，按终端提示完成授权。</li><li>停止旧服务，在 Bash 中执行 <code>ENABLE_CODEX_LOCAL=1 npm start</code>，刷新此页并测试连接。</li></ol></details></div>`;
 }
 let employeeSearch='',lastDirectory='employees',lastEmployeeView='';
 const departmentNames=new Map(employeeCategories.map(group=>[group.id,group.label]));
 let roleDesign=null,briefFromCode=null;
 const roleFields=[
  ['position','岗位定位',120],['audience','服务对象',300],['responsibilities','工作安排',1600],
  ['deliverable','交付要求与默认验收条件',600,'交付什么、如何核对、缺少依据时怎么处理。'],
  ['boundaries','职责边界与限制',800,'例如，仅核对本空间授权资料。涉及改价或下单时交给负责人。']
 ];
 function runtimePreview(e){
  const p=e.profile||{},skills=employeeSkills(e);
  const groups=[
   ['岗位设置',[
    ['身份',[e.name,p.position!==e.name&&p.position,p.audience&&'面向'+p.audience].filter(Boolean).join(' · ')||'待填写岗位名称'],
    ['岗位职责',p.responsibilities||e.instructions||'待填写'],
    ['职责边界',p.boundaries||'遵守任务限制和空间授权范围'],
    ['验收条件',p.deliverable||'逐项回答委托，提供可核对的依据，标明未确认的部分。'],
    ['已选技能',skills.map(s=>s.name).join('、')||'尚未装配技能，保存后仍需配置']
   ]],
   ['接到任务时补充',[
    ['本次目标','由交办内容或总控分配的步骤确定。任务有具体验收条件时，优先按本次要求执行。'],
    ['业务记忆','按任务范围参考相关经验和历史记录。'],
    ['本轮证据','以本次提供的资料和实际读取的原始记录为准。']
   ]],
   ['由系统校验',[
    ['可用工具',e.mode==='flow'?'按任务选用已授权的只读工具，访问范围由当前空间和委托共同限定。':e.mode==='model'?'模型只能从本轮允许的已装配技能中选择。':'按装配顺序执行技能。运行前检查可用性和授权。'],
    ['操作权限','填写岗位说明不会授予网站访问、下单或发布权限。']
   ]]
  ];
  return groups.map(([heading,rows])=>`<section><b>${heading}</b><dl>${rows.map(([label,value])=>`<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl></section>`).join('');
 }

 function employeeMode(e){
  if(e.mode==='code')return '代码实现 · 源码草稿';
  if(e.exclusive)return '本空间专属';
  if(e.mode==='flow')return '任务流岗位';
  if(e.mode==='model')return '模型驱动';
  return (e.skillIds||[]).some(id=>id.startsWith('external_'))?'外部能力编排':'本地代码';
 }
 function employeeSkills(e){
  if(e.mode==='flow')return (e.skillIds||[]).map(id=>state.flows?.capabilities?.find(c=>c.id===id)||{id,name:id});
  return (e.skillIds||[]).map(id=>data().skills.find(s=>s.id===id)||{id,name:id});
 }
 function profileLabel(group,id){
  return data().profileOptions?.[group]?.find(option=>option.id===id)?.name||'';
 }
 function employeeWork(e){
  return state.goals.filter(g=>g.assignedEmployeeId===e.id||(g.members||[]).includes(e.id)||(g.tasks||[]).some(t=>t.owner===e.id)||(g.artifacts||[]).some(a=>a.agent===e.id));
 }
 function employeeOutputs(e,goals,runs){
  return goals.flatMap(g=>(g.artifacts||[]).slice().reverse().filter(a=>(e.mode==='flow'&&g.assignedEmployeeId===e.id)||a.agent===e.id).map(a=>({g,a,at:runs.get(a.runId)||a.createdAt||g.createdAt||''}))).sort((x,y)=>y.at.localeCompare(x.at));
 }
 function employeeLink(e,tab='work'){
  return '#employees/'+encodeURIComponent(e.id)+(tab==='work'?'':'/'+tab);
 }
 function employeeAssignment(e){
  return '<button class="primary emp-assign" data-employee-goal="'+esc(e.id)+'" '+(e.readiness?.ready?'':'disabled')+'>交办任务</button>';
 }
 function selectionRuntime(e){
  if(e.id!==selectionOwnerId||!e.exclusive||e.mode!=='flow')return '';
  // A role profile describes what may be delegated. Only a validated
  // commission from this binding is evidence that the role was involved.
  const latest=state.goals.filter(g=>{
   const d=g.flow?.plan?.dispatch,job=d?.commission;
   return !g.deletedAt&&!g.trashedAt&&d?.workspaceId===e.workspaceId&&d?.bindingRevision===e.revision&&
    job?.employeeId===e.id&&job.revision===e.revision&&
    (job.mode==='lead'&&d.employeeId===e.id||job.mode==='consult'&&d.considered?.consultedId===e.id);
  }).sort((a,b)=>(b.createdAt||'').localeCompare(a.createdAt||''))[0];
  const intro='总控交办目标和验收条件。主办时可提出方法、来源和反例，咨询时只提供意见。历史经验用于提出假设，结论需用本轮证据核实。';
  const title='<h3>智能体运行机制 <small>Agent Runtime</small></h3>';
  const fields=rows=>`<dl>${rows.filter(([,v])=>v).map(([k,v])=>`<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`;
  let receipt='<p>本岗位当前版本暂无主办或咨询委托记录。</p>';
  if(latest){
   const {plan:{dispatch:d},supervision:s}=latest.flow;
   const job=d.commission,lead=job.mode==='lead';
   const mode=lead?'主办':d.considered.responded?'咨询 · 已提供意见':'咨询 · 未收到有效意见';
   const memory=s?.memory;
   const criteria=s?.finishWhen||d.muyajuProcess?.research?.finishWhen;
   const verdict=s?.verdict;
   const reviewed=['enough','partial'].includes(verdict?.state)&&
    !latest.flow.nodes?.some(n=>d.skills?.some(skill=>skill.id===n.capability)&&n.status!=='succeeded');
   const rows=[
    ['本轮验收',job.completionCriteria],
    ['停止调研',criteria!==job.completionCriteria&&criteria],
    ['计划使用的技能',d.skills?.map(m=>m.name).filter(Boolean).join('、')],
    ['计划核对的来源',d.muyajuProcess?.sources?.map(source=>source.name).filter(Boolean).join('、')],
    ['业务记忆',memory&&`参考 ${memory.previous?.length||0} 个同类任务和 ${memory.userNotes?.length||0} 条业务提醒`],
    ['独立复核',reviewed&&[verdict.state==='enough'?'复核通过':'仍有缺口',
     `${verdict.citations?.length||0} 条原始引文`,verdict.reason].filter(Boolean).join(' · ')]
   ];
   receipt=`<div class="staff-runtime-receipt">
    <div class="staff-overview-heading"><strong>最近委托 · ${mode}</strong><a class="staff-link" href="#overview/goal/${encodeURIComponent(latest.id)}">查看任务 ↗</a></div>
    <p>${esc(job.goal)}</p>
    <details><summary>查看验收条件与任务记录</summary>${fields(rows)}</details>
   </div>`;
  }
  const channels=fields([
   ['哪个价位有需求？','生意参谋选对应类目，进入「市场排行」的商品榜，选择交易总量或增速，再筛选目标价格带，找成交突出或正在起量的商品。'],
   ['新品卖得怎样？','达摩盘进入「市场榜单 → 宝贝 → 热销新品」，结合上架天数与统计期成交表现找已有市场反应的新链接。按需对照搜索热门、销量明星。'],
   ['同行上了什么？','边界 BI 从「上新监控」选店铺，按日期查看最近上新的商品。在授权范围内核对商品已售、价格、SKU 与配件组合。上新数量不能代替销量。'],
   ['站外哪些款受关注？','蝉妈妈商品榜按「家居建材 → 五金卫浴」筛选。若页面分三级，选「家具建材 → 厨房卫浴 → 卫浴五金」。比较昨日销量、渠道构成和趋势。平台预估值只作站外线索。'],
   ['哪些地方值得改？','只看已提供的评价与问大家。分开记录自有款和竞品的实际使用问题、购买顾虑，核对哪些问题反复出现。'],
   ['还有哪些线索？','可用已授权的抖音、拼多多、小红书资料或产品部、数据部推品发现新场景。再核对本店布局、同行商品和供给条件。']
  ]);
  const handoff=fields([
   ['选品交接','写清产品方向与场景、参考竞品及特点、机会依据与反例、产品要求、供给待核实项。请采购反馈目标售价下的成本空间、规格与交期。'],
   ['整理输入','区分我方产品资料与竞品线索，列出品牌、材质、规格、人群和价格带。缺少经核实的我方实物资料时，策划只交验证提案。'],
   ['分析消费者与竞品','梳理购买任务、使用条件、痛点和顾虑，对照竞品功能与表达，找出我方能解决的问题。'],
   ['确定核心定位','根据已核实的我方产品事实，选一个核心卖点，其他卖点围绕它展开。'],
   ['将特点转成价值','说明产品特点在具体场景中带来什么改善，附上证据和适用边界。'],
   ['形成内容方案','围绕核心卖点安排详情页逐屏内容、主图、SKU 展示、视频分镜和答疑，另列待核实清单。']
  ]);
  return `<section class="staff-overview-section staff-runtime"><div class="staff-overview-heading">${title}
    ${state.connectors?.previewOnly?'':'<button type="button" class="text-button" data-runtime-settings="guide">查看岗位指引 →</button>'}</div>
   <p>${intro}</p>
   <details class="staff-runtime-preview"><summary>查看岗位设置、任务输入和授权范围</summary>
    <p>这是本空间的专属岗位。未指定商品时，按岗位默认经营品类选品。管理员可在岗位指引中调整品类、各渠道的核对内容和判断边界。</p>
    ${runtimePreview(e)}
   </details>${receipt}
   <div class="staff-runtime-receipt">
    <details><summary>按问题选渠道</summary>
     <p>围绕已有基础款衍生、自有爆品升级、从竞品或站外机会切入三类方向，按问题和授权选择资料。暂不打开天猫采集评价。边界 BI 和天猫都已授权时，可核对同一上新商品的已售。单条观察也可用于设计试验。</p>${channels}
    </details>
    <details><summary>选品交接与产品策划</summary>${handoff}</details>
   </div>
  </section>`;
 }
 function selectionExamples(e){
  if(e?.id!==selectionOwnerId||!e.exclusive)return '';
  const demo=!state.connectors?.previewOnly&&/^https?:$/.test(globalThis.location?.protocol)?'<a class="text-button" href="/demo/muyaju" target="_blank" rel="noopener">查看花洒选品演示（模拟数据） ↗</a>':'';
  if(!e.enabled||!e.readiness?.ready)return demo;
  const examples=[
   ['寻找新款','帮慕雅居做花洒选品，价格带 99–199 元，找值得跟进的新款，说明依据和采购需要核实的事项。'],
   ['评估在售款升级','判断慕雅居现有花洒是否值得升级，仅使用已提供的买家评价找出反复出现的问题，说明改进方向和采购需要核实的事项。'],
   ['评估基础款衍生','评估手持花洒基础款的衍生机会。哪些配件值得做成组合？核对已有商品、适配性和可做价带。']
  ];
  return '<section class="staff-overview-section selection-examples"><h3>按选品流程交办</h3>'+
   '<p>直接说你想做的决定。选品负责人可以主办调研、提出建议，也可以只提供意见。示例可以修改。</p>'+
   '<div class="action-buttons">'+examples.map(([label,prompt])=>
    '<button type="button" class="secondary" data-employee-example="'+esc(e.id)+'" data-prompt="'+esc(prompt)+'">'+label+' →</button>'
   ).join('')+demo+'</div></section>';
 }
 function employeeMark(){
  return '<span class="emp-mark" aria-hidden="true"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="9.2" cy="7.5" r="3"/><path d="M3 20v-1.8a6.3 6.3 0 0 1 12.6 0V20M16 4.6a3.1 3.1 0 0 1 0 6M18 13a5.8 5.8 0 0 1 3 5.1V20"/></svg></span>';
 }
 function employeeStatus(e){
  if(e.mode==='code')return '源码草稿';
  if(e.exclusive&&!state.flows?.modelReady)return '待连接模型';
  return !e.enabled?'已停用':e.readiness?.ready===false?'待配置':'已启用';
 }
 function staffStatusTag(label){
  return `<span class="staff-status ${label==='已启用'?'success':['待配置','源码草稿','待连接模型'].includes(label)?'warning':''}">${esc(label)}</span>`;
 }
 function assignedWorkflows(){
  const byEmployee=new Map();
  for(const goal of state.goals){
   const plan=goal.flow?.plan;
   if(!plan?.name)continue;
   const ids=new Set([goal.assignedEmployeeId,...(goal.flow.nodes||[]).map(node=>node.assignment?.employeeId)]);
   for(const id of ids){
    if(!id)continue;
    if(!byEmployee.has(id))byEmployee.set(id,new Map());
    if(!byEmployee.get(id).has(plan.name))byEmployee.get(id).set(plan.name,goal.id);
   }
  }
  return byEmployee;
 }
 function directoryRecord(employee,workflows,code=false){
  const department=employeeCategory(employee);
  const label=departmentNames.get(department)||'其他岗位';
  const description=code?employee.role:employee.profile?.responsibilities||employee.instructions;
  const names=[...new Set([...(employee.templateIds||[]).map(id=>state.flows?.templates?.find(t=>t.id===id)?.name).filter(Boolean),...(workflows.get(employee.id)?.keys()||[])])];
  const status=employeeStatus(employee);
  const search=[employee.name,description,label,...names,code?'代码实现':employeeMode(employee),roleName(employee.roleId),employee.profile?.position,employee.profile?.persona,employee.profile?.strategy,
   ...(code?employee.capabilities||[]:employeeSkills(employee).map(skill=>skill.name))].join(' ').toLowerCase();
  return {employee,department,label,description,names,status,search,code};
 }
 function directoryRow(row,query){
  const {employee:e,description,names,label,status,code}=row;
  const href=code?'#employees/agent/'+encodeURIComponent(e.id):employeeLink(e);
  return `<tr data-staff-card data-staff-search="${esc(row.search)}" ${row.search.includes(query)?'':'hidden'}>
   <td><a class="staff-identity" href="${href}">${employeeMark(e)}<span class="staff-copy"><strong>${esc(e.name)}${e.exclusive?'<span class="staff-scope">本空间专属</span>':''}</strong><small title="${esc(description||'')}">${esc(description||'')}</small></span></a></td>
   <td>${esc(label)}</td><td title="${esc(names.join('、'))}">${names.length?esc(names.join('、')):'—'}</td>
   <td><div class="record-employee-actions">${staffStatusTag(status)}${!code&&e.mode!=='flow'?state.recordsUI?.remove('employees',e)||'':e.exclusive?'<button class="text-button" type="button" data-workspaces>空间设置</button>':''}</div></td></tr>`;
 }
 function employeeDetails(e,runs){
  const work=employeeWork(e),outputs=employeeOutputs(e,work,runs),tab=state.employeeTab||'work',skills=employeeSkills(e);
  const nav=[['work','岗位概览'],['experiences','执行策略'],...(['deliveries','settings'].includes(tab)?[[tab,tab==='deliveries'?'交付记录':'岗位设置']]:[])].map(([key,label])=>'<a href="'+employeeLink(e,key)+'" '+(key===tab?'aria-current="page"':'')+'>'+label+'</a>').join('');
  let content;
  if(tab==='work'){
   const profile=e.profile||{},flows=assignedWorkflows().get(e.id);
   const duties=profile.responsibilities||e.instructions;
   const strategy=profile.strategy||[profile.persona,profile.channel!=='general'&&profileLabel('channels',profile.channel),profile.tone!=='standard'&&profileLabel('tones',profile.tone)].filter(Boolean).join(' · ');
   const block=(title,value)=>value?`<section class="staff-overview-section"><h3>${title}</h3><p>${esc(value)}</p></section>`:'';
   const link=(page,label)=>`<a class="staff-link" href="${employeeLink(e,page)}">${label}</a>`;
   const model=data().models.find(m=>m.id===e.modelId);
   const baseIds=new Set(work.flatMap(goal=>goal.knowledge?.baseIds||[]));
   const knowledgeBases=(state.knowledge?.bases||[]).filter(base=>baseIds.has(base.id));
   const flowLinks=flows&&[...flows].map(([name,goalId])=>goalId?`<a class="staff-link" href="#overview/goal/${encodeURIComponent(goalId)}/tasks">${esc(name)} ↗</a>`:esc(name)).join('、');
   const linked=(e.templateIds||[]).map(id=>state.flows?.templates?.find(item=>item.id===id)).filter(Boolean);
   const methods=skills.filter(s=>s.id.startsWith('analysis.')&&s.id!=='analysis.opportunity');
   const resources=e.exclusive?[
    ['专属空间',esc(e.workspaceName)],['资料采集','<a class="staff-link" href="#ai-config/skills/browser.investigate">浏览器执行智能体</a>'+
     (e.id===selectionOwnerId?'<br>按需核对生意参谋市场排行、达摩盘热销新品、边界 BI 竞店上新和蝉妈妈站外线索。可用双重授权核对上新商品的天猫已售。评价只用已有资料。':'')],
    [e.id===selectionOwnerId?'可选分析技能':'按需分析',methods.map(s=>'<a class="staff-link" href="#ai-config/skills/'+encodeURIComponent(s.id)+'">'+esc(s.name)+'</a>').join('　')],
    ['任务流',linked.map(t=>'<button type="button" class="text-button" data-flow-template="'+esc(t.id)+'">'+esc(t.name)+' →</button>').join('、')],
    ['执行模型',state.flows?.modelReady?'跟随总控选模':'<a class="staff-link" href="#ai-config/models">连接分析模型 →</a>']
   ]:[['任务流',flowLinks||'尚无已分配的任务流'],['技能',esc(skills.map(skill=>skill.name).join('、')||'尚未装配')],
    ['任务关联知识库',esc(knowledgeBases.map(base=>base.name).join('、')||'暂无关联资料')],['执行方式',esc(model?.name||employeeMode(e))]];
   content=`<div class="staff-overview-grid"><section class="staff-overview-card">
    <header class="staff-overview-profile">${employeeMark()}<div><h2>${esc(e.name)}</h2><p>${esc(departmentNames.get(employeeCategory(e)))}</p></div>${staffStatusTag(employeeStatus(e))}</header>
    ${selectionExamples(e)}
    ${selectionRuntime(e)}
    ${e.origin?.kind==='reviewed_trial'?'<section class="staff-overview-section"><h3>独立复核后上架</h3><p>'+esc(e.origin.scope)+
     (state.goals?.some(g=>g.id===e.origin.goalId)?' <a class="staff-link" href="#overview/goal/'+encodeURIComponent(e.origin.goalId)+'">查看试跑任务 ↗</a>':'')+'</p></section>':''}
    ${block('岗位职责',duties)||block('岗位职责','尚未填写职责')}
    ${block('工作安排',[e.instructions!==duties&&e.instructions!==strategy?e.instructions:'',profile.deliverable&&'交付要求：'+profile.deliverable,profile.audience&&'服务对象：'+profile.audience].filter(Boolean).join(' · ')||e.readiness?.blockers?.join(' · ')||'尚未单独设置工作安排')}
    <section class="staff-overview-section"><div class="staff-overview-heading"><h3>当前执行策略</h3>${link('experiences','查看策略 →')}</div><p>${esc(strategy||'尚未设置岗位策略')}</p></section>
    ${block('职责边界',profile.boundaries)}
    ${e.mode==='flow'?'':`<details class="staff-runtime-preview"><summary>查看岗位运行设置 · Agent Runtime</summary>${runtimePreview(e)}</details>`}
    <footer class="staff-overview-footer">${e.revision?`<small>配置版本 v${esc(e.revision)}</small>`:''}${e.mode==='flow'?'':`<button class="secondary" data-employee-edit="${esc(e.id)}">编辑岗位</button>${state.recordsUI?.remove('employees',e)||''}`}</footer>
   </section><aside class="staff-overview-card"><h3>关联资源</h3><dl class="staff-resources">${resources.map(([label,value])=>`<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>
   <div class="staff-overview-footer">${link('settings','岗位设置 →')}${link('deliveries','交付记录 →')}</div></aside></div>`;
   content+='<section class="emp-section staff-overview-card"><div class="staff-overview-heading"><h3>负责的任务</h3>'+employeeAssignment(e)+'</div>'+(work.length?'<div class="emp-rows">'+work.map(g=>'<button data-open="'+esc(g.id)+'" data-open-tab="discussion"><span>'+esc(g.text)+'</span><span>查看任务 →</span></button>').join('')+'</div>':'<p class="emp-muted">还没有负责的任务。</p>')+'</section>';
   const pack=(data().contentPacks||[]).find(p=>p.employeeId===e.id&&e.mode==='skills'&&e.readiness?.ready&&e.skillIds?.length===1&&p.skillId===e.skillIds[0]);
   if(pack)content+='<section class="emp-section"><h2>制作'+esc(pack.name)+'</h2><div class="emp-box"><p>'+esc(pack.output)+'</p><div class="emp-actions"><button class="secondary" data-content-start="'+esc(pack.id)+'">填写商品资料</button></div></div></section>';
  }else if(tab==='experiences'){
   content=experiences.page(e);
  }else if(tab==='deliveries'){
   content='<section class="emp-section"><h2>'+ (e.mode==='flow'?'负责的任务交付':'岗位交付')+'</h2>'+(outputs.length?'<div class="emp-rows">'+outputs.map(({g,a})=>'<button data-preview="'+esc(a.id)+'" data-parent="'+esc(g.id)+'"><span><b>'+esc(a.title)+'</b><small>'+esc(g.text)+'</small></span><span>查看交付 →</span></button>').join('')+'</div>':'<div class="emp-empty">完成工作后，可在这里查看交付内容。</div>')+'</section>';
  }else{
   const model=data().models.find(m=>m.id===e.modelId);
   const settings=e.mode==='flow'?'':'<div class="emp-actions"><button class="secondary" data-employee-edit="'+esc(e.id)+'">编辑岗位</button><button class="secondary" data-employee-test="'+esc(e.id)+'" '+(e.readiness?.ready?'':'disabled')+'>试运行</button><button class="text-button" data-employee-clone="'+esc(e.id)+'">复制员工</button></div>';
   content='<section class="emp-section"><h2>执行方式</h2><div class="emp-box"><strong>'+esc(employeeMode(e))+'</strong><p>'+esc(e.mode==='flow'?'按照任务目标编排步骤，执行进展和阻塞原因在任务中展示。':e.mode==='model'?(model?.name||'待配置模型')+' · 最多 '+e.maxSteps+' 轮调用':e.readiness?.blockers?.join('、')||'按配置的顺序执行已装配的能力。')+'</p>'+settings+'</div></section>'+
    '<section class="emp-section"><h2>岗位能力</h2><div class="emp-rows">'+(skills.length?skills.map(s=>'<div><span><b>'+esc(s.name||s.id)+'</b><small>'+esc(s.description||s.scope||'')+'</small></span>'+(e.mode==='flow'||!data().skills.some(item=>item.id===s.id)?'':'<button class="text-button" data-skill-test="'+esc(s.id)+'">测试能力</button>')+'</div>').join(''):'<p class="emp-muted">尚未装配能力。</p>')+'</div></section>';
  }
  return `<div class="staff-view staff-detail"><header class="emp-head"><div><h1>${esc(e.name)}</h1><p>查看岗位定位、工作安排与关联资源。</p></div></header>
   <nav class="emp-tabs" aria-label="岗位详情">${nav}</nav>
   <a class="staff-page-back" href="#${lastDirectory}">← 返回数字员工</a>${content}</div>`;
 }
 function employeeResources(section){
  const back=`<a class="emp-back" href="#${lastDirectory}">← 返回岗位名录</a>`;
  if(section==='code')return `<div class="staff-view">${back}${legacyPage()}</div>`;
  const roles=section==='roles';
  const cards=roles?data().roles.map(r=>`<article class="staff-card"><h2>${esc(r.name)}</h2><p>${esc(r.responsibility)}</p><button class="secondary" data-role-new="${esc(r.id)}">从此岗位创建</button></article>`)
   :(data().recipes||[]).map(r=>`<article class="staff-card"><h2>${esc(r.employeeName||r.name)}</h2><p>${esc(r.name)}</p><p class="emp-muted">需要 ${esc(r.input)}</p><p>交付 ${esc(r.output)}</p><button class="secondary" data-recipe="${esc(r.id)}">${r.employeeId?'使用工作包':'添加并交办'}</button></article>`);
  return `<div class="staff-view">${back}<div class="emp-head"><h1>${roles?'岗位模板':'业务工作包'}</h1></div><div class="staff-grid">${cards.join('')}</div></div>`;
 }
 function employeesPage(){
  if(state.employeeSection==='new'&&state.employeeSourceNew)return codeDrafts.page(null,lastDirectory,connectedCodeAgents());
  if(state.employeeSection==='new'){
   const second=roleDesign?.step===2;
   return `<div class="staff-view staff-create-page"><header class="emp-head"><div><h1>${second?'工作安排':'创建数字员工'}</h1><p>${second?'确认职责、执行策略与可调用的能力。':'先明确这个岗位负责什么，再补充工作安排。'}</p></div></header>
    <div class="staff-create-body"><a class="staff-page-back" href="#${lastDirectory}">← 返回数字员工</a><div id="staff-wizard-slot"></div></div></div>`;
  }
  const staff=[...(state.flows?.employees||[]),...data().employees];
  if(state.employeeId){
   if(state.employeeSection==='agent'){
    const agent=state.agents.find(item=>item.id===state.employeeId);
    if(agent)return `<div class="staff-view"><a class="emp-back" href="#${lastDirectory}">← 返回岗位名录</a>${legacyPage(agent)}</div>`;
   }else{
    const employee=staff.find(item=>item.id===state.employeeId);
    if(employee?.mode==='code')return state.employeeTab==='source'?codeDrafts.page(employee,lastDirectory):codeDrafts.summary(employee,lastDirectory);
    if(employee){const runs=new Map(state.runs.map(r=>[r.id,r.finishedAt||r.createdAt]));return employeeDetails(employee,runs);}
   }
   return '<div class="staff-view"><h1>找不到这位员工</h1><a class="text-button" href="#employees">返回岗位名录</a></div>';
  }
  if(['roles','recipes','code'].includes(state.employeeSection))return employeeResources(state.employeeSection);
  const department=state.employeeDepartment||'all';
  const tabs=[{id:'all',label:'全部岗位'},...employeeCategories.filter(group=>group.id!=='other')];
  const directoryRoute=id=>id==='all'?'employees':'employees/department/'+id;
  lastDirectory=directoryRoute(department);
  const workflows=assignedWorkflows();
  const records=[...state.agents.map(e=>directoryRecord(e,workflows,true)),...staff.map(e=>directoryRecord(e,workflows))]
   .filter(row=>department==='all'||row.department===department);
  const query=employeeSearch.trim().toLowerCase();
  const count=records.filter(row=>row.search.includes(query)).length;
  return `<div class="staff-view staff-directory">
   <header class="emp-head"><div><h1>数字员工</h1><p>管理岗位职责、执行策略与可调用的任务流。</p></div></header>
   <nav class="emp-tabs" aria-label="按所属岗位筛选">${tabs.map(group=>`<a href="#${directoryRoute(group.id)}" ${group.id===department?'aria-current="page"':''}>${esc(group.label)}</a>`).join('')}</nav>
   <section class="staff-list-panel" aria-labelledby="staff-directory-title"><div class="emp-tools">
    <div class="staff-directory-count"><strong id="staff-directory-title">岗位名录</strong><small id="employee-visible-count" aria-live="polite">${count} 项</small></div>
    <label class="staff-directory-search"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="10" cy="10" r="6.5"/><path d="m15 15 5 5"/></svg><input type="search" id="employee-search" value="${esc(employeeSearch)}" aria-label="搜索岗位名录" placeholder="搜索名称或内容"></label>
    ${state.recordsUI?.bin()||''}<button type="button" class="primary" data-employee-new><svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-linecap="round" aria-hidden="true"><path d="M8 2v12M2 8h12"/></svg>创建岗位</button></div>
    <div class="table-scroll"><table class="staff-table"><thead><tr><th scope="col">数字员工</th><th scope="col">所属岗位</th><th scope="col">任务流</th><th scope="col">状态</th></tr></thead><tbody>${records.map(row=>directoryRow(row,query)).join('')}</tbody></table></div>
    <p class="emp-empty" id="employee-empty" ${count?'hidden':''}>${records.length?'没有符合搜索条件的员工。':'这个分类还没有员工。'}</p>
   </section></div>`;
 }
 function filterEmployeeCards(){
  const panel=$('.staff-list-panel');if(!panel)return;
  const query=employeeSearch.trim().toLowerCase();let hits=0;
  for(const row of panel.querySelectorAll('[data-staff-card]')){
   row.hidden=!row.dataset.staffSearch.includes(query);if(!row.hidden)hits++;
  }
  $('#employee-visible-count').textContent=hits+' 项';$('#employee-empty').hidden=hits>0;
 }
 document.addEventListener('input',event=>{
  if(event.target.id==='employee-search'){employeeSearch=event.target.value;filterEmployeeCards();}
 });
 function applicationsPage(){return head('工作应用','选择要完成的工作，提供资料，交给数字员工处理。')+'<div class=applications-page>'+imagesUI.card()+contentUI.page()+businessUI.page()+'</div>';}
 function knowledgePage(){return knowledgeUI.page({tab:state.knowledgeTab,sourcesContent:sourcesUI.page()});}
 const capabilityQueries={skills:'',models:''};
 let skillFilter='';
 function skillSource(s){return s.type==='analysis_method'?'本空间创建':s.type==='method'?'总控收录':s.type==='external'||s.type==='connector'?'连接器':'内置';}
 function skillStatus(s){
  if(s.id==='browser.investigate'&&state.agentBrowser)return '可调用';
  if(s.id==='browser.investigate'&&s.blockers?.length){
   const label={idle:'待启动',disabled:'已停用',starting:'启动中',failed:'启动失败'}[state.agentBrowserStatus?.status];
   if(state.connectors?.previewOnly)return '静态预览';
   if(state.agentBrowserStatus?.reportExtension)return '可用插件读报表';
   if(label)return label;
  }
  return s.requiresModel&&!state.flows?.modelReady?'待连接模型':s.type==='method'?'可复用':s.blockers?.length?'待配置':s.executor==='browser'?'已配置':'可调用';
 }
 const directoryModels=()=>modelDirectory(state);
 function generationHistory(item){
  if(!item)return '';
  const source=item.credentialSource===item.secretEnv?item.credentialSource:item.credentialSource==='MODEL_SECRET_PRIMARY'?'复用同一 API 根地址的 MODEL_SECRET_PRIMARY':item.credentialSource;
  const rows=[['concept','文生图'],['reference','参考图生成']].map(([key,label])=>{
   const job=item.recent?.[key];
   const detail=job?.status==='succeeded'?`<button type="button" class="text-button" data-image-view="${esc(job.id)}">查看图片</button>`:esc(job?.error||'');
   return `<div><strong>${label}</strong> · ${job?esc(generationLabels[job.status]):'尚未调用'} ${detail}</div>`;
  });
  return `<section class="generation-history" aria-label="本配置最近出图记录"><div>凭证来源 · ${esc(source||'尚未连接')}</div>${rows.join('')}</section>`;
 }
 const imageRolesConfigured=()=>state.images?.models?.some(m=>m.roleLabel);
 function modelMap(){
  const lead=state.flows?.analysisRoute,routes=state.flows?.modelRoutes||{},directory=directoryModels();
  const auto=lead?.source==='auto';
  const mode=auto?'总控自动分工':lead?.source==='workspace'?'工作空间指定模型':'基础组合';
  function row(label,preferred,route,image=false,key){
   const item=directory.find(m=>m.id===route?.id&&(m.type==='image')===image);
   const actual=item?item.name+(item.name===item.model?'':' · '+item.model):'—';
   const status=item?modelStatus(item):route?.source==='rules'?'已关闭':'未就绪';
   const edit=key&&modelRoles[key].models.length>1?`<button type="button" class="text-button" data-model-order="${key}" aria-haspopup="dialog" aria-label="调整顺序 · ${esc(label)}">调整顺序</button>`:'';
   return `<div class="model-route"><div><strong>${esc(label)}</strong>${edit}</div><span>${esc(preferred)}</span><span>${esc(actual)}</span>${abilityBadge(status)}</div>`;
  }
  const analysis=Object.entries(modelRoles).map(([key,role])=>row(role.label,orderedModels(key,state.flows?.settings?.modelOrder).join(' → '),routes[key],false,key)).join('');
  const images=Object.entries(imageRoles).map(([key,role])=>row(role.label,role.model,state.images?.routes?.[key],true)).join('');
  return `<details class="model-map" ${$('.model-map')?.open?'open':''}><summary>模型适用场景与路由 <span>${esc(mode)}</span></summary>
   <p>可按场景调整本空间的模型顺序。自动分工从左到右选择获准且可用的连接。手动指定的任务模型优先，图片按用途单独选择。</p>
   ${auto?'':'<button type="button" class="secondary" data-analysis-default="@auto">为新任务启用自动分工</button>'}
   <div class="table-scroll"><div class="model-route"><strong>使用场景</strong><span>自动选择顺序</span><span>当前连接</span><span>状态</span></div>${analysis}${images}</div>
   <p>网页判断使用浏览器提供的页面信息。图片附件只交给已测试的看图模型。任务中的实际调用和采纳情况见「深度分析」。</p>
  </details>`;
 }
 function editModelOrder(key){
  const settings=state.flows?.settings;
  if(!settings||!Object.hasOwn(modelRoles,key)||modelRoles[key].models.length<2)return;
  const space=currentWorkspace(),{revision}=settings,role=modelRoles[key];
  const saved=orderedModels(key,settings.modelOrder),draft=[...saved];
  const active=state.flows.modelRoutes?.[key]?.id;
  const auto=state.flows.analysisRoute?.source==='auto';
  const dialog=document.createElement('dialog');
  dialog.className='model-order-dialog';
  dialog.setAttribute('aria-labelledby','order-heading');
  dialog.setAttribute('aria-describedby','order-note');
  const hint=key==='page'?'网页判断只在取数步骤需要模型时调用。已有自动分工任务可在保存后重试取数。':'保存后对新任务的自动分工生效。';
  dialog.innerHTML=`<h2 id="order-heading">${esc(role.label)} · 调整顺序</h2>
   <p id="order-note">排在前面的模型优先。未通过连接测试或不符合权限要求的模型会跳过。${auto?hint:'当前未启用自动分工。保存仅更新顺序，启用后才会生效。'}</p>
   <ol aria-label="模型优先级"></ol>
   <span class="order-feedback" role="status"></span>
   <div class="form-error" role="alert"></div>
   <div class="order-actions"><button type="button" class="text-button" data-default>恢复默认</button>
    <button type="button" class="secondary" data-cancel>取消</button>
    <button type="button" class="primary" data-save>保存顺序</button></div>`;
  const list=dialog.querySelector('ol'),save=dialog.querySelector('[data-save]'),reset=dialog.querySelector('[data-default]');
  const feedback=dialog.querySelector('[role=status]'),error=dialog.querySelector('[role=alert]');
  const defaults=()=>draft.every((name,i)=>name===role.models[i]);
  function draw(){
   list.innerHTML=draft.map((name,i)=>{
    const matches=data().models.filter(m=>m.model===name);
    const current=matches.some(m=>m.id===active);
    const status=current?'当前连接':matches.some(m=>modelStatus(m)==='可调用')?'可调用':matches.length?modelStatus(matches[0]):'未添加';
    const button=(delta,label)=>`<button type="button" class="text-button" data-move="${delta}" aria-label="${label} ${esc(name)}" ${draft[i+delta]?'':'disabled'}>${label}</button>`;
    return `<li data-rank="${i}"><span aria-hidden="true">${i+1}</span><div>${esc(name)}<small class="${current?'is-current':''}">${esc(status)}</small></div>${button(-1,'上移')}${button(1,'下移')}</li>`;
   }).join('');
   save.disabled=draft.every((name,i)=>name===saved[i]);
   reset.disabled=defaults();
  }
  list.onclick=event=>{
   const button=event.target.closest('[data-move]');
   if(!button||button.disabled)return;
   const i=Number(button.closest('li').dataset.rank),delta=Number(button.dataset.move),to=i+delta;
   [draft[i],draft[to]]=[draft[to],draft[i]];
   draw();
   list.children[to].querySelector('[data-move="'+(draft[to+delta]?delta:-delta)+'"]').focus();
   feedback.textContent=draft[to]+' 已移到第 '+(to+1)+' 位';
  };
  reset.onclick=()=>{
   draft.splice(0,draft.length,...role.models);
   draw();
   feedback.textContent='已恢复默认顺序，保存后生效';
   (save.disabled?dialog.querySelector('[data-cancel]'):save).focus();
  };
  const close=()=>dialog.close();
  dialog.querySelector('[data-cancel]').onclick=close;
  dialog.onclose=()=>{
   window.removeEventListener('hashchange',close);
   dialog.remove();
  };
  save.onclick=async()=>{
   if(dialog.inert||save.disabled)return;
   if(currentWorkspace()!==space){close();toast('工作空间已切换，请重新设置。');return;}
   const modelOrder={...settings.modelOrder};
   if(defaults())delete modelOrder[key];else modelOrder[key]=draft;
   dialog.inert=true;
   dialog.oncancel=event=>event.preventDefault();
   try{
    if(revision!==state.flows.settings.revision)throw Error('总控设置已更新，请取消并重新调整。');
    await api('flows/settings',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision,modelOrder})});
    close();
    await refresh();
    if(currentWorkspace()===space){
     const map=$('.model-map');
     if(map){map.open=true;map.querySelector('[data-model-order="'+key+'"]').focus({preventScroll:true});}
     toast(role.label+'顺序已保存'+(auto?'':'，启用自动分工后生效'));
    }
   }catch(e){
    error.textContent=e.message;
    dialog.inert=false;dialog.oncancel=null;
   }
  };
  draw();
  window.addEventListener('hashchange',close);
  document.body.append(dialog);
  dialog.showModal();
 }
 function abilityBadge(status){
  const tone=['可调用','可复用'].includes(status)||status.endsWith('出图成功')?'good':status.endsWith('失败')?'bad':'pending';
  return `<span class="ability-status ${tone}">${esc(status)}</span>`;
 }
 // Match platform.reviewBrowser: a tested Tmall detail site owns its
 // account. Search on a different executor cannot use that account.
 function browserAccess(){
  const registered=Array.isArray(state.connectors)?state.connectors:state.connectors?.connectors||[];
  const ready=registered.filter(row=>row.ready&&row.scope==='website.read');
  const sites=origin=>ready.filter(row=>{
   try{return new URL(row.endpoint).origin===origin;}catch{return false;}
  });
  const details=sites('https://detail.tmall.com'),search=sites('https://list.tmall.com');
  const server=state.agentBrowser===true;
  const dedicated=details.length>0;
  const paired=search.filter(s=>s.executorId&&details.some(d=>d.executorId===s.executorId));
  const byKeyword=dedicated?paired.length===1&&details.filter(d=>d.executorId===paired[0].executorId).length===1:server;
  return {server,dedicated,byKeyword,configured:ready.length>0||server};
 }
 function directorySkills(){
  const methods=(data().learnedMethods||[]).map(method=>{
   const categories=method.categories||[],guidance=method.methods||[];
   return {...method,type:'method',categories,methods:guidance,
    description:[categories.join('、'),guidance[0]].filter(Boolean).join(' · ')};
  });
  const browser=browserAccess();
  // Planning branches are inputs to one flow. Keep standalone skills here.
  const local=data().skills.filter(item=>!item.id.startsWith('planning.')).map(item=>{
   if(item.id==='browser.investigate')return {...item,categories:['选品分析'],
    description:'添加常用网站并保存登录会话，读取已授权的报表，查询天猫评价和 1688 货源报价。',
    requires:browser.server?['商品关键词、商品链接或已授权的报表名称']:['查询目标和可用的执行浏览器'],
    outputs:['网页记录','数据来源与采集范围'],
    inputPolicy:'仅查看任务涉及的网页。遇到登录或安全验证时，由你完成操作。',
    blockers:browser.configured?[]:['查询前请启动工作台浏览器。']};
   if(item.id==='analysis.customer_feedback')return {...item,categories:['选品分析'],
    requires:['商品关键词、天猫商品链接或评论导出表'],
    inputPolicy:'在线查询读取商品页可见的买家评价。也可只分析本次上传的评论表。'};
   if(item.id.startsWith('analysis.'))return {...item,categories:[item.type==='analysis_method'?'本空间创建':'选品分析']};
   return item;
  });
  const directory=[...local.filter(s=>s.categories?.length),...methods,...local.filter(s=>!s.categories?.length)];
  const preview=state.flows?.capabilities?.find(item=>item.id==='cdp.preview');
  if(!preview)return directory;
  const connections=Array.isArray(state.connectors)?state.connectors:state.connectors?.connectors||[];
  const ready=connections.some(row=>row.provider==='browser'&&row.enabled);
  return [...directory,{...preview,requires:['人群筛选条件','已授权的 CDP 页面'],inputPolicy:'由任务总控调度，在已配对的浏览器完成预览。',blockers:ready?[]:['请配置并启用 CDP 浏览器连接器。']}];
 }
 function capabilityDirectory(tab){
  const isSkill=tab==='skills',records=isSkill?directorySkills():directoryModels();
  const query=capabilityQueries[tab],needle=query.trim().toLowerCase();
  const categories=isSkill?[...new Set(records.flatMap(item=>item.categories||[]))].sort((a,b)=>a.localeCompare(b,'zh-CN')):[];
  const options=[['','全部技能'],['learned','总控收录'],['内置','内置技能'],['连接器','连接器技能'],...categories.map(c=>['category/'+c,c])];
  if(isSkill&&!options.some(([key])=>key===skillFilter))skillFilter='';
  const visible=records.filter(item=>{
   if(isSkill&&skillFilter){
    const matches=skillFilter==='learned'?item.type==='method':skillFilter.startsWith('category/')?item.categories?.includes(skillFilter.slice(9)):skillSource(item)===skillFilter;
    if(!matches)return false;
   }
   return [item.name,item.description,item.id,item.model,isSkill?skillSource(item):item.provider,isSkill?'':item.type==='image'?'图片模型':'对话模型',...(item.categories||[]),...(item.methods||[]),...(item.guidance||[])]
    .join(' ').toLowerCase().includes(needle);
  });
  const rows=visible.map(item=>{
   const id=esc(item.id),isLocal=item.provider==='codex-local',image=item.type==='image';
   const name=isSkill?`<a href="#ai-config/skills/${encodeURIComponent(item.id)}">${esc(item.name)}</a>`:`<button type="button" data-model-edit="${id}">${esc(item.name)}</button>`;
   const glyph=image?'M3 4h18v16H3z M3 17l6-6 4 4 3-3 5 5 M15 8h1':isSkill?'M3 8l9-5 9 5-9 5z M3 12l9 5 9-5 M3 16l9 5 9-5':'M7 7h10v10H7z M9 3v4m6-4v4M9 17v4m6-4v4M3 9h4m-4 6h4m10-6h4m-4 6h4';
   const description=isSkill?item.description:image?[item.name!==item.model?item.model:'',item.provider==='codex_local'?'本机 Codex':item.provider==='gemini'?'Google Gemini':'OpenAI Images 兼容',item.roleLabel||(!imageRolesConfigured()&&item.isDefault?'默认出图':'')].filter(Boolean).join(' · '):[isLocal?'本机 Codex':item.model||item.endpoint,state.flows?.analysisRoute?.id===item.id?'默认分析':''].filter(Boolean).join(' · ');
   const analyst=!image&&!isSkill&&state.flows?.analysisRoute?.id!==item.id&&modelStatus(item)==='可调用';
   const manage=!isSkill?state.recordsUI?.remove(image?'images/models':'models',item):
    item.type==='method'?state.recordsUI?.remove('library',item):item.type==='analysis_method'?state.recordsUI?.remove('methods',item):'';
   const launch=isSkill&&(item.id==='browser.investigate'||item.id.startsWith('analysis.'));
   const action=launch?launchSkill(item,false):analyst?`<button type="button" class="text-button" data-analysis-default="${id}">设为默认分析</button>`:image&&!imageRolesConfigured()&&!item.isDefault&&item.ready?`<button type="button" class="text-button" data-image-default="${id}">设为默认</button>`:isSkill&&item.id==='cdp.preview'?'<button class="text-button" data-seed="在公司 CDP 预览人群，">创建预览任务</button>':isSkill&&skillLibrary.includes(item.id)?`<button class="text-button" data-launch-skill="${id}">使用技能</button>`:'';
   return `<tr><td><div class="ability-name"><span class="ability-mark"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.65"><path d="${glyph}"/></svg></span><div>${name}<small>${esc(description)}</small></div></div></td>
    <td>${item.type==='method'?'技能方法':isSkill?'技能':image?'图片模型':'对话模型'}</td><td>${isSkill?skillSource(item):'工作空间'}</td><td><div class="ability-row-end">${abilityBadge(isSkill?skillStatus(item):modelStatus(item))}${action}${manage||''}</div></td></tr>`;
  }).join('');
  const blank=needle?'没有匹配的能力':isSkill&&skillFilter==='learned'?'总控尚未收录公开技能方法':isSkill?'当前没有匹配的技能':'尚未添加模型连接';
  return `<section class="ability-directory"><div class="ability-toolbar"><h2>能力目录 <small id="ability-count">${visible.length} 项</small></h2>
   ${isSkill?`<label class="ability-filter"><select id="ability-filter" data-catalog="skills" aria-label="按来源或收录分类筛选">${options.map(([key,label])=>`<option value="${esc(key)}" ${key===skillFilter?'selected':''}>${esc(label)}</option>`).join('')}</select></label>`:''}
   <label class="ability-search"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="10" cy="10" r="6.5"/><path d="m15 15 5 5"/></svg><input type="search" id="ability-search" data-catalog="${tab}" value="${esc(query)}" placeholder="搜索名称或内容" aria-label="搜索名称或内容"></label>
   ${state.recordsUI?.bin()||''}${isSkill?'<button type="button" class="primary" data-seed="新建一个可复用的分析技能。我希望它解决的问题是">＋ 创建分析技能</button>':'<button type="button" class="primary" data-model-new>＋ 添加模型</button>'}</div>
   ${isSkill?'':modelMap()}<div class="table-scroll"><table class="ability-table"><thead><tr><th>能力名称</th><th>类型</th><th>来源</th><th>状态</th></tr></thead>
    <tbody>${rows||`<tr><td colspan="4" class="ability-empty">${blank}</td></tr>`}</tbody></table></div></section>`;
 }
 function updateAbilityRows(control){
  const tab=control.dataset.catalog;
  const template=document.createElement('template');template.innerHTML=capabilityDirectory(tab);
  const panel=control.closest('.ability-directory');
  panel.querySelector('tbody').replaceWith(template.content.querySelector('tbody'));
  panel.querySelector('#ability-count').textContent=template.content.querySelector('#ability-count').textContent;
 }
 document.addEventListener('input',event=>{
  if(event.target.id!=='ability-search'||!Object.hasOwn(capabilityQueries,event.target.dataset.catalog))return;
  capabilityQueries[event.target.dataset.catalog]=event.target.value;
  updateAbilityRows(event.target);
 });
 document.addEventListener('change',event=>{
  if(event.target.id!=='ability-filter')return;
  skillFilter=event.target.value;
  updateAbilityRows(event.target);
 });
 const quoteExample='在1688找花洒，只查报价';
 function browserGuidance(browser){
  const {server,dedicated,byKeyword}=browserAccess();
  const review=dedicated?byKeyword?'天猫评价与搜索由已连接的专用浏览器执行。':
   '天猫评价使用专用浏览器。请在任务中粘贴商品详情链接，或在同一节点配置天猫搜索。':
   server?'可用商品关键词搜索天猫，也可直接提供商品链接。':'查询天猫评价需启用工作台浏览器或连接天猫商品评价网站。';
  const model=!state.flows?.modelReady?'<p>查天猫评价和分析资料仍待连接模型。<a class="staff-link" href="#ai-config/models">连接分析模型 →</a></p>':'';
  const guide=server?'<h3>工作台浏览器　<span class="ability-status good">agent-browser 已启动</span></h3>'+
   '<p>开始浏览网站时，「讨论」页会自动显示「任务浏览器」。需要验证时点「接管浏览器」。</p>':
   browserSessions?.bootPanel?.()||(state.connectors?.previewOnly?'<p>静态预览无法启动浏览器。请打开服务端工作台。</p>':
    '<p>请在服务端运行 <code>npm run start:muyaju</code> 后刷新工作台。</p>');
  const reports=browser?(browserSessions?.reportTools?.()||''):'';
  const login=server?(!dedicated&&browserSessions?.enabled?.('tmall')!==false?'<button type="button" class="text-button" data-browser-start="tmall">登录天猫</button>':'')+
   (browser&&browserSessions?.enabled?.('1688')!==false?'<button type="button" class="text-button" data-browser-start="1688">登录 1688</button>':''):'';
  return guide+(server||dedicated||!browser?'<p>'+review+'</p>':'')+model+'<div class="action-buttons">'+login+'<a class="staff-link" href="#ai-config/connectors">管理连接器 →</a></div>'+reports;
 }
 function skillPrompt(skill){
  if(skill.id==='analysis.customer_feedback'||skill.id==='browser.investigate'){
   const {server,byKeyword,dedicated}=browserAccess();
   if(skill.id==='browser.investigate'&&server&&!state.flows?.modelReady)return quoteExample;
   if(byKeyword)return '去天猫查花洒的买家评价，只做消费者洞察。请列出原文依据和改进建议。';
   if(dedicated)return '请读取以下天猫商品链接的买家评价，只做消费者洞察，列出原文依据和改进建议。';
   if(skill.id==='analysis.customer_feedback')return '只用附件里的评论表做消费者洞察，列出使用问题、原文依据和改进建议。';
   return '请用浏览器执行智能体读取已授权网站的可见报表，核实统计周期和成交数据并注明来源。';
  }
  return '仅使用「'+skill.name+'」分析本次资料，重点判断';
 }
 function launchSkill(skill,detail){
  const browser=skill.id==='browser.investigate',prompt=skillPrompt(skill);
  if(browser&&skill.blockers?.length)return detail?'':'<a class="staff-link" href="#ai-config/skills/browser.investigate">查看设置 →</a>';
  const button=(text,name,kind)=>'<button type="button" class="'+kind+'" data-seed="'+esc(text)+'">'+name+'</button>';
  if(!detail)return button(prompt,'使用技能','text-button');
  if(!browser||!state.agentBrowser)return button(prompt,'使用技能','primary');
  const quotes=prompt===quoteExample;
  const quick=(site,text,label,kind)=>browserSessions?.enabled?.(site)===false?'':button(text,label,kind).replace('<button ','<button data-market-shortcut="'+site+'" ');
  return (quotes?'':quick('tmall',prompt,'查天猫评价','primary'))+quick('1688',quoteExample,'查 1688 报价',quotes?'primary':'secondary');
 }
 function skillDetailPage(id){
  const skill=directorySkills().find(item=>item.id===id);
  const back='<a class="capability-back" href="#ai-config/skills">← 返回能力目录</a>';
  if(!skill)return head('技能详情','')+back+'<div class="panel ability-empty">找不到这项技能。</div>';
  if(skill.type==='method'){
   let source;
   try{const link=new URL(skill.sourceUrl);if(link.protocol==='https:'&&!link.username&&!link.password)source=link;}catch{}
   const instructions=skill.guidance?.length?skill.guidance:skill.methods;
   return head(esc(skill.name),'总控从公开技能文档收录的方法。')+back+`<div class="ability-detail"><section class="panel"><h2>适用方法</h2>
    <ul class="skill-methods">${instructions.map(method=>`<li>${esc(method)}</li>`).join('')}</ul></section>
    <section class="panel"><h2>收录信息</h2><dl><dt>分类</dt><dd>${esc(skill.categories.join('、'))}</dd>
    <dt>来源</dt><dd>${source?`<a href="${esc(source.href)}" target="_blank" rel="noopener noreferrer">${esc(source.hostname)} · 查看技能原文 ↗</a>`:'公开技能文档'}</dd>
    <dt>文档版本</dt><dd><code>${esc(skill.revision)}</code></dd></dl>${state.recordsUI?.remove('library',skill)||''}</section></div>`;
  }
  const employees=[...(state.flows?.employees||[]),...data().employees].filter(e=>e.skillIds?.includes(id)).map(e=>`<a href="#employees/${encodeURIComponent(e.id)}">${esc(e.name)}</a>`);
  const source=skillSource(skill);
  const analysis=id.startsWith('analysis.'),browser=id==='browser.investigate';
  const access=id==='analysis.customer_feedback'||browser?browserGuidance(browser):'';

  const edit=skill.type==='analysis_method'?'修订':'改编';
  const methodDetails=skill.type==='analysis_method'?'<dt>试跑来源</dt><dd>'+
   (state.goals?.some(g=>g.id===skill.goalId)?'<a href="#overview/goal/'+encodeURIComponent(skill.goalId)+'/tasks">查看验证任务 ↗</a>':'历史试跑任务')+'</dd>'+
   (skill.origin?.kind==='reviewed_trial'?'<dt>复核范围</dt><dd>'+esc(skill.origin.scope)+'</dd>':'')+'<dt>核查问题</dt><dd>'+esc(skill.questions.join('　'))+'</dd>'+
   (skill.history?.length?'<dt>历史版本</dt><dd>'+skill.history.map(row=>'<details><summary>v'+esc(row.version)+'</summary><p>'+esc(row.method)+'</p></details>').join('')+'</dd>':''):'';
  const actions=analysis||browser?launchSkill(skill,true)+(analysis?'<button class="secondary" data-seed="'+esc(edit+'技能「'+skill.name+'」，新的分析要求是')+'">'+edit+'技能</button>':'')+
   (skill.sample&&!browser?'<button class="text-button" data-skill-test="'+esc(id)+'">用样例测试</button>':''):id==='cdp.preview'?'<button class="primary" data-seed="在公司 CDP 预览人群，">创建预览任务</button><a class="secondary" href="#ai-config/connectors">管理连接器</a>':`${skillLibrary.includes(id)?`<button class="primary" data-launch-skill="${esc(id)}">使用技能</button>`:''}<button class="secondary" data-skill-test="${esc(id)}">配置测试</button>`;
  const description=`<section class="panel"><div class="section-title"><h2>技能说明</h2>${abilityBadge(skillStatus(skill))}</div>
   <dl><dt>技能标识</dt><dd>${esc(skill.id)}</dd><dt>来源</dt><dd>${source} · v${esc(skill.version||1)}</dd>
   <dt>所需输入</dt><dd>${esc((skill.requires||[]).join('、')||'按任务提供')}</dd>
   ${skill.outputs?.length?`<dt>输出</dt><dd>${esc(skill.outputs.join('、'))}</dd>`:''}
   ${skill.inputPolicy?`<dt>调用说明</dt><dd>${esc(skill.inputPolicy)}</dd>`:''}${methodDetails}</dl></section>`;
  const selection=browser&&state.flows?.employees?.find(e=>e.id===selectionOwnerId&&e.exclusive);
  const usage=`<section class="panel">${selection?'<h2>慕雅居选品</h2><p>告诉总控选品目标，或从 <a class="staff-link" href="'+employeeLink(selection)+'">'+esc(selection.name)+' →</a> 交办。总控安排负责人按需取证并汇报，随后交叉核对各渠道资料。需要登录时再接管浏览器。</p>':''}
   ${selection?'<h3>单独使用浏览器</h3>':'<h2>使用技能</h2>'}${!browser&&skill.blockers?.length?`<p>${esc(skill.blockers.join('；'))}</p>`:''}
   ${browser&&state.agentBrowser?'<p>示例商品为花洒，发送前可以更换。</p>':''}
   ${actions?`<div class="action-buttons">${actions}${skill.type==='analysis_method'?state.recordsUI?.remove('methods',skill)||'':''}</div>`:''}${access}
   <h3>已装配的岗位</h3><p class="ability-roles">${employees.join(' · ')||(analysis||browser?'当前由总控按任务调度':'尚无岗位装配')}</p></section>`;
  return head(esc(skill.name),esc(skill.description))+back+'<div class="ability-detail">'+(access?usage+description:description+usage)+'</div>';
 }
 function capabilityPage(){const d=data(),tab=state.configTab||'models';let body='';
 if(tab==='models'&&state.modelForm)return modelPage();
 if(tab==='connectors')body=connectorsUI.page();
 else if(tab==='market')body=setupUI.marketPage();
 else if(tab==='search')body=setupUI.searchPage();
 else if(tab==='stores')body=setupUI.storesPage();
 else if(tab==='external')body=businessUI.externalPage();
 else if(tab==='legacy')body=legacyPage();
 else if(tab==='sources')body=sourcesUI.page();
 else if(tab==='catalog'){
 const entries=d.capabilities.filter(c=>(!roleFilter||c.roleId===roleFilter)&&(!statusFilter||c.state===statusFilter)&&(!query||(c.name+c.description).includes(query)));
 body=`<div class="catalog-filters"><label>搜索能力<input id="cap-search" type="search" placeholder="如：上架、利润、库存" value="${esc(query)}"></label><label>岗位<select id="cap-role"><option value="">全部岗位</option>${d.roles.map(r=>`<option value="${r.id}" ${r.id===roleFilter?'selected':''}>${esc(r.name)}</option>`).join('')}</select></label><label>实现状态<select id="cap-status"><option value="">全部状态</option>${Object.entries(statusName).map(([v,n])=>`<option value="${v}" ${v===statusFilter?'selected':''}>${n}</option>`).join('')}</select></label></div><p class="field-hint">匹配 ${entries.length} / ${d.capabilities.length} 项 · 对应 V2.4 §3.3，未去重</p><div class="catalog-list">${entries.map(c=>`<article class="catalog-row"><div><span class="eyebrow">${esc(c.id)} · ${esc(roleName(c.roleId))}</span><h3>${esc(c.name)}</h3><p>${esc(c.description)}</p></div><div>${badge(statusName[c.state],c.state==='implemented')}<p>${esc(c.scope)}</p>${c.skillIds.map(id=>`<button class="text-button" data-skill-test="${id}">测试相关 Skill →</button>`).join('')}</div></article>`).join('')||'<div class="note">没有匹配的能力，请调整筛选。</div>'}</div>`;
 }else if(tab==='skills'||tab==='models'){
  if(tab==='skills'&&state.skillDetail)return skillDetailPage(state.skillDetail);
  body=capabilityDirectory(tab);
 }
 const sections=[['skills','技能'],['models','模型'],['connectors','连接器']];
 const primaryTab=['market','stores','search','external'].includes(tab)?'connectors':['catalog'].includes(tab)?'skills':tab;
 const related=tab==='skills'?'<button class="text-button" data-cap-tab="catalog">能力建设进度 →</button>':'';
 const previous=$('.config-section-nav');
 const sameTab=previous?.dataset.active===tab&&previous.dataset.positioned==='true';
 const left=previous?.scrollLeft||0;
 const focused=previous?.contains(document.activeElement);
 requestAnimationFrame(()=>{
  const nav=$('.config-section-nav');
  if(!nav||nav.dataset.active!==tab)return;
  nav.dataset.positioned='true';
  const button=nav.querySelector('[aria-pressed=true]');
  if(!button)return;
  if(focused)button.focus({preventScroll:true});
  if(sameTab){nav.scrollLeft=left;return;}
  const bounds=nav.getBoundingClientRect(),item=button.getBoundingClientRect();
  if(item.right>bounds.right)nav.scrollLeft+=item.right-bounds.right+8;
  else if(item.left<bounds.left)nav.scrollLeft+=item.left-bounds.left-8;
 });
 const progress=tab==='catalog'?`<div class="note">查看能力的实现进度，或前往 <button class="text-button" data-view="flows">任务流 →</button></div><div class="workforce-metrics">${metric('规划能力条目',d.capabilities.length)}${metric('限定能力已实现',d.capabilities.filter(c=>c.state==='implemented').length)}${metric('部分实现',d.capabilities.filter(c=>c.state==='partial').length)}${metric('仍在规划',d.capabilities.filter(c=>c.state==='planned').length)}</div>`:'';
 return head('AI 基础能力配置','配置总控和数字员工可以调用的技能、模型与连接器。')+`<div class="config-sections"><nav class="config-section-nav" data-active="${esc(tab)}" aria-label="AI基础能力配置分类">${sections.map(([id,name])=>`<button type="button" data-cap-tab="${id}" aria-pressed="${primaryTab===id}">${name}</button>`).join('')}</nav><div class="settings-body">${progress}${body}${related}</div></div>`;


 }
 function memberOptions(kind,only){return data().employees.map(e=>`<label class="agent-option"><input type="checkbox" name="agents" value="${e.id}" ${e.readiness.ready?'':'disabled'} ${(only?e.id===only:kind==='analysis'?['profit','analysis','coordination'].includes(e.roleId):['employee-merchandise','employee-creative','employee-profit','employee-coordination'].includes(e.id))&&e.readiness.ready?'checked':''}><span>${esc(e.name)}<small>${esc(e.readiness.label)}${e.readiness.blockers.length?' · '+e.readiness.blockers.map(esc).join('；'):''}</small></span></label>`).join('');}
 function mount(){document.body.insertAdjacentHTML('beforeend',`
 <dialog id="role-brief-dialog" aria-labelledby="role-brief-title"><form id="role-brief-form">
  <div class="dialog-head"><h2 id="role-brief-title">创建数字员工</h2><button type="button" class="icon-btn" data-close-workforce="role-brief-dialog" aria-label="关闭创建员工">×</button></div>
  <fieldset class="staff-create-method"><legend>创建方式</legend><label><input name="staff-create-method" type="radio" value="brief" checked>描述岗位</label><label><input name="staff-create-method" type="radio" value="code">代码构建</label></fieldset>
  <div id="role-inputs"><label>岗位名称<input id="role-name" maxlength="80" placeholder="例如，售后分诊客服"></label>
  <label>这个岗位负责什么<textarea id="role-brief" required maxlength="1600" rows="4" placeholder="例如，处理店铺售后咨询，核实订单并准备退换货或补发建议。"></textarea><small>系统会根据描述拟定职责、交付要求和边界，并推荐技能。下一步可以修改。</small></label>
  <section class="staff-runtime-entry"><div><strong>岗位运行设置 · Agent Runtime</strong><p>也可以跳过自动识别，直接填写职责、验收条件和限制，选择可用技能。</p></div>
   <button type="button" class="secondary" id="role-manual">手动填写</button></section></div>
  <label id="role-followup" hidden><span id="role-question"></span><textarea id="role-answer" rows="2" maxlength="800"></textarea></label>
  <p id="role-brief-error" class="form-error" role="alert"></p>
  <div class="emp-create-path"><button type="button" class="text-button" data-employee-resource="roles">岗位模板</button><button type="button" class="text-button" data-employee-resource="recipes">业务工作包</button></div>
  <div class="dialog-footer" id="role-brief-footer"><span>本次目标、记忆和证据在接到任务后按需补充。</span><button id="role-current-draft" type="button" class="text-button" hidden>查看当前草案</button><button id="role-design-submit" class="primary" type="submit">继续设置 →</button></div>
 </form></dialog>
 <dialog id="employee-dialog" aria-labelledby="employee-title"><form id="employee-form">
  <div class="dialog-head"><h2 id="employee-title">创建数字员工</h2><button type="button" class="icon-btn" data-close-workforce="employee-dialog" aria-label="关闭员工配置">×</button></div>
  <section class="staff-runtime-entry"><div><strong>岗位运行设置 · Agent Runtime</strong><p>这里保存岗位默认值。接到任务后补充本次目标、记忆和证据。工具和操作权限由系统校验。</p></div></section>
  <details class="staff-runtime-preview" id="employee-runtime-preview"><summary>预览本岗位如何执行任务</summary><div id="employee-runtime-fields"></div></details>
  <label>岗位名称<input id="employee-name" required maxlength="80"></label>
  <label>岗位职责<textarea id="employee-responsibilities" rows="3" maxlength="1600"></textarea></label>
  <label>执行策略<textarea id="employee-strategy" maxlength="800" rows="3" placeholder="例如，优先核对客户已提供的凭据，再补收缺少的资料。"></textarea></label>
  <div class="data-fields"><label>所属岗位<select id="employee-department">${employeeCategories.map(category=>`<option value="${category.id}">${esc(category.label)}</option>`).join('')}</select></label><label>岗位方向<select id="employee-role">${data().roles.map(r=>`<option value="${r.id}">${esc(r.name)}</option>`).join('')}</select></label></div>
  <div class="employee-scope-fields">${roleFields.filter(([key])=>key!=='responsibilities').map(([key,label,limit,hint])=>`<label>${esc(label)}<textarea id="employee-${key}" rows="2" maxlength="${limit}" placeholder="${esc(hint||'')}"></textarea></label>`).join('')}</div>
  <p class="employee-skill-summary"><b>已选技能</b> <span id="employee-skill-summary"></span> <button type="button" class="text-button" id="employee-adjust-skills">调整</button></p>
  <p id="employee-design-gaps" class="field-hint" hidden></p>
  <details id="employee-profile-details"><summary>沟通风格与人设</summary>
  <div class="employee-profile-form">
   <div class="data-fields"><label>沟通风格<select id="employee-tone"></select></label><label>运营平台<select id="employee-channel"></select></label></div>
   <p class="field-hint">客服分诊按沟通风格起草回复，运营漏斗按平台给出建议。</p>
   <details id="employee-custom-profile"><summary>人设说明</summary>
    <p class="field-hint">模型员工执行任务时会参考这些说明。</p>
    <label>人设说明<textarea id="employee-persona" maxlength="300" rows="2" placeholder="例如，接到售后咨询时，先向客户确认诉求。"></textarea></label>
   </details>
  </div></details>
  <details id="employee-execution"><summary>执行方式与装配技能</summary>
   <div class="data-fields"><label>执行方式<select id="employee-mode"><option value="skills">顺序执行 · 代码 / 外部能力</option><option value="model">模型驱动 · 自主选择技能</option></select></label><label>模型连接<select id="employee-model"><option value="">尚未选择模型</option></select></label></div>
   <p id="employee-mode-hint" class="field-hint"></p><label>补充执行要求<textarea id="employee-instructions" rows="2" maxlength="4000"></textarea></label><fieldset><legend>装配技能</legend><div class="skill-options"></div></fieldset>
   <label>模型循环上限<input id="employee-steps" type="number" min="1" max="8" required></label>
  </details>
  <label class="confirm-check"><input id="employee-enabled" type="checkbox">启用该员工</label><p id="employee-error" class="form-error" role="alert"></p>
  <div class="dialog-footer"><button id="role-revise" type="button" class="text-button" hidden>修改岗位需求</button><button id="employee-save" type="submit" class="primary">保存员工</button><button id="employee-delegate" type="submit" class="secondary" hidden>创建并交办</button></div></form></dialog>
 <dialog id="skill-dialog" aria-labelledby="skill-title"><div class="dialog-head"><h2 id="skill-title">Skill 测试</h2><button class="icon-btn" data-close-workforce="skill-dialog" aria-label="关闭Skill测试">×</button></div><p class="field-hint">下方为虚构测试输入，可修改后运行。缺少字段时会返回待补充项。</p><label>测试输入（JSON）<textarea id="skill-input" rows="12" class="code-input"></textarea></label><p id="skill-error" role="alert"></p><div class="dialog-footer"><span>只读计算，不执行业务写入</span><button class="primary" id="skill-run">运行并查看记录</button></div></dialog>`);}
 function modeHint(){const model=$('#employee-mode').value==='model';$('#employee-model').disabled=!model;$('#employee-steps').disabled=!model;$('#employee-mode-hint').textContent=model?'使用真实模型选择Skill并依据结果生成说明；缺连接或测试未通过时阻止运行。':'按装配列表顺序执行代码与外部能力；本平台不做模型规划，外部服务可能调用模型。';}
 function resetRoleBrief(roleId){
  const role=data().roles.find(r=>r.id===roleId);
  roleDesign={roleId,step:1,department:state.employeeDepartment,answers:{},result:null};
  $('#role-name').value=role?.name.replace(/数字员工$/,'')||'';
  $('#role-brief').value=role?.responsibility||'';
  $('[name=staff-create-method][value=brief]').checked=true;
  showCreateMethod();
  showRoleBrief();
 }
 function openRoleBrief(roleId){resetRoleBrief(roleId);navigate('employees/new');$('#role-name')?.focus();}
 function connectedCodeAgents(){
  if(!state.agents.length)return '';
  return `<details class="staff-connected-agents"><summary>使用已接入的代码 Agent</summary>${state.agents.map(agent=>`<a class="staff-code-option" href="#employees/agent/${encodeURIComponent(agent.id)}"><span><strong>${esc(agent.name)}</strong><small>${esc(agent.role)}</small></span><span aria-hidden="true">→</span></a>`).join('')}</details>`;
 }
 function restoreBrief(draft){
  roleDesign.department=draft.department;
  const brief=$('#role-brief');
  if(brief.value!==draft.instructions){brief.value=draft.instructions;brief.dispatchEvent(new Event('input'));}
  $('#role-name').value=draft.name;
  $('[name=staff-create-method][value=brief]').checked=true;
  showCreateMethod();
 }
 function showCreateMethod(){
  if($('[name=staff-create-method]:checked')?.value==='code'){
   const name=$('#role-name').value.trim(),department=employeeCategory({name,department:roleDesign.department});
   codeDrafts.start({name,instructions:$('#role-brief').value,department});navigate('employees/new/code');
   return;
  }
  $('#role-followup').hidden=!roleDesign.result?.question;
  $('#role-brief').required=true;$('#role-answer').required=!!roleDesign.result?.question;
  $('#role-current-draft').hidden=!roleDesign.result;
  $('#role-design-submit').textContent=roleDesign.result?.question?'更新岗位安排':'继续设置 →';
 }
 function detachEditor(){
  const source=$('#employee-code-form');
  if(source&&state.view==='employees'&&state.employeeSection==='new'&&!state.employeeSourceNew){
   briefFromCode={name:source.elements.name.value,instructions:source.elements.instructions.value,department:source.elements.department.value};
  }
  const inline=$('#staff-wizard-slot dialog');
  if(inline){inline.close();document.body.append(inline);}
  if(state.view!=='employees'||state.employeeSection!=='new'){roleDesign=null;briefFromCode=null;}
 }
 function attachEditor(){
  const current=state.view==='employees'?[state.employeeSection,state.employeeDepartment,state.employeeId,state.employeeTab,state.employeeSourceNew,roleDesign?.step].join('/'):'';
  if(!(state.view==='employees'&&(state.employeeSection==='new'||state.employeeTab==='source')))codeDrafts.clear();
  if(current!==lastEmployeeView&&(state.employeeId||state.employeeSection==='new'))window.scrollTo(0,0);
  lastEmployeeView=current;
  const slot=$('#staff-wizard-slot');
  if(!slot||!state.workforce)return;
  initialize();
  if(!roleDesign)resetRoleBrief();
  if(briefFromCode){restoreBrief(briefFromCode);briefFromCode=null;}
  const second=roleDesign.step===2;
  const dialog=$(second?'#employee-dialog':'#role-brief-dialog');
  const steps=document.createElement('ol');steps.className='staff-wizard-steps';steps.setAttribute('aria-label','创建进度');
  steps.innerHTML=['岗位定位','工作安排','完成'].map((name,i)=>`<li ${i===(second?1:0)?'aria-current="step"':''}><span>${i+1}</span>${name}</li>`).join('');
  slot.append(steps,dialog);dialog.show();
 }
 function showRoleBrief(){
  const question=roleDesign.result?.question;
  $('#role-brief-error').textContent='';
  $('#role-followup').hidden=!question;
  $('#role-answer').required=!!question;
  $('#role-answer').maxLength=roleFields.find(([key])=>key===question?.key)?.[2]||800;
  $('#role-answer').value=question?roleDesign.answers[question.key]||'':'';
  $('#role-question').textContent=question?.text||'';
  $('#role-current-draft').hidden=!roleDesign.result;
  $('#role-design-submit').textContent=question?'更新岗位安排':'继续设置 →';
  if(question)$('#role-answer').focus();
 }
 function reviewRole(){
  roleDesign.step=2;
  const proposal=roleDesign.result.employee;
  if(roleDesign.reviewed===proposal){render(true);return;}
  roleDesign.reviewed=proposal;
  const name=$('#role-name').value.trim();
  openEmployee(name?{...proposal,name,profile:{...proposal.profile,position:proposal.profile.position||name}}:proposal,null,false,true);
 }
 function manualRole(){
  if($('#role-design-submit').disabled)return;
  const description=$('#role-brief').value.trim(),roleId=roleDesign.roleId||'custom';
  if(!roleDesign.result?.manual){
   roleDesign.description=description;
   roleDesign.result={manual:true,employee:{name:'',roleId,profile:{responsibilities:description}}};
  }
  reviewRole();
 }
 async function requestRoleDesign(e){
  e.preventDefault();
  const session=roleDesign,button=$('#role-design-submit'),brief=$('#role-brief'),answer=$('#role-answer');
  if(!session||button.disabled)return;
  const description=brief.value.trim();
  if(!description){$('#role-brief-error').textContent='请描述这个岗位要负责的工作。';brief.focus();return;}
  const question=session.result?.question;
  if(!question&&session.reviewed&&description===session.description){reviewRole();return;}
  if(question){
   if(!answer.value.trim()){answer.focus();return;}
   session.answers[question.key]=answer.value.trim();
  }
  session.description=description;button.disabled=true;$('#role-manual').disabled=true;brief.readOnly=true;answer.readOnly=true;
  try{
   const result=await post('workforce/role-design',{description,roleId:session.roleId,answers:session.answers});
   if(session!==roleDesign||state.employeeSection!=='new'||state.view!=='employees')return;
   session.result=result;
   if(result.question)showRoleBrief();else reviewRole();
  }catch(err){$('#role-brief-error').textContent=err.message;}
  finally{button.disabled=false;$('#role-manual').disabled=false;brief.readOnly=false;answer.readOnly=false;}
 }
 const selectedSkills=()=>[...document.querySelectorAll('[name=employee-skills]:checked')].map(c=>c.value);
 function employeeSettings(){
  const value=field=>$('#employee-'+field).value.trim();
  const profile=Object.fromEntries([...roleFields.map(([key])=>key),'tone','channel','persona','strategy'].map(key=>[key,value(key)]));
  return {revision:editing?.revision,name:value('name'),roleId:value('role'),department:value('department'),
   instructions:value('instructions')||profile.responsibilities,profile,mode:value('mode'),modelId:value('model')||null,
   skillIds:selectedSkills(),enabled:$('#employee-enabled').checked,maxSteps:Number(value('steps'))};
 }
 function updateRuntimePreview(){
  if($('#employee-runtime-preview').open)$('#employee-runtime-fields').innerHTML=runtimePreview(employeeSettings());
 }
 function updateSkillSummary(){
  const ids=selectedSkills();
  $('#employee-skill-summary').textContent=ids.length?ids.map(id=>data().skills.find(s=>s.id===id)?.name||id).join('、'):'尚未装配技能';
  updateRuntimePreview();
 }
 function openEmployee(item,roleId,clone=false,proposed=false){
 const role=data().roles.find(r=>r.id===(roleId||item?.roleId))||data().roles[2];editing=clone||proposed?null:item;
 $('#employee-title').textContent=proposed?'工作安排':editing?'编辑数字员工':'复制数字员工';
 $('#employee-delegate').hidden=!!editing;$('#role-revise').hidden=!proposed;
 $('#employee-save').textContent=editing?'保存修改':'创建数字员工';$('#employee-save').className='primary';
 const gaps=proposed?roleDesign.result.gaps||[]:[];
 $('#employee-design-gaps').textContent=gaps.join(' ');$('#employee-design-gaps').hidden=!gaps.length;
 $('#employee-name').value=item?item.name+(clone?' · 副本':''):role.name;$('#employee-role').value=role.id;$('#employee-mode').value=item?.mode||'skills';$('#employee-steps').value=item?.maxSteps||5;$('#employee-enabled').checked=item?.enabled??true;
 const profile=item?.profile||{};
 const department=proposed?roleDesign.department:state.employeeDepartment;
 const fromTab=(proposed||!item)&&employeeCategories.some(category=>category.id===department);
 $('#employee-department').value=fromTab?department:employeeCategory(item||{roleId:role.id});
 for(const [key] of roleFields)$('#employee-'+key).value=profile[key]||(key==='responsibilities'&&item?.instructions?.length<=1600?item.instructions:'');
 // A generated draft mirrors responsibilities into instructions. Keep only
 // distinct supplemental instructions so edits cannot reintroduce old duties.
 $('#employee-instructions').value=item?.instructions!==$('#employee-responsibilities').value?item?.instructions||'':'';
 $('#employee-runtime-preview').open=false;$('#employee-profile-details').open=false;
 for(const [field,group,fallback] of [['tone','tones','standard'],['channel','channels','general']]){
  const select=$('#employee-'+field);
  select.innerHTML=(data().profileOptions?.[group]||[]).map(option=>'<option value="'+esc(option.id)+'">'+esc(option.name)+'</option>').join('');
  select.value=profile[field]||fallback;
 }
 $('#employee-persona').value=profile.persona||'';$('#employee-strategy').value=profile.strategy||'';
 $('#employee-custom-profile').open=!!(profile.persona||profile.strategy);
 $('#employee-execution').open=false;
 $('#employee-model').innerHTML='<option value="">尚未选择模型</option>'+data().models.map(m=>`<option value="${m.id}">${esc(m.name)} · ${m.lastTest?.status==='succeeded'?'已测试':'待测试'}</option>`).join('');$('#employee-model').value=item?.modelId||'';
 $('#employee-dialog .skill-options').innerHTML=data().skills.filter(s=>!s.id.startsWith('planning.')).map(s=>`<label><input type="checkbox" name="employee-skills" value="${s.id}"><span><strong>${esc(s.name)}${s.type==='external'?' · 外部':''}</strong><small>${esc(s.description)}${s.blockers?.length?' · '+s.blockers.map(esc).join('；'):''}</small></span></label>`).join('');
 const ids=item?.skillIds||role.defaultSkillIds||[];document.querySelectorAll('[name=employee-skills]').forEach(c=>c.checked=ids.includes(c.value));$('#employee-error').textContent='';modeHint();updateSkillSummary();if(proposed)render(true);else $('#employee-dialog').showModal();
 }
 let modelRouteKey='',modelDraft=null;
 function routeModelForm(key){
  if(key!==modelRouteKey){modelRouteKey=key;modelDraft=null;}
 }
 function modelValues(model){
  return {name:model?.name||'',provider:model?.provider||'codex-local',model:model?.model||'',endpoint:model?.endpoint||'',secretEnv:model?.secretEnv||'MODEL_SECRET_PRIMARY',timeoutMs:String(model?.timeoutMs||120000)};
 }
 function modelPage(){
  const back='<a class="emp-back" href="#ai-config/models">← 返回模型列表</a>';
  const item=directoryModels().find(model=>model.id===state.modelEdit);
  const image=state.newImageModel||item?.type==='image';
  const help=image?'总控按用途选择图片模型。Sunburst 负责主图、详情页和精修，Flare 负责试构图和多版创意。两种模型需分别添加，缺少时会提示补齐。':'测试通过后，可在新建任务和对话中选择这个模型。';
  const title=`<header class="model-heading"><h1>${item&&image?'配置图片模型':'配置模型'}</h1><p>${help}</p></header>`;
  if(state.modelEdit&&!item)return title+'<div class="model-config-content">'+back+'<p>'+(!state.workforce?'正在读取模型…':'找不到这条模型连接。')+'</p></div>';
  if(!modelDraft)modelDraft={id:item?.id,revision:item?.revision,image,values:image?imagesUI.modelValues(item?.provider,item):modelValues(item),dirty:false,busy:false,error:''};
  const draft=modelDraft,v=draft.values,local=v.provider==='codex-local';
  const input=(id,name,value,attributes='')=>`<input id="model-${id}" name="${name}" value="${esc(value)}" ${attributes}>`;
  const status=!item?'待保存'
   :image?item.problem||((item.roleLabel?item.roleLabel+' · ':!imageRolesConfigured()&&item.isDefault?'默认出图 · ':'')+modelStatus(item)):modelStatus(item);
  const types=item?'':`<nav class="model-types" aria-label="模型用途"><a href="#ai-config/models/new" ${image?'':'aria-current="page"'}>对话模型</a><a href="#ai-config/models/new/image" ${image?'aria-current="page"':''}>图片模型</a></nav>`;
  const canTest=item&&!draft.dirty&&!draft.busy&&(!image||item.ready&&!state.images?.previewOnly);
  const diagnose=item&&!image&&!local&&!state.images?.previewOnly;
  return title+`<div class="model-config-content">${back}<form id="${image?'image':'model'}-config-form" class="model-config-sheet">
   <div class="model-fields">${types}${image?imagesUI.modelFields(v):`<div class="model-pair"><label>显示名称${input('name','name',v.name,'required maxlength="80" placeholder="例如：运营分析模型"')}</label>
   <label>接口类型<select name="provider" id="model-provider"><option value="api" ${local?'':'selected'}>兼容 OpenAI API</option><option value="codex-local" ${local?'selected':''}>本机 Codex</option></select></label></div>
   ${local?'':`<label>接口地址${input('endpoint','endpoint',v.endpoint,'required type="url" placeholder="https://api.example.com/v1/chat/completions"')}<small>填写模型服务提供的完整 HTTPS Chat Completions 地址。</small></label>
   <label>密钥环境变量名${input('secret','secretEnv',v.secretEnv,'required maxlength="73" pattern="MODEL_SECRET_[A-Z0-9_]{1,60}" placeholder="MODEL_SECRET_PRIMARY"')}<small>填写服务器保存密钥的变量名。接口域名须加入 AGENT_ALLOWED_HOSTS。</small></label>`}
   <label>模型标识${input('id','model',v.model,(local?'':'required ')+'maxlength="120" placeholder="'+(local?'留空使用本机 Codex 默认模型':'填写服务商提供的模型 ID')+'"')}</label>
   <label>调用超时（毫秒）${input('timeout','timeoutMs',v.timeoutMs,'required type="number" min="1000" step="1" max="300000"')}<small>单次调用允许 1 至 300 秒。总控规划建议填 120000（120 秒）。</small></label>
   ${local&&item?.bridge?bridgeCard(item):local?'<p class="model-help">本机 Codex 使用服务端已登录的账号。保存后可查看桥接环境并测试。</p>':''}
   `}
   <p class="model-connection-state" role="status">${esc(draft.dirty?'有未保存的修改':draft.busy?'处理中…':status)}${item&&!draft.dirty?' · 配置 v'+esc(item.revision):''}</p>
   ${image&&!draft.dirty?generationHistory(item):''}
   ${image&&item?`<div><button type="button" class="text-button" data-image-create ${draft.dirty||draft.busy?'disabled':''}>按用途生成图片 →</button></div>`:''}
   <p class="form-error" role="alert" id="model-error">${esc(draft.error)}</p></div>
   <footer><span>${image?'连接测试只核对模型或账户。试生成会调用文生图服务，可能产生费用。':diagnose?'联调测试连接、规划和调查设计。方案格式有误时最多修正一次，可能产生模型费用。':'先保存当前配置，再测试连接。'}</span><div>
   ${image&&item&&!imageRolesConfigured()&&!item.isDefault?`<button type="button" class="secondary" data-image-default="${esc(item.id)}" ${canTest?'':'disabled'}>设为默认</button>`:''}
   ${image&&item?`<button type="button" class="secondary" data-image-trial="${esc(item.id)}" ${canTest&&!['queued','running'].includes(item.recent?.concept?.status)?'':'disabled'}>试生成 1 张</button>`:''}
   ${diagnose?`<button type="button" class="secondary" data-model-diagnose="${esc(item.id)}" ${canTest?'':'disabled'}>总控联调</button>`:''}
   <button type="button" class="secondary" ${image?'data-image-test':'data-model-test'}="${esc(item?.id||'')}" ${canTest?'':'disabled'}>测试连接</button>
   <button class="primary" type="submit" ${draft.busy||(item&&!draft.dirty)?'disabled':''}>${draft.busy?'正在保存…':'保存模型'}</button></div></footer></form>
   ${image&&item?imagesUI.gallery((state.images.jobs||[]).filter(job=>job.modelId===item.id)):''}</div>`;
 }
 document.addEventListener('input',event=>{
  const input=event.target,form=input.closest('.model-config-sheet');
  if(!modelDraft||!form||!Object.hasOwn(modelDraft.values,input.name))return;
  if(input.id==='model-provider')return;
  modelDraft.values[input.name]=input.type==='checkbox'?input.checked:input.value;modelDraft.dirty=true;modelDraft.error='';
  form.querySelector('.model-connection-state').textContent='有未保存的修改';
  form.querySelector('#model-error').textContent='';
  form.querySelector('[type=submit]').disabled=modelDraft.busy;
  form.querySelectorAll('footer [type=button],[data-image-create]').forEach(b=>b.disabled=true);
 });
 document.addEventListener('change',event=>{
  if(event.target.id!=='model-provider'||!modelDraft)return;
  if(modelDraft.image){
   const {name,enabled}=modelDraft.values;
   modelDraft.values={...imagesUI.modelValues(event.target.value),name,enabled};
  }else modelDraft.values.provider=event.target.value;
  modelDraft.dirty=true;modelDraft.error='';
  render(true);
 });
 document.addEventListener('submit',async event=>{
  const form=event.target;
  if(!['model-config-form','image-config-form'].includes(form.id)||!modelDraft)return;
  event.preventDefault();const draft=modelDraft;if(draft.busy)return;
  draft.busy=true;
  form.inert=true;
  try{
   const path=draft.image?'images/models':'models';
   const result=await api(path+(draft.id?'/'+encodeURIComponent(draft.id):''),{method:draft.id?'PUT':'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({...draft.values,...(draft.image?{}:{timeoutMs:Number(draft.values.timeoutMs)}),revision:draft.revision})});
   await refresh();
   if(draft===modelDraft){modelDraft=null;navigate('ai-config/models/edit/'+encodeURIComponent(result.id));toast(result.problem||'模型已保存，可以测试当前配置。');}
  }catch(error){
   draft.error=error.message;
   if(draft===modelDraft)render(true);
  }finally{
   draft.busy=false;form.inert=false;
   if(draft===modelDraft)render(true);
  }
 });
 document.addEventListener('click',async event=>{
  const order=event.target.closest('[data-model-order]');
  if(order)return editModelOrder(order.dataset.modelOrder);
  const analyst=event.target.closest('[data-analysis-default]');
  if(analyst){
   analyst.disabled=true;
   const {revision,parallel,maxNodes,maxCalls}=state.flows.settings;
   try{
    await api('flows/settings',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision,parallel,maxNodes,maxCalls,modelId:analyst.dataset.analysisDefault,framework:true})});
    await refresh();toast(analyst.dataset.analysisDefault==='@auto'?'新任务将按步骤自动选择模型':'已设置新任务的默认分析模型');
   }catch(error){toast(error.message);}finally{analyst.disabled=false;}
   return;
  }
  const button=event.target.closest('[data-image-default],[data-image-test],[data-image-trial]');
  if(!button||button.disabled)return;
  const id=button.dataset.imageDefault||button.dataset.imageTest||button.dataset.imageTrial;
  const item=state.images?.models?.find(m=>m.id===id);
  const draft=button.closest('#image-config-form')?modelDraft:null;
  if(!item||draft?.busy||draft?.dirty)return;
  const testing=!!button.dataset.imageTest,trial=!!button.dataset.imageTrial;
  if(trial&&!window.confirm('使用 '+item.model+' 生成 1 张陶瓷杯测试图？这会调用服务商，可能产生费用。仅测试文生图，不发送工作空间资料。'))return;
  button.disabled=true;
  if(draft){draft.busy=true;draft.error='';button.closest('form').inert=true;}
  try{
   await post('images/models/'+encodeURIComponent(id)+(trial?'/trial':testing?'/test':'/default'),{revision:draft?.revision??item.revision,defaultId:state.images.config.id,
    ...(trial?{confirmed:true,requestId:crypto.randomUUID()}:{})});
   toast(trial?'试生成已排队，结果将在当前配置中显示。':testing?'连接检查通过，未发起生图。':'新图片任务将使用 '+item.model);
  }catch(error){
   if(draft)draft.error=error.message;else toast(error.message);
  }finally{
   await refresh();
   if(draft)draft.busy=false;
   render(true);
  }
 });
 let skillId;
 async function initialize(){if($('#employee-dialog'))return;mount();$('#employee-mode').onchange=modeHint;
 $('#role-brief-form').onsubmit=requestRoleDesign;
 $('#role-brief-form').onchange=e=>{if(e.target.name==='staff-create-method')showCreateMethod();};
 $('#role-current-draft').onclick=reviewRole;
 $('#role-manual').onclick=manualRole;
 $('#role-name').oninput=()=>{roleDesign.reviewed=null;};
 $('#role-brief').oninput=()=>{
  if(roleDesign.result){
   roleDesign.result=null;roleDesign.reviewed=null;roleDesign.answers={};
   $('#role-followup').hidden=true;$('#role-answer').required=false;$('#role-current-draft').hidden=true;
   $('#role-design-submit').textContent='继续设置 →';
  }
 };
 $('#role-revise').onclick=()=>{roleDesign.step=1;render(true);showRoleBrief();};
 $('#employee-role').onchange=()=>{
  const role=data().roles.find(r=>r.id===$('#employee-role').value);
  document.querySelectorAll('[name=employee-skills]').forEach(c=>c.checked=role.defaultSkillIds.includes(c.value));
  updateSkillSummary();
 };
 $('#employee-runtime-preview').ontoggle=updateRuntimePreview;
 $('#employee-form').oninput=updateRuntimePreview;
 $('#employee-form').onchange=event=>{if(event.target.name==='employee-skills')updateSkillSummary();};
 $('#employee-adjust-skills').onclick=()=>{
  const panel=$('#employee-execution');panel.open=true;
  panel.querySelector('[name=employee-skills]')?.focus();
 };
 $('#employee-form').onsubmit=async e=>{
  e.preventDefault();
  const save=$('#employee-save'),delegate=$('#employee-delegate'),assign=e.submitter===delegate;
  if(save.disabled)return;
  save.disabled=true;delegate.disabled=true;
  try{
   const employee=await api('employees'+(editing?'/'+editing.id:''),{method:editing?'PUT':'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify(employeeSettings())});
   $('#employee-dialog').close();await refresh();
   if(!editing)navigate('employees/'+encodeURIComponent(employee.id));
   const saved=data().employees.find(item=>item.id===employee.id);
   if(assign&&saved?.enabled&&saved.readiness?.ready)assignEmployee(saved);
   else if(assign)toast('岗位已创建，暂时无法交办。'+(saved?.readiness?.blockers||[]).join('、'));
   else toast(editing?'岗位安排已保存':'岗位已创建');
  }catch(err){$('#employee-error').textContent=err.message;}
  finally{save.disabled=false;delegate.disabled=false;}
 };
 $('#skill-run').onclick=async()=>{const b=$('#skill-run');b.disabled=true;try{let input;try{input=JSON.parse($('#skill-input').value);}catch{throw new Error('请输入有效JSON');}const r=await post(`skills/${skillId}/test`,{input});$('#skill-dialog').close();await refresh();await openRun(r.id);}catch(err){$('#skill-error').textContent=err.message;}finally{b.disabled=false;}};
 }
 document.addEventListener('click',async e=>{const b=e.target.closest('button');if(!b)return;try{
 if(b.dataset.closeWorkforce)$('#'+b.dataset.closeWorkforce).close();
 if(b.dataset.employeeResource){$('#role-brief-dialog')?.close();navigate('employees/'+b.dataset.employeeResource);}
 if(b.hasAttribute('data-employee-new')){await initialize();openRoleBrief();}
 if(b.dataset.roleNew){await initialize();openRoleBrief(b.dataset.roleNew);}
 if(b.dataset.employeeEdit||b.dataset.employeeClone){await initialize();openEmployee(data().employees.find(x=>x.id===(b.dataset.employeeEdit||b.dataset.employeeClone)),null,!!b.dataset.employeeClone);}
 if(b.dataset.capTab)navigate('ai-config/'+b.dataset.capTab);
 if(b.hasAttribute('data-model-new')||b.dataset.modelEdit)navigate('ai-config/models/'+(b.dataset.modelEdit?'edit/'+encodeURIComponent(b.dataset.modelEdit):'new'));
 if(b.dataset.skillTest){await initialize();skillId=b.dataset.skillTest;const s=data().skills.find(s=>s.id===skillId);$('#skill-title').textContent=s.name+' · 测试';$('#skill-input').value=JSON.stringify(s.sample,null,2);$('#skill-error').textContent='';$('#skill-dialog').showModal();}
 if(b.dataset.modelDiagnose){
  b.disabled=true;
  try{
   const r=await post('models/'+encodeURIComponent(b.dataset.modelDiagnose)+'/diagnose',{revision:modelDraft.revision});
   await refresh();await openRun(r.id);
  }finally{b.disabled=false;}
 }
 if(b.dataset.employeeTest||b.dataset.modelTest){b.disabled=true;try{const route=b.dataset.employeeTest?'employees/'+b.dataset.employeeTest:'models/'+b.dataset.modelTest;const r=await post(route+'/test');await refresh();await openRun(r.id);}finally{b.disabled=false;}}
 }catch(err){toast(err.message);}});
 document.addEventListener('change',e=>{if(e.target.id==='cap-role'){roleFilter=e.target.value;render(true);}if(e.target.id==='cap-status'){statusFilter=e.target.value;render(true);}});
 document.addEventListener('input',e=>{if(e.target.id==='cap-search'){query=e.target.value;render(true);const n=$('#cap-search');n.focus();}});
 function businessFacts(g,base){
  const ids=new Set(g.executionPlan?.source==='auto-match'?g.executionPlan.steps.flatMap(s=>s.skillIds):[...new Set([...g.members,...(g.participants||[])])].flatMap(id=>data().employees.find(e=>e.id===id)?.skillIds||[])),extra=g.skillData||{};
  const candidates=ids.has('product.compare')||ids.has('selection.score'),costs=ids.has('price.break_even'),stock=ids.has('inventory.coverage');
  const basic=[...ids].some(id=>['product.validate','product.draft','content.outline','finance.calculate'].includes(id));
  if(!candidates&&!costs&&!stock)return basic||[...ids].some(id=>data().externals?.some(s=>s.id===id&&s.inputFields.some(k=>['facts','financials','proposal'].includes(k))))?base:'';
  const locked=g.paused||!['plan','draft'].includes(g.stage);
  const f=(name,label,value,type='number')=>`<label>${label}<input name="${name}" value="${esc(value??'')}" ${type==='number'?'type="number" min="0" step="any"':'type="text" maxlength="500"'}></label>`;
  let fields='';
  if(candidates){fields+='<h3>候选商品资料</h3><p class="field-hint">填写两项候选；评分均为0–100且越高越好。比较能力不会自动联网查询竞品。</p>';for(let i=0;i<2;i++){const c=extra.candidates?.[i]||{};fields+=`<fieldset><legend>候选 ${i+1}</legend><div class="data-fields">${f(`c${i}.sku`,'SKU',c.sku,'text')}${f(`c${i}.material`,'材质',c.material,'text')}${f(`c${i}.connector`,'接口 / 规格',c.connector,'text')}${f(`c${i}.price`,'售价（元）',c.price)}${f(`c${i}.source`,'资料来源',c.source,'text')}${ids.has('selection.score')?[['demand','需求评分'],['competition','竞争优势评分'],['profit','利润评分'],['supply','供货评分'],['risk','风险可控性评分']].map(([k,n])=>f(`c${i}.score.${k}`,n,c.scores?.[k])).join(''):''}</div></fieldset>`;}}
  if(costs){const c=extra.unitCosts||{};fields+=`<h3>单件成本与费率</h3><div class="data-fields">${[['goods','采购成本（元/件）'],['fulfillment','履约成本（元/件）'],['ads','广告成本（元/件）'],['returns','额外售后成本（元/件）'],['other','其他成本（元/件）'],['feeRate','平台费率（%）']].map(([k,n])=>f('cost.'+k,n,c[k])).join('')}${f('cost.source','费用依据',c.source,'text')}</div>`;}
  if(stock){const c=extra.inventory||{};fields+=`<h3>库存覆盖资料</h3><div class="data-fields">${[['stock','可售库存（件）'],['dailySales','日均销量（件）'],['leadDays','供货周期（天）'],['safetyDays','安全余量（天）']].map(([k,n])=>f('stock.'+k,n,c[k])).join('')}${f('stock.source','数据来源',c.source,'text')}</div>`;}
  return `<section class="task-skill-facts">${basic?`<details><summary>商品 / 账单基础资料</summary>${base}</details>`:''}<form id="skill-data-form" data-goal="${g.id}"><p class="field-hint">按所选员工的 Skill 展示输入。未知数字请留空；保存后需重新确认计划。</p><fieldset ${locked?'disabled':''}>${fields}<button class="primary" type="submit">保存能力所需资料</button></fieldset><p id="skill-data-error" role="alert"></p></form></section>`;
 }
 document.addEventListener('submit',async e=>{
  if(e.target.id!=='skill-data-form')return;e.preventDefault();const form=e.target,b=e.submitter;b.disabled=true;
  try{
   const entries=Object.fromEntries(new FormData(form)),g=state.goals.find(g=>g.id===form.dataset.goal),context=structuredClone(g.skillData||{});
   if(Object.keys(entries).some(k=>k.startsWith('c0.')))context.candidates=[0,1].map(i=>({sku:entries[`c${i}.sku`],material:entries[`c${i}.material`],connector:entries[`c${i}.connector`],price:entries[`c${i}.price`],source:entries[`c${i}.source`],scores:Object.fromEntries(['demand','competition','profit','supply','risk'].map(k=>[k,entries[`c${i}.score.${k}`]??'']))}));
   for(const [prefix,key]of [['cost','unitCosts'],['stock','inventory']]){const values=Object.entries(entries).filter(([k])=>k.startsWith(prefix+'.'));if(values.length)context[key]=Object.fromEntries(values.map(([k,v])=>[k.slice(prefix.length+1),v]));}
   await post(`goals/${g.id}/actions`,{kind:'inputs',expectedVersion:g.version,data:context});await refresh();state.tab='tasks';render(true);toast('业务资料已保存，请确认新版本计划');
  }catch(err){$('#skill-data-error').textContent=err.message;}finally{b.disabled=false;}
 });

 return {detachEditor,attachEditor,routeModelForm,directoryDepartments:employeeCategories.filter(group=>group.id!=='other').map(group=>group.id),operations,employeesPage,experienceRoute:experiences.route,refreshExperiences:experiences.refresh,filterEmployeeCards,applicationsPage,knowledgePage,capabilityPage,memberOptions,businessFacts};
}
