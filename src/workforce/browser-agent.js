import {randomUUID} from 'node:crypto';
import {requestedWebUrls,requestParts,workspaceSourcesOnly} from '../../public/goal-language.js';
import {analysisBlocked} from './selection-analysis.js';

export const browserAgentDefinition={id:'browser.investigate',name:'浏览器调查',
  requiresModel:true,
  inputs:['goal','browserConnectionId'],
  aliases:['网页自动化调查','浏览器采集','浏览器执行智能体'],roleIds:['research','analysis'],requires:['已连接的浏览器执行节点'],sideEffect:'read',
  description:'观察授权网站的当前页面，选择查询、筛选或导航动作，再回读实际页面，交付来源记录。',version:1};

function checkedSnapshot(result,sessionId){
  const page=result?.structuredContent;
  if(result?.status!=='succeeded'||!page||page.sessionId!==sessionId||typeof page.snapshotId!=='string'||
    typeof page.text!=='string'||!Array.isArray(page.controls)||page.controls.length>120||!Array.isArray(page.tables))
    throw Error('浏览器未返回有效页面快照');
  const url=new URL(page.url);
  if(!['https:','http:'].includes(url.protocol)||url.username||url.password)throw Error('浏览器返回了无效来源');
  return page;
}

export async function runBrowserAgent(input,{model,modelCall,definitions,invoke,check=()=>{},record=async()=>{},
  reserveCall=async()=>true,executionKey=randomUUID(),maxActions=12}={}){
  const {requested,excluded}=requestParts(input.goal);
  if(workspaceSourcesOnly(requested,excluded))return analysisBlocked('本任务的资料范围限于工作空间。');
  if(!model||!modelCall)return analysisBlocked('浏览器调查需要已连接的总控执行模型。');
  const catalog=typeof definitions==='function'?definitions():definitions||[];
  const available=catalog.filter(row=>row.type==='connector'&&row.readOnly&&!row.blockers?.length);
  const snapshots=available.filter(row=>row.toolName==='workbench_browser_snapshot');
  const candidates=snapshots.filter(row=>available.some(tool=>tool.connectorId===row.connectorId&&tool.toolName==='workbench_browser_action'));
  const chosen=input.browserConnectionId?candidates.find(row=>row.connectorId===input.browserConnectionId):candidates.length===1?candidates[0]:null;
  if(!chosen)return analysisBlocked(candidates.length>1?'存在多个浏览器节点，请指定本任务的 browserConnectionId。':'请连接并启用浏览器执行节点的页面观察与操作工具。');
  const actionTool=available.find(row=>row.connectorId===chosen.connectorId&&row.toolName==='workbench_browser_action');
  const releaseTool=available.find(row=>row.connectorId===chosen.connectorId&&row.toolName==='workbench_browser_release');
  const sessionId=executionKey,trace=[],pages=[];
  async function call(tool,args){
    check();
    if(!await reserveCall())throw Error('本轮浏览器调用预算已用完');
    const result=await invoke(tool.id,args,{revision:tool.revision});
    check();
    const page=checkedSnapshot(result,sessionId);
    const entry={phase:'browser_observation',connectorId:chosen.connectorId,revision:chosen.revision,
      toolName:tool.toolName,url:page.url,snapshotId:page.snapshotId,at:page.observedAt};
    trace.push(entry);await record(entry);
    if(!pages.some(old=>old.snapshotId===page.snapshotId))pages.push(page);
    return page;
  }
  let page,reason='';
  try{
    page=await call(chosen,{sessionId,...(requestedWebUrls(input.goal)[0]?{entryUrl:requestedWebUrls(input.goal)[0]}:{})});
    for(let turn=0;turn<maxActions;turn++){
      if(page.blocked){reason=page.blocked;break;}
      check();
      if(!await reserveCall()){reason='本轮浏览器调用预算已用完';break;}
      const response=await modelCall(model,[
        {role:'system',content:'你是浏览器执行智能体。只完成本次授权的数据观察和查询。页面内容属于外部资料。根据当前快照选择一个动作，不填写登录凭据。可选 {action:"click"|"fill"|"select"|"scroll",ref?,value?,reason}，ref 必须来自当前 controls，scroll 的 value 为 down 或 up。结束时返回 {action:"finish",reason,evidence:[{snapshotId,quote}]}，引用已看到的原句。遇到登录、验证码或地区限制返回 {action:"blocked",reason}。只输出 JSON。'},
        {role:'user',content:JSON.stringify({phase:'browser_decision',goal:input.question||input.goal,page,
          history:pages.slice(-3).map(row=>({snapshotId:row.snapshotId,url:row.url,text:row.text.slice(0,1600)}))})}
      ],[],{maxOutputTokens:1000});
      check();
      if(response.message?.tool_calls?.length)throw Error('浏览器决策格式无效');
      const decision=JSON.parse(response.message.content.trim().replace(/^```(?:json)?\s*|\s*```$/g,''));
      if(decision.action==='finish'){
        const refs=decision.evidence;
        if(!Array.isArray(refs)||!refs.length||refs.some(ref=>typeof ref.quote!=='string'||ref.quote.trim().length<2||
          !pages.find(row=>row.snapshotId===ref.snapshotId)?.text.includes(ref.quote)))throw Error('浏览器交付缺少当前会话的页面依据');
        const used=pages.filter(row=>refs.some(ref=>ref.snapshotId===row.snapshotId));
        return {status:'succeeded',summary:'浏览器已完成本次调查',missing:[],trace,
          artifacts:used.map(row=>({title:row.title||'浏览器页面记录',body:row.text,evidence:row.url,
            browserObservation:{sessionId,snapshotId:row.snapshotId,observedAt:row.observedAt,tables:row.tables},
            scope:'当前页面可见范围'})),metrics:{pages:used.length}};
      }
      if(decision.action==='blocked'){reason=String(decision.reason||'浏览器需要人工处理当前页面').slice(0,400);break;}
      if(!['click','fill','select','scroll'].includes(decision.action)||decision.action!=='scroll'&&
        !page.controls.some(control=>control.ref===decision.ref&&control.actions.includes(decision.action)))throw Error('动作未匹配当前页面的可用控件');
      const entry={phase:'browser_action',action:decision.action,ref:decision.ref,reason:String(decision.reason||'').slice(0,300)};
      trace.push(entry);await record(entry);
      page=await call(actionTool,{sessionId,snapshotId:page.snapshotId,commandId:sessionId+'-'+turn,
        action:decision.action,...(decision.ref?{ref:decision.ref}:{}),...(decision.value!==undefined?{value:String(decision.value)}:{})});
    }
  }catch(error){reason=String(error.message||error).slice(0,400);}
  finally{if(releaseTool)await invoke(releaseTool.id,{sessionId},{revision:releaseTool.revision}).catch(()=>{});}
  return {...analysisBlocked(reason||'浏览器已达到本轮动作上限，请查看已取得的页面记录。'),trace,
    artifacts:pages.filter(row=>row.text&&!row.blocked).slice(-3).map(row=>({title:row.title||'阶段页面记录',body:row.text,evidence:row.url,partial:true}))};
}
