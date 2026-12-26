// node scripts/migrate/import-cloudflare.mjs [--remote] [--replace] [--skip-fit]
// Without --remote it writes to the test database on this computer. Steps: docs/CLOUDFLARE.md
import {spawnSync} from 'node:child_process';
import {importData} from './transfer.mjs';
const has=name=>process.argv.includes(name),where=has('--remote')?'--remote':'--local';
function wrangler(args){
  const quoted=args.map(arg=>/^[\w./:-]+$/.test(arg)?arg:`"${arg}"`).join(' ');
  const result=spawnSync('npx --yes wrangler@4.177.0 '+quoted,{shell:true,encoding:'utf8',maxBuffer:256*1024*1024,env:{...process.env,WRANGLER_HIDE_BANNER:'true'}});
  if(result.status!==0)throw Error(`Cloudflare 指令失敗：wrangler ${args.slice(0,3).join(' ')}\n${result.stderr||result.stdout}`);
  return result.stdout;
}
try{
  const manifest=await importData({wrangler,where,replace:has('--replace'),skipFit:has('--skip-fit')});
  console.log(where==='--remote'?'已匯入正式網站，讀回內容和舊資料一致。':'已匯入這台電腦的測試資料庫，讀回內容一致。');console.table(manifest.counts);
}catch(error){console.error(error.message);process.exitCode=1;}
