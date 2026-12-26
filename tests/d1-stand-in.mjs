// Cloudflare D1's interface on top of Node's own SQLite, so the tests need no Cloudflare account or extra packages.
import {readFile} from 'node:fs/promises';
import {DatabaseSync} from 'node:sqlite';

export async function openD1() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(await readFile(new URL('../worker/migrations/0001_state.sql', import.meta.url), 'utf8'));
  const prepare = (sql, values = []) => ({
    bind:(...next) => prepare(sql, next),
    all:async () => ({results:sqlite.prepare(sql).all(...values)}),
    run:async () => ({meta:{changes:Number(sqlite.prepare(sql).run(...values).changes)}}),
  });
  return {
    sqlite, prepare:sql => prepare(sql),
    async batch(statements) {
      sqlite.exec('BEGIN');
      try { const results = []; for (const statement of statements) results.push(await statement.run()); sqlite.exec('COMMIT'); return results; }
      catch (error) { sqlite.exec('ROLLBACK'); throw error; }
    },
    close:() => sqlite.close(),
  };
}

export function openR2() {
  const files = new Map();
  return {
    files,
    async get(key) { const bytes = files.get(key); return bytes ? {arrayBuffer:async () => new Uint8Array(bytes).buffer} : null; },
    async put(key, bytes) { files.set(key, Buffer.from(bytes)); },
    async list({prefix, limit}) { return {objects:[...files.keys()].filter(key => key.startsWith(prefix)).slice(0, limit).map(key => ({key}))}; },
    async delete(keys) { for (const key of keys) files.delete(key); },
  };
}
