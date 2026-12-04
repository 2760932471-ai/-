import {requestParts,asksForMethod} from '../../public/goal-language.js';
import {formatCdpConditions as formatConditions} from '../../public/cdp-conditions.js';

export const formatCdpConditions=formatConditions;
const source=/\bcdp\b|CDP|客户数据平台/i;
const preview=/圈选|圈出|筛选|找出|找到|预览|查看|查询|有多少|多少人|看看|cdp\.preview/i;
const write=/保存(?:正式)?人群|创建人群|保存|建群|发布|投放|群发|外发|发送|推送|触达|导出名单/;
const category='([\\p{Script=Han}A-Za-z0-9_-]{1,24})';
const purchase=new RegExp('^(?:在)?(?:近|最近|过去)([1-9]\\d{0,3})天(?:内)?(?:曾)?(?:购买|买)(?:过|了)?(?:的)?'+category+'$','u');
const inactivity=new RegExp('^(?:近|最近|过去)([1-9]\\d{0,3})天(?:内)?(?:没有|未|没)(?:再次|再)?(?:购买|复购|买)(?:过)?'+category+'?$','u');
const inactivePrefix=new RegExp('^(?:近|最近|过去)([1-9]\\d{0,3})天(?:内)?'+category+'(?:没有|未|没)(?:再次|再)?(?:购买|复购|买)(?:过)?$','u');
const allCategory=/^(?:全店|全品类|全部|任意|所有|任何)(?:商品|品类|类目)?$/;
const categoryName=value=>allCategory.test(value)?'all':value;
const comparison={'超过':'gt','大于':'gt','高于':'gt','多于':'gt','至少':'gte','不低于':'gte','达到':'gte','小于':'lt','低于':'lt','不足':'lt','至多':'lte','不超过':'lte','等于':'eq','>':'gt','>=':'gte','≥':'gte','<':'lt','<=':'lte','≤':'lte','=':'eq'};
const amount=/(不低于|不超过|大于等于|小于等于|超过|大于|高于|多于|至少|达到|小于|低于|不足|至多|等于|>=|<=|>|<|=|≥|≤)\s*[¥￥]?\s*(\d+(?:\.\d{1,2})?)\s*元?$/;
const tagName=/^[\p{L}\d][\p{L}\d _-]{0,39}$/u;
const commonTags=['高意向','已购','老客','新客','年轻','女性','男性','白领','宝妈','VIP'];
const questionPrefix='请补充本次 CDP 预览的条件：';

// Each clause must be accounted for. Unknown qualifiers must not broaden a cohort.
function readConditions(text){
 const conditions=[],issues=[],unsupported=[];
 const seen=new Map();
 function put(field,value,operator='eq'){
  const key=field==='tag'?field+':'+value:field;
  if(seen.has(key)){
   const previous=seen.get(key);
   if(previous.value!==value||previous.operator!==operator)issues.push('请明确'+formatConditions([previous])+'与另一项同类条件应采用哪一个');
   return;
  }
  const item={field,operator,value};seen.set(key,item);conditions.push(item);
 }
 const parts=text.replace(/(超过|大于|至少|不低于)\s*(\d{1,3}),(\d{3})(?=元)/g,'$1$2$3')
  .split(/[，,；;。\n、]|并且|同时满足|且(?!(?:仅|只))/u).filter(Boolean);
 for(const part of parts){
  let clause=part.trim();
  if(!clause)continue;
  // 保留“未复购”等否定筛选条件；“不要保存”等动作边界由 requestParts 单独提取。
  if(write.test(clause)&&!/^(?:不|勿|禁止|别|避免|先别|先不|请勿|请别|不得|不能)/.test(clause)){
   unsupported.push(clause);
   clause=clause.split(/然后|并(?:且)?(?:发送|保存|触达|群发)|再(?:发送|保存|触达|群发)/)[0];
   if(write.test(clause))continue;
  }else if(write.test(clause)&&/^(?:不|勿|禁止|别|避免|先别|先不|请勿|请别|不得|不能)/.test(clause))continue;
  clause=clause.replace(/^(?:请|帮我|麻烦|先|仅|只|请帮我|用|在|从|去|公司|我们|的|当前|CDP|客户数据平台|平台|里面|里|中|内|上|按以下条件|按条件|圈选|圈出|筛选出|筛选|找出|找到|预览|查看|查询|看看|统计|一下|采用|使用|按|：|:|\s)+/i,'');
  // 黄金会员 can be the actual label. Its final two characters can only be
  // stripped when a grammatical boundary separates the subject from the label.
  const suffix=/^(?:会员)?标签/.test(clause)?/的(?:客户|会员|人群|用户|顾客)?(?:有多少人?|数量|人数|规模|预览)?[呢吗]?$/:
   /(?:的)?(?:客户|会员|人群|用户|顾客)(?:有多少人?|数量|人数|规模|预览)?[呢吗]?$|^(?:人数|数量|多少人|人群预览|人群圈选)$/;
  clause=clause.replace(suffix,'').trim();
  if(!clause)continue;
  if(/^(?:(?:有|共)?多少人?|看看人数|预览人数|只读|返回人数|预览即可)$/.test(clause))continue;
  if(/或|排除|除外|除了|不包含|不包括|不含|\bOR\b/i.test(clause)){issues.push('当前预览仅支持同时满足的条件，请确认是否能改为单组交集预览');continue;}
  let match=clause.match(purchase);
  if(match){put('purchaseCategory',categoryName(match[2]));put('purchaseWindowDays',match[1]);continue;}
  match=clause.match(inactivity);
  if(!match)match=clause.match(inactivePrefix);
  if(match){put('inactiveDays',match[1]);if(match[2])put('inactiveCategory',categoryName(match[2]));continue;}
  match=clause.match(/^(?:未购|复购)(?:口径|范围|品类)?(?:按|是|指|为|仅限|限于|统计)?(.{1,24})$/u);
  if(match&&tagName.test(match[1])){put('inactiveCategory',categoryName(match[1]));continue;}
  // Accept the label literally only when explicitly named, and never extract personal traits from other data.
  match=clause.match(/^(?:会员)?标签(?:名)?(?:为|是|等于|包含|=|：|:)?\s*[「“"]?([^」”"]+)[」”"]?$/u)||
   clause.match(/^[「“"]?([^」”"]+?)[」”"]?(?:这个|的)?标签$/u);
  if(match&&tagName.test(match[1])&&!/且|同时|并|只限|只要|年龄|超过|大于|小于|不足|未复购|非会员/u.test(match[1])){
   put('tag',match[1].trim());continue;
  }
  let rest=clause;
  const tags=[];
  while(rest){
   const tag=commonTags.find(item=>rest.startsWith(item));
   if(!tag)break;
   tags.push(tag);rest=rest.slice(tag.length);
  }
  if(!rest){
   for(const tag of tags)put('tag',tag);
   continue;
  }
  // Distinguish the economic metric, period, and category from the purchase event above.
  if(/累计消费|累计金额|消费额|消费金额|净实付|订单原价|实付金额/.test(clause)){
   const price=clause.match(amount);
   let basis=price?clause.slice(0,price.index):clause;
   const days=basis.match(/(?:最近|过去|近)([1-9]\d{0,3})天(?:内)?/);
   if(days){put('spendWindowDays',days[1]);basis=basis.replace(days[0],'');}
   if(/全部历史|历史|历来/.test(basis)){put('spendWindowDays','all');basis=basis.replace(/全部历史|历史|历来/g,'');}
   if(/订单原价/.test(basis)){put('spendMetric','orderTotal');basis=basis.replace('订单原价','');}
   if(/净实付(?:金额)?/.test(basis)){put('spendMetric','netPaid');basis=basis.replace(/净实付(?:金额)?/,'');}
   if(/全店|所有品类|任意品类|全部品类/.test(basis)){put('spendCategory','all');basis=basis.replace(/全店|所有品类|任意品类|全部品类/g,'');}
   basis=basis.replace(/(?:消费)?(?:统计)?(?:口径|范围)(?:按|为|是|指)?|累计消费(?:金额|额)?|累计金额|消费金额|消费额|累计|实付金额|品类|按|的/g,'');
   if(basis){
    if(price&&tagName.test(basis)&&!/[仅限除且超低高按]/u.test(basis)&&basis.length<=12)put('spendCategory',basis);
    else issues.push('请明确消费条件「'+clause+'」的品类和金额口径');
   }
   if(price){
    const op=price[1]==='大于等于'?'gte':price[1]==='小于等于'?'lte':comparison[price[1]];
    if(!Number.isSafeInteger(Number(price[2].replace('.',''))))issues.push('请核实累计消费金额，当前金额超出可精确表示的范围');
    else put('spendAmount',String(Number(price[2])),op);
   }
   continue;
  }
  issues.push('请用“完整条件为……”写出所有筛选条件，并包含「'+clause+'」对应的 CDP 条件');
 }
 if(seen.has('spendAmount')){
  if(!seen.has('spendWindowDays')||!seen.has('spendCategory')||!seen.has('spendMetric'))issues.push('累计消费按哪段期间、哪些品类和哪种金额计算？例如“历史全店净实付”');
 }else if(conditions.some(item=>item.field.startsWith('spend')))issues.push('请给出累计金额的比较关系和金额（元）');
 if(seen.has('inactiveDays')&&!seen.has('inactiveCategory'))issues.push('未复购指哪一类商品？例如“复购按所有品类”或“复购按女装”');
 if(seen.has('inactiveCategory')&&!seen.has('inactiveDays'))issues.push('请给出未复购的天数');
 if(!issues.length&&!conditions.length&&!unsupported.length)issues.push('要预览哪些会员？例如“标签为高意向”');
 return {conditions,question:issues.length?questionPrefix+[...new Set(issues)].join('；'):null,unsupported};
}
export function cdpPreviewRequest(goal){
 const {requested,excluded}=requestParts(goal.text);
 const specificCohort=/(?:客群|人群|会员|顾客|客户)/.test(requested)&&/(?:近|过去)\d+天(?:内)?(?:购买|买过)/.test(requested)&&/未复购|未购买|净实付|累计消费/.test(requested);
 const supplied=goal.attachments?.length||goal.skillData?.crmAudience||/报表|表格|文件|导出数据|淘宝|CRM|客户库|会员库|查询语句|SQL/i.test(requested);
 if(!(source.test(requested)||specificCohort&&!supplied)||(!preview.test(requested)&&!write.test(requested))||
  /选型|怎么接入|如何接入|系统设计|对比系统|测试方案|如何验证|解释|教程/.test(requested)||
  asksForMethod(requested)||/(?:如何|怎么)(?:在|用)?(?:公司)?(?:CDP|客户数据平台)?(?:里|中)?(?:圈选|预览|操作|调用)/i.test(requested))return null;
 const raw=String(goal.text).replace(/(\d),(\d{3})(?=\s*元)/g,'$1$2');
 let cleaned=requestParts(raw).requested;
 // Negated cohort qualifiers must survive the generic action/permission splitter.
 let exclusions=excluded.split('，').filter(clause=>clause&&!write.test(clause));
 if(goal.scenario?.kind==='cdp'){
  // A user can answer the amount and repurchase questions in separate turns.
  const replies=(goal.messages||[]).filter(m=>m.role==='human'&&m.intent==='scenario'&&m.goalVersion===goal.version).map(m=>m.text);
  if(replies.at(-1)!==goal.scenario.answer)replies.push(goal.scenario.answer);
  for(const reply of replies.filter(Boolean)){
   const replacement=/^(?:完整条件[为是]|全部条件改为)[：:\s]*/.exec(reply);
   const next=requestParts(replacement?reply.slice(replacement[0].length):reply);
   cleaned=replacement?next.requested:[cleaned,next.requested].filter(Boolean).join('，');
   if(replacement)exclusions=[];
   exclusions.push(...next.excluded.split('，').filter(clause=>clause&&!write.test(clause)));
  }
 }
 const result=readConditions(cleaned);
 if(exclusions.length)result.question=questionPrefix+'请说明应如何在 CDP 排除「'+exclusions.join('、')+'」，或用“完整条件为……”指定单组可执行条件。';
 return result;
}
