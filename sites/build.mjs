import {build} from 'esbuild';
import {resolve,extname} from 'node:path';
import {gzipSync} from 'node:zlib';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
const dir=fileURLToPath(new URL('.',import.meta.url)),root=resolve(dir,'..');
const stage=fs.mkdtempSync(resolve(dir,'.build-'));
const check=process.argv.includes('--check');
function copy(src,rel){fs.cpSync(resolve(src,rel),resolve(stage,rel),{recursive:true})}
function part(source,from,to){
 const i=source.indexOf(from),j=source.indexOf(to,i+1);
 if(i<0||j<0)throw Error('请先核对路由边界 '+from);
 return source.slice(i,j);
}
try{
 process.chdir(stage);
 for(const f of ['src','public','browser-connector'])copy(root,f);
 for(const f of ['adapt','checks'])copy(dir,f);
 copy(resolve(dir,'ports'),'src');
 execFileSync('patch',['--batch','--fuzz=0','-p1','-i',resolve(dir,'ports/worker.patch')],{stdio:'inherit'});
 const server=fs.readFileSync('src/server.js','utf8');
 const workspace=part(server,"    if(url.pathname==='/api/workspaces'","    const recordChange");
 const common=part(server,'    const recordChange',"    if(url.pathname==='/api/browser-sessions')");
 const browser=`    if(url.pathname==='/api/browser-sessions'){
       if(req.method!=='POST'||!req.headers['x-workspace-id'])return json(res,403,{error:message});
       const cmd=await body(req,4096);
       if(!['status','addSite','removeSite','editSite','restoreSite','clear'].includes(cmd?.action))return json(res,409,{error:message});
       return json(res,200,await platform.browserSession(cmd,operator(req).id));
     }
`;
 const application=part(server,"    if(url.pathname.startsWith('/api/operations/initiative')","    const files =");
 const adapter=fs.readFileSync('adapt/main.js','utf8').replace('/* WORKSPACE_ROUTES */',()=>workspace).replace('/* APPLICATION_ROUTES */',()=>common+browser+application);
 fs.writeFileSync('adapt/main.js',adapter);
const portable=resolve('adapt/portable.js');
const code=(await build({absWorkingDir:stage,entryPoints:['adapt/main.js'],format:'cjs',platform:'browser',target:'es2022',bundle:true,write:false,charset:'utf8',legalComments:'none',minify:!process.env.DEBUG_BUILD,inject:[resolve('adapt/inject.js')],plugins:[{name:'sites',setup(b){
 b.onResolve({filter:/^node:|\/(?:task-attachment-pdf|codex-image|codex-local)\.js$/},args=>({path:portable}));
}}]})).outputFiles[0].text;
const loader='function createRuntime(__files,__vars){const module={exports:{}};\n'+code+'\nreturn module.exports;}\n';
const assets={};
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.zip':'application/zip','.svg':'image/svg+xml','.png':'image/png'};
const add=(p,ext,bytes)=>{if(!mime[ext])throw Error(p);assets[p]=[mime[ext],gzipSync(bytes,{level:9}).toString('base64')]};
for(const f of fs.readdirSync('public')){
 if(['report-computer.zip','product-demo.png'].includes(f))continue;
 let bytes=fs.readFileSync('public/'+f);
 if(f==='app.js'){
  const raw=String(bytes);
  bytes=raw.replace(/const health=await api\('health'\);if\(!canEnter\(health\)\)return;const (\[agents,goals,runs,[^\]]+\])=await Promise\.all\(\[api\('agents'\).*?api\('connectors'\)\]\);/,"const {health,items}=await api('site/overview');if(!canEnter(health))return;const $1=items;")
   .replace("initializeSelects();await refresh();setInterval(refresh,1800);",fs.readFileSync('adapt/tick.js','utf8'))
   .replace("$('#connection-state').textContent='服务已连接';","$('#connection-state').textContent='私有站点 · 已连接';$('#connection-state').title='仅在当前工作空间的工作台打开时推进任务。外部模型需另行配置。';")
   .replace('请确认服务已启动，页面将自动重试。','请确认已登录私有站点。连接恢复后页面会自动刷新。');
  if(!bytes.includes("api('site/overview')")||!bytes.includes("api('site/pump'"))throw Error('refresh hook failed');
  fs.writeFileSync('checks/app-edited.js',bytes);
 }
 add('/'+f,extname(f),bytes);
}
add('/demo/muyaju','.html',fs.readFileSync(resolve(root,'deliverables/muyaju-selection-demo.html')));
const worker=loader+'const assets='+JSON.stringify(assets)+';\n'+fs.readFileSync('adapt/worker.js','utf8');
console.log('JS',Buffer.byteLength(code),'worker',Buffer.byteLength(worker),'compressed',gzipSync(worker).length,'assets',Object.keys(assets).length);
fs.mkdirSync(resolve(dir,'dist/server'),{recursive:true});
fs.writeFileSync(resolve(dir,'dist/server/index.js'),worker);
const file=resolve(dir,'.openai/hosting.json');
if(fs.existsSync(file)){
 const manifest=JSON.parse(fs.readFileSync(file));
 if(!manifest.project_id||manifest.static||manifest.r2!=='BUCKET')throw Error('站点配置无效，请检查项目和 BUCKET。');
 fs.mkdirSync(resolve(dir,'dist/.openai'),{recursive:true});
 fs.copyFileSync(file,resolve(dir,'dist/.openai/hosting.json'));
}
if(check){
 const run=args=>execFileSync(process.execPath,args,{cwd:stage,env:{PATH:process.env.PATH},stdio:'inherit'});
 run(['--check','checks/app-edited.js']);
 run(['--check',resolve(dir,'dist/server/index.js')]);
 run(['--test',...fs.readdirSync('checks').filter(x=>x.endsWith('.case.mjs')).map(x=>'checks/'+x)]);
}
}finally{process.chdir(dir);fs.rmSync(stage,{recursive:true,force:true})}
