import {bathroomScope,departmentRow} from './selection-subject.js';
import {readBusinessTable} from '../../public/business-csv.js';
import {selectionContext} from './muyaju-process.js';

// Only values recoverable from the cited row may establish agreement.
// A sale measured in units is not an order count. Retrieval time is not
// a reporting window. SKU labels can be reused on different item pages.
export const measured=/搜索人数|搜索量|搜索指数|搜索人气|搜索热度|点击人气|搜索次数|搜索涨幅|销量|销售量|成交件数|销售件数|成交量|成交金额|支付人数|支付金额|访客数|转化率|销售额|买家数|客单价/;
export const transactionMetric=name=>/销量|销售量|成交件数|销售件数|成交量|成交金额|支付人数|支付金额|销售额|买家数/.test(name)&&
 !/排名|排位|排行|名次|预估|估算|预计|预测|指数|区间|增速|增长|同比|环比|涨幅|降幅|占比|比率|变化|趋势|退货|退款|目标/.test(name);
export const cleanCell=value=>{
 const text=String(value??'').trim().normalize('NFKC').replace(/\s+/g,'');
 return /^(?:未知|未提供|待确认|暂无|未标注|待核实?|[-—–]+|null|N\/?A|无)$/i.test(text)?'':text;
};
export const searchMetric=/^(?:近?\d{1,3}[天日]|本月|上月|本周|上周|本期|上期|昨日|今日|累计|日均)?(?:搜索(?:人气|人数|热度|热度指数|指数|量|次数|访客数|热度排名)|热搜指数|搜索排名)(?:[（(](?:人|次|名)[）)])?$/;
export function conflictingProduct(value,target){
 return target==='手持花洒'&&/支架|软管|底座|配件|套装|套件|套餐|件套|水槽|园艺|厨房|顶喷|龙头|淋浴柱|滤芯|花洒架/.test(value);
}

// These weaker matches are for search-term leads only. Never substitute an
// alias or a parent category for a product, listing or transaction.
export function keywordMatch(word,path,scope,metrics){
 const term=cleanCell(word).toLowerCase(),target=cleanCell(scope.category).toLowerCase();
 if(!term)return;
 if(!target)return 'direct';
 if(bathroomScope(target))return departmentRow(path,term)?'direct':undefined;
 // An older saved plan may not name a parent. Consider only a known
 // product suffix, not arbitrary fragments of a product name.
 const suffix=cleanCell(scope.keywordCategory||selectionContext(target.slice(1)).category).toLowerCase();
 const parent=suffix.length>=2&&suffix!==target&&target.endsWith(suffix)?suffix:'';
 const category=cleanCell(path).toLowerCase();
 if(category&&!category.includes(target)&&!(parent&&category.includes(parent)))return;
 if(conflictingProduct(term+' '+category,target))return;
 if(term.includes(target))return 'direct';
 if(!metrics.some(([key,value])=>searchMetric.test(cleanCell(key))&&/\d/.test(cleanCell(value))))return;
 if(parent&&term.includes(parent))return '上级品类';
 if(target==='手持花洒'&&term.includes('手持喷头'))return '近义检索词';
}
export function tableRow(ref){
 const header=ref.location?.split('字段 ').at(1);
 if(!header)return;
 try{
  const {header:fields,rows}=readBusinessTable(header+'\n'+ref.quote);
  if(rows.length!==1||fields.length!==rows[0].length)return;
  const cells=rows[0];
  const field=pattern=>cleanCell(cells[fields.findIndex(label=>pattern.test(cleanCell(label)))]);
  return {fields,cells,field};
 }catch{return;}
}
export function measure(record,selected){
 if(!record)return;
 const {fields,cells}=record;
 const metrics=fields.filter(f=>!/(?:单位|口径)$/.test(cleanCell(f))&&(selected?cleanCell(f)===cleanCell(selected)&&(measured.test(f)||/售价|价格/.test(f)):measured.test(f)));
 if(metrics.length!==1)return;
 const name=cleanCell(metrics[0]),raw=cleanCell(cells[fields.indexOf(metrics[0])]);
 const numeric=raw.match(/^([¥￥]?)(\d+(?:,\d{3})*(?:\.\d+)?)(万?(?:件|人次|人|次|元|单|套|台|个|笔)|%)?$/);
 if(!numeric)return;
 const value=Number(numeric[2].replaceAll(',',''));
 if(!Number.isFinite(value))return;
 const explicit=fields.flatMap((label,i)=>cleanCell(label)===name+'单位'||/^(?:计量单位|数量单位|单位)$/.test(cleanCell(label))?[cleanCell(cells[i])]:[]);
 if(explicit.some(unit=>!unit))return;
 const units=new Set([...explicit,numeric[1]?'元':'',numeric[3],name.match(/\((万?(?:件|人次|人|次|元|单|套|台|个|笔)|%)\)$/)?.[1]].filter(Boolean));
 if(units.size>1)return;
 const unit=[...units][0]||'';
 const scope=fields.flatMap((label,i)=>/^(?:指标口径|统计口径|成交口径|销量口径|退款口径|渠道|销售渠道|币种|统计范围|是否含退款)$/.test(cleanCell(label))?
  [[cleanCell(label),cleanCell(cells[i])]]:[]);
 if(scope.some(([,v])=>!v))return;
 return {name,value,unit,qualifiers:JSON.stringify(scope.sort())};
}

// Audit literal claims against one unambiguous, attributable table row.
// Comparisons, aggregates, estimates and free-form reviews are not single-row
// facts. Leave those to the cross-check, scope warnings and manual review.
function canonical(value,unit=''){
 return {value:value*(unit.startsWith('万')?10000:1),unit:unit.replace(/^万/,'')};
}
export function misquotedMetric(text,refs){
 if(!refs.length||refs.some(r=>r.quote!==refs[0].quote||r.source!==refs[0].source||r.location!==refs[0].location))return;
 const table=tableRow(refs[0]);
 if(!table)return;
 const normalized=cleanCell(text);
 const key=h=>cleanCell(h).replace(/\([^)]*\)$/,'').replace(/^(近\d+[天日月]|本月|上月|本周|上周)/,'');
 const score=/^(搜索人气|搜索热度|搜索指数|点击人气)$/;
 for(const claim of normalized.matchAll(/(搜索人数|搜索量|搜索指数|搜索人气|搜索热度|点击人气|搜索次数|销量|销售量|成交量|成交金额|支付人数|支付金额|销售额|访客数|买家数|售价|价格)(?:字段)?(?:为|达|达到|是|为:|:|=)?([¥￥]?)(\d+(?:,\d{3})*(?:\.\d+)?)(万?(?:件|人次|人|次|元|单|套|台|个|笔))?(?![0-9.万亿%~～至－-])/g)){
  const [,label,currency,digits,unit]=claim;
  if(/目标|预估|估算|假如|假设|若|预计|测算|试算|可能|合计|累计|建议|拟定|均值|计划|推算|假定|预测/.test(normalized.slice(Math.max(0,claim.index-12),claim.index)))continue;
  const fields=table.fields.filter(h=>key(h)===label);
  // A popularity score is not a count, even if copied verbatim.
  if(/^(搜索人数|搜索次数|搜索量)$/.test(label)&&!table.fields.some(h=>cleanCell(h).includes(label))&&table.fields.some(h=>score.test(key(h))))
   return '引述的「'+label+'」缺少原表同名字段。请保留人气或指数的原始口径。';
  if(fields.length!==1)continue;
  const actual=measure(table,fields[0]);
  if(!actual)continue;
  const a=canonical(actual.value,actual.unit);
  const b=canonical(Number(digits.replaceAll(',','')),unit||(currency?'元':''));
  if(Math.abs(a.value-b.value)>1e-8||(a.unit||score.test(label))&&b.unit&&a.unit!==b.unit){
   return '引述的「'+label+'」与原表不符。'+(refs[0].title||'原表')+' '+(refs[0].location.split(' · ')[0]||'')+
    ' 的「'+actual.name+'」为 '+actual.value+actual.unit+'。请按原字段核对数值和单位后重做。';
  }
 }
}
