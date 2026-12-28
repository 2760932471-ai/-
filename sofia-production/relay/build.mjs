import {mkdirSync,writeFileSync,readFileSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
const path='dist/server/index.js',bundle=existsSync('client.zip')?readFileSync('client.zip'):null;
const digest=bundle?createHash('sha256').update(bundle).digest('hex'):'';
const source='const CLIENT='+JSON.stringify(bundle?.toString('base64')||'')+', BUILD='+JSON.stringify(digest)+';\n'+readFileSync('relay.mjs','utf8');
if(process.argv.includes('--check')){
 if(readFileSync(path,'utf8')!==source)throw Error('rebuild relay');
}else{mkdirSync('dist/server',{recursive:true});writeFileSync(path,source)}
console.log('Checked relay',source.length,'bytes',digest.slice(0,12));
