// Create an A4 PDF from the exact pages drawn for the customer's report.
// The JPEG bytes go directly into PDF image streams. No fonts, product
// images or report content are transferred to a conversion service.
const paperWidth=595.28,paperHeight=841.89;
const number=n=>String(Math.round(n*100)/100);
const hex=n=>n.toString(16).padStart(4,'0');
const utf16=c=>c.split('').map(s=>hex(s.charCodeAt(0))).join('');

function documentFile(){
 const objects=[null,null];
 const add=body=>objects.push([body]);
 const stream=(attrs,data)=>objects.push(['<< '+attrs+' /Length '+data.length+' >>\nstream\n',data,'\nendstream']);
 function finish(ids){
  objects[0]=['<< /Type /Catalog /Pages 2 0 R /Lang (zh-CN) /PageLabels << /Nums [0 << /S /D /St 1 >>] >> >>'];
  objects[1]=['<< /Type /Pages /Count '+ids.length+' /Kids ['+ids.map(id=>id+' 0 R').join(' ')+'] >>'];
  const parts=[],offsets=['0000000000 65535 f \n'];
  let position=0;
  // Parts are ASCII or byte arrays. Never interpolate report text into a
  // dictionary or count a binary image by the length of a UTF-8 string.
  const push=part=>{parts.push(part);position+=part.length;};
  push('%PDF-1.5\n%');push(Uint8Array.of(226,227,207,211,10));
  objects.forEach((parts,i)=>{
   offsets.push(String(position).padStart(10,'0')+' 00000 n \n');
   push((i+1)+' 0 obj\n');
   parts.forEach(push);
   push('\nendobj\n');
  });
  const xref=position;
  push('xref\n0 '+offsets.length+'\n');
  offsets.forEach(push);
  push('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
  return new Blob(parts,{type:'application/pdf'});
 }
 return {add,stream,finish};
}

// The optional hidden layer covers the same lines as the canvas. Coordinates
// are in backing-store pixels. Each row supplies text, left x, top y, size
// and, optionally, its measured width. The visible layer never substitutes
// fonts on machines without a Chinese language pack.
function textLayer(file){
 const codes=new Map(),widths=[];
 function commands(rows,w,h){
  const output=[];
  for(const {text,x,y,size,width} of rows||[]){
   if(!text||![x,y,size].every(Number.isFinite)||size<=0)continue;
   let encoded='',advance=0;
   for(const char of String(text)){
    if(!codes.has(char)){
     if(codes.size>=65535)throw Error('报告字数超出 PDF 字符集范围。');
     codes.set(char,codes.size+1);
     widths.push(char.codePointAt(0)<128?550:1000);
    }
    const code=codes.get(char);
    advance+=widths[code-1];
    encoded+=hex(code);
   }
   if(!encoded)continue;
   const px=paperWidth/w,py=paperHeight/h;
   const scale=Number.isFinite(width)&&width>0?width*px*100000/(advance*size*py):100*px/py;
   output.push('BT /Text '+number(size*py)+' Tf 3 Tr '+number(scale)+' Tz '+
    number(x*px)+' '+number(paperHeight-(y+size*.85)*py)+' Td <'+encoded+'> Tj ET');
  }
  return output.join('\n');
 }
 function resource(){
  if(!codes.size)return '';
  let map='/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n'+
   '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /ReportText def\n/CMapType 2 def\n'+
   '1 begincodespacerange\n<0000> <ffff>\nendcodespacerange\n';
  const chars=Array.from(codes);
  for(let i=0;i<chars.length;i+=100){
   const rows=chars.slice(i,i+100);
   map+=rows.length+' beginbfchar\n'+rows.map(([c,n])=>'<'+hex(n)+'> <'+utf16(c)+'>').join('\n')+'\nendbfchar\n';
  }
  const mapping=file.stream('',map+'endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend');
  const desc=file.add('<< /Type /FontDescriptor /FontName /STSong-Light /Flags 6 /FontBBox [-25 -254 1000 880] /ItalicAngle 0 /Ascent 880 /Descent -120 /CapHeight 880 /StemV 80 >>');
  const cid=file.add('<< /Type /Font /Subtype /CIDFontType0 /BaseFont /STSong-Light /FontDescriptor '+desc+' 0 R /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /DW 1000 /W [1 ['+widths.join(' ')+']] >>');
  const font=file.add('<< /Type /Font /Subtype /Type0 /BaseFont /STSong-Light /Encoding /Identity-H /DescendantFonts ['+cid+' 0 R] /ToUnicode '+mapping+' 0 R >>');
  return '/Font << /Text '+font+' 0 R >>';
 }
 return {commands,resource};
}

async function jpeg(canvas){
 let bytes;
 if(typeof canvas.toBlob==='function'){
  const data=await new Promise(ok=>canvas.toBlob(ok,'image/jpeg',.96));
  if(data?.type==='image/jpeg')bytes=new Uint8Array(await data.arrayBuffer());
 }else if(typeof canvas.toDataURL==='function'){
  const data=canvas.toDataURL('image/jpeg',.96);
  if(data.startsWith('data:image/jpeg;base64,'))bytes=Uint8Array.from(atob(data.split(',')[1]),c=>c.charCodeAt(0));
 }
 if(!bytes||bytes[0]!==255||bytes[1]!==216||bytes.at(-2)!==255||bytes.at(-1)!==217)
  throw Error('报告页面转图片失败，请重新导出。');
 return bytes;
}

export async function canvasPdf(pages,textPages=[]){
 if(!Array.isArray(pages)||!pages.length)throw Error('没有可导出的报告页。');
 const file=documentFile(),layer=textLayer(file),drawings=[];
 for(const [i,page] of pages.entries()){
  const {width,height}=page||{};
  if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||width<=0||height<=0)
   throw Error('第 '+(i+1)+' 页尺寸无效，未生成报告。');
  const image=file.stream('/Type /XObject /Subtype /Image /Width '+width+' /Height '+height+
   ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode',await jpeg(page));
  const content=file.stream('','q '+paperWidth+' 0 0 '+paperHeight+' 0 0 cm /PageImage Do Q\n'+
   layer.commands(textPages[i],width,height));
  drawings.push({image,content});
 }
 const font=layer.resource();
 const ids=drawings.map(({image,content})=>file.add('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+paperWidth+' '+paperHeight+
  '] /Resources << /XObject << /PageImage '+image+' 0 R >> '+font+' >> /Contents '+content+' 0 R >>'));
 return file.finish(ids);
}
