// Builds the files for Cloudflare: the private app at / and the browser-only demo at /demo/.
import {execFileSync} from 'node:child_process';
import {readdir,rm,writeFile} from 'node:fs/promises';
import {PREVIEW_HEADERS,SECURITY_HEADERS,TRANSPORT_HEADERS} from '../src/security-headers.mjs';
const out='dist-cloudflare';
// Start empty so nothing left over from an earlier build is published. Restart `wrangler dev` after a build.
for(const name of await readdir(out).catch(()=>[]))await rm(`${out}/${name}`,{recursive:true,force:true});
const build=(...args)=>execFileSync(process.execPath,['scripts/build-demo.mjs',...args],{stdio:'inherit'});
build('--cloud',`--out=${out}`,'--demo=/demo/');
build(`--out=${out}/demo`,'--cache=aiac-demo-files');
for(const folder of [out,`${out}/demo`])await rm(`${folder}/.nojekyll`);
const lines=headers=>Object.entries(headers).map(([name,value])=>`  ${name}: ${value}`).join('\n');
// no-transform keeps Cloudflare from adding its analytics script to the pages. The policy above would block that script,
// and the offline app compares each file with its build, so a changed page could never be saved to the phone.
const page=lines({'Cache-Control':'public, max-age=0, must-revalidate, no-transform'});
await writeFile(`${out}/_headers`,`/*\n${lines({...SECURITY_HEADERS,...TRANSPORT_HEADERS,...PREVIEW_HEADERS})}\n${['/','/demo/'].map(path=>`${path}\n${page}\n`).join('')}`);
console.log(`Cloudflare files ready in ${out}/`);
