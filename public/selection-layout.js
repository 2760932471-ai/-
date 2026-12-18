// A4 coordinates, using the same layout for the workbench preview and PDF.
// All labels are drawn as text. There is no HTML or script interpolation.
const navy='#113241',ink='#183340',body='#42606c',teal='#007f7a',mint='#e7f3ef',line='#d5e2df',white='#ffffff';
const pageWidth=498,pageHeight=704.5;
const font='"PingFang SC","Microsoft YaHei","Noto Sans CJK SC","Source Han Sans SC",sans-serif';
const pad=n=>String(n).padStart(2,'0');

function wrap(value,width,size,bold,measure){
 const out=[];
 for(const para of String(value||'').split('\n')){
  let text='';
  for(const part of para.match(/\[E[0-9E、]+\]|[a-zA-Z0-9.¥%~-]+|./gu)||[]){
   if(text&&measure(text+part,size,bold)>width){
    if(/^[，。！？、）】》；：]/.test(part)&&text.length>1){
     out.push(text.slice(0,-1));text=text.slice(-1);
    }else{out.push(text.trimEnd());text='';}
   }
   if(!text&&!part.trim())continue;
   for(const c of part){
    if(text&&measure(text+c,size,bold)>width){out.push(text);text='';}
    text+=c;
   }
  }
  if(text)out.push(text);
 }
 return out;
}

export function selectionLayout(b,measure,art={}){
 const pages=[[],[],[]];
 let page;
 const put=(type,...args)=>page.push([type,...args]);
 const box=(x,y,w,h,bg,r=0,edge='')=>put('box',x,y,w,h,bg,r,edge);
 const rule=(x,y,x2,y2,color=line,width=.65)=>put('line',x,y,x2,y2,color,width);
 const type=(s,x,y,w,h,size=9,bold=false,color=body,align='left',spacing=1.44)=>{
  if(!s)return;
  let rows;
  const min=size>=20?15:Math.min(size,7.6);
  for(;;){
   rows=wrap(s,w-.5,size,bold,measure);
   if((rows.length-1)*spacing*size+size<=h||size<=min)break;
   size=Math.max(min,size-.3);
  }
  const max=Math.max(1,Math.floor((h-size)/(size*spacing))+1);
  if(rows.length>max){
   rows=rows.slice(0,max);
   let last=rows.at(-1);
   while(last&&measure(last+'…',size,bold)>w-.5)last=last.slice(0,-1);
   rows[max-1]=last.replace(/[，、。；： ]+$/,'')+'…';
  }
  for(const [i,text] of rows.entries()){
   const width=measure(text,size,bold);
   put('text',text,align==='right'?x+w-width:x,y+i*size*spacing,size,bold,color,width);
  }
 };
 const start=(p,right,foot)=>{
  page=pages[p-1];
  box(0,0,pageWidth,pageHeight,'#fcfcfa');
  type('慕雅居  /  商品研究'+(b.internal?'     '+b.internal:''),40,35,245,10,7.6,true,teal);
  type(right,207,35,251,10,7.6,false,body,'right');
  rule(40,54,458,54);
  rule(40,666,458,666);
  type(foot,40,676,374,12,7.4);
  type(pad(p)+' / 03',399,676,59,11,7.5,false,body,'right');
 };
 const table=(rows,y,widths,rowHeight)=>{
  for(const [i,cells] of rows.entries()){
   const top=i?y+22+(i-1)*rowHeight:y;
   box(40,top,418,i?rowHeight:22,i?(i%2?'#fafbf9':'#eef4f2'):navy);
   let x=40;
   for(const [j,w] of widths.entries()){
    type(cells[j],x+6,top+(i?4:6),w-12,i?rowHeight-6:10,i?8.3:8.1,!i||!j,i?ink:white,'left',1.24);
    x+=w;
   }
  }
 };
 const heading=(s,y)=>type(s,40,y,418,17,12.4,true,ink);
 const labeled=(title,content,y,h=25,left=89)=>{
  type(title,40,y,left-46,h,8.5,true,teal);
  type(content,left,y,458-left,h,8.95,false,ink,'left',1.38);
 };
 const note=(s,y)=>type(s,40,y,418,24,8.2);
 const photo=(kind,x,y,w,h)=>put('photo',kind,x,y,w,h);
 // A picture must be the current job's actual PNG. The text-only layout
 // describes the planned shot without drawing a stand-in product.
 start(1,'01 / 选品结论与依据',b.footer);
 const hero=art.main&&!b.held;
 const width=hero?335:418;
 type(b.category+'  /  '+b.route,40,74,width,14,8.9,true,teal);
 type(b.name,40,94,width,58,21,true,navy,'left',1.32);
 type(b.intro||b.scene,40,155,418,37,9.2,false,body,'left',1.36);
 if(hero){
  photo('main',390,75,68,68);
  type('AI 概念图',390,144,68,9,7.4,false,body,'right');
 }
 box(40,199,418,40,mint,4);
 type('本轮建议  /  '+b.status,50,212,116,14,9.3,true,teal);
 type(b.advice,167,206,280,28,8.7,true,ink);
 heading(b.held?'为什么先暂缓':'为什么值得继续看',257);
 rule(40,280,458,280);
 const evidence=b.cards.slice(0,3);
 for(const [i,[tag,title,text]] of evidence.entries()){
  const y=289+i*62;
  type(['需求','自有商品','竞品'][i],40,y,59,16,8.4,true,teal);
  type(title,106,y,350,15,10,true,ink);
  type(text,106,y+18,i?352:286,33,8.8,false,body,'left',1.29);
  if(!i)type(tag.slice(tag.indexOf('[')),396,y+18,62,29,7.9,true,teal,'right');
  rule(40,y+53,458,y+53);
 }
 heading('策划定位与核心卖点',488);
 labeled('定位',b.position,514,33);
 labeled('卖点',b.sellingPoint,551,33);
 labeled('边界',b.boundary,588,33);
 note('停止条件　'+b.stop,630);

 start(2,'02 / 验证、采购与证据','目标价带用于核对同款可做性。报价、成本与利润仍待核实。');
 type(b.held?'重新评估前的核实清单':'从选品建议到采购验证',40,76,418,31,19.6,true,ink);
 heading('对比自有款与参考竞品',118);
 table(b.compare,141,[75,91,100,152],31);
 heading('目标价带与可做性',273);
 type(b.price+'  |  '+b.priceNote,40,296,418,17,10.3,true,teal);
 type(b.priceBasis,40,315,418,28,8.9);
 heading(b.held?'复核前暂停采购与制作':'采购及转入正式制作的条件',353);
 for(const [i,[label,value]] of b.procurement.entries())labeled(label,value,379+i*30,27,135);
 heading('证据索引',479);
 table([['编号','来源','当前状态与边界'],...b.index],503,[45,107,266],27);
 note((b.sourceCount>4?'仅列首选方向的四条依据，其他记录详见内部评审版。':'仅列首选方向的关键依据。')+'“待核”项仍需核实。',640);

 const illustrated=!b.held&&!!(art.main||art.detail);
 start(3,illustrated?'03 / 主图与详情页图':'03 / 内容方案与核实清单',
  illustrated?'AI 生成的概念图，非商品实拍。画面与规格须以实物核验。':'未附商品图片。未下单，未发布。');
 type('内容方案',40,73,200,14,8.8,true,teal);
 type(b.held?'复核通过后再确定内容方向':b.position,40,91,418,50,19.3,true,navy,'left',1.22);
 type(b.artNotice|| (illustrated?(b.internal?'画面用于讨论构图与定位。仅供内部评审，请在发布前逐项核对商品主体、真实规格和测试结果。':
  '以下画面用于讨论定位和卖点。对外使用前请核对真实 SKU、素材授权和测试结果。'):
  b.held?b.advice:'本页保留文字方案。尚无可附的已核对图片，画面与文案需按实物复核。'),40,147,418,34,8.9);
 if(illustrated){
  type('主图  ·  1:1',40,188,195,15,10,true,ink);
  type('商品详情页  ·  三屏长图',263,188,195,15,10,true,ink);
  if(art.main)photo('main',40,210,195,195);
  if(art.detail)photo('detail',263,210,195,195*16/9);
  else {
   box(263,210,195,96,mint,3);
   type('详情页图暂未附入',274,222,173,16,9.6,true,teal);
   type('可先核对下方文字方案。图片生成并完成复核后，可重新查看带图版本。',274,245,173,56,8.7);
  }
  type('主图构思　'+b.mainCopy,40,art.main?415:210,195,56,8.4);
  type('详情页构思　'+b.detailCopy,263,art.detail?567:320,195,77,8.4);
  rule(40,484,235,484);
  type('发布前检查',40,496,195,17,10.3,true,ink);
  type(b.publishCheck,40,520,195,54,8.6);
  type(b.boundary,40,580,195,66,8.4);
 }else{
  const rows=b.held?[['复核原因',b.intro],['待补证据',b.cards[3][2]],['重新评估条件',b.pass],['停止条件',b.stop]]:
   [['主图 · 1:1',b.mainCopy],['商品详情页 · 三屏长图',b.detailCopy],['发布前检查',b.publishCheck],['适用边界',b.boundary]];
  for(const [i,[title,text]] of rows.entries()){
   const y=201+i*105;
   rule(40,y,458,y);
   type(title,40,y+13,418,16,10.9,true,teal);
   type(text,40,y+39,418,57,9.6,false,ink);
  }
 }
 return pages;
}

export function reportCanvases(brief,create=()=>document.createElement('canvas'),art={}){
 const scale=4;
 const pages=Array.from({length:3},create);
 for(const c of pages){c.width=pageWidth*scale;c.height=pageHeight*scale;}
 const contexts=pages.map(canvas=>canvas.getContext('2d'));
 if(contexts.some(c=>!c))throw Error('浏览器无法绘制报告，请换用 Chrome 重试。');
 const family=(size,bold)=>(bold?'700 ':'400 ')+size+'px '+font;
 const commands=selectionLayout(brief,(value,size,bold)=>{
  contexts[0].font=family(size,bold);
  return contexts[0].measureText(value).width;
 },art);
 const textPages=commands.map((sheet,i)=>{
  const ctx=contexts[i],text=[];
  ctx.scale(scale,scale);
  ctx.textBaseline='top';
  for(const [kind,...args] of sheet){
   ctx.beginPath();
   if(kind==='text'){
    const [value,x,y,size,bold,color,width]=args;
    ctx.fillStyle=color;ctx.font=family(size,bold);ctx.fillText(value,x,y);
    text.push({text:value,x:x*scale,y:y*scale,size:size*scale,width:width*scale});
   }else if(kind==='photo'){
    const [role,x,y,w,h]=args,img=art[role];
    const factor=Math.min(w/img.naturalWidth,h/img.naturalHeight);
    const dw=img.naturalWidth*factor,dh=img.naturalHeight*factor;
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(img,x+(w-dw)/2,y+(h-dh)/2,dw,dh);
   }else if(kind==='line'){
    const [x,y,x2,y2,color,width]=args;
    ctx.strokeStyle=color;ctx.lineWidth=width;
    ctx.moveTo(x,y);ctx.lineTo(x2,y2);ctx.stroke();
   }else{
    const [x,y]=args;
    const [, ,w,h,fill,r,edge]=args,width=.65;
    if(r&&ctx.roundRect)ctx.roundRect(x,y,w,h,r);else ctx.rect(x,y,w,h);
    if(fill){ctx.fillStyle=fill;ctx.fill();}
    if(edge){ctx.strokeStyle=edge;ctx.lineWidth=width;ctx.stroke();}
   }
  }
  return text;
 });
 return {pages,textPages};
}
