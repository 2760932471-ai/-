export function readBusinessTable(raw,{maxRows=200,maxChars=80000,keepEmptyRecords=false}={}){
 if(typeof raw!=='string'||!raw.trim()||raw.length>maxChars)throw new Error('请提供不超过 '+maxChars+' 字符的 CSV');
 const text=raw.replace(/^\uFEFF/,'');
 const rows=[];
 let row=[],cell='',quoted=false,closed=false;
 function finishRow(){
  row.push(cell.trim());
  if(row.some(Boolean)||keepEmptyRecords&&(row.length>1||closed))rows.push(row);
  row=[];cell='';closed=false;
 }
 for(let i=0;i<text.length;i++){
  const ch=text[i];
  if(quoted){
   if(ch!=='"')cell+=ch;
   else if(text[i+1]==='"'){cell+='"';i++;}
   else{quoted=false;closed=true;}
  }else if(ch==='"'){
   if(cell||closed)throw new Error('CSV 引号格式错误');
   quoted=true;
  }else if(ch===','){
   row.push(cell.trim());cell='';closed=false;
  }else if(ch==='\n'||ch==='\r'){
   finishRow();
   if(ch==='\r'&&text[i+1]==='\n')i++;
  }else{
   if(closed&&ch.trim())throw new Error('CSV 闭合引号后只能是分隔符');
   cell+=ch;
  }
 }
 if(quoted)throw new Error('CSV 引号未闭合');
 finishRow();
 if(!rows.length||rows.length>maxRows+1)throw new Error('CSV 需要表头，最多可导入 '+maxRows+' 条数据');
 const header=rows.shift();
 if(new Set(header).size!==header.length||header.length>30)throw new Error('CSV 表头重复或过多');
 for(const [i,values] of rows.entries()){
  if(values.length!==header.length)throw new Error(`第 ${i+2} 行列数与表头不同`);
 }
 return {header,rows};
}

export function readAudienceRecords(text){
 const {header,rows}=readBusinessTable(text,{maxRows:2000,maxChars:100000});
 const aliases=new Map([['脱敏编号','id'],['标签','tags'],['可触达','contactable'],['id','id'],['tags','tags'],['contactable','contactable']]);
 const columns=header.map(name=>aliases.get(name.toLowerCase()));
 if(columns.includes(undefined)||new Set(columns).size!==columns.length||!columns.includes('id')||!columns.includes('tags')){
  throw new Error('请仅保留「脱敏编号、标签、可触达」三列，其中可触达可以省略。');
 }
 return rows.map((values,index)=>{
  const cell=name=>values[columns.indexOf(name)]||'';
  const id=cell('id'),tags=cell('tags').split(/[|｜]/u).map(value=>value.trim()).filter(Boolean);
  const allowed=cell('contactable').toLowerCase();
  if(!allowed)return {id,tags};
  if(!['是','否','true','false'].includes(allowed))throw new Error('第 '+(index+2)+' 行的可触达应为「是」「否」或空白。');
  return {id,tags,contactable:allowed==='是'||allowed==='true'};
 });
}
