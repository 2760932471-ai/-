import {lstatSync,existsSync,readFileSync,writeFileSync,renameSync} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';

const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status});};
function field(v,label,max=160){
 if(typeof v!=='string'||!v.trim()||v.trim().length>max)fail('请检查'+label);
 return v.trim();
}
// Only the manual voucher ledger is enabled on Sites. The Worker serializes
// changes and commits the virtual filesystem at the end of the request.
export function openVouchers(path){
 const memory=path===':memory:',file=path+'.json';
 const blank=()=>({format:1,vouchers:[],orders:[],assignments:[],retired:[]});
 let closed=false,local=blank();
 const now=()=>new Date().toISOString();
 function load(){
  if(closed)fail('券库已关闭',409);
  if(memory)return structuredClone(local);
  if(existsSync(path))fail('旧版券库需单独迁移，未覆盖原文件',409);
  if(!existsSync(file))return blank();
  if(!lstatSync(file).isFile())fail('券库路径无效',409);
  const db=JSON.parse(readFileSync(file,'utf8'));
  if(db?.format!==1||!['vouchers','orders','assignments','retired'].every(k=>Array.isArray(db[k])))fail('券库格式无效',409);
  return db;
 }
 function atomic(fn){
  const db=load(),result=fn(db);
  if(memory)local=db;
  else{
   const temp=file+'.'+randomUUID()+'.tmp';
   writeFileSync(temp,JSON.stringify(db),{mode:0o600,flag:'wx'});
   renameSync(temp,file);
  }
  return result;
 }
 const summary=({workspace,...order})=>order;
 const publicAssignment=({delivery,...assignment})=>assignment;
 function view(ws){
  const db=load(),inventory=[],at=now();
  for(const {workspace,shop,listing,delivery,expiry} of db.vouchers){
   if(workspace!==ws)continue;
   let bucket=inventory.find(row=>row.shop===shop&&row.listing===listing);
   if(!bucket)inventory.push(bucket={shop,listing,total:0,available:0});
   bucket.total++;
   if(!delivery&&expiry>at)bucket.available++;
  }
  const deliveries=db.orders.filter(o=>o.workspace===ws).sort((a,b)=>b.updated.localeCompare(a.updated)).slice(0,100).map(order=>{
   const rows=db.assignments.filter(a=>a.delivery===order.id&&a.returnState!=='active');
   return {...summary(order),returned:rows.length,reviewing:rows.filter(a=>a.returnState==='review').length,
    restocked:rows.filter(a=>['replace','release'].includes(a.returnState)).length};
  });
  return {inventory,deliveries};
 }
 function credential(input){
  const serial=field(input.serial,'供应方唯一券号',300);
  const expiry=field(input.expiry,'有效期',10);
  const end=Date.parse(expiry+'T15:59:59.999Z');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(expiry)||!Number.isFinite(end)||new Date(end).toISOString().slice(0,10)!==expiry||end<=Date.now())fail('有效期必须是尚未过期的日期（北京时间）');
  if(typeof input.png!=='string'||input.png.length>2800000||!/^iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/.test(input.png))fail('请上传不超过 2 MB 的静态二维码 PNG');
  const bytes=Buffer.from(input.png,'base64');
  if(bytes.length>2097152||bytes.length<40||bytes.toString('ascii',12,16)!=='IHDR'||bytes.toString('ascii',bytes.length-8,bytes.length-4)!=='IEND')fail('无效的二维码 PNG');
  const hash=createHash('sha256').update(bytes).digest('hex');
  return {serial,hash,expires:new Date(end).toISOString()};
 }
 function unique(db,serial,hash,except=''){
  if(db.vouchers.some(r=>(r.serial===serial&&r.id!==except)||r.imageHash===hash)||
     db.retired.some(r=>r.imageHash===hash||r.serial===serial))fail('该券号或二维码已入库或已退役',409);
 }
 function add(ws,input){
  const shop=field(input.shop,'闲鱼店铺 ID'),listing=field(input.listing,'闲鱼商品 ID');
  const {serial,hash,expires}=credential(input);
  return atomic(db=>{
   unique(db,serial,hash);
   db.vouchers.push({id:randomUUID(),workspace:ws,shop,listing,serial,imageHash:hash,png:input.png,expiry:expires,delivery:null});
   return {added:true};
  });
 }
 function free(db,ws,shop,listing){
  const at=now();
  return db.vouchers.filter(v=>v.workspace===ws&&v.shop===shop&&v.listing===listing&&!v.delivery&&v.expiry>at);
 }
 const available=(ws,shop,listing)=>free(load(),ws,shop,listing).length;
 function manual(ws,i){
  if(i.verified!==true)fail('请核实订单已付款');
  const shop=field(i.shop,'店铺 ID'),orderNo=field(i.orderNo,'订单号'),buyer=field(i.buyer,'买家 ID'),listing=field(i.listing,'商品 ID'),qty=i.qty;
  if(!Number.isSafeInteger(qty)||qty<1||qty>20)fail('数量需为 1–20 张');
  return atomic(db=>{
   const existing=db.orders.find(o=>o.shop===shop&&o.orderNo===orderNo);
   if(existing){
    if(existing.workspace!==ws||existing.listing!==listing||existing.buyer!==buyer||existing.qty!==qty)fail('订单已绑定，买家、商品及数量不可变更',409);
    return summary(existing);
   }
   const rows=free(db,ws,shop,listing).sort((a,b)=>a.expiry.localeCompare(b.expiry)).slice(0,qty);
   if(rows.length!==qty)fail('可用券库存不足，本单未分配',409);
   const id=randomUUID(),order={id,workspace:ws,shop,listing,orderNo,buyer,qty,state:'pending',receipt:null,updated:now(),method:'manual'};
   db.orders.push(order);
   for(const row of rows){
    row.delivery=id;
    db.assignments.push({delivery:id,voucher:row.id,serial:row.serial,exposed:0,returnState:'active',refundRef:null,verification:null,processed:null});
   }
   return summary(order);
  });
 }
 function manualRow(db,ws,id){
  const key=field(id,'交付记录');
  const order=db.orders.find(o=>o.id===key&&o.workspace===ws&&o.method==='manual');
  if(!order)fail('手工订单记录不存在',404);
  return order;
 }
 function active(db,id){return db.assignments.filter(a=>a.delivery===id&&a.returnState==='active');}
 function original(ws,i){
  return atomic(db=>{
   const row=manualRow(db,ws,i.id),assigned=active(db,row.id);
   const images=db.vouchers.filter(v=>v.workspace===ws&&v.delivery===row.id&&assigned.some(a=>a.voucher===v.id)).map(({id,png})=>({id,png}));
   if(!images.length||images.length!==assigned.length)fail('本单没有可以交付的原券',409);
   for(const a of assigned)a.exposed=1;
   return {order:summary(row),images};
  });
 }
 function assignments(db,ws,i){
  const id=field(i.id,'订单记录');
  if(!db.orders.some(o=>o.id===id&&o.workspace===ws))fail('订单不存在',404);
  return db.assignments.filter(a=>a.delivery===id);
 }
 const returns=(ws,i)=>assignments(load(),ws,i).map(publicAssignment);
 function refund(ws,i){
  return atomic(db=>{
   const a=assignments(db,ws,i).find(row=>row.voucher===i.voucher);
   if(!a)fail('该券不属于本单',404);
   // A retry for an old order must never release the next buyer’s assignment.
   if(!['active','review'].includes(a.returnState))return publicAssignment(a);
   const v=db.vouchers.find(r=>r.id===a.voucher&&r.workspace===ws&&r.delivery===i.id);
   if(!v)fail('券的当前归属已变化',409);
   if(i.action==='review'){
    if(i.refunded!==true)fail('请先核对实际退款成功记录');
    const ref=field(i.refundRef,'退款凭证');
    if(a.returnState==='review'&&a.refundRef!==ref)fail('该券已登记其他退款凭证',409);
    Object.assign(a,{returnState:'review',refundRef:ref,processed:now()});
   }else{
    if(a.returnState!=='review')fail('请先登记退款成功记录',409);
    const proof=field(i.verification,'供应方核验凭证',400);
    if(!['release','replace','used','expired'].includes(i.action))fail('处理方式无效');
    if(i.action==='release'||i.action==='replace'){
     if(i.unused!==true)fail('请核实该券未核销');
     if(i.action==='release'){
      if(v.expiry<=now())fail('原券已过期，不能复售');
      if(a.exposed&&i.oldBuyerBlocked!==true)fail('请先确认供应方已阻止原买家使用截图核销，或换发新码');
      v.delivery=null;
     }else{
      if(i.oldInvalidated!==true)fail('请核实旧码已作废并已取得替换码');
      const {serial,hash,expires}=credential(i);
      unique(db,serial,hash,v.id);
      db.retired.push({imageHash:v.imageHash,serial:serial===v.serial?'':v.serial});
      Object.assign(v,{delivery:null,serial,imageHash:hash,png:i.png,expiry:expires});
     }
    }
    Object.assign(a,{returnState:i.action,verification:proof,processed:now()});
   }
   return publicAssignment(a);
  });
 }
 function confirm(ws,i){
  return atomic(db=>{
   const row=manualRow(db,ws,i.id);
   if(i.buyer!==row.buyer||i.confirmed!==true)fail('请核对原订单买家及发送记录');
   const assigned=active(db,row.id);
   if(!assigned.length)fail('本单无可确认的券',409);
   for(const a of assigned)a.exposed=1;
   if(row.state!=='sent')Object.assign(row,{state:'sent',receipt:'人工核实消息记录',updated:now()});
   return summary(row);
  });
 }
 async function disabled(){fail('站点版未启用真实订单网关，请在原工作台核对与发券',503);}
 return {available,add,view,manual,original,returns,refund,confirm,deliver:disabled,reconcile:disabled,close:()=>{closed=true;}};
}
