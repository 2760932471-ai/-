import {crc32,deflateSync,inflateSync} from 'node:zlib';
import {mainImageFrame} from './workforce/main-image-layout.js';

function chunk(type,data){
 const out=Buffer.alloc(data.length+12);
 out.writeUInt32BE(data.length);
 out.write(type,4,'ascii');
 data.copy(out,8);
 out.writeUInt32BE(crc32(out.subarray(4,-4)),out.length-4);
 return out;
}

function paeth(a,b,c){
 const p=a+b-c,da=Math.abs(p-a),db=Math.abs(p-b),dc=Math.abs(p-c);
 return da<=db&&da<=dc?a:db<=dc?b:c;
}

// Reframe a validated PNG without moving any pixels relative to each other.
// Only handle bounded, non-interlaced 8-bit images. If a provider changes
// format or aspect, preserve the original and report its actual dimensions.
export function fitMainFrame(base64,{width,height},ratio){
 const frame=mainImageFrame(ratio,width,height);
 if(frame.width===width&&frame.height===height)return null;
 if(!frame.width||!frame.height||width*height>4_194_304||
    frame.width<width*0.8||frame.height<height*0.8)return null;
 const png=Buffer.from(base64,'base64');
 const header=Buffer.from(png.subarray(16,29));
 const stride=({0:1,2:3,3:1,4:2,6:4})[header[9]];
 if(!stride||header[8]!==8||header[10]||header[11]||header[12])return null;
 const colors=[],blocks=[];
 for(let i=8;i<png.length;){
  const length=png.readUInt32BE(i),end=i+length+12;
  const type=png.toString('ascii',i+4,i+8);
  if(type==='acTL'||crc32(png.subarray(i+4,end-4))!==png.readUInt32BE(end-4))return null;
  if(type==='IDAT')blocks.push(png.subarray(i+8,end-4));
  if(['PLTE','tRNS','iCCP','sRGB','gAMA','cHRM'].includes(type))colors.push(png.subarray(i,end));
  i=end;
 }
 const row=1+width*stride,outRow=1+frame.width*stride;
 const x=Math.floor((width-frame.width)/2)*stride,y=Math.floor((height-frame.height)/2);
 let pixels;
 try{pixels=inflateSync(Buffer.concat(blocks),{maxOutputLength:row*height});}catch{return null;}
 if(pixels.length!==row*height)return null;
 const output=Buffer.alloc(outRow*frame.height);
 for(let line=0;line<height;line++){
  const start=line*row+1,filter=pixels[start-1];
  if(filter>4)return null;
  // Undo the row filter before dropping the left/top context. New rows
  // use filter 0 so the cut edge is independent of the discarded pixels.
  for(let j=start;filter&&j<start+row-1;j++){
   const left=j>=start+stride?pixels[j-stride]:0,up=line?pixels[j-row]:0;
   const corner=line&&j>=start+stride?pixels[j-row-stride]:0;
   pixels[j]+=filter===1?left:filter===2?up:filter===3?Math.floor((left+up)/2):paeth(left,up,corner);
  }
  if(line>=y&&line<y+frame.height)pixels.copy(output,(line-y)*outRow+1,start+x,start+x+outRow-1);
 }
 header.writeUInt32BE(frame.width);header.writeUInt32BE(frame.height,4);
 const result=Buffer.concat([png.subarray(0,8),chunk('IHDR',header),...colors,chunk('IDAT',deflateSync(output)),chunk('IEND',Buffer.alloc(0))]);
 return result.length<=21_000_000?result.toString('base64'):null;
}
