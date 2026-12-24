import {build} from 'esbuild';
import {createHash} from 'node:crypto';
import {cp,mkdir,readdir,readFile,writeFile,copyFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
await mkdir('dist/assets',{recursive:true});
await mkdir('dist/vendor',{recursive:true});
for(const asset of ['leaflet.js','leaflet.css'])await copyFile('node_modules/leaflet/dist/'+asset,'dist/vendor/'+asset);
const cloud=process.argv.includes('--cloud');
const html=(await readFile('public/index.html','utf8')).replaceAll('src="/','src="./').replaceAll('href="/style.css"','href="./style.css"').replaceAll('href="/"','href="./"').replace('LOCAL PROTOTYPE · M1',cloud?'CLOUD · PRIVATE PREVIEW':'BROWSER DEMO · PREVIEW').replace('</head>','<link rel="manifest" href="./manifest.webmanifest"><link rel="icon" href="./assets/app/icon-192.png"><link rel="apple-touch-icon" href="./assets/app/apple-touch-icon.png"><meta name="theme-color" content="#0E1312"><meta name="apple-mobile-web-app-title" content="AIAC"></head>');
await writeFile('dist/index.html',html);await writeFile('dist/.nojekyll','');
await copyFile('public/style.css','dist/style.css');await copyFile('public/assets/author-mark.svg','dist/assets/author-mark.svg');await mkdir('dist/assets/fonts',{recursive:true});for(const font of ['archivo-latin.woff2','Archivo-OFL.txt'])await copyFile('public/assets/fonts/'+font,'dist/assets/fonts/'+font);
await build({entryPoints:[cloud?'scripts/cloud-entry.mjs':'scripts/demo-entry.mjs'],bundle:true,format:'esm',platform:'browser',target:['es2022'],outfile:'dist/app.js',minify:true,legalComments:'eof'});
await copyFile('node_modules/three/LICENSE','dist/vendor/three-LICENSE');
// The Three.js viewer is requested only when a movement guide is opened.
for(const name of ['body','thumbs','models'])await cp('public/'+name,'dist/'+name,{recursive:true});
// Pose detection is self-hosted and requested only when the user opens the camera.
await mkdir('dist/vendor/wasm',{recursive:true});
for(const file of ['vision_bundle.mjs','wasm/vision_wasm_internal.js','wasm/vision_wasm_internal.wasm'])await copyFile('node_modules/@mediapipe/tasks-vision/'+file,'dist/vendor/'+file);
await build({entryPoints:['public/pose-ui.js'],bundle:true,format:'esm',platform:'browser',target:['es2022'],outfile:'dist/pose-ui.js',minify:true,external:['./vendor/vision_bundle.mjs']});
await copyFile('public/exercises.json','dist/exercises.json');
await build({entryPoints:['public/kettlebell-demo.js','public/strength-demo.js'],bundle:true,format:'esm',platform:'browser',target:['es2022'],outdir:'dist',minify:true,legalComments:'eof',plugins:[{
 name:'three-vendor',setup(build){build.onResolve({filter:/^\.\/vendor\/three\.module\.js$/},()=>({path:fileURLToPath(import.meta.resolve('three'))}));}
}]});
// Home-screen app. The offline list holds what training needs; the camera files (about 15 MB) stay online only.
await copyFile('scripts/app/manifest.webmanifest','dist/manifest.webmanifest');await cp('scripts/app/icons','dist/assets/app',{recursive:true});
const inside=async folder=>(await readdir('public/'+folder)).map(name=>folder+'/'+name);
const offline=['','app.js','style.css','strength-demo.js','exercises.json','manifest.webmanifest','vendor/leaflet.js','vendor/leaflet.css','assets/author-mark.svg','assets/fonts/archivo-latin.woff2','assets/app/icon-192.png',...await inside('body'),...await inside('thumbs')];
const files=await Promise.all(offline.map(async path=>[path,createHash('sha256').update(await readFile('dist/'+(path||'index.html'))).digest('hex').slice(0,16)]));
await writeFile('dist/sw.js',(await readFile('scripts/app/sw.js','utf8')).replace('__FILES__',()=>JSON.stringify(files)));
console.log(cloud?'Cloud frontend ready in dist/ · Credentials and state stay in the API.':'Browser demo ready in dist/ · No server keys, data or LLM calls included.');
