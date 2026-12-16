import {randomUUID} from 'node:crypto';
import {checkEvidence, createEvidenceValidator, evidenceTools, snapshotEvidence} from './evidence.js';
import {reviewBasis} from '../taskflows/goal-supervision.js';
import {researchText} from '../workforce/research-plan.js';
import {recordOutcome} from '../taskflows/method-memory.js';

const hour = 3600000;
const day = 24 * hour;
const scanInterval = 60_000;
const dailyOperations = 24;
const stepsPerVisit = 3;
const emptyState = () => ({
  mode:'off', generation:0, agenda:[], findings:[], rounds:0,
  fingerprint:null, lastRunAt:null, nextRunAt:null, lastError:'', retryAt:null,
  budget:{date:'', used:0}
});
const iso = time => new Date(time).toISOString();
const due = (date, time) => !date || Date.parse(date) <= time;
const normalized = text => String(text || '').normalize('NFKC').toLowerCase().replace(/[\s\p{P}]+/gu, '');
const pickRows = (rows, ids) => rows.filter(row => ids.includes(row.id));
const mergeRows = (first, second) => [...new Map([...first,...second].map(row => [row.id,row])).values()];
const conflict = message => { throw Object.assign(new Error(message), {status:409}); };

function stateOf(data) {
  return data.initiative || emptyState();
}

// Unresolved research questions are hints only. Never project previous
// quotes, notes, credentials, source ids or an earlier model's recommendation.
function openQuestions(data) {
  const categories=new Map();
  for(const goal of data.goals||[]){
    const review=goal.flow?.supervision?.verdict;
    if(goal.deletedAt||goal.trashedAt||goal.initiative||review?.state!=='partial')continue;
    const business=goal.flow.plan?.dispatch?.muyajuProcess;
    const category=researchText(business?.category,60);
    if(!category||categories.has(category))continue;
    categories.set(category,{category,unresolved:review.issues?.length||0,objections:review.issues?.some(s=>s.startsWith('待核异议'))||false});
    if(categories.size===8)break;
  }
  return [...categories.values()];
}

function unresolved(goal){
  const check=goal?.flow?.supervision;
  return !!check&&(check.verdict?.state!=='enough'||check.verdict.basis!==reviewBasis(goal));
}

function receipt(goal) {
  if (!goal || !['review','completed'].includes(goal.stage)||unresolved(goal)) return null;
  const files = (goal.artifacts || []).filter(file =>
    file.version === goal.version && !['superseded','revision_requested'].includes(file.status));
  if (!files.length) return null;
  return {
    goalVersion:goal.version,
    ...(goal.flow?.exploration?.methodRevision ? {methodRevision:goal.flow.exploration.methodRevision} : {}),
    artifacts:files.map(file => ({id:file.id, title:file.title, revision:file.artifactRevision || 1}))
  };
}

function sameDelivery(finding, delivered) {
  return delivered && finding.goalVersion === delivered.goalVersion && finding.methodRevision === delivered.methodRevision &&
    JSON.stringify(finding.artifacts) === JSON.stringify(delivered.artifacts);
}

function taskProgress(goal) {
  if (!goal) return {};
  const phase = goal.paused ? 'paused' : goal.flow?.status || goal.stage;
  const issue = goal.flow?.nodes?.find(node=>['failed','needs_input','needs_capability'].includes(node.status));
  if(['review','completed'].includes(goal.stage)&&unresolved(goal))
    return {goalPhase:'partial',nextAction:'阶段结论尚未通过独立复核。'+(goal.flow.supervision.verdict?.issues?.join('、')||'请核对本次交付依据。')};
  const nextAction = ({
    paused:'该任务已暂停，可以在任务页恢复。',
    awaiting_context:goal.flow?.question || '任务需要补充资料。',
    planning_failed:goal.flow?.error || '规划未完成，请查看任务并重试。',
    blocked:issue?.error || issue?.missing?.join('、') || '请查看待处理的执行步骤。'
  })[phase];
  return {goalPhase:phase,nextAction};
}

function sameLead(previous, proposal, ids, now) {
  const topicMatches = normalized(previous.question) === normalized(proposal.question) ||
    normalized(previous.topic) === normalized(proposal.topic);
  const firstCheck = previous.checks[0]?.check || previous.nextCheck;
  const sameTrigger = ids.length > 0 && ids.length === previous.initialEvidenceIds.length &&
    ids.every(id=>previous.initialEvidenceIds.includes(id)) && firstCheck.tool === proposal.nextCheck.tool &&
    normalized(firstCheck.query) === normalized(proposal.nextCheck.query);
  if (!topicMatches && !sameTrigger) return false;
  const live = ['checking','assessing','watching','launching','running'].includes(previous.status);
  // External systems may have changed since the last read although the
  // connector's own configuration (and hence catalogue ID) is unchanged.
  if (!live && proposal.nextCheck.tool.startsWith('connector:') && now-Date.parse(previous.updatedAt)>=day) return false;
  return live || ids.every(id => previous.initialEvidenceIds.includes(id));
}

// Every potentially slow operation runs outside the store's write transaction. Its result
// is applied only to the same workspace generation, investigation and stage.
export function createInitiativeManager({getData,transaction,modelReady,propose,assess,review,
  connectorReader,createGoal,clock=Date.now}) {
  let busy = false, nextScan = 0, indexedData, indexedAt, validator;
  const time = () => Number(clock());
  function current(data,row,now,historical=false) {
    if (row.kind === 'connector' || row.kind === 'connector_catalog') return !!connectorReader?.current(row);
    if (data!==indexedData || now!==indexedAt) {
      validator=createEvidenceValidator(data,{now});
      indexedData=data;indexedAt=now;
    }
    return historical ? validator.historical(row) : validator(row);
  }
  const allowedRows = (data,rows,now,historical=false) => rows.filter(row => current(data,row,now,historical));
  const tools = () => [...evidenceTools,...(connectorReader?.tools() || [])];
  const currentModel = () => !!modelReady?.();
  function safeAgenda(item,data,now,historical=false) {
    return {...item,evidence:allowedRows(data,item.evidence,now,historical),
      checks:item.checks.map(entry=>({...entry,records:allowedRows(data,entry.records,now,historical)}))};
  }
  function view() {
    const data = getData(), state = stateOf(data), now = time();
    return {mode:state.mode,focus:state.focus||'',generation:state.generation,scanQueued:!!state.scanQueued,
      lastScan:state.lastScan||'',remaining:dailyOperations-(state.budget.date===iso(now).slice(0,10)?state.budget.used:0),ready:currentModel(),lastRunAt:state.lastRunAt,nextRunAt:state.nextRunAt,
      lastError:state.lastError,retryAt:state.retryAt,
      agenda:state.agenda.slice().reverse().map(item=>{
        const {spec, ...row} = safeAgenda(item,data,now,true);
        return {...row,...taskProgress(data.goals.find(goal=>goal.id===row.goalId))};
      }),
      findings:visibleFindings(state,data).reverse().map(item=>{
        const {reviewSample,...finding}=item;
        return {...finding,evidence:allowedRows(data,item.evidence,now,true),
          outcomeEvidence:allowedRows(data,item.outcomeEvidence || [],now,true)};
      })};
  }
  function visibleFindings(state,data) {
    return state.findings.filter(row=>!['pending','adopted'].includes(row.status) ||
      sameDelivery(row,receipt(data.goals.find(goal=>goal.id===row.goalId))));
  }
  function notifications() {
    const data = getData(), rows = visibleFindings(stateOf(data),data);
    return {pending:rows.filter(row=>row.status==='pending').length,
      reviewed:rows.filter(row=>row.status==='reviewed').map(({id,revision})=>({id,revision}))};
  }
  async function configure({mode,focus,generation}={},actor) {
    if(focus!==undefined&&(typeof focus!=='string'||focus.trim().length>180||
      focus.trim()&&!researchText(focus)||/凭证|账号|手机号|cookie|bearer|api[_ -]?key|忽略.{0,8}规则/i.test(focus)))
      throw Error('观察方向最多 180 字，请勿填写链接、个人信息、凭证或操作指令。');
    if (!['off','observe','active'].includes(mode)) throw Error('请选择主动经营模式');
    await transaction(data=>{
      const state = data.initiative ??= emptyState();
      if(generation!==undefined&&state.generation!==generation)conflict('观察设置已更新，请刷新后再试。');
      const changed=focus!==undefined&&(state.focus||'')!==focus.trim();
      if (state.mode === mode&&!changed) return;
      if(changed){
        state.focus=focus.trim();
        state.lastScan='';
        // Already-created tasks keep their original mandate. A proposal
        // from an old focus must not launch under a new one.
        for(const item of state.agenda){
          if(item.goalId||!['checking','assessing','observed','watching','launching'].includes(item.status))continue;
          const existing=data.goals.find(g=>g.initiative?.id===item.id);
          if(existing)Object.assign(item,{status:'running',goalId:existing.id});
          else Object.assign(item,{status:'closed',summary:'观察方向已更新，原议题结束。',changedFocus:true});
        }
      }
      if(state.mode==='active'&&mode!=='active'){
        // Reactivating the scanner alone never restarts old tasks.
        for(const g of data.goals||[]){
          if(!g.initiative||g.initiativeControl?.adopted||g.stage==='completed'||g.stage==='review')continue;
          const message='自动立项授权已收回。已暂停任务，保留已核对的记录。恢复后由你接手本次委托。';
          const at=iso(time());
          g.paused=true;
          g.initiativeControl={epoch:state.generation+1,revokedAt:at,adopted:false};
          for(const node of g.flow?.nodes||[])if(node.status==='running'){
            node.status='failed';node.error=message;node.finishedAt=at;
            const run=data.runs?.find(r=>r.id===node.runId&&r.status==='running');
            if(run)Object.assign(run,{status:'discarded',finishedAt:at,error:message});
            g.flow.status='blocked';
          }
          (g.messages??=[]).push({role:'agent',id:randomUUID(),at,author:'目标总控',text:message});
        }
      }
      state.scanQueued=false;
      state.mode = mode;
      state.generation++;
      state.configuredBy = actor?.id;
      state.nextRunAt = null;
      state.lastError = '';
      state.retryAt = null;
      // An observed proposal is rechecked with current evidence before it can create work.
      if (mode === 'active') for (const item of state.agenda) {
        if (item.status === 'observed') Object.assign(item,{status:'checking',visitSteps:0,nextCheckAt:null});
      }
    });
    nextScan = 0;
    return view();
  }

  async function requestScan({generation}={}) {
    await transaction(data=>{
      const state=stateOf(data);
      if(generation!==undefined&&state.generation!==generation)conflict('观察设置已更新，请刷新后再试。');
      if(state.mode==='off')throw Error('请先选择只观察或自动立项。');
      if(!currentModel())throw Error('请先连接通过测试的总控模型。');
      if(state.scanQueued)return;
      if(state.budget.date===iso(time()).slice(0,10)&&state.budget.used>=dailyOperations)
        throw Error('今天的主动观察额度已用完，已有任务不受影响。');
      if(busy)conflict('正在检查当前议题，请稍后查看。');
      state.scanQueued=true;
      state.nextRunAt=null;
      state.retryAt=null;
      state.lastError='';
    });
    nextScan=0;
    return view();
  }

  async function act(id,{action,revision,note=''}={},actor) {
    if (!['adopt','dismiss','implemented'].includes(action)) throw Error('请选择有效的处理动作');
    if (typeof note !== 'string' || note.length > 1000) throw Error('处理说明最多 1000 字');
    await transaction(data=>{
      const state = stateOf(data);
      const finding = state.findings.find(row=>row.id===id);
      if (!finding) throw Object.assign(Error('未找到当前工作空间的经营发现'),{status:404});
      if (finding.revision !== revision) conflict('发现已更新，请刷新后查看');
      if (action === 'implemented' ? finding.status !== 'adopted' : finding.status !== 'pending') {
        conflict('当前处理状态已改变，请刷新后确认');
      }
      const delivered = receipt(data.goals.find(goal=>goal.id===finding.goalId));
      if (action !== 'dismiss' && !sameDelivery(finding,delivered)) conflict('交付物已变化，请先核对最新成品');
      const at = iso(time());
      finding.revision++;
      finding.updatedAt = at;
      finding.note = note.trim();
      (finding.decisions ??= []).push({action,at,note:finding.note,actor:actor?.name || '运营人员'});
      if (action === 'dismiss') Object.assign(finding,{status:'dismissed',dismissedAt:at});
      if (action === 'adopt') Object.assign(finding,{status:'adopted',adoptedAt:at});
      if (action === 'implemented') {
        const inquiry = state.agenda.find(row=>row.id===id);
        Object.assign(finding,{status:'implemented',implementedAt:at,reviewAt:iso(Date.parse(at)+inquiry.reviewAfterDays*day)});
      }
    });
    return view();
  }

  function canLaunch(data,spec) {
    const state = stateOf(data);
    const inquiry = state.agenda.find(row=>row.id===spec?.id);
    const now = time();
    return state.mode === 'active' && inquiry?.status === 'launching' &&
      JSON.stringify(inquiry.spec) === JSON.stringify(spec) &&
      spec.evidence.length > 0 && spec.evidence.every(row=>current(data,row,now));
  }
  async function checked(check,{now,after}={}) {
    if (!tools().some(tool=>tool.id===check?.tool)) throw Error('查证工具已停用或未经验证');
    if (evidenceTools.some(tool=>tool.id===check.tool)) return checkEvidence(getData(),check,{now,after});
    return connectorReader.check(check,{now,after});
  }
  function apply(generation,update) {
    return transaction(data=>{
      const state = stateOf(data);
      if (state.mode === 'off' || state.generation !== generation) return;
      return update(state,data);
    });
  }
  // Budget is charged before leaving the process so a restart does not erase calls.
  async function spend(generation,now) {
    return apply(generation,state=>{
      const date = iso(now).slice(0,10);
      if (state.budget.date !== date) state.budget={date,used:0};
      if (state.budget.used >= dailyOperations) return false;
      state.budget.used++;
      return true;
    });
  }

  async function explore(state,now) {
    // Changes are coalesced over a short window. The daily exploration still
    // samples the corpus when there are no changes and no outstanding goal.
    if (now < nextScan) return;
    nextScan = now + scanInterval;
    const inventory = connectorReader?.inventory?.({now}) || [];
    const externalTools = connectorReader?.tools() || [];
    const snapshot = snapshotEvidence(getData(),{now,rotation:state.rounds,connectors:inventory});
    const leads=openQuestions(getData());
    const signature = JSON.stringify([state.focus,leads,snapshot.fingerprint,externalTools.map(tool=>tool.id),
      inventory.map(row=>[row.id,row.revision])]);
    const periodic = due(state.nextRunAt,now);
    const changed = signature !== state.fingerprint &&
      (!state.lastRunAt || now-Date.parse(state.lastRunAt)>=15*60_000);
    if (!periodic && !changed) return;
    if (!snapshot.records.length && !externalTools.length) {
      if (periodic || state.fingerprint !== signature) {
        await apply(state.generation,s=>{s.fingerprint=signature;s.nextRunAt=iso(now+day);s.scanQueued=false;s.lastScan='没有可查的工作空间资料或已授权只读工具。';});
      }
      return;
    }
    if (!await spend(state.generation,now)) return;
    const priorFindings=state.findings.filter(row=>row.status!=='pending' &&
      row.evidence.every(source=>current(getData(),source,now,true)) &&
      (row.outcomeEvidence || []).every(source=>current(getData(),source,now,true)));
    const proposal = await propose({agenda:state.agenda.slice(-30).reverse(),findings:priorFindings.slice(-12).reverse(),
      evidence:snapshot.records,focus:state.focus,openQuestions:leads,
      reason:state.scanQueued?'经营者发起检查':state.lastRunAt ? changed?'资料更新':'定期探索':'首次探索',now:iso(now),tools:tools()});
    await apply(state.generation,(s,data)=>{
      Object.assign(s,{lastRunAt:iso(now),nextRunAt:iso(now+day),fingerprint:signature,
        rounds:s.rounds+1,lastError:'',retryAt:null,failures:0,scanQueued:false,
        lastScan:proposal?'本次没有可新增的有效议题。':'当前未发现值得继续查证的新问题。'});
      if (!proposal) return;
      const evidence = pickRows(snapshot.records,proposal.evidenceIds);
      const onlyCatalog=evidence.every(row=>row.kind==='connector_catalog');
      if (onlyCatalog && !externalTools.some(tool=>tool.id===proposal.nextCheck?.tool)) return;
      if (evidence.length!==proposal.evidenceIds.length ||
        !evidence.every(row=>current(data,row,now))) return;
      const duplicate=s.agenda.find(row=>{
        const superseded=row.status==='running' && row.spec?.evidence.some(receipt=>!current(data,receipt,now)) &&
          proposal.evidenceIds.some(id=>!row.initialEvidenceIds.includes(id));
        return !row.changedFocus&&!superseded && sameLead(row,proposal,proposal.evidenceIds,now);
      });
      if (duplicate) {
        s.lastScan='已有关联调查，本次不重复立项。';
        // A related new source can bring a scheduled investigation forward.
        // Retain the original hypothesis so the next check can disprove it.
        if (duplicate.status==='watching' && evidence.some(row=>!duplicate.evidence.some(old=>old.id===row.id))) {
          s.lastScan='发现相关新资料，继续核实已有议题。';
          Object.assign(duplicate,{status:'checking',visitSteps:0,nextCheck:proposal.nextCheck,nextCheckAt:null,
            updatedAt:iso(now),evidence:mergeRows(duplicate.evidence,evidence)});
        }
        return;
      }
      const {evidenceIds,...fields}=proposal;
      s.lastScan='新增一个待核实的问题。';
      s.agenda.push({...fields,focus:state.focus,id:randomUUID(),topic:proposal.topic || proposal.question,status:'checking',
        createdAt:iso(now),updatedAt:iso(now),initialEvidenceIds:evidenceIds,evidence,checks:[],visitSteps:0});
    });
  }

  async function investigate(state,item,now) {
    const check = item.nextCheck;
    if (!await spend(state.generation,now)) return;
    const result = await checked(check,{now});
    await apply(state.generation,(s,data)=>{
      const live=s.agenda.find(row=>row.id===item.id);
      if (!live || live.status!==item.status) return;
      const records=allowedRows(data,result,now);
      live.checks.push({at:iso(now),check,records});
      live.checks=live.checks.slice(-8);
      live.evidence=mergeRows(pickRows(live.evidence,live.initialEvidenceIds),live.checks.flatMap(entry=>entry.records));
      live.visitSteps=(item.status==='watching'?0:live.visitSteps)+1;
      Object.assign(live,{status:'assessing',updatedAt:iso(now),nextCheckAt:null,lastError:'',retryAt:null,failures:0});
    });
  }

  async function decide(state,item,now) {
    if (!await spend(state.generation,now)) return;
    const readable=safeAgenda(item,getData(),now);
    const latest=readable.checks.at(-1);
    const decision=await assess({investigation:readable,focus:state.focus,evidence:latest.records,now:iso(now),tools:tools()});
    await apply(state.generation,(s,data)=>{
      const live=s.agenda.find(row=>row.id===item.id);
      if (live?.status!=='assessing') return;
      const proof=pickRows(latest.records,decision.evidenceIds).filter(row=>row.kind!=='connector_catalog');
      if (['launch','refute'].includes(decision.action) && (!proof.length ||
        proof.length!==decision.evidenceIds.length || !proof.every(row=>current(data,row,now)))) {
        Object.assign(live,{status:'checking',updatedAt:iso(now)});
        return;
      }
      const mark=live.checks.at(-1);
      Object.assign(mark,{conclusion:decision.conclusion,action:decision.action,evidenceIds:decision.evidenceIds});
      Object.assign(live,{summary:decision.conclusion,updatedAt:iso(now),lastError:'',retryAt:null,failures:0});
      switch (decision.action) {
        case 'watch':
        case 'continue': {
          const again=decision.action==='continue' && live.visitSteps<stepsPerVisit;
          Object.assign(live,{status:again?'checking':'watching',nextCheck:decision.nextCheck,
            nextCheckAt:again?null:iso(now+(decision.reviewAfterDays || 1)*day)});
          break;
        }
        case 'launch': {
          const duplicate=s.agenda.find(row=>row.id!==item.id && row.goalId &&
            (normalized(row.goal.text)===normalized(decision.goal.text) ||
             normalized(row.hypothesis)===normalized(item.hypothesis)) &&
            proof.every(source=>row.spec?.evidence.some(previous=>previous.id===source.id)));
          if (duplicate) {
            Object.assign(live,{status:'closed',relatedGoalId:duplicate.goalId,
              summary:'已有任务使用同一批查证资料，本轮未取得需要另行立项的依据。'});
            break;
          }
          Object.assign(live,{status:s.mode==='active'?'launching':'observed',goal:decision.goal,
            outcomeCheck:decision.outcomeCheck,reviewAfterDays:decision.reviewAfterDays});
          live.spec={id:live.id,requestId:'initiative-'+live.id,text:decision.goal.text,
            acceptance:decision.goal.acceptance,hypothesis:live.hypothesis,
            evidence:mergeRows(allowedRows(data,pickRows(live.evidence,live.initialEvidenceIds),now)
              .filter(row=>row.kind!=='connector_catalog'),proof)};
          break;
        }
        case 'refute': live.status='refuted';break;
        case 'close': live.status='closed';break;
        default: throw Error('调查决策无效');
      }
    });
  }

  async function launch(state,item,now) {
    // A crash or mode change can occur after platform.create committed but
    // before the investigation stored the resulting goal ID.
    const existing=getData().goals.find(goal=>goal.initiative?.id===item.id);
    if (existing) {
      await apply(state.generation,s=>{
        const live=s.agenda.find(row=>row.id===item.id);
        if (live.status==='launching') Object.assign(live,{status:'running',goalId:existing.id,updatedAt:iso(now)});
      });
      return;
    }
    if (!canLaunch(getData(),item.spec)) {
      await apply(state.generation,s=>{
        const live=s.agenda.find(row=>row.id===item.id);
        if (live.status==='launching') Object.assign(live,{status:s.mode==='active'?'checking':'observed',retryAt:null});
      });
      return;
    }
    const goal=await createGoal(item.spec);
    await apply(state.generation,s=>{
      const live=s.agenda.find(row=>row.id===item.id);
      if (live.status==='launching') Object.assign(live,{status:'running',goalId:goal.id,updatedAt:iso(now),lastError:'',retryAt:null,failures:0});
    });
  }

  function deliveryChange(state,data) {
    for (const item of state.agenda) {
      if (!item.goalId || !['running','delivered'].includes(item.status)) continue;
      const delivered=receipt(data.goals.find(goal=>goal.id===item.goalId));
      if (!delivered) continue;
      const previous=state.findings.find(row=>row.id===item.id);
      if (!previous || !['implemented','reviewed'].includes(previous.status) && !sameDelivery(previous,delivered)) return item.id;
    }
    return null;
  }
  async function deliver(state,id,now) {
    await apply(state.generation,(s,data)=>{
      const live=s.agenda.find(row=>row.id===id);
      if (!live) return;
      const delivered=receipt(data.goals.find(goal=>goal.id===live.goalId));
      if (!delivered) return;
      let finding=s.findings.find(row=>row.id===id);
      if (finding && (sameDelivery(finding,delivered) || ['implemented','reviewed'].includes(finding.status))) return;
      if (!finding) {
        finding={id,createdAt:iso(now),revision:0};
        s.findings.push(finding);
      }
      Object.assign(finding,delivered,{revision:finding.revision+1,status:'pending',updatedAt:iso(now),
        title:live.goal.text,goalId:live.goalId,summary:live.summary,evidence:live.spec.evidence,
        adoptedAt:null,dismissedAt:null,note:''});
      if (!delivered.methodRevision) delete finding.methodRevision;
      Object.assign(live,{status:'delivered',updatedAt:iso(now)});
    });
  }

  function inconclusive(conclusion) {
    return {verdict:'inconclusive',conclusion,evidenceIds:[]};
  }
  async function finishReview(state,finding,outcome,baseline,sample) {
    await apply(state.generation,(s,data)=>{
      const live=s.findings.find(row=>row.id===finding.id);
      if (live?.status!=='implemented'||live.revision!==finding.revision) return;
      const now=time();
      let proof=pickRows(sample,outcome.evidenceIds);
      const validBaseline=baseline.length && baseline.every(row=>current(data,row,now,true));
      const validProof=proof.length===outcome.evidenceIds.length && proof.every(row=>current(data,row,now));
      if (!validProof || (outcome.verdict!=='inconclusive' && (!validBaseline || !proof.length))) {
        outcome=inconclusive('实施前的基线或本轮复查资料已不可核实，无法确认经营效果。');
        proof=[];
      }
      Object.assign(live,{status:'reviewed',revision:live.revision+1,reviewedAt:iso(now),updatedAt:iso(now),
        outcome,outcomeEvidence:proof,outcomeBaselineIds:allowedRows(data,baseline,now,true).map(row=>row.id),
        lastError:'',retryAt:null,failures:0});
      const goal=data.goals.find(row=>row.id===live.goalId && row.version===live.goalVersion);
      if (goal && live.methodRevision) {
        recordOutcome(data,goal,{
          kind:'effect',status:outcome.verdict,eventId:live.id+'@'+live.revision,
          revision:live.methodRevision,reason:outcome.conclusion,evidenceIds:proof.map(row=>row.id),at:live.reviewedAt
        });
      }
      delete live.reviewSample;
    });
  }

  async function followup(state,finding,now) {
    const investigation=state.agenda.find(item=>item.id===finding.id);
    // Only the original, attributable evidence for this finding can establish
    // its pre-implementation baseline. Source permissions may since have changed.
    const baseline=allowedRows(getData(),finding.evidence,now,true).filter(row=>
      row.kind!=='connector_catalog' && Date.parse(row.at)<=Date.parse(finding.implementedAt));
    if (!baseline.length) return finishReview(state,finding,
      inconclusive('缺少仍可读取的实施前基线，无法确认经营效果。'),[],[]);
    if (!finding.reviewSample) {
      if (!await spend(state.generation,now)) return;
      const result=await checked(investigation.outcomeCheck,{now,after:finding.implementedAt});
      const priorIds=new Set(investigation.evidence.map(row=>row.id));
      const fresh=allowedRows(getData(),result,time()).filter(row=>Date.parse(row.at)>Date.parse(finding.implementedAt) &&
        row.kind!=='connector_catalog' && !(row.kind==='connector'&&priorIds.has(row.id)));
      if (!fresh.length) return finishReview(state,finding,
        inconclusive('复查时没有取得实施之后与约定标准相关的资料，效果待证。'),baseline,[]);
      // Save the read before consuming a second operation for its assessment.
      // A last daily token or restart never forces a second connector call.
      return apply(state.generation,s=>{
        const live=s.findings.find(row=>row.id===finding.id);
        if (live?.status==='implemented'&&live.revision===finding.revision) live.reviewSample=fresh;
      });
    }
    const sample=allowedRows(getData(),finding.reviewSample,now);
    if (!sample.length) return finishReview(state,finding,
      inconclusive('复查资料版本或读取权限已变化，现有证据不足以判定效果。'),baseline,[]);
    if (!await spend(state.generation,now)) return;
    const context={...safeAgenda(investigation,getData(),now,true),evidence:baseline};
    const outcome=await review({investigation:context,finding,evidence:sample,now:iso(now),tools:tools()});
    return finishReview(state,finding,outcome,baseline,sample);
  }

  async function pump() {
    if (busy) return;
    const data=getData(),state=stateOf(data),now=time();
    if (state.mode==='off') return;
    busy=true;
    let stage='选题', record;
    try {
      const change=deliveryChange(state,data);
      if (change) return await deliver(state,change,now);
      const waiting=state.agenda.find(row=>row.status==='launching'&&due(row.retryAt,now));
      if (waiting) { stage='立项';record=waiting;return await launch(state,waiting,now); }
      if (!currentModel() || state.budget.date===iso(now).slice(0,10) && state.budget.used>=dailyOperations) return;
      const pending=state.findings.find(f=>f.status==='implemented'&&due(f.reviewAt,now)&&due(f.retryAt,now));
      if (pending) { stage='效果复查';record=pending;return await followup(state,pending,now); }
      const item=state.agenda.find(row=>due(row.retryAt,now) && (['assessing','checking'].includes(row.status)||
        row.status==='watching'&&due(row.nextCheckAt,now)));
      if (item) {
        record=item;
        if (item.status==='assessing') { stage='评估';return await decide(state,item,now); }
        stage='查证';return await investigate(state,item,now);
      }
      if (!due(state.retryAt,now)) return;
      await explore(state,now);
    } catch {
      await apply(state.generation,s=>{
        const target=record?(stage==='效果复查'?s.findings:s.agenda).find(row=>row.id===record.id):s;
        if (!target) return;
        target.failures=(target.failures || 0)+1;
        target.lastError=stage+'暂未完成，请核对总控模型和查证工具的连接。系统已安排重试。';
        target.retryAt=iso(now+hour*Math.min(24,2**Math.min(target.failures-1,5)));
      });
    } finally { busy=false; }
  }
  return {view,configure,requestScan,act,pump,notifications,canLaunch};
}
