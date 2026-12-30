// Reconstruct only the finish metadata discarded during glTF grouping.
// A material is a textile only if all its parts are pads in a recipe
// which generated the exact approved bytes. Keep archived and unknown
// meshes untouched. No information is inferred from a product category.
import {sfBuiltLayout} from '../studio/forge-recipes.js';
import {sfMakeGeometry} from '../studio/forge-mesh.js';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

const result={};
for(const row of JSON.parse(readFileSync(0,'utf8'))){
 if(row.origin!=='组件装配'||!/^MAKE-[a-f0-9]{24}$/.test(row.id))continue;
 const layout=sfBuiltLayout(row.name);
 if(!layout)continue;
 const {bytes}=sfMakeGeometry(layout,true);
 if(createHash('sha256').update(bytes).digest('hex')!==row.sha)continue;
 const source=Buffer.from(bytes);
 const doc=JSON.parse(source.toString('utf8',20,20+source.readUInt32LE(12)));
 const groups=new Map();
 for(const part of layout.parts){
  const key=part.at(-1);
  groups.set(key,(groups.get(key)??true)&&part[0]==='pad');
 }
 if(groups.size!==doc.materials.length)continue;
 const mask=[...groups.values()];
 if(mask.includes(true))result[row.id]=doc.materials.map(({pbrMetallicRoughness:m},i)=>
  mask[i]?[...m.baseColorFactor.slice(0,3),m.metallicFactor,m.roughnessFactor]:null);
}
process.stdout.write(JSON.stringify(result));
