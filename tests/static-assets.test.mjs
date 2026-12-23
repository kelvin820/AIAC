import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile, readdir} from 'node:fs/promises';
import {mkdtemp, rm} from 'node:fs/promises';
import {join} from 'node:path';
import {CATALOG} from '../public/strength-catalog.js';
import {startServer} from './local-server.mjs';

test('the local server serves every module, model and picture the strength screens ask for', async () => {
  const dir = await mkdtemp(join(process.cwd(), 'data-test-assets-'));
  let server;
  try {
    server = await startServer(dir); const base = server.base;
    const modules = (await readdir('public')).filter(name => name.endsWith('.js')), wanted = new Set(modules.map(name => '/' + name));
    for (const name of modules) for (const [, path] of (await readFile('public/' + name, 'utf8')).matchAll(/from '\.(\/[^']+)'/g)) wanted.add(path);
    for (const path of ['/exercises.json', '/body/body.bin', '/body/body-mask.png', '/body/body-normal.webp', '/body/body-shade.webp', '/vendor/wasm/vision_wasm_internal.js', '/vendor/wasm/vision_wasm_internal.wasm', '/models/pose_landmarker_lite.task', ...Object.keys(CATALOG).map(id => `/thumbs/${id}.webp`)]) wanted.add(path);
    const failed = []; for (const path of wanted) { const r = await fetch(base + path); await r.arrayBuffer(); if (r.status !== 200 || /\.m?js$/.test(path) && !/javascript/.test(r.headers.get('content-type'))) failed.push(path); }
    assert.deepEqual(failed, []);
    const policy = (await fetch(base)).headers.get('content-security-policy'), hosted = JSON.parse(await readFile('vercel.json', 'utf8')).headers[0].headers.find(h => h.key === 'Content-Security-Policy').value;
    assert.equal(policy, hosted); assert.match(policy, /script-src 'self' 'wasm-unsafe-eval';/); assert.match(policy, /connect-src 'self';/);
  } finally { await server?.stop(); await rm(dir, {recursive:true, force:true}); }
});

test('pose detection stays pinned to the version without usage reporting, with the reviewed model', async () => {
  assert.equal(JSON.parse(await readFile('package.json', 'utf8')).dependencies['@mediapipe/tasks-vision'], '0.10.21');
  assert.equal(createHash('sha256').update(await readFile('public/models/pose_landmarker_lite.task')).digest('hex'), '59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a');
});
