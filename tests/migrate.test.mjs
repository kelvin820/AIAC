import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {PGlite} from '@electric-sql/pglite';
import {exportData,importData,importSql} from '../scripts/migrate/transfer.mjs';
import {initialState} from '../src/initial-state.mjs';
import {withPostgresState} from '../src/postgres-store.mjs';
import {withD1State} from '../src/d1-store.mjs';
import {openD1} from './d1-stand-in.mjs';

test('made-up data moves from Postgres and Blob to D1 and R2 unchanged, and never replaces data by accident', async () => {
  const folder = await mkdtemp(join(process.cwd(), 'data-test-migrate-')), postgres = new PGlite(), DB = await openD1(), uploaded = new Map();
  try {
    const pool = {async connect() { return {query:postgres.query.bind(postgres), release() {}}; }};
    await assert.rejects(postgres.query('SELECT 1 FROM aiac_state'));
    const state = initialState(); state.profile.name = "測試 O'Neil 😀; DROP TABLE x;\n-- 換行"; state.extraField = {kept:true};
    state.memories = Array.from({length:300}, (_, i) => ({id:'m' + i, text:"記憶'".repeat(200), confirmed:true, source:'user', at:'2026-12-01T00:00:00Z'}));
    await withPostgresState(pool, store => store.save(state));
    const bytes = Buffer.from('made-up fit'), hash = createHash('sha256').update(bytes).digest('hex');
    const blobs = {list:async () => [{pathname:`aiac/fit/${hash}.fit`}, {pathname:'aiac/fit/other.txt'}], read:async () => bytes};
    const manifest = await exportData({pool, blobs, folder});
    assert.equal(manifest.counts.記憶, 300); assert.deepEqual(manifest.fit, [hash]);
    await assert.rejects(exportData({pool, blobs, folder}), /已經有匯出的資料/);
    const wrangler = args => {
      if (args[0] === 'r2') { uploaded.set(args[3], args[5]); return ''; }
      const file = args.indexOf('--file');
      if (file > 0) { DB.sqlite.exec(sqlFile); return ''; }
      return JSON.stringify([{results:DB.sqlite.prepare(args.at(-1)).all()}]);
    };
    const sqlFile = importSql(await readFile(folder + '/state.json', 'utf8'));
    assert.ok(sqlFile.split(/(?<=\);)\n/).every(line => Buffer.byteLength(line) < 100_000));
    await importData({wrangler, folder, log() {}});
    assert.deepEqual((await withD1State(DB, store => store.get())).value, state);
    assert.deepEqual([...uploaded.keys()], [`aiac-fit/aiac/fit/${hash}.fit`]);
    await withD1State(DB, store => store.save({...state, profile:{...state.profile, name:'新網站'}}));
    await assert.rejects(importData({wrangler, folder, log() {}}), /已經有資料/);
    assert.equal((await withD1State(DB, store => store.get())).value.profile.name, '新網站');
    await importData({wrangler, folder, replace:true, log() {}});
    assert.equal((await withD1State(DB, store => store.get())).value.profile.name, state.profile.name);
    const kept = (await readdir(folder)).find(name => name.startsWith('before-import-')); assert.equal(JSON.parse(await readFile(join(folder, kept), 'utf8')).profile.name, '新網站');
    await writeFile(folder + '/state.json', '{}'); await assert.rejects(importData({wrangler, folder, replace:true, log() {}}), /和匯出時不同/);
  } finally { DB.close(); await postgres.close(); await rm(folder, {recursive:true, force:true}); }
});
