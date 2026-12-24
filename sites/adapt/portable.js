import {sha256} from '@noble/hashes/sha256';
import {md5} from '@noble/hashes/legacy';
import {hmac} from '@noble/hashes/hmac';
import {zlibSync,unzlibSync} from 'fflate';
import isDeepStrictEqual from 'fast-deep-equal';
import path from 'path-browserify';
import {isIP,requireAllowedHost} from '../src/site-http.js';
import {Buffer} from 'buffer';
export {Buffer, isIP, isDeepStrictEqual};
export const process={env:__vars,platform:'worker',cwd:()=>'/studio'};
export const fetch=async(input,init={})=>{
 const url=requireAllowedHost(input instanceof Request?input.url:input);
 await __files.checkpoint();
 const res=await globalThis.fetch(input instanceof Request?input:url.href,{...init,redirect:'manual'});
 if(res.status>=300&&res.status<400)throw Error('站点不允许外部接口重定向。');
 return res;
};
export const randomUUID=()=>globalThis.crypto.randomUUID();
const algo=name=>{if(name==='sha256')return sha256;if(name==='md5')return md5;throw Error('不支持的摘要算法');};
function stream(hash){return {update(value,enc){hash.update(typeof value==='string'?Buffer.from(value,enc):value);return this},digest(enc){const b=Buffer.from(hash.digest());return enc?b.toString(enc):b}}}
export function createHash(name){return stream(algo(name).create())}
export function createHmac(name,k){return stream(hmac.create(algo(name),k))}
export const deflateSync=b=>Buffer.from(zlibSync(b));
export const inflateSync=(b,{maxOutputLength})=>{const data=unzlibSync(b,{out:new Uint8Array(maxOutputLength+1)});if(data.length>maxOutputLength)throw Error('图片大小超限');return Buffer.from(data)};
export function crc32(b){let c=0xffffffff;for(const x of b){c^=x;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0)}return (c^0xffffffff)>>>0}
export const lookup=async()=>{throw Error('托管站点未提供本机浏览器的域名解析。')};
export class AsyncLocalStorage{
 getStore(){return undefined}
 run(_value,act){return act()}
}
const norm=p=>path.resolve('/',p);
export const isAbsolute=path.isAbsolute, join=path.join;
export default path;
const asText=(b,opts)=>((typeof opts==='string'?opts:opts?.encoding)?b.toString(typeof opts==='string'?opts:opts.encoding):b);
export const readFileSync=(p,opts)=>asText(Buffer.from(__files.read(norm(p))),opts);
export const writeFileSync=(p,c,opts)=>__files.put(norm(p),typeof c==='string'?c:Buffer.from(c),opts);
export const existsSync=p=>__files.exists(norm(p));
export const renameSync=(p,q)=>__files.move(norm(p),norm(q));
export const mkdirSync=p=>__files.mkdir(norm(p));
export const chmodSync=()=>{};
export const statSync=(p,opts)=>__files.stat(norm(p),opts);
export const lstatSync=statSync;
export const rmSync=(p,opts)=>__files.remove(norm(p),opts);
export const unlinkSync=p=>rmSync(p);
export const mkdir=async p=>mkdirSync(p);
export const readFile=async(p,opts)=>asText(Buffer.from(await __files.load(norm(p))),opts);
export const writeFile=async(p,c,o)=>writeFileSync(p,c,o);
export const rename=async(p,q)=>renameSync(p,q);
export const rm=async(p,o)=>rmSync(p,o);
export const codexEnvironment=()=>({enabled:false,sdkInstalled:false,host:'站点'});
export const codexImageStatus=()=>({installed:false,enabled:false});
export async function callLocalCodex(){throw Error('站点无法调用本机 Codex 进程，请配置经授权的 HTTPS 模型。')}
export const runCodexImage=callLocalCodex;
export async function readPdfAttachment(){return {text:'',readStatus:'original_only',readNote:'已保存 PDF 原文件。站点未提供本机文字提取程序，可另附文字版。'}}

export const setTimeout=(ms=0,value)=>new Promise(resolve=>globalThis.setTimeout(resolve,ms,value));
