// Compose a square concept cover from a previously approved PNG. The operation
// is local to the browser and cannot fetch a URL or start an image job.
const ink='#17343f',teal='#00736e',muted='#45656e';
const family='"PingFang SC","Microsoft YaHei","Noto Sans CJK SC",system-ui,sans-serif';
const clean=value=>typeof value==='string'?value.replace(/\s+/g,' ').trim():'';

export function productImage(picture){
 const prefix='data:image/png;base64,';
 if(typeof picture!=='string'||picture.length>32*1024*1024+prefix.length||
    !picture.startsWith(prefix+'iVBORw0KGgo')||/[^a-zA-Z0-9+/=]/.test(picture.slice(prefix.length)))
  throw Error('缺少可用的商品概念图，请先核对本轮图片。');
 // Bound image allocation before invoking the browser's PNG decoder.
 const header=picture.slice(prefix.length,prefix.length+32);
 if(!/^[a-zA-Z0-9+/]{32}$/.test(header))throw Error('商品概念图数据不完整。');
 const bytes=Uint8Array.from(atob(header),c=>c.charCodeAt(0));
 const view=new DataView(bytes.buffer);
 const width=view.getUint32(16),height=view.getUint32(20);
 if(view.getUint32(12)!==0x49484452||!width||!height||width>8192||height>8192||width*height>28000000)
  throw Error('商品概念图格式或尺寸不适合导出。');
 return new Promise((resolve,reject)=>{
  const image=new Image();
  image.onload=()=>resolve(image);
  image.onerror=()=>reject(Error('商品概念图解码失败，请重新核对图片。'));
  image.src=picture;
 });
}

function sheet(width,height){
 const canvas=document.createElement('canvas');
 canvas.width=width;canvas.height=height;
 const c=canvas.getContext('2d');
 if(!c)throw Error('当前浏览器无法绘制选品配图。');
 c.imageSmoothingQuality='high';
 c.textBaseline='top';
 function rect(x,y,w,h,color,radius=0){
  c.fillStyle=color;
  if(!radius||!c.roundRect){c.fillRect(x,y,w,h);return;}
  c.beginPath();c.roundRect(x,y,w,h,radius);c.fill();
 }
 // Keep all four edges of the product and its accessories visible.
 function photograph(image,x,y,w,h){
  const scale=Math.min(w/image.naturalWidth,h/image.naturalHeight);
  const dw=image.naturalWidth*scale,dh=image.naturalHeight*scale;
  c.drawImage(image,x+(w-dw)/2,y+(h-dh)/2,dw,dh);
 }
 function text(value,x,y,w,h,size,weight,color,fallback='',center=false){
  // Do not truncate a qualifier or a negation to force copy into a box.
  for(const copy of [clean(value),fallback]){
   if(!copy||copy.length>260)continue;
   for(let font=size;font>=Math.floor(size*.68);font--){
    c.font=weight+' '+font+'px '+family;
    const leading=Math.round(font*1.44);
    const lines=[];
    let line='';
    for(const char of copy){
     if(line&&c.measureText(line+char).width>w){
      // Keep closing punctuation attached to its last character.
      if(/[，。？！、：”》）]/.test(char)&&line.length>1){
       const chars=Array.from(line);
       line=chars.pop();lines.push(chars.join(''));
      }else{lines.push(line);line='';}
     }
     line+=char;
    }
    if(line)lines.push(line);
    const total=font+leading*(lines.length-1);
    if(total>h||lines.some(s=>c.measureText(s).width>w))continue;
    lines.forEach((s,i)=>c.fillText(s,center?x+(w-c.measureText(s).width)/2:x,y+(center?(h-total)/2:0)+leading*i));
    return total;
   }
  }
 }
 function png(){
  return new Promise((ok,fail)=>canvas.toBlob(blob=>blob?ok(blob):fail(Error('未能生成 PNG 图片。')),'image/png'));
 }
 return {rect,photograph,text,png};
}

function mainGraphic(brief,image){
 const {rect,photograph,text,png}=sheet(1254,1254);
 rect(0,0,1254,1254,'#f3f1ee');
 rect(66,88,286,61,'#e3f4ef',10);
 text('概念样图 · 非实物',66,88,286,61,27,700,teal,'',true);
 photograph(image,527,64,697,1126);
 const used=text(brief.headline,68,300,432,424,84,750,ink,'先看需求，再选规格');
 const divider=300+used+68;
 rect(70,divider,80,8,teal);
 text(brief.subject,70,divider+48,430,124,36,500,muted,'产品方案示意');
 text(brief.boundary,70,1055,430,130,26,400,muted,'规格与适用范围待实物核验');
 return png();
}

export async function selectionVisuals(brief){
 const image=await productImage(brief?.picture);
 const main=await mainGraphic(brief,image);
 return {main};
}
