import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp, rm, writeFile} from 'node:fs/promises';
import {once} from 'node:events';
import {join} from 'node:path';
import {freePort, startServer} from './local-server.mjs';

test('a taken port is swapped for a free one, and a server that cannot start fails with its reason', async () => {
  const dir = await mkdtemp(join(process.cwd(), 'data-test-server-')), busy = createServer().listen(0, '127.0.0.1'); await once(busy, 'listening');
  const taken = busy.address().port;
  try {
    let picks = 0; const server = await startServer(dir, {}, {pick:() => picks++ ? freePort() : taken});
    try { assert.equal(picks, 2); assert.notEqual(server.port, taken); assert.equal((await fetch(server.base + '/api/state')).status, 200); } finally { await server.stop(); }
    await assert.rejects(startServer(dir, {}, {pick:() => taken, tries:2}), /EADDRINUSE/);
    const file = join(dir, 'not-a-folder'); await writeFile(file, ''); await assert.rejects(startServer(file), /did not start.*closed/);
  } finally { await new Promise(done => busy.close(done)); await rm(dir, {recursive:true, force:true}); }
});
