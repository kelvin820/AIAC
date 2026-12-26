// Moving the owner's data from Vercel (Neon + private Blob) to Cloudflare (D1 + R2).
// The two command files next to this one only read settings and call these functions.
import {createHash} from 'node:crypto';
import {mkdir,readFile,readdir,writeFile} from 'node:fs/promises';
import {exportBackup,restoreBackup} from '../../src/backup.mjs';
import {initialState} from '../../src/initial-state.mjs';
import {splitState} from '../../src/d1-store.mjs';

export const FOLDER='migration-data';
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
const check=(condition,message)=>{if(!condition)throw Error(message);};

export function counts(state){
  return {活動:state.activities?.length??0,肌力紀錄:state.strength?.logs?.length??0,健康紀錄:state.wellness?.length??0,目標:state.goals?.length??0,
    訓練計畫:state.trainingPlans?.length??0,對話:state.messages?.length??0,記憶:state.memories?.length??0,壺鈴紀錄:state.kettlebell?.sessions?.length??0};
}

// blobs is null when there is no Blob token: {list():[{pathname,url}], read(blob):bytes}
export async function exportData({pool,blobs,folder=FOLDER}){
  const client=await pool.connect();let row;
  try{
    // The old database is only read.
    await client.query('BEGIN TRANSACTION READ ONLY');
    row=(await client.query('SELECT payload, updated_at FROM aiac_state WHERE id = 1')).rows[0];
    await client.query('ROLLBACK');
  }finally{client.release();}
  check(row,'舊資料庫沒有 AIAC 資料，不需要搬。');
  await mkdir(folder+'/fit',{recursive:true});
  check(!(await readdir(folder)).includes('state.json'),`${folder} 已經有匯出的資料。請先改名或移走，避免蓋掉。`);
  const text=JSON.stringify(row.payload),fit=[];
  for(const blob of blobs?await blobs.list():[]){
    const hash=/([a-f0-9]{64})\.fit$/.exec(blob.pathname)?.[1];if(!hash)continue;
    const bytes=Buffer.from(await blobs.read(blob));
    check(sha256(bytes)===hash,`FIT 檔案 ${hash.slice(0,12)}… 內容不符，已停止。`);
    await writeFile(`${folder}/fit/${hash}.fit`,bytes);fit.push(hash);
  }
  const manifest={format:'aiac-migration',version:1,exportedAt:new Date().toISOString(),stateUpdatedAt:new Date(row.updated_at).toISOString(),
    stateSha256:sha256(text),fitChecked:Boolean(blobs),fit,counts:counts(row.payload)};
  await writeFile(folder+'/state.json',text);await writeFile(folder+'/manifest.json',JSON.stringify(manifest,null,2));
  return manifest;
}

export async function readExport(folder=FOLDER){
  const manifest=JSON.parse(await readFile(folder+'/manifest.json','utf8')),text=await readFile(folder+'/state.json','utf8');
  check(manifest.format==='aiac-migration'&&manifest.version===1,'匯出資料的版本不正確。');
  check(sha256(text)===manifest.stateSha256,'state.json 和匯出時不同，已停止。請重新匯出。');
  const state=JSON.parse(text);
  // The same checks as restoring a backup on the site.
  restoreBackup(initialState(),exportBackup(state));
  for(const hash of manifest.fit)check(sha256(await readFile(`${folder}/fit/${hash}.fit`))===hash,`FIT 檔案 ${hash.slice(0,12)}… 內容不符，已停止。`);
  return {manifest,text,state};
}

// D1 accepts SQL statements up to 100 KB in a file, so these rows are smaller than the ones the site writes. The site reads any size.
export function importSql(text,at=new Date().toISOString()){
  let length=24_000;
  for(;;){
    const lines=splitState(text,length).map((payload,part)=>`INSERT INTO aiac_state (part, payload, updated_at) VALUES (${part}, '${payload.replaceAll("'","''")}', '${at}');`);
    if(lines.every(line=>Buffer.byteLength(line)<95_000))return ['DELETE FROM aiac_state;',...lines,''].join('\n');
    length=Math.floor(length/2);
  }
}

// wrangler(args) runs one command and returns its output.
export async function importData({wrangler,database='aiac',bucket='aiac-fit',where='--local',replace=false,skipFit=false,folder=FOLDER,log=console.log}){
  const {manifest,text}=await readExport(folder);
  const read=()=>JSON.parse(wrangler(['d1','execute',database,where,'--json','--command','SELECT payload FROM aiac_state ORDER BY part']))[0].results.map(row=>row.payload).join('');
  const before=read();
  if(before){
    check(replace,'新網站已經有資料，沒有匯入。確定要用舊資料取代時，加上 --replace（會先備份新網站現有的資料）。');
    const saved=`${folder}/before-import-${Date.now()}.json`;await writeFile(saved,before);log(`新網站原本的資料已備份到 ${saved}`);
  }
  // Files first: an activity never points to a file that is missing because of a failed upload.
  if(!skipFit)for(const [i,hash] of manifest.fit.entries()){
    wrangler(['r2','object','put',`${bucket}/aiac/fit/${hash}.fit`,'--file',`${folder}/fit/${hash}.fit`,'--content-type','application/octet-stream',where]);log(`FIT ${i+1}/${manifest.fit.length}`);
  }
  await writeFile(folder+'/import.sql',importSql(text));
  wrangler(['d1','execute',database,where,'--yes','--file',folder+'/import.sql']);
  check(sha256(read())===manifest.stateSha256,'匯入後讀回的內容和舊資料不同，請不要使用新網站，並回報這個訊息。');
  return manifest;
}
