// Millimetres, Y up, positive Z toward the viewer. Input is plain layout
// data. Only this compiler can emit the geometry, indices, materials and SVG.
const sfFinish={
 steel:['9CAEB8',.82,.26],chrome:['DBE4E8',.94,.16],brass:['C9A06B',.78,.26],
 black:['28353D',.45,.30],white:['F1EEE5',.06,.30],ceramic:['D6DAD7',.08,.18],
 ash:['D7AF83',0,.57],walnut:['77513C',0,.5],aqua:['53968B',.12,.32],
 clay:['BD7052',0,.58],linen:['D6C6AF',0,.8],stone:['858887',0,.46],light:['FFE3A5',.03,.29]
};
const sfMeshOk=(v,why)=>{if(!v)throw Object.assign(Error(why),{design:true})};
const sfVec=(a,b,k=1)=>a.map((x,i)=>x+k*b[i]);
const sfUnit=v=>{const n=Math.hypot(...v);sfMeshOk(n>1e-8,'零长度部件');return v.map(x=>x/n)};
const sfCross=(a,b)=>a.map((_,i)=>a[(i+1)%3]*b[(i+2)%3]-a[(i+2)%3]*b[(i+1)%3]);
function sfLayoutPart(a,internal=false){
 sfMeshOk(Array.isArray(a)&&a.length===(a[0]==='bar'?9:8),'部件格式不完整');
 const [kind,x,y,z,w,h,d,r]=a,paint=a.at(-1);
 sfMeshOk((['box','cy','cx','cz','taper','ball','bar'].includes(kind)||internal===true&&kind==='pad')&&typeof paint==='string'&&Object.hasOwn(sfFinish,paint),'不支持的形状或材质');
 sfMeshOk(a.slice(1,-1).every(v=>Number.isFinite(v)&&Math.abs(v)<=4000),'部件坐标超出建模范围');
 let center=[x,y,z],dims=[w,h,d],basis=[[1,0,0],[0,1,0],[0,0,1]];
 if(kind==='bar'){
  const axis=sfVec(dims,center,-1),up=sfUnit(axis);
  center=sfVec(center,axis,.5);
  const right=sfUnit(sfCross(up,Math.abs(up[2])>.92?[1,0,0]:[0,0,1]));
  basis=[right,up,sfCross(right,up)];dims=[r*2,Math.hypot(...axis),r*2];
 }else if(kind==='cz'){
  basis=[[1,0,0],[0,0,1],[0,-1,0]];dims=[w,d,h];
 }else if(kind==='cx'){
  basis=[[0,0,1],[1,0,0],[0,1,0]];dims=[d,w,h];
 }
 sfMeshOk(dims.every(v=>v>=1&&v<=3400),'部件尺寸超出建模范围');
 const transform=vals=>center.map((_,i)=>basis.reduce((sum,b,j)=>sum+b[i]*vals[j],0));
 const half=dims.map(v=>v/2);
 const limits=half.map((_,i)=>basis.reduce((sum,b,j)=>sum+Math.abs(b[i]*half[j]),0));
 return {kind,center,paint,half,transform,min:sfVec(center,limits,-1),max:sfVec(center,limits)};
}
function sfPartMesh(p,g){
 const {kind,half:H,transform:T,center}=p,cloud=[];
 function node(coord,normal){
  const v=sfVec(center,T(coord));cloud.push(v);
  g.v.push(...v);g.n.push(...sfUnit(T(normal)));return g.v.length/3-1;
 }
 function tri(a,b,c){
  const v=i=>g.v.slice(i*3,i*3+3);
  const n=sfCross(sfVec(v(b),v(a),-1),sfVec(v(c),v(a),-1));
  if(Math.hypot(...n)<1e-7)return;
  const dot=n.reduce((s,x,i)=>s+x*(g.n[3*a+i]+g.n[3*b+i]+g.n[3*c+i]),0);
  if(dot<0)g.i.push(a,c,b);else g.i.push(a,b,c);
 }
 const face=(a,b,c,d)=>{tri(a,b,c);tri(a,c,d)};
 if(kind==='box'||kind==='pad'){
  // A larger, softer roll for built-in upholstery. Keep the old four
  // samples for hard surfaces so archived geometry still hashes identically.
  const soft=kind==='pad',edge=soft?Math.min(69,Math.min(...H)*.76):Math.min(5,Math.min(...H)*.24);
  const steps=soft?[-1,-.75,-.5,.5,.75,1]:[-1,-.5,.5,1],width=steps.length;
  for(let k=0;k<3;k++)for(const side of [-1,1]){
   const grid=[],u=(k+1)%3,v=(k+2)%3;
   for(const i of steps)for(const j of steps){
    const a=[0,0,0],n=[0,0,0];n[k]=side;
    for(const [b,t] of [[u,i],[v,j],[k,side]]){
     a[b]=Math.sign(t)*(H[b]-edge);
     if(Math.abs(t)===1)n[b]=t;
     else if(soft&&Math.abs(t)>.5)n[b]=Math.sign(t)*.5;
    }
    const m=sfUnit(n);grid.push(node(sfVec(a,m,edge),m));
   }
   for(let y=0;y<width-1;y++)for(let x=0;x<width-1;x++){
    const t=width*y+x;face(grid[t],grid[t+1],grid[t+width+1],grid[t+width]);
   }
  }
 }else{
  const [w,h,d]=H,steps=kind==='ball'?12:1,segments=Math.max(...H)<6?12:32;
  let prior=null;
  for(let row=0;row<=steps;row++){
   const a=(row/steps-.5)*Math.PI,ring=[];
   const y=steps>1?Math.sin(a):row*2-1;
   const rad=steps>1?Math.cos(a):kind==='taper'&&row ? .56 : 1;
   const cap=[];
   for(let i=0;i<segments;i++){
    const t=i*2*Math.PI/segments,x=Math.cos(t),z=Math.sin(t);
    const point=[w*rad*x,h*y,d*rad*z];
    ring.push(node(point,steps>1?[rad*x/w,y/h,rad*z/d]:[x/w,kind==='taper'?.22/h:0,z/d]));
    if(steps===1)cap.push(node(point,[0,y,0]));
   }
   for(let i=0;i<segments;i++){
    const j=(i+1)%segments;
    if(prior)face(prior[i],prior[j],ring[j],ring[i]);
    if(cap.length&&i>0&&j>0)tri(cap[0],cap[i],cap[j]);
   }
   prior=ring;
  }
 }
 return cloud;
}
function sfMeshPreview(clouds){
 // Orthographic miniature projected from the same sampled geometry.
 const axes=[[.891,0,-.454],[-.144,.949,-.282],[.431,.317,.845]];
 const points=clouds.map(({paint,cloud})=>{
  const pts=cloud.map(v=>axes.map(a=>a.reduce((s,x,i)=>s+x*v[i],0)));
  const depth=pts.reduce((s,v)=>s+v[2],0)/pts.length;
  pts.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  const chain=list=>{const h=[];
   for(const v of list){
    while(h.length>1){
     const [a,b]=h.slice(-2);
     if((b[0]-a[0])*(v[1]-a[1])>(b[1]-a[1])*(v[0]-a[0]))break;
     h.pop();
    }
    h.push(v);
   }
   return h.slice(0,-1);
  };
  return {paint,depth,poly:[...chain(pts),...chain(pts.reverse())]};
 }).sort((a,b)=>a.depth-b.depth);
 const all=points.flatMap(x=>x.poly);
 const range=k=>{let lo=Infinity,hi=-Infinity;for(const v of all){lo=Math.min(lo,v[k]);hi=Math.max(hi,v[k])}return [(lo+hi)/2,hi-lo]};
 const [x,w]=range(0),[y,h]=range(1),scale=Math.min(344/w,248/h);
 const shapes=points.map(p=>'<polygon fill="#'+sfFinish[p.paint][0]+'" points="'+p.poly.map(q=>(200+(q[0]-x)*scale).toFixed(1)+','+(149-(q[1]-y)*scale).toFixed(1)).join(' ')+'"/>').join('');
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><rect width="400" height="300" fill="#f2f4f7"/><g stroke="#2b3743" stroke-width=".65" stroke-opacity=".36">'+shapes+'</g></svg>';
}
function sfMeshGLB(groups,offset){
 const doc={asset:{version:'2.0',generator:'Sofia Shapes 1'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],
  meshes:[{primitives:[]}],buffers:[{byteLength:0}],bufferViews:[],accessors:[],materials:[]};
 let size=0;
 const chunks=[];
 function data(values,index=false,bounds=false){
  const typed=index?new Uint32Array(values):new Float32Array(values);
  sfMeshOk(typed.every(Number.isFinite)&&typed.length>0,'模型未通过数值检查');
  const view=doc.bufferViews.push({buffer:0,byteOffset:size,byteLength:typed.byteLength,target:index?34963:34962})-1;
  chunks.push(new Uint8Array(typed.buffer));size+=typed.byteLength;
  const a={bufferView:view,componentType:index?5125:5126,count:typed.length/(index?1:3),type:index?'SCALAR':'VEC3'};
  if(bounds){
   a.min=[Infinity,Infinity,Infinity];a.max=a.min.map(x=>-x);
   for(let i=0;i<typed.length;i++){a.min[i%3]=Math.min(a.min[i%3],typed[i]);a.max[i%3]=Math.max(a.max[i%3],typed[i])}
  }
  return doc.accessors.push(a)-1;
 }
 for(const [paint,g] of groups){
  const [color,metallicFactor,roughnessFactor]=sfFinish[paint];
  const rgb=color.match(/../g).map(q=>Math.pow(parseInt(q,16)/255,2.2));
  const material=doc.materials.push({pbrMetallicRoughness:{baseColorFactor:[...rgb,1],metallicFactor,roughnessFactor}})-1;
  const POSITION=data(g.v.map((v,i)=>(v-offset[i%3])/1000),false,true),NORMAL=data(g.n);
  doc.meshes[0].primitives.push({attributes:{POSITION,NORMAL},indices:data(g.i,true),material});
 }
 sfMeshOk(size<=1800000,'模型过大');
 doc.buffers[0].byteLength=size;
 const json=new TextEncoder().encode(JSON.stringify(doc)),pad=Math.ceil(json.length/4)*4;
 const raw=new Uint8Array(28+pad+size),d=new DataView(raw.buffer);
 [0x46546c67,2,raw.length,pad,0x4e4f534a].forEach((v,i)=>d.setUint32(i*4,v,true));
 raw.fill(32,20,20+pad);raw.set(json,20);
 d.setUint32(20+pad,size,true);d.setUint32(24+pad,0x004e4942,true);
 let offsetBytes=28+pad;for(const b of chunks){raw.set(b,offsetBytes);offsetBytes+=b.byteLength}
 return raw;
}
export function sfMakeGeometry(recipe,internal=false){
 sfMeshOk(recipe&&['floor','wall','counter'].includes(recipe.mount)&&Array.isArray(recipe.parts)&&
  recipe.parts.length>=3&&recipe.parts.length<=(internal?128:32),'部件数量或放置方式不符');
 const parts=recipe.parts.map(p=>sfLayoutPart(p,internal));
 sfMeshOk(new Set(recipe.parts.map(x=>JSON.stringify(x.slice(0,-1)))).size===parts.length,'部件重复');
 const axis=[0,1,2],lo=axis.map(i=>Math.min(...parts.map(p=>p.min[i]))),hi=axis.map(i=>Math.max(...parts.map(p=>p.max[i])));
 const dims=sfVec(hi,lo,-1),longest=Math.max(...dims);
 sfMeshOk(Math.min(...dims)>=6&&longest>=45&&longest<=3600,'整体尺寸异常');
 const joined=new Set([parts[0]]);
 const touches=(a,b)=>axis.every(k=>a.min[k]<=b.max[k]+3&&b.min[k]<=a.max[k]+3);
 for(const a of joined)for(const b of parts)if(!joined.has(b)&&touches(a,b))joined.add(b);
 sfMeshOk(joined.size===parts.length,'存在脱离主体的部件');
 sfMeshOk(parts.some(p=>p.kind!=='box')||new Set(parts.map(p=>p.paint)).size>=2||
  new Set(parts.map(p=>p.half.join(','))).size>1,'几何过于单一');
 const groups=new Map(),clouds=[];
 for(const p of parts){
  if(!groups.has(p.paint))groups.set(p.paint,{v:[],n:[],i:[]});
  clouds.push({paint:p.paint,cloud:sfPartMesh(p,groups.get(p.paint))});
 }
 const center=[(lo[0]+hi[0])/2,lo[1],(lo[2]+hi[2])/2];
 const bytes=sfMeshGLB(groups,center);
 return {bytes,svg:sfMeshPreview(clouds),dims:[0,2,1].map(i=>Math.round(dims[i]*100)/100000),pieces:parts.length};
}

// Move a detached group as one unit, only across a very small clearance.
// No scaling, substitution or invented connecting rods. Recheck from scratch.
export function sfRepairJoin(recipe){
 const fixed=structuredClone(recipe);
 const group=fixed.parts.map(sfLayoutPart);
 const limit=Math.min(18,Math.max(...group.flatMap(p=>p.half))*.14);
 const seen=new Set([0]),axis=[0,1,2];
 let moves=0;
 const shift=(a,b)=>axis.map(i=>a.max[i]<b.min[i]?a.max[i]-b.min[i]-.2:a.min[i]>b.max[i]?a.min[i]-b.max[i]+.2:0);
 const grow=set=>{
  for(const i of set)for(const [j,b] of group.entries())if(!set.has(j)&&Math.hypot(...shift(group[i],b))<=.5)set.add(j);
 };
 while(seen.size<group.length){
  grow(seen);
  if(seen.size===group.length)break;
  let best=null;
  for(const i of seen)for(const [j,b] of group.entries())if(!seen.has(j)){
   const delta=shift(group[i],b),gap=Math.hypot(...delta);
   if(!best||gap<best.gap)best={gap,delta,j};
  }
  sfMeshOk(++moves<=3&&best.gap<=limit,'部件间距过大，无法自动贴合');
  const part=new Set([best.j]);grow(part);
  for(const j of part){
   const a=fixed.parts[j];
   for(const k of axis){a[1+k]+=best.delta[k];if(a[0]==='bar')a[4+k]+=best.delta[k]}
   group[j]=sfLayoutPart(a);seen.add(j);
  }
 }
 return fixed;
}

// A vertical assembly is useful for many objects without knowing their
// names. Let the model choose the silhouette. Compute the contact planes
// here rather than asking the model to repeat center-coordinate arithmetic.
export function sfStackParts(layers,oriented=[]){
 sfMeshOk(Array.isArray(layers)&&layers.length>=3&&layers.length<=10,'层数需为三至十层');
 let y=0;
 const parts=layers.map((layer,i)=>{
  sfMeshOk(Array.isArray(layer)&&layer.length===6,'单层结构不完整');
  let [label,kind,w,h,d,paint]=layer;
  sfMeshOk(typeof label==='string'&&/^[\p{Script=Han}a-zA-Z0-9]{1,18}$/u.test(label),'层名无效');
  sfMeshOk(['box','cy','taper','cx','ball'].includes(kind)&&Object.hasOwn(sfFinish,paint)&&typeof paint==='string','层形状或材质不符');
  sfMeshOk([w,h,d].every(n=>Number.isInteger(n)&&n>0&&n<=3400),'层尺寸不合法');
  // Resolve only unequivocal axis conflicts. Never increase any length.
  // A vertical pillar needs flat ends. Horizontal trim lies along its
  // support, with its thinnest dimension normal to the contact plane.
  if(kind==='cx'&&h>=2*Math.max(w,d)&&/(?:立柱|支柱|撑柱|竖柱|立杆|竖杆|柱身)$/.test(label)){
   kind='cy';oriented.push(i);
  }else if(i>0&&(kind==='cx'||kind==='box')&&/(?:横条|饰条|饰带|嵌条|装饰线|横杆)$/.test(label)&&
     h>=2*Math.max(w,d)&&h<=layers[i-1][2]&&Math.max(w,d)<=layers[i-1][4]){
   [w,h,d]=[h,Math.min(w,d),Math.max(w,d)];oriented.push(i);
  }
  const part=[kind,0,y+h/2,0,w,h,d,paint];
  y+=h;
  return part;
 });
 sfMeshOk(y<=3600&&parts[0][0]!=='ball'&&parts[0][0]!=='cx','底面或总高异常');
 sfMeshOk(new Set(parts.map(a=>[a[0],a[4],a[6]].join('/'))).size>1,'层次缺少造型变化');
 return parts;
}
