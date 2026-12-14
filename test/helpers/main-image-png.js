import {crc32,deflateSync,inflateSync} from 'node:zlib';

function part(type,buffer){
 const chunk=Buffer.concat([Buffer.alloc(4),Buffer.from(type),buffer,Buffer.alloc(4)]);
 chunk.writeUInt32BE(buffer.length);
 chunk.writeUInt32BE(crc32(chunk.subarray(4,-4)),chunk.length-4);
 return chunk;
}

// A deterministic PNG with a different value at each edge. Exercise the five
// legal PNG row filters with a single greyscale channel.
export function testFrame(width,height){
 const header=Buffer.alloc(13);
 header.writeUInt32BE(width);header.writeUInt32BE(height,4);header[8]=8;
 const pixels=Buffer.alloc((width+1)*height);
 for(let y=0;y<height;y++){
  const start=y*(width+1),filter=y%5;
  pixels[start]=filter;
  for(let x=0;x<width;x++){
   const value=(x+y)%256,left=x?(x+y-1)%256:0,up=y?(x+y-1)%256:0;
   // The two adjacent samples agree for an interior pixel. At the
   // boundary Paeth selects the nonzero neighbor.
   const prior=[0,left,up,(left+up)>>1,left||up][filter];
   pixels[start+1+x]=value-prior;
  }
 }
 return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),part('IHDR',header),part('IDAT',deflateSync(pixels)),part('IEND',Buffer.alloc(0))]).toString('base64');
}

export function readOutput(base64){
 const png=Buffer.from(base64,'base64');
 const block=png.indexOf('IDAT');
 return inflateSync(png.subarray(block+4,block+4+png.readUInt32BE(block-4)));
}
