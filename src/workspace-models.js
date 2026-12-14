// Server-side only. Project model settings through their normal save validators.
// Never transfer runtime views, provider replies, test errors, jobs or secret values.
import {randomUUID} from 'node:crypto';
import {validateModel} from './workforce/model.js';
import {validateImageProfile} from './images.js';
import {flowDefaults} from './taskflows/catalog.js';

const imageRows=data=>data.imageModels??(data.imageConfig?[{...data.imageConfig,id:'image-default'}]:[]);

export function modelProfiles(data){
 let skipped=0;
 function project(rows,validate){
  const profiles=[];
  for(const row of rows){
   let profile;
   try{
    if(!row?.id||typeof row.id!=='string'||!Number.isSafeInteger(row.revision)||row.revision<1)throw Error();
    profile=validate(row);
   }catch{skipped++;continue;}
   if(row.enabled===false)profile.enabled=false;
   const test=row.lastTest;
   if(test?.revision===row.revision&&['succeeded','failed'].includes(test.status)&&
      ['provider','model','endpoint','secretEnv'].every(key=>row[key]===profile[key])){
    profile.lastTest={status:test.status};
    if(typeof test.at==='string'&&Number.isFinite(Date.parse(test.at)))profile.lastTest.at=new Date(test.at).toISOString();
    if(['codex_account','model_access'].includes(test.scope))profile.lastTest.scope=test.scope;
   }
   profiles.push({sourceId:row.id,profile});
  }
  return profiles;
 }
 const chat=project(data.models,validateModel),image=project(imageRows(data),validateImageProfile);
 return {chat,image,skipped,selected:data.flowSettings?.modelId,framework:data.flowSettings?.framework===true,
  defaultImage:data.defaultImageModelId??(data.imageConfig?'image-default':null)};
}

export function addModelProfiles(data,source){
 const previous=data.defaultModelImports??{chat:[],image:[]};
 const currentImages=imageRows(data);
 const initialChat=data.models.length===0;
 const initialImages=currentImages.length===0;
 // Keep a local record of imported IDs so a later edit or rename won't cause
 // the original profile to be silently re-created when startup is repeated.
 function append(kind,current){
  const original=current.slice(),ids=new Map(),seen=new Set(previous[kind]);
  let revision=kind==='image'?original.reduce((n,m)=>Math.max(n,m.revision),data.imageRevision||0):0;
  for(const {sourceId,profile} of source[kind]){
   if(seen.has(sourceId)||original.some(m=>(m.name&&m.name===profile.name)||
     (m.provider===profile.provider&&m.model===profile.model)))continue;
   const id=(kind==='image'?'image-':'')+randomUUID();
   const entry={...profile,id,revision:kind==='image'?++revision:1};
   if(profile.lastTest)entry.lastTest={...profile.lastTest,revision:entry.revision};
   current.push(entry);
   seen.add(sourceId);
   ids.set(sourceId,id);
  }
  previous[kind]=[...seen];
  return ids;
 }
 const chat=append('chat',data.models),image=append('image',currentImages);
 if(chat.size||image.size)data.defaultModelImports=previous;
 if(image.size){
  data.imageModels=currentImages;
  if(data.imageConfig){
   data.defaultImageModelId??='image-default';
   delete data.imageConfig;
  }
  if(initialImages&&image.has(source.defaultImage))data.defaultImageModelId=image.get(source.defaultImage);
 }
 // A new workspace uses automatic routing unless the source explicitly
 // selected a model. Don't transfer unrelated workflow limits or rules-only mode.
 if(initialChat&&!data.flowSettings&&chat.has(source.selected)){
  data.flowSettings={...flowDefaults(),routing:'manual',modelId:chat.get(source.selected),framework:source.framework};
 }
 const count=source.chat.length+source.image.length;
 return {status:chat.size||image.size?'imported':count||source.skipped?'unchanged':'empty',
  chat:chat.size,image:image.size,skipped:source.skipped+count-chat.size-image.size};
}
