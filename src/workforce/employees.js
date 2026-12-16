import {analysisMethodDefinitions,isAnalysisMethod} from './analysis-methods.js';
import {draftRole} from './role-design.js';
import {employeeCategories,employeeCategory} from '../../public/employee-categories.js';
import {contentPacks} from './content.js';
import {externalDefinitions,externalBlockers} from './external.js';
import {roles,capabilities} from './catalog.js';
import {skillDefinitions,skillSample} from './skills.js';
export const roleSkills={merchandise:['product.validate','product.draft'],creative:['content.outline','content.review'],profit:['finance.calculate'],coordination:['task.brief'],selection:['selection.score','product.compare'],research:['product.compare'],supply:['inventory.coverage'],analysis:['finance.calculate'],risk:['content.review'],growth:['traffic.funnel'],campaign:['campaign.discount'],service:['service.triage']};
const profileOptions={
 tones:[{id:'standard',name:'自然专业'},{id:'concise',name:'简明直接'},{id:'empathetic',name:'温和关怀'}],
 channels:[{id:'general',name:'通用'},{id:'taobao',name:'淘宝'},{id:'douyin',name:'抖音'}]
};
const roleCatalog=[...roles,{id:'custom',name:'自定义岗位',responsibility:'',delivery:''}];
const profileLimits={persona:300,strategy:800,position:120,audience:300,responsibilities:1600,deliverable:600,boundaries:800};
const standardProfile={tone:'standard',channel:'general',...Object.fromEntries(Object.keys(profileLimits).map(k=>[k,'']))};
const connectorSkills=definitions=>definitions.filter(d=>d?.type==='connector'&&d.id.startsWith('connector_tool_'));
export function designRole(input,externals=[],definitions=[]){
 return draftRole(input,roleCatalog,[...skillDefinitions,...definitions.filter(isAnalysisMethod),...externalDefinitions(externals).filter(s=>!s.blockers?.length),...connectorSkills(definitions).filter(s=>s.readOnly&&!s.blockers?.length)],roleSkills);
}
export function defaultEmployees(){
 const basics=['merchandise','creative','profit','coordination','research','selection','growth','campaign','supply','service','analysis','risk']
  .map(roleId=>({id:'employee-'+roleId,roleId,name:roles.find(r=>r.id===roleId).name,skillIds:roleSkills[roleId]}));
 const writers=contentPacks.map(p=>({id:p.employeeId,specialty:p.id,roleId:'creative',name:p.employeeName,skillIds:[p.skillId],instructions:p.description}));
 return [...basics,...writers].map(e=>({
  enabled:true,mode:'skills',modelId:null,maxSteps:5,revision:1,...e,skillIds:[...e.skillIds],
  instructions:e.instructions||e.skillIds.map(id=>skillDefinitions.find(s=>s.id===id).description).join('；')
 }));
}
function validateProfile(value,previous){
 if(value!==undefined&&(!value||Array.isArray(value)||typeof value!=='object'))throw new Error('请填写有效的员工人设与策略');
 const profile={...standardProfile,...previous,...value};
 if(!profileOptions.tones.some(t=>t.id===profile.tone))throw new Error('请选择有效的沟通风格');
 if(!profileOptions.channels.some(c=>c.id===profile.channel))throw new Error('请选择有效的平台策略');
 const labels={persona:'人设说明',strategy:'策略说明',position:'岗位定位',audience:'服务对象',responsibilities:'职责安排',deliverable:'交付物',boundaries:'职责边界'};
 const validated={tone:profile.tone,channel:profile.channel};
 for(const [key,limit] of Object.entries(profileLimits)){
  if(typeof profile[key]!=='string'||profile[key].trim().length>limit)throw new Error(labels[key]+'最多 '+limit+' 字');
  validated[key]=profile[key].trim();
 }
 return validated;
}
export const codeDraftBlocker='该岗位为源码草稿，尚未接入执行环境。';
export function validateCodeSource(source){
 if(typeof source!=='string'||!source.trim())throw new Error('请填写实现源码');
 if(new TextEncoder().encode(source).length>65536)throw new Error('实现源码最多 64 KiB');
 return source;
}
export function validateEmployee(input,previous,externals=[],definitions=[]){
 if(previous&&input.revision!==previous.revision)throw new Error('员工配置已更新，请重新打开');
 const code=(input.mode??previous?.mode)==='code';
 if(previous&&(previous.mode==='code')!==code)throw new Error('岗位创建后不能切换为另一种源码实现，请新建岗位');
 const roleId=input.roleId??(code?previous?.roleId??'custom':null);
 const role=roleCatalog.find(r=>r.id===roleId);if(!role)throw new Error('请选择有效岗位');
 const name=String(input.name??(code?previous?.name:'')??'').trim();
 const instructions=String(input.instructions??(code?previous?.instructions:'')??'').trim();
 if(['所有员工','所有人','全体成员','all'].includes(name.toLowerCase()))throw new Error('该名称保留给群聊全体提及，请换一个员工名称');
 if(!name||name.length>80||instructions.length>4000)throw new Error('名称必填且不超过80字，职责指令不超过4000字');
 const profile=validateProfile(input.profile,previous?.profile);
 if(input.department!==undefined&&!employeeCategories.some(category=>category.id===input.department))throw new Error('请选择有效的所属岗位');
 const department=input.department??employeeCategory(previous??{name,roleId:role.id,profile});
 const common={id:previous?.id,...(previous?.origin?{origin:previous.origin}:{}),name,roleId:role.id,department,instructions,profile,revision:(previous?.revision||0)+1};
 if(code){
  const codeLanguage=input.codeLanguage??previous?.codeLanguage;
  if(!['javascript','python'].includes(codeLanguage))throw new Error('请选择 JavaScript 或 Python');
  return {...common,mode:'code',codeLanguage,enabled:false,skillIds:[],modelId:null,maxSteps:1};
 }
 if(!['skills','model'].includes(input.mode))throw new Error('请选择模型驱动或规则试运行');
 if(!Array.isArray(input.skillIds)||input.skillIds.length>10||input.skillIds.some(id=>![...skillDefinitions,...definitions.filter(isAnalysisMethod),...externalDefinitions(externals),...connectorSkills(definitions)].some(s=>s.id===id)))throw new Error('只能装配已实现的 Skill，最多10项');
 const maxSteps=Number(input.maxSteps);if(!Number.isInteger(maxSteps)||maxSteps<1||maxSteps>8)throw new Error('执行循环上限为1–8轮');
 if(typeof input.enabled!=='boolean')throw new Error('请选择员工启用状态');
 return {...common,recipeId:previous?.recipeId,specialty:previous?.specialty,mode:input.mode,modelId:input.modelId||null,skillIds:[...new Set(input.skillIds)],enabled:input.enabled,maxSteps};
}
export function employeeReadiness(employee,models,externals=[],definitions=[]){
 if(employee.mode==='code')return {ready:false,label:'源码草稿',blockers:[codeDraftBlocker]};
 const blockers=[];for(const id of employee.skillIds.filter(id=>id.startsWith('external_')))blockers.push(...externalBlockers(externals.find(s=>s.id===id)).map(b=>id+'：'+b));if(!employee.enabled)blockers.push('员工已停用');if(!employee.skillIds.length)blockers.push('未装配已实现的Skill');
 for(const id of employee.skillIds.filter(id=>id.startsWith('connector_tool_'))){const tool=connectorSkills(definitions).find(d=>d.id===id);if(!tool)blockers.push('连接器工具已移除或不属于当前工作空间');else{if(!tool.readOnly)blockers.push(tool.name+' 未明确声明只读');blockers.push(...(tool.blockers||[]).map(b=>tool.name+'：'+b));}}
 for(const id of employee.skillIds.filter(id=>id.startsWith('analysis.custom_'))){
  if(!definitions.some(s=>isAnalysisMethod(s)&&s.id===id))blockers.push('本空间分析技能不可用，请重新装配');
 }
 if(employee.mode==='model'){
  const m=models.find(m=>m.id===employee.modelId);
  if(!m)blockers.push('尚未选择模型连接');
  else{if(!m.credentialConfigured)blockers.push(m.provider==='codex-local'?'本机Codex桥接未启用或未配置工作空间令牌':'服务器未配置模型密钥');if(m.lastTest?.status!=='succeeded'||m.lastTest.revision!==m.revision)blockers.push('当前模型配置尚未通过连接测试');}
 }
 return {ready:blockers.length===0,blockers,label:blockers.length?'待配置':employee.mode==='model'?'模型驱动':employee.skillIds.some(id=>id.startsWith('external_'))?'外部能力编排':'规则试运行'};
}
export function workforceView(data,models,externals=[],definitions=[]){return {contentPacks,profileOptions,roles:roleCatalog.map(r=>({...r,defaultSkillIds:roleSkills[r.id]||[]})),capabilities,externals,skills:[...skillDefinitions.map(s=>({...s,sample:skillSample(s.id)})),...analysisMethodDefinitions(data),...externalDefinitions(externals),...connectorSkills(definitions)],models,employees:data.employees.map(e=>({...e,department:employeeCategory(e),profile:{...standardProfile,...e.profile},readiness:employeeReadiness(e,models,externals,definitions)}))};}
