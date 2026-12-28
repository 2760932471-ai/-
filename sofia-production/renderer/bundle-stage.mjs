// Optional offline developer build. Reuses the gallery's pinned dependencies.
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const modules=resolve(process.argv[2]||'node_modules');
const esbuild=createRequire(import.meta.url)(resolve(modules,'esbuild'));
if(JSON.parse(readFileSync(resolve(modules,'three/package.json'))).version!=='0.180.0'||esbuild.version!=='0.25.12')throw Error('use Three.js 0.180.0 and esbuild 0.25.12');
const key=createHash('sha256').update(readFileSync('studio/inspect-model.js')).update(readFileSync('studio/shot-preview.js')).digest('hex');
const script=esbuild.buildSync({entryPoints:['studio/shot-preview.js'],bundle:true,format:'esm',minify:true,
 write:false,nodePaths:[modules],legalComments:'inline',target:'es2022'}).outputFiles[0].text;
mkdirSync('vendor',{recursive:true});
// Strip end-of-line padding in Three's bundled GLSL, preserving all newlines.
writeFileSync('vendor/shot-stage.js','// source '+key+'\n'+script.replace(/[ \t]+$/gm,''));
