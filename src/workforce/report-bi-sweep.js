import {createHash} from 'node:crypto';
import {bathroomScope,departmentRow,titleLead,listingWindowDays} from './selection-subject.js';
import {projectMarketRows} from './report-market.js';

const norm=value=>String(value||'').normalize('NFKC').replace(/\s/g,'');
const shopId=value=>/^(?:同类|相关)?监控店铺\(([1-9]\d{0,3})\)$/.exec(value)?.[1];
const rank=value=>value.startsWith('同类')?2:value.startsWith('相关')?1:0;
const millis=86400000;
function listingDay(value){
 const m=/^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?(?:[ T]\d\d?:\d\d(?::\d\d)?)?$/.exec(value?.trim());
 if(!m)return;
 const time=Date.UTC(+m[1],+m[2]-1,+m[3]),d=new Date(time);
 if(d.getUTCFullYear()===+m[1]&&d.getUTCMonth()===+m[2]-1&&d.getUTCDate()===+m[3])return time/millis;
}

// Anonymous monitor IDs are stable within the reader's current document.
// Each transition consumes only a unique ref from the newest snapshot.
export function createBiSweep(process,mission,goal=''){
 const target=norm(process.category).split('/').at(-1);
 const band=norm(process.priceBand).replace(/[¥￥元块]/g,'').match(/(\d+(?:\.\d+)?)[-至到~–—](\d+(?:\.\d+)?)/);
 const request=goal+' '+(mission?.question||'');
 const priceOnly=/标价|售价|价格/.test(request)&&!/上新|上架|新品|已售|销量|竞店/.test(request);
 // A joint assignment can separately ask BI only for the visible list
 // price. A flat price table gives no evidence of launch time or sales.
 const priceQuestion=(!mission&&/交叉分析|多源对照/.test(goal)||
  !mission?.sweep&&mission?.subject==='product'&&mission.signals?.length&&
  mission.signals.every(s=>s.split('|').every(h=>/^(?:商品)?(?:标价|价格|售价|展示价|零售价)$/.test(norm(h))))&&
  /标价|价格|售价|展示价/.test(mission.question)&&!/上新|上架|新品|已售|销量|成交/.test(mission.question))&&
  !/(?:近|过去)[一二三四五六七八九十两\d]+[天日].{0,10}上[新架]|上[新架]日期/.test(norm(goal));
 let priceLookup=false;
 const days=listingWindowDays(goal);
 const opened=new Set(),visited=new Set(),shops=new Set(),details=new Set(),received=new Map();
 const moves=new Set(),seenStores=new Set(),panePositions=new Set();
 const confirmed=new Set(),completed=new Set();
 let returning=false,remembered='';
 const fingerprint=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0,24);
 function restore(p){
  if(p?.site!=='bi'||p.days!==days||!Array.isArray(p.shops)||!Array.isArray(p.checked)||!Array.isArray(p.rows))return;
  // A handoff across midnight must not silently move the study window.
  if(Number.isSafeInteger(p.day)&&p.day>0)day=p.day;
  for(const key of p.shops)if(/^[a-p]{24}$/.test(key)){
   completed.add(key);opened.add(key);visited.add(key);shops.add(key);
  }
  for(const key of p.checked)if(/^[0-9a-f]{24}$/.test(key)){confirmed.add(key);details.add(key);}
  for(const row of p.rows)if(Array.isArray(row)&&/^[0-9a-f]{24}$/.test(row[0])&&/^(?:\d[\d,.]{0,12}[万千]?\+?)?$/.test(row[1]))
   received.set(row[0],row[1]);
  if(/^[a-p]{24}$/.test(p.current))remembered=p.current;
  returning=!!remembered;
  if(p.partial)unverified=true;
 }
 const position=()=>completed.size||confirmed.size||remembered?{site:'bi',days,day,shops:[...completed],
  checked:[...confirmed],current:remembered,rows:[...received],partial:unverified||unknown||unlinked||missingDate||missingShop}:undefined;
 let day,expected=0,gap='',note='',finish='',pending,expectedShop='',detailPaused=false,missingDate=false,entry=false;
 let titleAttempted=false;
 let unverified=false,restricted=false,unknown=false,missingShop=false,unlinked=false;
 function progress(){
  if(priceLookup)return '已找到商品标价表。';
  const values=[...received.values()],sold=values.filter(Boolean).length;
  const positive=values.filter(v=>Number.parseFloat(norm(v).replace(/^(?:已售|销量)[:：]?/,'').replace(/,/g,''))>0).length;
  const count=expected||shops.size;
  return '上新监控已核对 '+visited.size+(count?' / '+count:'')+' 家店，近 '+days+' 个北京时间自然日内有 '+values.length+
   ' 款同类上新，已读到 '+sold+' 款已售。'+(sold?'其中 '+positive+' 款已售非零，可作为市场反应线索，不能作为近 '+days+' 天销量或增长证据。':'');
 }
 function inspect(page){
  note=finish=gap='';
  priceLookup=false;
  if(page.blocked)return;
  if(day===undefined){
   const at=Date.parse(page.observedAt);
   day=Math.floor(((Number.isFinite(at)?at:Date.now())+8*3600000)/millis);
  }
  const section=(page.section||[]).map(norm);
  const controls=page.controls.filter(c=>c.actions.includes('click'));
  // Anonymous display numbers are assigned on each new document. Resume by
  // the opaque shop identity, never by ordinal or an old click handle.
  const keys=new Map((page.biShops||[]).map(s=>[String(s.index),s.key]));
  const identity=label=>keys.get(shopId(label))||shopId(label);
  const current=section.filter(shopId),store=current.length===1?identity(current[0]):'';
  const buttons=controls.map(c=>norm(c.label));
  const pane=section.filter(s=>/^上新商品第\d{1,4}[屏批]$/.test(s));
  if(store&&pane.length){
   const key=[store,...pane].join('|');
   if(!panePositions.has(key))page.rankingAdvanced=true;
   panePositions.add(key);
  }
  const pick=label=>{
   const choices=controls.filter(c=>norm(c.label)===label);
   if(choices.length!==1)return;
   const {ref,label:raw}=choices[0];
   return {action:'click',ref,label:raw};
  };
  const total=section.find(s=>/^监控店铺共\d{1,4}家$/.test(s));
  if(total)expected=Number(total.match(/\d+/)[0]);
  const names=buttons.filter(shopId);
  for(const label of names)shops.add(identity(label));
  const selecting=names.length||current.length||total;
  const detail=pending;
  pending=undefined;
  if(!selecting&&!detail&&entry&&!titleAttempted&&mission?.sweep&&!page.tables.length){
   // Only the reader can issue this alternate ref for the same tile after
   // its first, ineffective card click. Never replay the previous handle.
   const entries=buttons.filter(s=>/^(?:竞店|店铺|近期)?上新/.test(s));
   const action=entries.length===1&&entries[0]==='上新监控·标题'&&pick(entries[0]);
   if(action){titleAttempted=true;return action;}
  }
  if(!selecting&&!detail&&!entry&&(!page.tables.length||mission?.sweep||section.includes('竞争分析'))){
   const menus=buttons.filter(s=>/^(?:竞店上新监控|上新监控|竞店上新|店铺上新)(?:·[\u4e00-\u9fff]+)?(?:\(\d+\))?$/.test(s));
   const action=menus.length===1&&!/[·(]/.test(menus[0])&&pick(menus[0]);
   if(action){entry=true;projectMarketRows(page,[]);return action;}
   if(menus.length&&mission?.sweep){
    projectMarketRows(page,[]);
    gap='边界 BI 有多个上新入口，未自动选择。请在「竞争分析」进入「上新监控」，确认左侧店铺后重试本站。';
    return;
   }
  }
  if(!selecting&&!detail&&(priceOnly||priceQuestion)){
   const flat=page.tables.length&&page.tables.every(([header])=>{
    const fields=header.map(norm);
    return fields.some(h=>/^(?:商品|宝贝|产品)(?:名称|标题|名|信息)?$/.test(h))&&
     fields.some(h=>/^(?:商品)?(?:标价|价格|售价|展示价|零售价)$/.test(h))&&
     !fields.some(h=>/上[新架]|已售|销量|成交|天猫商品ID/.test(h));
   });
   if(flat){
    priceLookup=true;
    note='本站仅核对可见商品标价，未核实该商品的已售数，也未核实上新日期或实际成交价。';
    return;
   }
   if(priceOnly)return;
  }
  if(expectedShop&&expectedShop!==store)missingShop=true;
  expectedShop='';
  if(returning&&selecting){
   returning=false;
   if(store===remembered){
    seenStores.add('shops');seenStores.add(store);
   }else{
    const prior=names.find(s=>identity(s)===remembered&&!completed.has(remembered));
    const action=prior&&pick(prior);
    if(action){expectedShop=remembered;projectMarketRows(page,[]);return action;}
   }
  }
  if(store&&keys.size&&!completed.has(store))remembered=store;
  if(store){
   if(!visited.has(store))page.rankingAdvanced=true;
   visited.add(store);shops.add(store);opened.add(store);
  }
  if(section.includes('上新商品详情未核实'))unverified=true;
  if(section.includes('商品详情受限')){
   detailPaused=restricted=true;
   note='天猫商品页需要登录或验证。保留边界 BI 上新记录，后续只读站内可见信息。';
  }else if(section.includes('上新商品已售未核实')){
   unverified=true;
   note='未能核对同一商品的已售，保留可核实的上新记录。';
  }else if(section.includes('上新商品已核对已售')){
   note='同一商品的已售来自天猫商品详情，保留原值，不代表上新周期内销量。';
  }
  if(section.includes('上新商品需跨站')||section.includes('商品详情链接未明')){
   unlinked=true;
   note+=section.includes('上新商品需跨站')?'核对天猫已售需在同一工作空间连接天猫并保持本任务打开。':'未核实的详情链接不打开。';
   note+='店铺上新数不能当作销量。';
  }
  const skip=()=>projectMarketRows(page,[]);
  const move=(name,phase)=>{
   if(!buttons.includes(name))return;
   const key=JSON.stringify([store,phase,name,section,buttons.filter(shopId),page.scroll?.position,
    page.tables.map(t=>t.slice(1).map(r=>r.slice(0,6)))]);
   const choice=pick(name);
   if(!choice)return;
   if(moves.has(key)){unverified=true;return;}
   moves.add(key);
   return choice;
  };
  // A workbench can reopen with either independent scrollbar in the middle.
  if(!seenStores.has('shops')){
   seenStores.add('shops');
   const action=move('监控店铺列表顶部','shops');
   if(action){skip();return action;}
  }
  if(store&&!completed.has(store)&&!seenStores.has(store)){
   seenStores.add(store);
   const action=move('上新商品列表顶部','products');
   if(action){skip();return action;}
  }
  const valid=[],leads=[];
  const localButtons=buttons.filter(s=>/^近期上新商品\(\d+\)$/.test(s)).sort((a,b)=>parseInt(a.match(/\d+/)[0])-parseInt(b.match(/\d+/)[0]));
  const localDetail=detail?.local&&!selecting&&section.includes('商品详情');
  const inScope=title=>!target||title.includes(target)||titleLead(title,target);
  let inRange=false,old=false;
  for(const [header,...rows] of completed.has(store)?[]:page.tables){
   const table=[header],fields=header.map(norm);
   for(const cells of rows){
    const value=re=>cells[fields.findIndex(h=>re.test(h))]||'';
    const get=re=>norm(value(re));
    const title=get(/^(?:商品|宝贝|产品)(?:名称|标题|名|信息)?$/);
    const shop=get(/^(?:所属)?店铺(?:名称|名)?$/);
    const sold=get(/^(?:已售|已售件数|销量|销售件数)$/);
    const count=/\d/.test(sold)?sold:'';
    if(localDetail){
     // Older same-site readers navigate in the task tab. Only keep the
     // exact previously selected product. Do not invent a date on this row.
     if(title&&title===detail.title&&(!shop||shop===detail.shop)&&count){
      table.push(cells);received.set(detail.key,count);
     }else unverified=true;
     continue;
    }
    const date=listingDay(value(/^上(?:新|架)(?:日期|时间)$/));
    if(date===undefined){missingDate=true;continue;}
    if(date>day||date<day-days+1){if(date<day-days+1)old=true;continue;}
    inRange=true;
    if(!shop||current.length>1||selecting&&!store){missingShop=true;continue;}
    const id=get(/^天猫商品ID$/),n=Number(get(/^上新序号$/));
    const picture=get(/^上新图标识$/);
    const local=!id&&!picture;
    const label=n?(local?'近期上新商品':'上新商品已售')+'('+n+')':
     rows.length===1&&!fields.includes('上新序号')?localButtons[0]:'';
    const key=fingerprint([shop,date,picture||id||title]);
    if(detail&&detail.key===key){
     page.rankingAdvanced=true;
     if(count||get(/^数据口径$/)==='天猫商品详情')confirmed.add(key);
    }
    const relevant=title&&(bathroomScope(target)?departmentRow(get(/^(?:类目|品类)$/),title):inScope(title));
    if(title&&!relevant)continue;
    if(!title&&!id&&!picture)continue;
    const action=label&&pick(label);
    if(!count&&action&&!details.has(key)&&!(!local&&detailPaused)){
     const price=Number(value(/^(?:价格|售价|零售价|标价)$/).replace(/[¥￥元]/g,''));
     const fit=band&&price>0&&price>=Number(band[1])&&price<=Number(band[2]);
     leads.push({action,key,title,local,shop,date,n,score:(title?2:0)+(fit?1:0)});
     continue;
    }
    if(!title||picture&&!id){if(!confirmed.has(key))unknown=true;continue;}
    if(received.has(key)&&(!count||received.get(key)))continue;
    table.push(cells);
    received.set(key,count);
   }
   if(table.length>1)valid.push(table);
  }
  if(JSON.stringify(page.tables)!==JSON.stringify(valid))projectMarketRows(page,valid);
  if(leads.length){
   pending=leads.sort((a,b)=>b.date-a.date||b.score-a.score||a.n-b.n)[0];
   details.add(pending.key);
   return pending.action;
  }
  if(store&&!completed.has(store)){
   // Consume all cards of the current viewport before scrolling.
   const batch=move('上新商品下一批','cards');
   if(batch)return batch;
   if(!old||inRange){
    const next=move('上新商品下一屏','products');
    if(next)return next;
   }
   if(/^[a-p]{24}$/.test(store)){completed.add(store);remembered='';}
  }
  // A missing count or a challenge in an optional detail cannot prevent
  // the remaining authorized BI shops being inspected.
  const unvisited=names.filter(s=>!opened.has(identity(s))).sort((a,b)=>rank(b)-rank(a)||Number(shopId(a))-Number(shopId(b)));
  for(const label of unvisited){
   const action=pick(label);
   if(!action){missingShop=true;continue;}
   expectedShop=identity(label);opened.add(expectedShop);
   return action;
  }
  const more=move('监控店铺下一屏','shops');
  if(more)return more;
  if(!total&&page.scroll?.down&&(!old||inRange)){
   const key=JSON.stringify([store,page.scroll.position,buttons,section]);
   if(!moves.has(key)){
    moves.add(key);return {action:'scroll',value:'down',label:'向下滚动'};
   }
  }
  if(!selecting&&!detail&&!entry&&mission?.sweep&&!page.tables.length&&buttons.length===1&&buttons[0]==='工作台'){
   gap='边界 BI 只识别到「工作台」，未找到可点击的「上新监控」。请核对工作台卡片已加载、当前账号有查看权限，再重试本站。';
   return;
  }
  if(!visited.size&&!received.size&&!detail&&(entry||mission?.sweep&&
     (section.includes('上新监控')||section.includes('竞争分析')))){
   // An unconfirmed transition is a recoverable navigation gap. Do not
   // report a completed sweep with zero new products or reuse its controls.
   gap=(entry?'已尝试进入「上新监控」，':'边界 BI ')+
    '尚未核实已选店铺和上新商品。请在「竞争分析 → 上新监控」选中左侧店铺，确认右侧上新日期和商品卡片后重试本站。';
   return;
  }
  if(selecting||detail||entry||missingDate||old||received.size){
   finish=progress()+
    (expected>visited.size||missingShop?'有店铺未能核实，不能视为全店覆盖。':'')+
    (!expected?'未核实监控店铺总数。':'')+
    (missingDate?'无明确上新日期的行未计入近期新品。':'')+
    (restricted?'商品详情需要登录或验证，已停止跨站核查。':'')+
    (unknown||unlinked||unverified?'部分商品详情或已售未核实。':'')+
    (unlinked?'请核对本空间边界 BI 和天猫授权，以及商品卡片的详情入口。':'');
   if(!received.size)gap=finish;
  }
 }
 return {inspect,progress,restore,position,gap:()=>gap,note:()=>note,finish:()=>finish};
}
