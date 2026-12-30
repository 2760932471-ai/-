// Offline build step. Only measurements from the sealed, static catalogue
// are admitted. Nothing in a source file is interpreted as instructions.
// Source names group repeated parts locally, never become prompt text.
import {createHash} from 'node:crypto';
import {sfStockLayouts} from './forge-recipes.js';
import {sfMakeGeometry} from './forge-mesh.js';
const sum=b=>createHash('sha256').update(b).digest('hex');
const require=(ok,why)=>{if(!ok)throw Error(why)};
const min=(parts,k)=>Math.min(...parts.map(p=>p.lo[k]));
const max=(parts,k)=>Math.max(...parts.map(p=>p.hi[k]));
const centre=(p,k)=>(p.hi[k]+p.lo[k])*.5;
const span=(p,k)=>p.hi[k]-p.lo[k];

function basis(n){
 if(n.matrix){
  require(n.matrix.length===16&&n.matrix.every(Number.isFinite),'invalid matrix');
  return n.matrix;
 }
 const [x,y,z,w]=n.rotation||[0,0,0,1],s=n.scale||[1,1,1],t=n.translation||[0,0,0];
 require(Math.abs(x*x+y*y+z*z+w*w-1)<1e-4&&[...s,...t].every(Number.isFinite),'invalid pose');
 return [(1-2*y*y-2*z*z)*s[0],2*(x*y+w*z)*s[0],2*(x*z-w*y)*s[0],0,
  2*(x*y-w*z)*s[1],(1-2*x*x-2*z*z)*s[1],2*(y*z+w*x)*s[1],0,
  2*(x*z+w*y)*s[2],2*(y*z-w*x)*s[2],(1-2*x*x-2*y*y)*s[2],0,
  ...t,1];
}
function product(a,b){
 const out=[];
 for(let i=0;i<16;i+=4)for(let j=0;j<4;j++)
  out.push(a[j]*b[i]+a[j+4]*b[i+1]+a[j+8]*b[i+2]+a[j+12]*b[i+3]);
 return out;
}

function readGeometry(bytes){
 require(bytes.toString('ascii',0,4)==='glTF'&&bytes.readUInt32LE(4)===2&&bytes.readUInt32LE(8)===bytes.length&&
    bytes.toString('ascii',16,20)==='JSON','invalid glTF');
 const end=20+bytes.readUInt32LE(12);
 const g=JSON.parse(bytes.toString('utf8',20,end));
 require(g.buffers?.length===1&&!g.buffers[0].uri&&!g.animations?.length&&!g.skins?.length&&
    bytes.toString('ascii',end+4,end+7)==='BIN'&&end+8+bytes.readUInt32LE(end)===bytes.length,'non-local model');
 const data=bytes.subarray(end+8);
 const parts=[],seen=new Set();
 function visit(i,parent,depth){
  require(!seen.has(i)&&depth<=32&&seen.size<2000,'model graph');
  seen.add(i);
  const n=g.nodes[i],m=product(parent,basis(n));
  if(n.mesh!=null){
   const lo=[Infinity,Infinity,Infinity],hi=lo.map(v=>-v),outer={lo:lo.slice(),hi:hi.slice()};
   for(const primitive of g.meshes[n.mesh].primitives){
    const a=g.accessors[primitive.attributes.POSITION],v=g.bufferViews[a.bufferView];
    const step=v.byteStride||12,first=(v.byteOffset||0)+(a.byteOffset||0);
    require(v.buffer===0&&a.componentType===5126&&a.type==='VEC3'&&!a.sparse&&step>=12&&a.count>0&&
     first>=0&&first+step*(a.count-1)+12<=data.length,'unsupported vertex stream');
    // The archive and the station use the eight corners of each
    // transformed local bounding box. With rotated and curved parts
    // that conservative envelope exceeds the actual occupied surface.
    for(let i=0;i<8;i++){
     const [x,y,z]=[0,1,2].map(k=>(i&(1<<k)?a.max:a.min)[k]);
     for(let k=0;k<3;k++){
      const t=m[k]*x+m[4+k]*y+m[8+k]*z+m[12+k];
      outer.lo[k]=Math.min(outer.lo[k],t);outer.hi[k]=Math.max(outer.hi[k],t);
     }
    }
    for(let j=0,p=first;j<a.count;j++,p+=step){
     const x=data.readFloatLE(p),y=data.readFloatLE(p+4),z=data.readFloatLE(p+8);
     for(let k=0;k<3;k++){
      const t=m[k]*x+m[4+k]*y+m[8+k]*z+m[12+k];
      lo[k]=Math.min(lo[k],t);
      hi[k]=Math.max(hi[k],t);
     }
    }
   }
   require([...lo,...hi].every(Number.isFinite),'invalid bounds');
   require(lo.every((n,k)=>n>=outer.lo[k]-.00001&&hi[k]<=outer.hi[k]+.00001),'vertex exceeds bound');
   const transparent=g.meshes[n.mesh].primitives.every(p=>{
    const m=g.materials?.[p.material],alpha=m?.pbrMetallicRoughness?.baseColorFactor?.[3];
    return m?.alphaMode==='BLEND'&&alpha>0&&alpha<.98;
   });
   parts.push({lo,hi,outer,transparent,label:String(n.name||'').replace(/\.\d+$/u,'')});
  }
  for(const idx of n.children||[])visit(idx,m,depth+1);
 }
 for(const id of g.scenes[g.scene||0].nodes)visit(id,basis({}),0);
 require(parts.length>0,'empty actor');
 return parts;
}

export function visibleTraits(parts){
 const x=min(parts,0),y=min(parts,1),z=min(parts,2);
 const w=max(parts,0)-x,h=max(parts,1)-y,d=max(parts,2)-z;
 require([w,h,d].every(n=>n>0&&Number.isFinite(n)),'no volume');
 const observations=[];
 const groups=new Map();
 for(const p of parts){
  if(!p.label)continue;
  if(!groups.has(p.label))groups.set(p.label,[]);
  groups.get(p.label).push(p);
 }
 // Repeated elements spanning most of the width. Test both ends and
 // every intermediate point before describing a bowed plan.
 for(const series of groups.values()){
  if(series.length<3||series.length>14)continue;
  const sorted=series.slice().sort((a,b)=>centre(a,0)-centre(b,0));
  const toFront=sorted.map(p=>(centre(p,2)-z)/d);
  if(!sorted.every(p=>span(p,0)>.075*w&&span(p,1)>.075*h&&span(p,2)>.16*d&&
     Math.abs(centre(p,1)-centre(sorted[0],1))<h*.08))continue;
  const mid=Math.floor(toFront.length/2),delta=toFront.map((v,i)=>v-toFront[i-1]).slice(1);
  if(centre(sorted.at(-1),0)-centre(sorted[0],0)>.58*w&&
     Math.abs(toFront[0]-toFront.at(-1))<.07&&Math.min(toFront[0],toFront.at(-1))-toFront[mid]>.13&&
     delta.every((n,k)=>k<mid?n<.015:n>-.015)){
   observations.push('从上方看，多段部件排成弧线，两端比中间更靠前');
   break;
  }
 }
 // A gap across the whole bottom band can be certified with
 // conservative boxes, without mistaking caps for additional legs.
 const footing=parts.filter(p=>p.lo[1]-y<.10*h);
 const left=footing.filter(p=>p.hi[0]<x+.42*w),right=footing.filter(p=>p.lo[0]>x+.58*w);
 if(left.length&&right.length&&left.length+right.length===footing.length&&
    min(left,1)<y+.015*h&&min(right,1)<y+.015*h&&
    max(left,1)>y+.07*h&&max(right,1)>y+.07*h&&
    max(footing,0)-min(footing,0)>w*.56)observations.push('正面看，底部左右分开，中间留空');
 // Describe major visible spans, not all repeats. Exclude pieces
 // screened by the faces of other components along the viewing axis.
 const front=z+d;
 const exposed=p=>p.hi[2]>front-d*.22&&parts.every(q=>p===q||q.hi[2]<=p.hi[2]+d*.002||
  [0,1].some(k=>q.hi[k]<=p.lo[k]+span(p,k)*.25||q.lo[k]>=p.hi[k]-span(p,k)*.25));
 for(const series of groups.values()){
  const band=series.filter(p=>span(p,0)>.07*w&&span(p,1)>.12*h&&exposed(p));
  if(band.length<2||band.length>12)continue;
  const sorted=band.sort((a,b)=>centre(a,0)-centre(b,0));
  if(sorted.at(-1).hi[0]-sorted[0].lo[0]>.53*w&&
     sorted.every((p,i)=>Math.abs(p.lo[1]-sorted[0].lo[1])<.04*h&&
       Math.abs(p.hi[1]-sorted[0].hi[1])<.04*h&&
       Math.abs(p.hi[2]-sorted[0].hi[2])<.04*d&&
       (!i||(p.lo[0]-sorted[i-1].hi[0]>-.01*w&&p.lo[0]-sorted[i-1].hi[0]<w*.11)))){
   observations.push('正面有一排并列的部件，上下边缘分别对齐');
   break;
  }
 }
 const levels=parts.filter(p=>span(p,0)>.46*w&&span(p,1)<h*.065&&span(p,2)>.3*d&&exposed(p))
  .sort((a,b)=>centre(a,1)-centre(b,1));
 const aligned=levels.some((p,i)=>levels.slice(i+1).some(q=>
   centre(q,1)-centre(p,1)>.12*h&&Math.abs(centre(q,0)-centre(p,0))<w*.12&&
   Math.abs(q.hi[2]-p.hi[2])<.06*d));
 if(aligned)observations.push('正面可见横向的薄板上下分层');
 // Do not infer a material, comfort, clearance, capacity, use or safety.
 if(h>Math.max(w,d)*1.45)observations.push('外形向上延伸，高度大于宽度和进深');
 else if(w>Math.max(h,d)*1.43)observations.push('整体横向展开，宽度大于高度和进深');
 else if(d>Math.max(w,h)*1.43)observations.push('从侧面看，前后进深大于左右宽度和高度');
 else if(Math.min(w,d)>1.64*h)observations.push('外形扁平，正面和侧面的宽度都大于高度');
 else if(w>h*1.13)observations.push('正面横向比竖向长');
 else if(h>w*1.13)observations.push('正面竖向比横向长');
 else observations.push('正面整体宽度和高度相近');
 return {visible:observations,dims:[w,d,h],pieces:parts.length};
}

// Optional site illustration anchors. These values are measured from the
// same pinned mesh that the stage will load. Keep them separate from the
// observations that are allowed as copywriting evidence. Y is up in glTF.
export function inspectionAnchors(parts){
 const outer=parts.map(p=>p.outer);
 const origin=[centreOf(0),min(outer,1),centreOf(2)];
 function centreOf(k){return (min(outer,k)+max(outer,k))*.5}
 const mm=(p,k)=>Math.round(1000*(p[k]-origin[k]));
 const boxes=parts.map(p=>[mm(p.lo,0),mm(p.lo,1),mm(p.lo,2),mm(p.hi,0),mm(p.hi,1),mm(p.hi,2)]);
 const out={};
 // Record only geometry that can actually witness a resting position.
 // A thin vertical panel enclosing shelves with a latch on its outer face
 // is evidence of the closed view, never evidence of a working hinge.
 const depth=max(outer,2)-min(outer,2),height=max(outer,1)-min(outer,1);
 const faces=parts.filter(p=>span(p,2)<depth*.10&&span(p,0)>.20&&
  span(p,1)>height*.46&&p.hi[2]>max(outer,2)-depth*.18);
 const coverings=faces.filter(p=>{
  const across=q=>centre(q,0)>p.lo[0]&&centre(q,0)<p.hi[0]&&centre(q,1)>p.lo[1]&&centre(q,1)<p.hi[1];
  const ledges=parts.filter(q=>across(q)&&span(q,1)<.07&&span(q,2)>depth*.35&&
    span(q,0)>span(p,0)*.55&&q.hi[2]<=p.lo[2]+.003);
  return ledges.length>=2&&parts.some(q=>across(q)&&q.hi[2]>p.hi[2]+.012&&
   span(q,0)<.09&&span(q,1)>.075&&span(q,2)<.12&&Math.abs(centre(q,0)-centre(p,0))>span(p,0)*.27);
 });
 if(coverings.length)out.rest={doors:{closed:true,transparent:coverings.some(p=>p.transparent)}};
 const seats=boxes.filter(([l,b,f,r,t,z])=>l<=-178&&r>=178&&r-l<750&&
  f<=-143&&z>=130&&t>=365&&t<=540&&t-b<=195&&b>=245).sort((a,b)=>b[4]-a[4]);
 if(seats.length){
  const [l,,f,r,t,z]=seats[0];
  // Determine the back from higher pieces. Refuse an ambiguous seat.
  const backs=boxes.filter(([x,,y,u,h,v])=>h>t+135&&x<=-110&&u>=110&&Math.abs(y+v)>65);
  const sign=Math.sign(backs[0]?.[2]+backs[0]?.[5]);
  if(sign&&backs.every(a=>Math.sign(a[2]+a[5])===sign)&&
   !boxes.some(([x,b,y,u,h,v])=>h>t+38&&b<t+121&&x<144&&u> -144&&
      (sign===1?v>=f-30&&y< -101:y<=z+30&&v>101))){
   out.seat={level:t,edge:sign>0?-f:z,turn:sign>0?0:180};
  }
 }
 // A low upright has to meet the underside of a broad, flat top.
 const tops=boxes.filter(([x,b,y,u,h,v])=>b>615&&b<930&&u-x>=800&&v-y>=400&&h-b<155);
 const top=tops.sort((a,b)=>a[1]-b[1])[0];
 if(top){
  const uprights=boxes.filter(([x,b,y,u,h,v])=>b<110&&h>=top[1]-65&&h<=top[4]+10&&
   u-x>=32&&u-x<(top[3]-top[0])*.30&&v-y>=85&&x>=top[0]-20&&u<=top[3]+20);
  const supports=uprights.map(([x,,y,u,,v])=>{
   const axis=Math.round((x+u)/2);
   const edge=Math.max(...boxes.filter(([l,b,,r,t])=>l<axis+184&&r>axis-184&&b<top[1]&&t>0).map(a=>a[5]));
   return {axis,edge};
  }).filter(v=>Number.isFinite(v.edge)&&Math.abs(v.axis)<4500&&v.edge>=0);
  if(supports.length&&supports.length<=10)out.supports=supports;
 }
 return Object.keys(out).length?out:null;
}
export function measureArchive(library,blocks,anchors){
 const packed=Buffer.concat(blocks);
 require(packed.length===library.size&&sum(packed)===library.digest,'archive hash changed');
 const entries=Object.create(null);
 for(const row of library.rows){
  const item=library.media[row.file];
  const bin=packed.subarray(item.offset,item.offset+item.bytes);
  require(item.bytes===bin.length&&row.sha===item.sha256&&sum(bin)===row.sha,'wrong member');
  const mesh=readGeometry(bin),result=visibleTraits(mesh);
  const outer=mesh.map(piece=>piece.outer),envelope=[0,2,1].map(k=>max(outer,k)-min(outer,k));
  require(row.pieces===result.pieces&&envelope.every((v,i)=>Math.abs(row.dims[i]-v)<.0001),
   'measured bounds disagree with catalogue '+row.id+' '+envelope.map(v=>v.toFixed(4))+' / '+row.dims);
  entries[row.sha]=result.visible;
  if(anchors){
   const a=inspectionAnchors(mesh);
   if(a)anchors[row.sha]=a;
  }
 }
 return entries;
}

// Storing a design under a familiar name is no proof of its geometry.
// Bind the local observations to the exact bytes from the same compiler.
export function fingerprintLayouts(){
 const result=Object.create(null);
 for(const layout of sfStockLayouts()){
  const sha=sum(sfMakeGeometry(layout,true).bytes);
  require(layout.name&&!Object.hasOwn(result,layout.name),'ambiguous assembly');
  result[layout.name]=sha;
 }
 return result;
}
