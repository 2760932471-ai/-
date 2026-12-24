import {lstatSync,readFileSync,existsSync,writeFileSync,renameSync} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';
import {navigationLabel,navigationUrl} from '../browser/report-navigation.js';
import {allReportSites as reportSites} from '../browser/report-sites.js';
import {reportTables} from '../browser/report-page.js';

// Only projected business cells are stored. Unchanged rows are referenced by
// small local IDs in subsequent captures, including overlapping scroll batches.
const blank=()=>({format:1,rows:[],captures:[],paths:{},days:[]});
function newer(old,complete,observed) {
 return !old||complete>old.complete||(complete===old.complete&&observed>=old.observed);
}
function captureList(db,source,scope,history=false){
 const items=db.captures.filter(x=>x.source===source&&x.scope===scope);
 return items.sort((a,b)=>(history?0:b.complete-a.complete)||b.observed.localeCompare(a.observed)||b.id-a.id);
}
function fetchById(list,source,scope,id){
 const row=list[id-1];
 valid(row&&row.id===id&&row.source===source&&row.scope===scope);
 return row;
}
function dataRow(db,source,scope,id){
 const row=fetchById(db.rows,source,scope,id);
 valid(row.digest===digest(row.payload));
 return JSON.parse(row.payload);
}
const valid=value=>{if(!value)throw Error('报表增量记录的来源、范围或字段无效。');};
const digest=value=>createHash('sha256').update(value).digest('hex');
const hash=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const isoDay=value=>typeof value==='string'&&/^\d{4}-\d\d-\d\d$/.test(value)&&
 Number.isFinite(Date.parse(value))&&new Date(value).toISOString().startsWith(value);
function dayValue(value){
 const parts=String(value??'').trim().match(/^(\d{4})[-/.年](\d\d?)[-/.月](\d\d?)日?(?:\s*(?:至|~|—|-)\s*(\d{4})[-/.年](\d\d?)[-/.月](\d\d?)日?)?$/);
 if(!parts)return '';
 const date=offset=>[parts[offset],parts[offset+1].padStart(2,'0'),parts[offset+2].padStart(2,'0')].join('-');
 const day=date(1);
 return isoDay(day)&&(!parts[4]||day===date(4))?day:'';
}

// A collection timestamp or an aggregate window never proves daily coverage.
export function reportRowDay(header,cells,siteId){
 const labels=header.map(label=>String(label).replace(/\s/g,''));
 const values=pattern=>labels.flatMap((label,i)=>pattern.test(label)?[dayValue(cells[i])]:[]);
 let dates=values(/^(?:(?:统计|榜单|数据)?日期|统计周期|统计窗口|时间窗口)$/);
 if(!dates.length&&(siteId==='agent-browser-bi'||siteId==='bi'))dates=values(/^上(?:架|新)(?:日期|时间)$/);
 return dates.length&&dates.every(day=>day===dates[0])?dates[0]:'';
}

function steps(route){
 return route.map(({signature,label,value})=>{
  valid(hash(signature));
  if(value!==undefined){
   valid(value==='up'||value==='down');
   return {signature,label:value==='up'?'向上滚动':'向下滚动',value};
  }
  valid(navigationLabel(label));
  return {signature,label};
 });
}

// Business dimensions are for reporting changes only. Two products can
// share a name, so metric changes must never replace a sibling row in-place.
const dimension=/^(?:天猫|产品|宝贝|商品|类目|品类|品牌|店铺|款式|规格|型号|SKU|渠道|关键词|搜索词|搜索关键|搜索热词|热搜词|价格带|价格区间|上架时间|上新时间|统计窗口|统计周期|时间窗口|榜单名称|榜单类型|来源榜单|榜单$)|日期$/i;
function changes(old,current,complete,counts){
 const identities=new Map();
 for(const [key,identity] of old){
  if(current.has(key))counts.unchanged++;
  else identities.set(identity,(identities.get(identity)||0)+1);
 }
 for(const [key,identity] of current){
  if(old.has(key))continue;
  if(identities.get(identity)){identities.set(identity,identities.get(identity)-1);counts.updated++;}
  else counts.inserted++;
 }
 if(complete)for(const n of identities.values())counts.removed+=n;
}

function batch(source,ids){
 const {snapshotId,observedAt,table}=source;
 valid(typeof snapshotId==='string'&&/^[a-zA-Z0-9_:-]{1,200}$/.test(snapshotId)&&
  Number.isSafeInteger(table)&&table>0&&Number.isFinite(Date.parse(observedAt))&&ids.length&&ids.every(Number.isSafeInteger));
 // A filtered snapshot preserves the original (pre-filter) row numbers.
 // Unfiltered and older captures implicitly use positions 1..n.
 const {sourceRows}=source;
 if(sourceRows!==undefined)valid(Array.isArray(sourceRows)&&sourceRows.length===ids.length&&
  sourceRows.every((row,i)=>Number.isSafeInteger(row)&&row>(sourceRows[i-1]??0)));
 return {snapshotId,observedAt:new Date(observedAt).toISOString(),table,ids,...(sourceRows?{sourceRows}:{})};
}

export function createReportStore(filename){
 // All writes are staged in memory and serialized only after validation.
 if(existsSync(filename))throw Error('请先核对原报表库。站点不自动迁移本机报表。');
 filename+='.json';
 function run(write,fn){
  if(existsSync(filename))valid(lstatSync(filename).isFile());
  const db=existsSync(filename)?JSON.parse(readFileSync(filename,'utf8')):blank();
  valid(db?.format===1&&Array.isArray(db.rows)&&Array.isArray(db.captures)&&db.paths&&Array.isArray(db.days));
  const result=fn(db);
  if(write&&result!==false){
   const temp=filename+'.'+randomUUID()+'.tmp';
   writeFileSync(temp,JSON.stringify(db),{mode:0o600,flag:'wx'});
   renameSync(temp,filename);
  }
  return result;
 }

 function lookup(key){
  valid(hash(key));
  if(!existsSync(filename))return null;
  return run(false,db=>{
   const row=db.paths[key];
   return row?{observedAt:row.observed,complete:!!row.complete,route:steps(JSON.parse(row.route))}:null;
  });
 }

 function save(key,{route=[],artifacts,complete=false}){
  valid(hash(key)&&artifacts?.length&&typeof complete==='boolean');
  const path=JSON.stringify(steps(route));
  return run(true,db=>{
   const counts={inserted:0,updated:0,unchanged:0,removed:0};
   const groups=new Map(),fingerprints=new Map();
   for(const r of db.rows)if(r.source===key)fingerprints.set(r.scope+r.digest,r.id);
   let site=db.paths[key]?.site;
   let observed='';
   for(const {evidence,scopeHash:scope,browserObservation:o} of artifacts){
    valid(hash(scope)&&o?.supervised===true&&/^agent-browser-(dmp|bi|sycm|chanmama)$/.test(o.siteId)&&
     Number.isSafeInteger(o.siteRevision)&&o.siteRevision>0&&o.tables?.length);
    const url=navigationUrl(evidence,evidence);
    valid(url);
    const owner=JSON.stringify([o.siteId,o.siteRevision,new URL(url).origin]);
    site??=owner;valid(site===owner);
    if(!groups.has(scope))groups.set(scope,[]);
    const batches=groups.get(scope);
    for(const [i,[header,...rows]] of o.tables.entries()){
     const ids=rows.map(row=>{
      const [projected]=reportTables([[header,row]],null,o.siteId==='agent-browser-bi',false);
      valid(projected?.length===2);
      const payload=JSON.stringify([url,...projected]),fingerprint=digest(payload);
      const prior=fingerprints.get(scope+fingerprint);
      if(prior)return prior;
      const id=db.rows.length+1;
      db.rows.push({id,source:key,scope,digest:fingerprint,payload});
      fingerprints.set(scope+fingerprint,id);
      return id;
     });
     if(o.batches?.length){
      valid(o.tables.length===1);
      const seen=new Set();
      for(const b of o.batches)batches.push(batch(b,b.rows.map(index=>{
       valid(Number.isSafeInteger(index)&&index>0&&index<=ids.length);
       seen.add(index);
       return ids[index-1];
      })));
      valid(seen.size===ids.length);
     }else batches.push(batch({...o,table:i+1},ids));
    }
   }
   for(const [scope,batches] of groups){
    const identities=items=>{
     const map=new Map();
     for(const {ids} of items)for(const id of ids){
      if(map.has(id))continue;
      const [url,header,cells]=dataRow(db,key,scope,id);
      const dims=cells.filter((_,i)=>dimension.test(header[i]));
      map.set(id,dims.some(Boolean)?JSON.stringify([url,header,dims]):id);
     }
     return map;
    };
    const prior=captureList(db,key,scope)[0];
    changes(identities(prior?JSON.parse(prior.batches):[]),identities(batches),complete,counts);
    const stamp=batches.reduce((s,b)=>b.observedAt>s?b.observedAt:s,'');
    if(stamp>observed)observed=stamp;
    const sources=JSON.stringify(batches);
    if(prior?.batches!==sources||prior.complete!==+complete)db.captures.push({id:db.captures.length+1,source:key,scope,observed:stamp,complete:+complete,batches:sources});
   }
   if(newer(db.paths[key],+complete,observed))db.paths[key]={site,observed,complete:+complete,route:path};
   return counts;
  });
 }

 function read(key,scope,{history=false}={}){
  valid(hash(key)&&hash(scope));
  if(!existsSync(filename))return history?[]:null;
  return run(false,db=>{
   const ordered=captureList(db,key,scope,history);
   const captures=history?ordered:ordered.slice(0,1);
   const result=captures.map(c=>{
    const rows=new Map(),batches=JSON.parse(c.batches);
    for(const {snapshotId,observedAt,table,ids,sourceRows} of batches)for(const [i,id] of ids.entries()){
     if(rows.has(id))continue;
     const [url,header,cells]=dataRow(db,key,scope,id);
     rows.set(id,{url,header,cells,snapshotId,observedAt,table,row:sourceRows?.[i]??i+1});
    }
    return {complete:!!c.complete,observedAt:c.observed,rows:[...rows.values()]};
   });
   return history?result:result[0]??null;
  });
 }


 // A daily entry points into a verified capture. It never takes row values,
 // titles, URLs or quotations from a caller-supplied cache object.
 function saveDay(key,{day,scopeHash,artifacts,complete=false,sourceKey=key}){
  valid(hash(key)&&hash(sourceKey)&&hash(scopeHash)&&isoDay(day)&&typeof complete==='boolean');
  if(!artifacts?.length||!existsSync(filename))return false;
  return run(true,db=>{
   const site=db.paths[sourceKey]?.site;
   if(!site)return false;
   const owner=db.days.find(d=>d.source===key);
   valid(!owner||owner.site===site);
   const [siteId,revision]=JSON.parse(site);
   const refs=[],captures=db.captures.filter(r=>r.source===sourceKey&&r.scope===scopeHash).reverse();
   let observed='';
   for(const {scopeHash:scope,browserObservation:o,evidence} of artifacts){
    if(scope&&scope!==scopeHash)continue;
    valid(o?.supervised===true&&o.siteId===siteId&&o.siteRevision===revision);
    const canonical=navigationUrl(evidence,evidence);
    for(const [i,table] of o.tables.entries()){
     const stamp=b=>JSON.stringify([b.snapshotId,b.table,Date.parse(b.observedAt)]);
     const origin=new Set((o.batches?.length?o.batches:[{...o,table:i+1}]).map(stamp));
     const match=b=>origin.has(stamp(b));
     let found=false;
     for(const capture of captures){
      const parts=[],batches=JSON.parse(capture.batches);
      if(batches.filter(match).length!==origin.size)continue;
      const selected=new Set((o.citations||[]).filter(c=>c.table===i+1).map(c=>JSON.stringify(table[c.row])));
      for(const [index,b] of batches.entries()){
       if(!match(b))continue;
       const rows=[],citations=[];
       for(const [j,id] of b.ids.entries()){
        const [url,header,cells]=dataRow(db,sourceKey,scopeHash,id);
        valid(canonical===url);
        if(reportRowDay(header,cells,siteId)!==day)continue;
        rows.push(j+1);
        if(selected.has(JSON.stringify(cells)))citations.push(j+1);
       }
       if(!rows.length)continue;
       if(observed<b.observedAt)observed=b.observedAt;
       parts.push({index,rows,citations});
      }
      if(parts.length){
       refs.push({capture:capture.id,parts});
       if(!capture.complete)complete=false;
      }
      found=true;break;
     }
     if(!found)return false;
    }
   }
   if(!refs.length)return false;
   const previous=db.days.find(d=>d.source===key&&d.day===day);
   if(!newer(previous,+complete,observed))return false;
   const next={source:key,day,site,observed,complete:+complete,refs:JSON.stringify({sourceKey,scopeHash,refs})};
   if(previous)Object.assign(previous,next);else db.days.push(next);
   return true;
  });
 }

 function days(key,requested){
  valid(hash(key)&&Array.isArray(requested)&&requested.every(isoDay));
  if(!requested.length||!existsSync(filename))return [];
  return run(false,db=>{
   return [...new Set(requested)].flatMap(day=>{
    const entry=db.days.find(d=>d.source===key&&d.day===day);
    if(!entry)return [];
    const [siteId,siteRevision]=JSON.parse(entry.site),siteName=reportSites.find(s=>s.id===siteId).name;
    const {sourceKey,scopeHash,refs}=JSON.parse(entry.refs);
    const artifacts=refs.map(ref=>{
     const original=JSON.parse(fetchById(db.captures,sourceKey,scopeHash,ref.capture).batches);
     const seen=new Map(),table=[],citations=[],batches=[];
     let evidence,first;
     for(const part of ref.parts){
      const {snapshotId,observedAt,table:sourceTable,ids,sourceRows}=original[part.index];
      const originalRow=i=>sourceRows?.[i-1]??i;
      const rows=part.rows.map(sourceRow=>{
       const id=ids[sourceRow-1];
       if(!seen.has(id)){
        const [url,header,cells]=dataRow(db,sourceKey,scopeHash,id);
        valid(reportRowDay(header,cells,siteId)===day);
        if(!table.length){table.push(header);evidence=url;}
        seen.set(id,table.length);table.push(cells);
       }
       const row=seen.get(id);
       const citation={snapshotId,observedAt,sourceTable,sourceRow:originalRow(sourceRow),table:1,row};
       first??=citation;
       if(part.citations.includes(sourceRow)&&!citations.some(c=>c.row===row))citations.push(citation);
       return row;
      });
      batches.push({snapshotId,observedAt,table:sourceTable,rows,sourceRows:part.rows.map(originalRow)});
     }
     if(!citations.length)citations.push({...first,sample:true});
     return {title:siteName+' · '+day,body:table.map(r=>r.join('\t')).join('\n'),evidence,
      scope:day+' · 报表库 · '+(entry.complete?'已核对当前报表范围':'部分数据')+' · '+(table.length-1)+' 行',
      browserObservation:{supervised:true,siteId,siteRevision,siteName,observedAt:first.observedAt,snapshotId:first.snapshotId,
       tables:[table],batches,citations,quotes:citations.map(c=>table[c.row].join('\t'))}};
    });
    return [{day,complete:!!entry.complete,artifacts}];
   });
  });
 }

 function clear(){
  if(existsSync(filename))run(true,db=>Object.assign(db,blank()));
 }
 return {lookup,save,read,saveDay,days,clear};
}
