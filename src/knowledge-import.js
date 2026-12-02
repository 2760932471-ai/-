import {randomUUID} from 'node:crypto';
import {inspectTaskAttachment,taskAttachmentTypes} from '../public/task-attachment-content.js';
import {readPdfAttachment} from './task-attachment-pdf.js';

const fail=message=>{throw Object.assign(new Error(message),{status:400});};

// Use the same bounded readers as task attachments. Originals never become
// searchable by merely being uploaded: only extracted or supplied text does.
export async function inspectKnowledgeFile(input,{readPdf=readPdfAttachment}={}){
 const name=typeof input?.name==='string'?input.name.trim():'';
 if(!name||name.length>240)fail('文件名格式无效');
 const encoded=input?.base64;
 if(typeof encoded!=='string'||!encoded.length||encoded.length>44739244||encoded.length%4||!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))fail('文件内容无效，视频最大 32 MB');
 const bytes=Uint8Array.from(atob(encoded),character=>character.charCodeAt(0)),extension=name.split('.').at(-1).toLowerCase();
 const video=['mp4','webm'].includes(extension),text=['txt','md','markdown'].includes(extension);
 if(bytes.length>(video?32*1024*1024:text?256000:8*1024*1024))fail(video?'视频最大 32 MB':text?'TXT / Markdown 最大 256 KB':'图片、PDF、Office 和表格最大 8 MB');
 let content;
 if(video){
  const header=String.fromCharCode(...bytes.subarray(0,64));
  const valid=extension==='mp4'?header.slice(4,8)==='ftyp'&&/^(isom|iso[2-9]|mp4[12]|avc1|M4V |MSNV|dash)/.test(header.slice(8,12)):header.startsWith('\x1a\x45\xdf\xa3')&&header.includes('webm');
  if(!valid)fail('文件内容与所选视频格式不符');
  content={kind:'video',mime:'video/'+extension,text:'',readStatus:'original_only',readNote:'原视频已保存；仅检索手动填写的说明或字幕，不自动识别画面。'};
 }else{
  if(!Object.hasOwn(taskAttachmentTypes,extension))fail('支持 TXT、Markdown、PDF、DOCX、XLSX、CSV、图片和视频');
  content=await inspectTaskAttachment({name,bytes},{readPdf});
  if(content.kind==='image')content.readNote='原图已保存；仅检索手动填写的说明，不自动识别图片文字。';
 }
 return {text:content.text,media:{id:randomUUID(),name,mime:content.mime,bytes:bytes.length,kind:content.kind,readStatus:content.readStatus,readNote:content.readNote||'',extractedCharacters:content.text.length}};
}
