import {existsSync,realpathSync} from 'node:fs';
import {join} from 'node:path';
import {openRuntimeStorage} from '../src/runtime/storage.js';

const [cmd,root,...extra]=process.argv.slice(2);
if(!['verify','sqlite','shadow'].includes(cmd)||!root||extra.length)
 throw Error('用法为 node scripts/runtime-storage.mjs verify|sqlite|shadow 空间数据目录。请先停服。');
const dir=realpathSync(root);
if(!existsSync(join(dir,'platform.json'))||!existsSync(join(dir,'runtime.sqlite')))
 throw Error('请先让新服务用原平台文件建立旁路快照，再停服对账。');
const store=openRuntimeStorage(dir,{offline:true});
try{
 const result=cmd==='verify'?store.verify():store.switchMode(cmd);
 console.log(JSON.stringify(result,null,2));
}finally{store.close();}
