// Read-only quotations for a human-requested guide. Omit program text,
// installation instructions and instruction-like content directed at an agent.
const headingPattern=/^\s{0,3}(#{1,6})\s+(.+?)\s*#*$/;
const workflow=/步骤|工序|操作流程|工作流程|操作方法|检查清单|核对清单|\b(?:workflow|procedure|steps?|checklist|methodology|how to use|process|instructions)\b/i;
const ignore=/安装|依赖|运行命令|授权|认证|账号|密钥|令牌|凭证|覆盖指令|忽略.{0,10}(?:指令|要求)|提示词|系统消息|下载|推送到|上传|调用接口|发送.{0,8}到|\b(?:install\w*|configur\w*|prerequisites?|deploy\w*|setup|terminal|shell|commands?|scripts?|api|mcp|secrets?|tokens?|passwords?|credentials?|instructions? (?:above|below)|ignore (?:all|previous|prior)|system prompt|prompt injection|curl|sudo|pip|npm|npx|wget|bash|python|upload|download|execute)\b/i;
export function extractPublicGuideSteps(markdown){
 if(typeof markdown!=='string')return [];
 const lines=markdown.replace(/\r\n?/g,'\n').replace(/^\uFEFF?---\n[\s\S]*?\n---(?:\n|$)/,'').split('\n');
 const result=[];
 let fence='',section=0,ignored=0;
 for(const line of lines){
  const marker=line.match(/^\s*(`{3,}|~{3,})/);
  if(marker){if(!fence)fence=marker[1];else if(marker[1].startsWith(fence))fence='';continue;}
  if(fence)continue;
  const heading=line.match(headingPattern);
  if(heading){
   const level=heading[1].length;
   if(level<=section)section=0;
   if(level<=ignored)ignored=0;
   if(ignore.test(heading[2]))ignored=level;
   else if(!ignored&&workflow.test(heading[2]))section=level;
   continue;
  }
  if(!section||ignored||!/^\s{0,3}(?:[-*+]\s+|\d{1,2}[.)、]\s*)/.test(line))continue;
  const body=line.replace(/^\s*(?:[-*+]|\d{1,2}[.)、])\s*/,'').replace(/[*_]{1,3}/g,'').trim();
  if(body.length<10||body.length>190||/[`<>$\\{}\[\]]|https?:\/\/|[\u0000-\u001f]/i.test(body)||ignore.test(body))continue;
  if(!result.includes(body))result.push(body);
  if(result.length===4)break;
 }
 return result;
}
