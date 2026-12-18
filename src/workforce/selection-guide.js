import {createBiSweep} from './report-bi-sweep.js';
import {requestParts,workspaceSourcesOnly} from '../../public/goal-language.js';
import {bathroomScope,departmentCategory,departmentBranch,departmentPriority,sinkCategory,categoryRoute} from './selection-subject.js';
import {parentOf,productSample,projectMarketRows,projectSinkRows} from './report-market.js';
import {createRankingScan} from './selection-paging.js';

// These are preferences for an assigned product question, never a list of
// mandatory sites. Only current, reader-approved handles can advance a step.
const normalize=s=>String(s||'').normalize('NFKC').replace(/\s+/g,'').replace(/NEW$/i,'');
const selected=(page)=>new Set((page.section||[]).map(normalize));
const hasProduct=page=>page.tables.some(([header])=>header.some(h=>/^(?:商品|宝贝|产品)(?:名称|标题|名|信息)?$/.test(normalize(h))));
const suppressed=page=>projectMarketRows(page,[]);
const priceLabel='价格带·';
function interval(label){
 const match=normalize(label).replace(/[¥￥元块]/g,'').match(/(\d+(?:\.\d+)?)(?:[-至到~–—](\d+(?:\.\d+)?)|(以上|以下))/);
 if(!match)return;
 const lo=match[3]==='以下'?0:Number(match[1]);
 const hi=match[3]==='以上'?Infinity:Number(match[2]||match[1]);
 if(hi>lo)return [lo,hi];
}
function bands(values,requested){
 const [min,max]=requested;
 const candidates=[...values].filter(v=>v.startsWith(priceLabel)).map(label=>({label,range:interval(label)}))
  .filter(({range:r})=>r&&r[0]<max&&r[1]>min);
 const covering=candidates.filter(({range:[lo,hi]})=>lo<=min&&hi>=max)
  .sort((a,b)=>(a.range[1]-a.range[0])-(b.range[1]-b.range[0]));
 if(covering.length)return [covering[0]];
 // A custom range may span two native buckets. Inspect the intersecting
 // presets and retain the actual boundaries, even when coverage is partial.
 return candidates.sort((a,b)=>a.range[0]-b.range[0]);
}

// Only relay the bounded pair actually requested by the operator. A model
// may choose a comparison, but cannot supply arbitrary form input.
export function rankingContext(site,goal,band,category){
 if(site==='bi'){
  const subject=normalize(category).split('/').at(-1);
  return /^[\u4e00-\u9fff]{2,18}$/.test(subject)?'bi:'+subject:undefined;
 }
 if(!['sycm','dmp','chanmama'].includes(site))return;
 if(site!=='sycm'||!band)return true;
 const {requested,excluded}=requestParts(goal);
 const target=interval(band);
 if(!target||!target.every(v=>v>=0&&v<10000&&Number(v.toFixed(2))===v)||/自定义|输入|填价/.test(excluded))return true;
 const pair=target.join('-');
 const candidates=normalize(requested).replace(/[¥￥元块]/g,'').match(/(?<![\d.])\d{1,4}(?:\.\d{1,2})?[-至到~–—]\d{1,4}(?:\.\d{1,2})?(?![\d.])/g);
 return candidates?.some(value=>interval(value)?.join('-')===pair)?pair:true;
}

// This exception only links one dated BI listing to its own product detail.
// It never enables a Tmall search, a review reader or an unrelated site.
export function allowListingDetail(goal){
 const {requested,excluded}=requestParts(goal);
 const site=/天猫|tmall|跨站|外链|外部链接|站外|商品页|商品详情|详情页/i;
 return !workspaceSourcesOnly(requested,excluded)&&!site.test(excluded)&&
  !/(?:不要|不用|不再|暂不|不许|别|禁止|不得|不能|不准|不打开|不访问|跳过|排除|舍弃|避免).{0,16}(?:天猫|tmall|跨站|外链|跳转|详情)|(?:天猫|tmall|跨站|外链|详情页).{0,8}(?:不看|不查|不打开|不访问|禁止|跳过|不要|先停)/i.test(goal)&&
  !/(?:只|仅)(?:用|看|读|查|限|允许|在|根据|参考|使用|核对|从|分析|打开|访问).{0,16}(?:边界|BI\b|报表|生意参谋|蝉妈妈|达摩盘)/i.test(requested);
}

export function createSelectionGuide(site,process,mission,goal=''){
 if(process?.channelGuide!=='muyaju'||!['sycm','bi','chanmama'].includes(site))return;
 if(site==='bi'&&mission?.subject!=='keyword'&&(mission?.subject!=='shop'||/上新|上架|新品|新款/.test((mission.question||'')+goal)))
  return createBiSweep(process,mission,goal);
 if(site==='bi'||['shop','keyword'].includes(mission?.subject))return;
 const question=mission?.question||goal;
 if(site==='sycm'&&(/搜索排行|搜索词排行|关键词排行/.test(goal)&&!/交易(?:增速|总量)|市场排[名行]/.test(goal)||
    /搜索词|搜索需求|关键词/.test(question)&&!/商品|成交|交易/.test(question)))return;
 const category=site==='sycm'&&mission?.category==='水槽单品'&&process.kitchenSinks?'水槽单品':normalize(process.category);
 const sink=site==='sycm'&&(sinkCategory(category)||(category==='水槽'?'水槽单品':''));
 const target=interval(process.priceBand);
 const department=bathroomScope(category);
 const growth=/交易增速|起量|增长较快|增速排行/;
 const eitherMetric=!growth.test(goal)&&!/交易总量/.test(goal)&&/交易(?:总量或交易增速|增速或交易总量)/.test(question);
 let order=/交易增速|交易总量/.test(goal)?(/交易增速/.test(goal)?'交易增速':'交易总量'):
  eitherMetric?'':growth.test(goal)||growth.test(question)?'交易增速':'交易总量';
 const attempted=new Set(),seenBands=new Set();
 const finishedBands=new Set(),restoredBands=new Set();
 const scan=site==='sycm'&&createRankingScan(sink||category,goal,target);
 let gap='',note='',finish='';
 let pendingCategory=false,seekFrom=Infinity,pendingBand;
 function inspect(page,resume=false,preference){
  finish='';
  gap=note='';
  if(page.blocked)return;
  const current=selected(page);
  const controls=page.controls.filter(c=>c.actions.includes('click'));
  const options=new Set(controls.map(c=>normalize(c.label)));
  const available=new Set([...current,...options]);
  function choose(test,{retain=false,phase=''}={}){
   const choices=controls.filter(c=>test(normalize(c.label)));
   if(choices.length!==1)return;
   const {label,ref}=choices[0],key=phase+normalize(label);
   if(attempted.has(key))return;
   attempted.add(key);
   if(!retain)suppressed(page);
   return {action:'click',label,ref};
  }
  const pick=(...names)=>choose(s=>names.includes(s));
  function reject(message){
   suppressed(page);
   gap=message;
  }
  if(site==='chanmama'){
   delete page.marketSample;
   const boards=['商品榜','商品榜单','商品排行榜','商品排行','商品销量榜','热销商品榜'];
   const roots=['家居建材','家具建材'];
   const leaves=['五金卫浴','卫浴五金'];
   const activeLeaf=leaves.find(s=>current.has(s));
   const itemHeader=/^(?:商品|产品|宝贝)(?:名称|标题|名|款式|信息)?$/;
   const fields=['昨日销量','直播销量','视频销量','商品卡销量'];
   const field=s=>normalize(s).replace(/\((件|人|次)\)$/,'').replace(/^昨日(?=直播|视频|商品卡)/,'');
   const onBoard=boards.some(s=>current.has(s))||page.tables.some(([headers])=>
    headers.some(h=>itemHeader.test(normalize(h)))&&headers.some(h=>fields.includes(field(h))));
   // 商品 in the global navigation can reveal 商品榜 on hover. Re-read
   // that menu before choosing a category on a different ranking.
   if(!onBoard&&boards.some(s=>options.has(s))){
    for(const board of boards){
     const action=pick(board);
     if(action)return action;
    }
    return reject('尚未确认蝉妈妈商品榜，未引用其他榜单。');
   }
   if(!activeLeaf){
    const group=[...roots,'厨房卫浴'];
    const chooseBranch=(!current.has('厨房卫浴')&&!roots.some(s=>current.has(s))&&pick(...roots))||
     (!current.has('厨房卫浴')&&pick('厨房卫浴'))||pick(...leaves);
    if(chooseBranch)return chooseBranch;
    if(![...group,...leaves].some(s=>available.has(s))){
     const action=(!onBoard&&!current.has('商品')&&pick('商品'))||
      pick('商品类目','商品分类','类目筛选','类目选择','行业分类','类目');
     if(action)return action;
    }
    if([...available].some(s=>leaves.includes(s)||group.includes(s))||page.tables.length)
     reject('未确认蝉妈妈卫浴五金筛选已生效，未采用其他类目的预估销量。');
    return;
   }

   const multi=current.has('多类目')||leaves.every(s=>current.has(s));
   if(multi)note='页面同时选中多个类目，仅引用可核对的目标商品，不能推断卫浴五金类目整体销量。';
   if(!page.tables.some(([headers])=>headers.some(h=>field(h)==='昨日销量'))){
    const yesterday=pick('昨日','昨天','昨日销量');
    if(yesterday)return yesterday;
   }
   // A checked parent can include kitchen, ceramics and furniture. Never
   // assign the whole grid to one leaf. Retain original row coordinates.
   const scroll=page.scroll;
   const sampled=productSample(page,category||'卫浴五金',activeLeaf,process?.qualitative===true);
   const tables=[],source=[],missing=new Set();
   for(const [i,[headers,...rows]] of sampled.entries()){
    const cols=fields.map(name=>headers.findIndex(h=>field(h)===name));
    const positions=[],kept=[];
    const title=headers.findIndex(h=>itemHeader.test(normalize(h)));
    for(const [j,row] of rows.entries()){
     const measured=cols.map(index=>index>=0&&/\d/.test(row[index]));
     if(!normalize(row[title])||!measured.some(Boolean))continue;
     for(const [k,found] of measured.entries())if(!found)missing.add(fields[k]);
     kept.push(row);
     positions.push(page.marketSample.source[i].rows[j]);
    }
    if(kept.length){
     tables.push([headers,...kept]);
     source.push({table:page.marketSample.source[i].table,rows:positions});
    }
   }
   if(!tables.length){
    delete page.marketSample;
    const key=JSON.stringify(['商品榜',activeLeaf,scroll?.position,page.tables]);
    if(scroll?.report&&scroll.down&&!attempted.has(key)){
     attempted.add(key);
     suppressed(page);
     return {action:'scroll',value:'down',label:'向下滚动'};
    }
    return reject('蝉妈妈已选「'+activeLeaf+'」，未读到同一商品的目标销量字段。');
   }
   page.marketSample.source=source;
   page.marketSample.channel='chanmama';
   if(missing.size)note+='部分商品缺少'+[...missing].join('、')+'，留空项不计作零销量。';
   projectMarketRows(page,tables);
   return;
  }

  delete page.marketSample;
  const path=[...current].find(s=>s.startsWith('分析类目·'))?.slice('分析类目·'.length);
  const active=path?.split('/').filter(s=>!/^(全部|不限|全部类目)$/.test(s)).at(-1);
  const raw={tables:page.tables,report:page.scroll?.report,active,resume};
  if(pendingBand&&current.has(pendingBand)&&[...current].filter(s=>s.startsWith(priceLabel)).length===1)
   raw.confirmedBand=pendingBand;
  pendingBand=undefined;
  const hasPicker=[...options].some(s=>s.startsWith('类目·')||s==='分析类目');
  const ranked=[...current].some(s=>/^市场排[行名]$/.test(s))||[...available].some(s=>/^交易(?:总量|增速)$/.test(s));
  if(!ranked){
   const action=pick('市场排行','市场排名')||pick('市场洞察')||(!hasProduct(page)&&!current.has('市场')&&pick('市场'));
   if(action)return action;
  }
  const matches=sink?sinkCategory(path)===sink:active===category||department&&departmentCategory(active)&&!/(?:^|\/)厨房(?:龙头)?(?:\/|$)/.test(path);
  if(matches)pendingCategory=false;
  if(matches&&(page.scroll?.filter==='category'||[...options].some(s=>s.startsWith('类目·')))){
   const close=choose(s=>s==='分析类目',{phase:'close:'});
   if(close)return close;
   return reject('类目菜单仍在展开，未引用遮挡的商品数据。');
  }
  if(category&&!matches&&(hasPicker||active||sink||pendingCategory)){
   const parent=s=>s===category||parentOf(s,category)||department&&departmentBranch(s);
   const labels=[...options].filter(s=>s.startsWith('类目·'));
   const name=s=>s.slice('类目·'.length).split('/').filter(p=>!/^(全部|不限|全部类目)$/.test(p)).at(-1)||'';
   // The applied category is visible in the snapshot even when the picker
   // itself is above the viewport. Seek it on the same page, never on an
   // unrelated grid or inside a filter pane. Require a decreasing position.
   if(!parent(active))pendingCategory=true;
   if(pendingCategory&&!hasPicker&&!page.scroll?.filter&&page.scroll?.up&&
      page.scroll.position>0&&page.scroll.position<seekFrom){
    seekFrom=page.scroll.position;
    suppressed(page);
    return {action:'scroll',value:'up',label:'向上滚动'};
   }
   // In a cascading picker a confirmed parent can close the menu. Open
   // once per actual breadcrumb, not once for the entire station.
   const openPicker=()=>choose(s=>s==='分析类目',{phase:'picker:'+(path||'')+':'});
   // An exact in-scope option outranks an unrelated suggestion from the
   // page model. Never infer success until the applied breadcrumb changes.
   const valid=s=>categoryRoute(s.slice('类目·'.length),sink||category);
   const exact=labels.filter(s=>valid(s)&&(sink?sinkCategory(s.slice('类目·'.length))===sink:
    name(s)===category||department&&bathroomScope(name(s))));
   if(exact.length===1){
    const action=pick(exact[0]);
    if(action)return action;
   }
   if(!exact.length&&preference&&controls.includes(preference)&&preference.label.startsWith('类目 · ')){
    const name=normalize(preference.label).slice('类目·'.length);
    if(categoryRoute(name,sink||category)){
     const step=pick(normalize(preference.label));
     if(step)return step;
    }
   }
   if(sink){
    // The SYCM picker has three columns. The final option may be a
    // compound label such as 厨盆/水槽 > 水槽单品, alongside 水槽套餐.
    const choices=labels;
    const route=[s=>sinkCategory(s)===sink,s=>/^(?:厨盆|厨房)\/水槽$/.test(s),
     s=>s==='厨房',s=>s==='家装主材'];
    for(const test of route){
     const labels=choices.filter(s=>test(s.slice('类目·'.length)));
     if(labels.length>1)return reject('发现多个同名水槽类目，未引用未确认的排行榜。');
     if(labels.length){
      const action=pick(labels[0]);
      if(action)return action;
     }
    }
    if(!choices.length&&!page.scroll?.filter){
     const open=openPicker();
     if(open)return open;
    }
    if(page.scroll?.filter==='category'){
     const direction=page.scroll.down?'down':page.scroll.up?'up':'';
     const key=JSON.stringify([direction,page.scroll.position,choices]);
     if(direction&&!attempted.has(key)){
      attempted.add(key);
      suppressed(page);
      return {action:'scroll',value:direction,label:direction==='down'?'向下滚动':'向上滚动'};
     }
    }
    return reject('未确认切换至「'+sink+'」，不采用'+(active?'「'+active+'」':'当前类目')+'的商品表。');
   }
   // Select a visible ancestor only to reach a matching branch. A broad
   // report may contribute named items, never a whole-category result.
   const priority=s=>department?departmentPriority(s):
    s===category?4:category.endsWith(s)?3:parent(s)?2:
    /卫浴|花洒|龙头|地漏|浴室|马桶/.test(category)&&/^(?:家装主材|家居建材|家具建材|厨房卫浴)$/.test(s)?1:0;
   const matching=labels.filter(s=>priority(name(s))&&valid(s))
    .sort((a,b)=>priority(name(b))-priority(name(a))||name(b).length-name(a).length);
   const candidate=matching.find(s=>name(s)!==active&&!attempted.has(s)&&(!parent(active)||priority(name(s))>priority(active)));
   // Some pages keep the old kitchen shortcuts visible next to a closed
   // picker. These shortcuts are not proof that the category menu opened.
   const action=candidate?pick(candidate):!page.scroll?.filter&&(!labels.length||!matching.length&&!parent(active))&&openPicker();
   if(action)return action;
   if(page.scroll?.filter==='category'){
    const direction=page.scroll.down?'down':page.scroll.up?'up':'';
    const key=JSON.stringify([direction,page.scroll.position,labels]);
    if(direction&&!attempted.has(key)){
     attempted.add(key);
     suppressed(page);
     return {action:'scroll',value:direction,label:direction==='down'?'向下滚动':'向上滚动'};
    }
   }
   if(!parent(active)){
    const cause=page.scroll?.filter==='category'||labels.length?'类目菜单未找到可核实的目标入口。':
     options.has('分析类目')?'类目入口未展开或切换未生效。':'当前画面没有可操作的类目入口。';
    reject('尚未切换到目标类目「'+category+'」，未采用'+(active?'「'+active+'」':'当前类目')+'的市场排行。'+cause);
    return;
   }
   // Do not quote the old grid behind a category picker. Once the
   // closest parent is exhausted, close it once before inspecting rows.
   if(labels.length||page.scroll?.filter==='category'){
    const close=choose(s=>s==='分析类目',{phase:'close:'});
    if(close)return close;
    return reject('类目菜单仍在展开，未引用遮挡的商品数据。');
   }
   pendingCategory=false;
   if(page.tables.length)projectMarketRows(page,productSample(page,category,active,process?.qualitative===true&&process.research?.qualitative===true));
   note='仅核实了上级类目，按商品名判断关联性，不代表目标细分类目整体。';
  }
  // A correct category heading alone does not make each product relevant.
  // Keep the original grid for pagination and only expose matching products.
  if(sink&&matches&&page.tables.length)projectSinkRows(page,path,sink);
  if(department&&(matches||!path)&&page.tables.length){
   const relevant=productSample(page,category,active||'未知',process.qualitative);
   if(relevant.length!==page.tables.length||relevant.some((table,i)=>table.length!==page.tables[i].length)){
    projectMarketRows(page,relevant);
    note='按同一行商品名与类目核对卫浴五金，未用店名或相邻行判定产品。';
   }else delete page.marketSample;
  }
  if(!current.has('商品')&&options.has('商品')&&ranked){
   const action=pick('商品');
   if(action)return action;
   if(!hasProduct(page))return reject('未确认市场排行已切换到商品。');
  }
  if(ranked&&current.has('店铺')&&!current.has('商品'))return reject('未确认切到商品，店铺排名不作为同款的交易依据。');
  const metrics=[...current].filter(s=>/^交易(?:总量|增速)$/.test(s));
  if(metrics.length>1)return reject('交易榜单同时显示了多个选中项，未合并不同口径的排行。');
  const [metric]=metrics;
  // Keep one metric throughout pagination when the plan allows either.
  if(!order&&ranked)order=metric||(!options.has('交易总量')&&options.has('交易增速')?'交易增速':'交易总量');
  if(metric!==order&&options.has(order)){
   const action=pick(order);
   if(action)return action;
   return reject('未确认市场排行已按'+order+'筛选。');
  }
  if(ranked&&metric!==order&&(/交易总量|交易增速/.test(goal)||eitherMetric||sink&&order==='交易增速'))
   return reject('未确认市场排行已按'+order+'筛选，未用其他榜单代替。');
  if(!metric&&[...available].some(s=>/^交易(?:总量|增速)$/.test(s))){
   const action=pick('交易总量')||pick('交易增速');
   if(action)return action;
   return reject('未确认商品交易榜单，未将流量等其他榜单作为交易依据。');
  }
  function pageTurn(){
   if(!ranked||current.has('店铺')&&!current.has('商品'))return;
   const band=[...current].find(s=>s.startsWith(priceLabel));
   const step=scan(page,raw,[path,metric,band]);
   if(step?.rewind||step?.discard)suppressed(page);
   else if(raw.repeated&&page.tables.length===1){
    // Apply the overlap check to the original coordinates, after any
    // category filter. The first observation retains its page and rank.
    const [header,...rows]=page.tables[0],source=page.marketSample?.source[0];
    const positions=[],keep=rows.filter((_,i)=>{
     const index=source?.rows[i]??i+1;
     if(raw.repeated.has(index))return false;
     positions.push(index);
     return true;
    });
    if(keep.length!==rows.length){
     if(source)source.rows=positions;
     else page.rankingRows=positions;
     projectMarketRows(page,keep.length?[[header,...keep]]:[]);
     note+='跨页重复行仅保留首次观察，未重复计入商品。';
    }
   }
   finish=step?.reason||'';
   return step?.move;
  }
  // A broad supervised assignment covers the visible native buckets. Only
  // a user-supplied numeric range can authorize filling a custom filter.
  const allBands=!target&&mission?.sweep&&ranked&&!/当前价(?:格)?带|原价(?:格)?带|价格?带不限|不限价(?:格)?带|不(?:用|要)?筛(?:选)?价/.test(goal)&&
   [...available].some(s=>s.startsWith(priceLabel)&&interval(s));
  if(!target&&!allBands){
   // Do not inherit a narrow bucket left by the prior operator.
   if(ranked&&options.has(priceLabel+'不限')&&!current.has(priceLabel+'不限')&&
      [...current].some(s=>s.startsWith(priceLabel))&&!/当前价(?:格)?带|原价(?:格)?带/.test(goal)){
    const clear=pick(priceLabel+'不限');
    if(clear)return clear;
    note+='未能恢复不限价带，结果只覆盖实际选中档。';
   }
   return pageTurn();
  }
  if(![...available].some(s=>s.startsWith(priceLabel))){
   if(hasProduct(page)&&!page.tables.some(([header])=>header.some(h=>/^(?:商品)?(?:价格|售价|单价|价格带|价格区间)$/.test(h))))
    note+='未见价格带筛选或单品售价，无法确认目标价位。';
   return pageTurn();
  }
  if(target&&!available.has(priceLabel+target.join('-'))){
   const custom=pick('价格带·自定义')||pick('价格带·应用指定范围');
   if(custom)return custom;
  }
  const choices=bands(available,target||[0,Infinity]);
  const selectedBand=choices.find(({label})=>current.has(label));
  const incomplete=[...seenBands].filter(name=>!finishedBands.has(name)&&name!==selectedBand?.label);
  if(incomplete.length)note+=incomplete.join('、')+' 未核实到末页，仅保留已读范围。';
  if(selectedBand){
   // Even an empty bucket is a completed observation. Move on to the
   // next overlapping bucket and preserve the empty one as a limitation.
   seenBands.add(selectedBand.label);
   if(target&&selectedBand.range.some((value,i)=>value!==target[i]))
    note+='所选平台价带与目标价带仅部分匹配，按行核对售价，未核实目标价带整体成交。';
   if(restoredBands.has(selectedBand.label)){
    suppressed(page);
    finish='已沿用该价带的原始记录。';
   }else{
    const turn=pageTurn();
    if(turn)return turn;
    if(!page.scanInterrupted)finishedBands.add(selectedBand.label);
   }
  }
  if(!selectedBand||seenBands.has(selectedBand.label)){
   const next=choices.find(({label})=>!current.has(label)&&!seenBands.has(label)&&!attempted.has(label));
   if(next){
    const action=choose(s=>s===next.label,{retain:!!selectedBand});
    if(action){pendingBand=next.label;return action;}
   }
  }
  if(choices.some(({label})=>!seenBands.has(label))&&selectedBand)
   note+='有价格档未能选中，仅使用已核实的价格档。';
  if(!selectedBand){
   if(!choices.length&&current.has('价格带·不限')){
    note+='平台未提供相交预设，按行核对可见商品售价，缺价仅作线索。';
    return pageTurn();
   }
   return reject('未确认目标价格带或重叠区间，未引用当前价格榜。');
  }
 }
 function restore(p){
  if(!scan||p?.site!=='sycm'||!Array.isArray(p.finished))return;
  for(const name of p.finished.slice(0,100))if(typeof name==='string'&&name.startsWith(priceLabel)&&interval(name)){
   seenBands.add(name);restoredBands.add(name);finishedBands.add(name);
  }
  scan.restore(p.page);
 }
 const position=()=>scan&&(finishedBands.size||scan.position())?
  {site:'sycm',finished:[...finishedBands],page:scan.position()}:undefined;
 return {inspect,gap:()=>gap,note:()=>note,finish:()=>finish,progress:()=>scan?scan.progress():'',position,restore};
}


// Check cited rows only. A title, the planner's question or numbers on
// adjacent cards cannot supply a missing measurement.
export function selectionScopeNote(site,used,mission){
 const notes=new Set();
 for(const [page,refs] of used){
  if(page.selectionNote)notes.add(page.selectionNote);
  if(['keyword','shop'].includes(mission?.subject))continue;
  for(const {table,row} of refs){
   const rows=page.tables[table-1];
   const get=re=>rows[row][rows[0].findIndex(h=>re.test(normalize(h)))]||'';
   const numeric=re=>/\d/.test(get(re));
   if(site==='bi'&&!numeric(/^(?:已售|已售件数|销量|销售件数)$/)&&!page.selectionNote)
    notes.add('未核实该商品的已售数，上新数量不能当作销量。');
   if(site==='dmp'&&/热销新品/.test(get(/^(?:来源)?榜单(?:类型|名称)?$/)||page.title)){
    const age=numeric(/^(?:已)?上(?:架|新)(?:天数|时长|日期|时间)(?:\(天\))?$/);
    const sold=numeric(/^(?:近\d+[日天])?(?:成交件数|成交量|支付件数|销量|销售件数|成交人数|支付买家数|交易金额|成交金额)(?:\([件人元]\))?$/);
    if(!age||!sold)notes.add('热销新品缺少同一商品的上架时间或成交依据，仅作候选。');
    else if(!numeric(/^(?:统计窗口|统计周期|日期|统计日期|时间窗口|近\d+[日天].+)$/)&&!page.market?.period)
     notes.add('未确认成交统计周期，上架天数不能用作成交天数推算日销。');
   }
   if(site==='chanmama')notes.add('蝉妈妈销量为站外预估，仅作方向线索，不能认定为站内成交。');
  }
 }
 return [...notes].join('');
}
