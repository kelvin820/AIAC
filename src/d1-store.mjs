import {randomUUID} from 'node:crypto';
import {initialState} from './initial-state.mjs';

// One owner's state as JSON, split over rows because D1 limits a value to 2 MB.
// 400,000 UTF-16 units are at most 1.2 MB of UTF-8.
export const PART_LENGTH = 400_000;
// Longer than the slowest request (a 90-second coach call), so a crashed request frees the lock by itself.
export const LOCK_MS = 150_000;

export function splitState(text, length = PART_LENGTH) {
  const parts = [];
  for (let start = 0; start < text.length;) {
    let end = Math.min(start + length, text.length);
    // Keep both halves of an emoji in the same row.
    if (end < text.length && text.charCodeAt(end - 1) >= 0xD800 && text.charCodeAt(end - 1) <= 0xDBFF) end--;
    parts.push(text.slice(start, end));
    start = end;
  }
  return parts;
}

// D1 has no interactive transactions. A lock row lets one request work at a time (others get "busy"),
// and every save is one batch that only writes while this request still holds the lock.
export async function withD1State(db, run, {now = Date.now} = {}) {
  const holder = randomUUID();
  const lock = await db.prepare(`INSERT INTO aiac_lock (id, holder, expires_at) VALUES (1, ?1, ?2)
    ON CONFLICT (id) DO UPDATE SET holder = excluded.holder, expires_at = excluded.expires_at WHERE aiac_lock.expires_at <= ?3`)
    .bind(holder, now() + LOCK_MS, now()).run();
  if (lock.meta.changes !== 1) return {busy:true};
  // The application answers some errors itself, so remember a failed read or write and report it as a storage failure.
  let failed = null;
  const guard = work => work().catch(error => { failed = error; throw error; });
  const mine = 'EXISTS (SELECT 1 FROM aiac_lock WHERE id = 1 AND holder = ?1)';
  const store = {
    get:() => guard(async () => {
      const {results} = await db.prepare('SELECT payload FROM aiac_state ORDER BY part').all();
      return results.length ? JSON.parse(results.map(row => row.payload).join('')) : initialState();
    }),
    save:next => guard(async () => {
      const at = new Date(now()).toISOString();
      const written = await db.batch([
        db.prepare(`DELETE FROM aiac_state WHERE ${mine}`).bind(holder),
        ...splitState(JSON.stringify(next)).map((payload, part) =>
          db.prepare(`INSERT INTO aiac_state (part, payload, updated_at) SELECT ?2, ?3, ?4 WHERE ${mine}`).bind(holder, part, payload, at)),
      ]);
      if (written.at(-1).meta.changes !== 1) throw Error('D1 lock expired before saving.');
      return structuredClone(next);
    }),
  };
  try {
    const value = await run(store);
    if (failed) throw failed;
    return {value};
  } finally {
    await db.prepare('DELETE FROM aiac_lock WHERE id = 1 AND holder = ?1').bind(holder).run().catch(() => {});
  }
}
