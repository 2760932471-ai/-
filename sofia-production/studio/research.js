// Search locally with no paid call. Never ask the browser to open a URL
// suggested by the model. Only the visitor may approve a listed public page.
function sfTopicTerms(t){
 const significant=String(t).replace(/(?:给我|帮我|我想|请|最近|近期|最新|介绍|做一条|短视频|视频|脚本|分镜|制作|发布|去调查|调研|参数|找找|查询|官方|数据|索菲亚|真实|需要)/g,' ');
 const types=sfConcepts(significant).map(v=>v.word).slice(0,6);
 const extra=Array.from(significant.matchAll(/[\u4e00-\u9fff](?=[\u4e00-\u9fff])|[a-zA-Z]{3,}/g),m=>m[0].length===1?significant.slice(m.index,m.index+2):m[0]);
 return [...new Set(types.length?types:extra)].filter(x=>!/一个|一条|内容|面向|使用|用户|方案|需要|如何|关于/.test(x)).slice(0,12);
}
const sfTopicScore=(s,terms)=>terms.reduce((n,v)=>n+(s.includes(v)?v.length:0),0);
async function sfResearch(ctx,source,body,made=[],selection=null){
 const goal=sfWords(body.goal,180),request=[source.platform==='brief'?source.excerpt:source.title,goal].filter(Boolean).join('，');
 // An inspiration headline supplies a theme. Only the commission can require research.
 const {need,optional}=sfCommission(source.platform==='brief'?request:goal),terms=sfTopicTerms(request);
 // Query alternate catalogue words when a brief uses a colloquial name.
 const variants={'橱柜':['厨柜','厨房收纳','厨房布局'],'厨柜':['橱柜','厨房收纳'],'餐边柜':['餐边墙','餐厅收纳'],'岛台':['厨房中岛'],'衣橱':['衣柜'],'餐椅':['餐桌椅']};
 for(const word of [...terms])for(const alt of variants[word]||[])if(!terms.includes(alt)&&terms.length<12)terms.push(alt);
 const query=terms.join(' ')||request.slice(0,80);
 const routes=[],evidence=[],ideas=[],pages=[],t=Date.now();
 const scope=selection?.series||(body.series&&body.series!=='auto'?body.series:sfFindFamily(request));
 const inventory=sfIndex([...SF_LIBRARY.rows,...made]);
 const catalogue=selection?sfCommissionRows(inventory,selection,request).map(row=>({row,reason:selection.products.length?'完整品名或编号':'同组可选产品'})):
  sfRank(inventory,request,{series:scope});
 const candidates=catalogue.slice(0,6).map(({row,reason})=>({id:row.id,name:row.name,reason,motion:row.motion}));
 const take=(prefix,channel,list)=>{
  const candidates=[];
  const seen=new Set();
  for(const r of list){
   const raw=sfWords(r.text,32000),title=sfWords(r.title,90);
   const positions=new Set([0]);
   for(const term of terms){
    if(!term)continue;
    let at=raw.indexOf(term);
    while(at>=0&&positions.size<60){
     const start=Math.max(0,at-96);
     positions.add(start);
     at=raw.indexOf(term,at+160);
    }
   }
   let best;
   for(const start of positions){
    const text=raw.slice(start,start+440);
    if(!title||text.length<12||sfBlocked.test(title+text)||seen.has(text)||!sfTopicScore(title+text,terms))continue;
    const item={id:r.id,revision:r.revision||1,title,text,channel};
    const coverage=sfProofFields(item,{terms,need,at:t});
    const score=coverage.length*1000+sfTopicScore(text,terms);
    if(!best||best.score<score)best={item,score,coverage};
   }
   if(best){seen.add(best.item.text);candidates.push(best)}
  }
  const top=[],remaining=new Set(need.metrics);
  while(candidates.length&&top.length<2){
   const score=r=>r.score+10000*r.coverage.filter(k=>remaining.has(k)).length;
   const hit=candidates.sort((a,b)=>score(b)-score(a)).shift();
   top.push(hit);for(const k of hit.coverage)remaining.delete(k);
  }
  top.forEach(({item},i)=>evidence.push({ref:prefix+(i+1),...item}));
  routes.push({channel,count:top.length});
 };
 if(ctx.documents?.length)take('D','原任务资料',ctx.documents.map(d=>({id:d.id,title:d.name,text:d.text})));
 try{
  const bases=(await ctx.read('knowledge')).bases.filter(b=>b.enabled).slice(0,20);
  let hits=[];
  if(bases.length){
   const result=await ctx.read('knowledge/search',{baseIds:bases.map(b=>b.id),query,mode:'bm25',topK:6});
   hits=result.hits.map(h=>({id:h.documentId+'#'+h.id,revision:h.revision,title:h.title,text:h.text}));
  }
  take('K','空间知识库',hits);
 }catch{routes.push({channel:'空间知识库',count:0,error:'暂不可读，已继续核对其他渠道。'})}
 const addPage=(url,title)=>{
  if(!url||need.local||pages.some(p=>p.url===url)||pages.length>=6)return;
  pages.push({url,title:sfWords(title,88),platform:sfOriginLabel(url)});
 };
 for(const url of (source.links||[]))addPage(sfPageURL(url),'本次委托指定');
 addPage(sfAllowedLink(source),source.title);
 const priority=p=>/反馈|市场数据/.test(need.metrics.join())?+(p.platform!=='索菲亚官网'):+(p.platform==='索菲亚官网');
 const ranked=ctx.rows.filter(x=>!x.id.startsWith('studio-')).map(v=>({v,rank:sfTopicScore(v.title+' '+v.excerpt,terms)}))
  .filter(e=>e.rank).sort((a,b)=>b.rank-a.rank||Number(!!b.v.favorite)-Number(!!a.v.favorite));
 for(const {v} of ranked){
  addPage(sfAllowedLink(v),v.title);
  if(v.id===source.id||!v.excerpt||sfBlocked.test(v.title+v.excerpt)||ideas.length>=3)continue;
  ideas.push({id:v.id,revision:v.revision,title:sfWords(v.title,80),excerpt:sfWords(v.excerpt,120)});
 }
 routes.push({channel:'授权灵感',count:ranked.length},{channel:'三维资产候选',count:candidates.length});
 // User-provided public product page. This is just a proposed channel,
 // never evidence until the visible body is approved, returned and checked.
 if((need.hard||body.lookup===true)&&!need.local&&!need.metrics.some(x=>['市场数据','反馈'].includes(x))&&/索菲亚|家居|橱柜|厨柜|衣柜|柜门|Royal|NINI|诺亚|卡乐|Fayven/i.test(request))
  addPage('https://www.sfygroup.com/products/newProducts/15.html','官网产品图集 · 待核对相关性');
 pages.sort((a,b)=>Number(b.title==='本次委托指定')-Number(a.title==='本次委托指定')||priority(b)-priority(a));
 // Starter examples and archive geometry are creative context only.
 const wants=!need.local&&(need.hard||body.lookup===true||source.links?.length>0||!(source.angle||source.excerpt));
 if(body.url&&!need.local)addPage(sfPageURL(body.url),'本次补充');
 const url=need.local?'':body.url?sfPageURL(body.url):(wants?pages[0]?.url||'':'');
 return {need,optional,wants:!!wants,query,terms,routes,evidence,ideas,pages,url,candidates,at:t};
}
function sfRecentDate(m,info){
 const y=+m[1],month=+m[2]-1,day=+m[3],d=Date.UTC(y,month,day);
 const dt=new Date(d),now=new Date(info.at+8*3600000);
 const yy=now.getUTCFullYear(),mm=now.getUTCMonth(),today=Date.UTC(yy,mm,now.getUTCDate());
 const window=info.need.period||31;
 const since=window==='year'?Date.UTC(yy,0,1):window==='month'?Date.UTC(yy,mm,1):today-(window-1)*86400000;
 return dt.getUTCFullYear()===y&&dt.getUTCMonth()===month&&dt.getUTCDate()===day&&d<=today&&d>=since;
}
function sfWindowLabel(need){
 return need.period==='year'?'今年':need.period==='month'?'本月':'近 '+(need.period||31)+' 天';
}
function sfFieldMatches(text,metrics){
 const r={text};
 const matched={
  '市场数据':/(?:销量|销售额|市场份额|转化率|排名|榜单|同比|环比|销量榜|热度)/.test(r.text)&&/\d+(?:[.万亿千]?\d*)\s*(?:%|％|件|名|位|单|套|户|万元|元|次)|第\s*\d+/.test(r.text),
  '价格':/[¥￥]\s*\d+|[0-9一二三四五六七八九十百千万两]+\s*(?:元|万元|块钱)/.test(r.text),
  '规格':/(?:规格|参数|尺寸|材质|高度|宽度|深度|承重|实测|净宽|净深|测量).{0,32}(?:毫米|厘米|[0-9]米|公斤|千克|mm|cm|kg|材|板|木|钢|玻璃|铝|岩石)|\d+\s*(?:mm|cm|kg|毫米|厘米|千克|公斤)/i.test(r.text),
  '反馈':/用户反馈|调研记录|用户评价|评论原文|访谈|受访|买家评价|问卷/.test(r.text)
 };
 return metrics.filter(k=>matched[k]);
}
function sfProofFields(r,info){
 if(!r||!sfTopicScore(r.text,info.terms))return [];
 if(info.need.only==='document'&&r.channel!=='原任务资料'||info.need.only==='knowledge'&&r.channel!=='空间知识库'||
    info.need.only==='official'&&r.platform!=='索菲亚官网')return [];
 if(info.need.fresh){
  const dates=[...r.text.matchAll(/(20\d\d)[年./-](\d{1,2})[月./-](\d{1,2})/g)];
  if(!dates.some(m=>sfRecentDate(m,info)))return [];
 }
 return info.need.metrics.length?sfFieldMatches(r.text,info.need.metrics):['原文'];
}
async function sfDirectPlan(env,owner,ctx,source,body,dispatch=false){
 const book=!!(sfBriefId(source.id)||body.automaticAssets===true);
 const made=book?await sfModels(env,owner):[];
 const request=[source.platform==='brief'?source.excerpt:'',body.goal].filter(Boolean).join('，');
 const selection=book?sfProductRange(request,sfIndex([...SF_LIBRARY.rows,...made]),body.series):null;
 const info=await sfResearch(ctx,source,body,made,selection);
 const target={...source,url:info.url};
 const settings={...body,url:info.url,lookup:info.wants,goal:body.goal||(sfBriefId(source.id)?source.excerpt.slice(0,180):'')};
 if(dispatch&&(!info.url||info.need.local))fail('没有已授权的公开详情页，请先核对来源。',403);
 const plan=await sfCoordinator(env,owner,target,settings,dispatch);
 if(info.need.local||!info.wants)plan.browser={mode:'reuse',question:info.query,reason:info.need.local?'按委托仅查本空间资料。':'这次是创作委托，可直接写稿。无需为可选问题等待网页。'};
 if(plan.evidence&&!sfProofFields(plan.evidence,info).length){
  info.unusable=info.need.fresh?'正文未同时满足题材、所需依据和'+sfWindowLabel(info.need)+'日期要求。':'正文未匹配本次题材或所需依据'+(info.need.metrics.length?'（'+info.need.metrics.join('、')+'）':'')+'。';
  delete plan.evidence;
 }
 const coverage=new Set();
 info.usable=[];
 for(const e of [...info.evidence,...(plan.evidence?[{text:plan.evidence.text,ref:'P1',platform:plan.evidence.platform}]:[])]){
  const fields=sfProofFields(e,info);
  if(fields.length)info.usable.push(e.ref);
  fields.forEach(x=>coverage.add(x));
 }
 info.missing=info.need.metrics.filter(k=>!coverage.has(k));
 info.unresolved=info.need.hard&&(!info.usable.length||info.missing.length>0);
 if(info.unresolved&&plan.browser.mode==='reuse')plan.browser={mode:'missing',question:info.query,reason:'未查到可用于这项判断的资料。可保留缺口，仅写通用示意稿。'};
 if(!info.unresolved&&info.need.hard&&info.usable.length&&!body.lookup&&!plan.evidence&&!plan.check&&!source.links?.length)
  plan.browser={mode:'reuse',question:info.query,reason:'已找到相关资料，逐条核实原文后才可引用。'};
 if(info.unresolved){
  info.suggestion=info.missing.includes('市场数据')?'可补充同一题材、统计期和口径的授权报表。公开灵感页不能证明真实投放效果。':
   info.missing.includes('反馈')?'优先查找已授权的访谈、问卷或评论原文。单条笔记只代表个例。':
   '可用产品手册或官网详情页核对，三维示意模型不能代替真实参数。';
 }
 if(info.unresolved&&info.pages.length>1){
  info.alternatives=info.pages.filter(x=>x.url!==info.url);
 }
 const explicit=!info.need.local&&(body.lookup===true||dispatch);
 plan.decision=sfResolveResearch(info,explicit&&!plan.evidence);
 if(!info.unresolved&&!plan.evidence&&!explicit){
  plan.browser={mode:'reuse',question:info.query,reason:plan.decision.reason};
 }
 if(book&&(!plan.manual||body.formula==='remodel')&&sfGuideIntent(request,{...body,lengthSeconds:plan.lengthSeconds})){
  const inventory=sfIndex([...SF_LIBRARY.rows,...made]);
  const ids=new Set(info.candidates.map(r=>r.id));
  const range=inventory.filter(r=>ids.size?ids.has(r.id):sfStockInRange(r,selection));
  const movement=range.some(r=>sfAvailableMotion(r,inventory,{...plan,series:selection?.series||null}));
  const guide=sfGuideIntent(request,{...body,lengthSeconds:plan.lengthSeconds},movement);
  plan.guidance=guide;
  plan.recommend=plan.formula=guide.preferred;
  plan.recommendReason=plan.reason=guide.reason;
 }
 info.fingerprint=await sfHash(JSON.stringify([source.id,source.revision,plan.goal,info.evidence,info.ideas,info.url,info.usable,info.missing,info.need,plan.decision.action,...(plan.duration?[plan.duration]:[]),...(selection?[selection]:[]),...(plan.guidance?[plan.guidance]:[])]));
 plan.research=info;
 if(sfBriefId(source.id)&&!body.goal)plan.goal=source.excerpt;
 if(book){
  plan.scene=null;plan.automaticAssets=true;
  if(body.formula==='auto'){
   plan.autoStory=true;plan.suggested=plan.formula;
  }
  if(selection)plan.selection=selection;
  plan.series=selection?.series||null;
  plan.canFilm=!selection?.problem;plan.gap=selection?.problem?sfProductNotice(selection):'';
 }
 return plan;
}
async function sfSignedPlan(env,owner,ctx,source,body){
 const plan=await sfDirectPlan(env,owner,ctx,source,body);
 const info=plan.research;
 if(plan.selection?.problem)fail(sfProductNotice(plan.selection),422);
 if(!body.research||body.research!==info.fingerprint)fail('可用资料或来源有变化，请重新核对总控计划。');
 if((body.evidence||null)!==(plan.evidence?.id||null))fail('原文已更新或授权过期，请核对来源。');
 if(plan.browser.mode!=='reuse'&&['queued','rendering'].includes(plan.check?.state)&&!body.allowGap)fail('正在核对原文，可以等候或明确选择保留缺口。');
 if(info.unresolved||!plan.evidence&&plan.browser.mode!=='reuse'){
  if(body.allowGap!==true)fail('请补充来源，或确认仅写不含未核实事实的示意稿。');
  plan.browser.gap=info.unusable||plan.check?.error||'缺可复核的来源，只写创作草案。';
  info.restricted=true;
  plan.decision={action:'restricted',reason:'你已选择只写通用示意稿。',omitted:'省去无法核实的事实和结论。'};
 }
 if(body.scriptOnly){plan.canFilm=false;plan.gap='仅写脚本。';}
 return plan;
}
