// node --env-file=.env.migration scripts/migrate/export-vercel.mjs
// Reads the old database and private files, writes migration-data/. Nothing on Vercel is changed. Steps: docs/CLOUDFLARE.md
import pg from 'pg';
import {get,list} from '@vercel/blob';
import {FOLDER,exportData} from './transfer.mjs';
const {DATABASE_URL,BLOB_READ_WRITE_TOKEN:token}=process.env;
if(!DATABASE_URL){console.error('缺少 DATABASE_URL。請依 docs/CLOUDFLARE.md 建立 .env.migration。');process.exit(1);}
const pool=new pg.Pool({connectionString:DATABASE_URL,max:1,connectionTimeoutMillis:15000});
const blobs=token?{
  async list(){const all=[];let cursor;do{const page=await list({token,prefix:'aiac/fit/',cursor});all.push(...page.blobs);cursor=page.hasMore?page.cursor:undefined;}while(cursor);return all;},
  async read(blob){const file=await get(blob.pathname,{token,access:'private',useCache:false});return new Response(file.stream).arrayBuffer();}
}:null;
try{
  const manifest=await exportData({pool,blobs});
  console.log(`已匯出到 ${FOLDER}/（含個人健康資料，不要上傳或分享）`);console.table(manifest.counts);
  console.log(blobs?`FIT 檔案 ${manifest.fit.length} 個`:'沒有 BLOB_READ_WRITE_TOKEN，這次沒有檢查 FIT 檔案。');
}catch(error){console.error('匯出失敗：'+error.message);process.exitCode=1;}
finally{await pool.end();}
