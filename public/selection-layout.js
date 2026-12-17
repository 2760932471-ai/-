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

export function selectionLayout(b,measure){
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
  type('慕雅居  /  商品研究',40,35,174,10,7.6,true,teal);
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
 const dark='#a3e5de';
 start(1,b.category+'  |  选品决策',b.footer);
 box(40,77,418,206,navy,8);
 type('选品决策报告  ·  会议摘要',59,97,270,13,8,true,dark);
 type(b.category+'选品\n'+b.name,59,124,250,88,25.5,true,white,'left',1.23);
 type(b.intro,59,216,246,51,9.5,false,'#def1f3','left',1.5);
 for(let i=0;i<15;i++)for(let j=0;j<16;j++)put('circle',294+i*10,94+j*10,.49,'#3e6470','',0);
 put('circle',369,163,47,'','#46717b',.6);
 if(/花洒|淋浴喷头/.test(b.subject)){
  rule(352,208,375,158,dark,17);rule(352,208,375,158,navy,14);
  rule(344,220,358,227,dark,12);rule(344,220,358,227,navy,9);rule(341,222,355,229,dark,1.5);
  put('circle',382,139,28,navy,dark,1.6);put('circle',382,139,22,navy,dark,1);
  for(const [x,y] of [[0,0],[-8,-3],[2,-9],[10,-2],[5,8],[-6,6]])put('circle',382+x,139+y,1.5,dark,'',0);
 }else{
  for(const [x,y,u,v] of [[332,153,369,133],[369,133,406,153],[332,153,369,173],[369,173,406,153],[332,153,332,194],[369,173,369,214],[406,153,406,194],[332,194,369,214],[369,214,406,194],[351,143,388,163],[388,163,388,181]])rule(x,y,u,v,dark,1.3);
 }
 rule(420,214,430,214,dark);rule(430,214,430,204,dark);
 box(40,301,418,59,mint);box(40,301,3.5,59,teal);
 type(b.decision,53,310,390,14,10,true,ink);
 type(b.advice,53,327,390,28,9);
 type('机会路径　'+b.route,40,388,334,19,13.5,true,ink);
 box(383,385,75,20,mint,4);type(b.status,393,390,54,11,8.3,true,teal,'right');
 rule(40,417,458,417,ink,1);
 for(const [i,[label,value]] of b.reasons.entries()){
  const y=429+i*63;
  type(pad(i+1),42,y,27,16,12,true,teal);
  type(label,75,y,380,13,10.4,true,ink);
  type(value,75,y+18,380,31,9.2);
  rule(40,y+51,458,y+51);
 }
 type(b.held?'本轮暂停，先解决分歧。':'后续条件　'+b.pass,40,619,416,30,8.3);
 start(2,(b.held?'暂缓推进':b.cautious?'待核机会':'优先机会')+'  |  '+b.route,'目标价带用于核对同款可做性。报价、成本与利润仍待核实。');
 type(b.route,40,76,415,12,8.2,true,teal);
 const splitFocus=b.focus.length>12?b.focus.replace(/^(.{5,15}?[，。；、])(?=.{4,})/u,'$1\n'):b.focus;
 type(splitFocus,40,96,415,57,23.5,true,ink,'left',1.26);
 type('目标人群与场景　'+b.scene,40,165,415,33,9.6);
 for(const [i,[tag,title,text]] of b.cards.entries()){
  const x=40+(i%2)*214,y=208+Math.floor(i/2)*101;
  box(x,y,204,92,white,8,line);
  type(pad(i+1)+' / '+tag,x+10,y+8,184,11,7.5,true,teal);
  type(title,x+10,y+20,184,15,9.9,true,ink);
  type(text,x+10,y+37,184,49,8.6,false,body,'left',1.36);
 }
 type('价格怎么判断',40,419,410,19,13.5,true,ink);
 box(40,442,418,52,'#f1f7f5',4,line);
 type(b.price,50,455,85,33,17,true,teal,'left',1.12);
 type(b.priceNote,140,450,305,11,8.4,true,ink);
 type(b.priceBasis,140,465,307,24,8.1);
 type('具体对标　哪一部分值得改？',40,511,416,18,13,true,ink);
 table(b.compare,534,[72,98,109,139],31);
 start(3,'执行交接  |  采购与产品策划','仅供选品与找样讨论。未下单，未发布。');
 type('HANDOFF & EVIDENCE',40,75,300,12,8.5,true,teal);
 type(b.returnTitle,40,95,415,58,24,true,ink,'left',1.24);
 type((b.held?'重启条件　':'优先动作　')+b.action,40,164,416,26,9.1);
 type(b.held?'重新评估前要补什么':'采购需要带回什么',40,192,410,17,13,true,ink);
 for(const [i,[label,text]] of b.procurement.entries()){
  const x=40+i*143;
  rule(x,214,x+132,214,teal,1.4);
  type(pad(i+1)+' / '+label,x,222,132,13,9.3,true,ink);
  type(text,x,239,132,46,8.6,false,body,'left',1.32);
 }
 type('通过后，策划应该交付什么',40,291,410,18,13,true,ink);
 for(const [i,[label,text]] of b.plan.entries()){
  const x=40+i*214;
  box(x,314,204,70,white,8,line);
  type(label,x+10,324,184,13,9.8,true,ink);
  type(text,x+10,341,184,38,8.6,false,body,'left',1.3);
 }
 type('证据索引',40,400,410,19,13.5,true,ink);
 table([['编号','对应材料','已核实内容或需补充的材料'],...b.index],424,[46,118,254],32);
 type('仅列首选方向的关键依据。'+(b.sourceCount>4?'其余记录详见内部评审版。':'')+'标为“待核”的内容尚无可核对的结论。',40,590,416,29,8.4);
 type('停止条件　'+b.stop,40,622,416,32,8.5,true,ink);
 return pages;
}

export function reportCanvases(brief,create=()=>document.createElement('canvas')){
 const scale=4;
 const pages=Array.from({length:3},create);
 for(const c of pages){c.width=pageWidth*scale;c.height=pageHeight*scale;}
 const contexts=pages.map(canvas=>canvas.getContext('2d'));
 if(contexts.some(c=>!c))throw Error('浏览器无法绘制报告，请换用 Chrome 重试。');
 const family=(size,bold)=>(bold?'700 ':'400 ')+size+'px '+font;
 const commands=selectionLayout(brief,(value,size,bold)=>{
  contexts[0].font=family(size,bold);
  return contexts[0].measureText(value).width;
 });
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
   }else if(kind==='line'){
    const [x,y,x2,y2,color,width]=args;
    ctx.strokeStyle=color;ctx.lineWidth=width;
    ctx.moveTo(x,y);ctx.lineTo(x2,y2);ctx.stroke();
   }else{
    const [x,y]=args;
    let fill,edge,width;
    if(kind==='circle'){
     const [, ,r,bg,stroke,w]=args;fill=bg;edge=stroke;width=w;
     ctx.arc(x,y,r,0,Math.PI*2);
    }else{
     const [, ,w,h,bg,r,stroke]=args;fill=bg;edge=stroke;width=.65;
     if(r&&ctx.roundRect)ctx.roundRect(x,y,w,h,r);else ctx.rect(x,y,w,h);
    }
    if(fill){ctx.fillStyle=fill;ctx.fill();}
    if(edge){ctx.strokeStyle=edge;ctx.lineWidth=width;ctx.stroke();}
   }
  }
  return text;
 });
 return {pages,textPages};
}
