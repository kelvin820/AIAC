import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const hash = text => createHash('sha256').update(text).digest('hex').slice(0, 16), ROOT = 'https://example.test/AIAC/';
async function worker(site, listed, stored = new Map()) {
  const on = {}, cache = {match:async k => stored.get(k)?.clone(), put:async (k, r) => void stored.set(k, r), keys:async () => [...stored.keys()].map(url => ({url})), delete:async r => stored.delete(r.url)};
  const self = {location:{href:ROOT + 'sw.js'}, addEventListener:(name, fn) => { on[name] = fn; }, skipWaiting:() => { self.skipped = true; }};
  const fetched = [], fetch = async url => { const path = String(url.url ?? url).slice(ROOT.length); fetched.push(path); return site[path] === undefined ? new Response('', {status:404}) : new Response(site[path]); };
  vm.runInNewContext((await readFile('scripts/app/sw.js', 'utf8')).replace('__FILES__', () => JSON.stringify(listed)), {self, caches:{open:async () => cache}, fetch, crypto, Response, URL, Error});
  const run = name => { let work; on[name]({waitUntil:p => { work = p; }}); return work; };
  const ask = (url, method = 'GET') => { let answer; on.fetch({request:{url, method}, respondWith:p => { answer = p; }}); return answer; };
  return {run, ask, stored, fetched, self, on};
}
const list = site => Object.entries(site).map(([path, text]) => [path, hash(text)]);

test('the app opens from saved files, and the API is never answered by the worker', async () => {
  const site = {'':'<html>', 'app.js':'one'}, w = await worker(site, list(site)); await w.run('install');
  assert.equal(await (await w.ask(ROOT)).text(), '<html>'); assert.equal(await (await w.ask(ROOT + 'app.js')).text(), 'one');
  for (const [url, method] of [[ROOT + 'api/state'], ['https://example.test/api/state'], ['https://example.test/OTHER/app.js'], [ROOT + 'models/pose_landmarker_lite.task'], [ROOT + 'app.js', 'POST']]) assert.equal(w.ask(url, method), undefined, url);
});

test('an update reuses unchanged files, waits for the user, then clears old ones', async () => {
  const old = {'':'<html>', 'app.js':'one'}, first = await worker(old, list(old)); await first.run('install'); const other = 'https://example.test/other'; 
  const next = {'':'<html>', 'app.js':'two'}, w = await worker(next, list(next), first.stored); await w.run('install');
  assert.deepEqual(w.fetched, ['app.js']); assert.equal(await (await first.ask(ROOT + 'app.js')).text(), 'one'); assert.ok(!w.self.skipped);
  w.on.message({data:other}); assert.ok(!w.self.skipped); w.on.message({data:'use-new-version'}); assert.ok(w.self.skipped);
  await w.run('activate'); assert.equal(w.stored.size, 2); assert.equal(await (await w.ask(ROOT + 'app.js')).text(), 'two');
});

test('a half-finished deployment is refused, so the old version stays', async () => {
  const w = await worker({'app.js':'old'}, [['app.js', hash('new')]]); await assert.rejects(w.run('install'), /another version/); assert.equal(w.stored.size, 0);
});

test('the manifest icons exist with the stated size', async () => {
  for (const icon of JSON.parse(await readFile('scripts/app/manifest.webmanifest', 'utf8')).icons) { const png = await readFile('scripts/app/icons/' + icon.src.split('/').at(-1)); assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, icon.sizes); }
});
