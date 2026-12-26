import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import worker from '../worker/aiac.mjs';
import {LOCK_MS,PART_LENGTH,splitState,withD1State} from '../src/d1-store.mjs';
import {directFetch} from '../src/direct-fetch.mjs';
import {r2FitStore} from '../src/r2-fit-store.mjs';
import {SECURITY_HEADERS} from '../src/security-headers.mjs';
import {openD1,openR2} from './d1-stand-in.mjs';

const password = 'test-only-password-1234', authorization = 'Basic ' + Buffer.from('aiac:' + password).toString('base64'), site = 'https://aiac.example';
function client(env) {
  return (path, body, headers = {authorization}) => worker.fetch(new Request(site + path, body
    ? {method:'POST', headers:{'Content-Type':'application/json', ...headers}, body:JSON.stringify(body)} : {headers}), {AIAC_ORIGIN:site, ...env}, {waitUntil() {}});
}

test('on Cloudflare a missing or short password closes every private function', async () => {
  const DB = await openD1();
  try {
    for (const env of [{DB}, {DB, AIAC_PREVIEW_PASSWORD:'short'}, {DB, INTERVALS_API_KEY:'k', INTERVALS_ATHLETE_ID:'1', AIAC_LLM_API_KEY:'k'}]) {
      const call = client(env);
      for (const path of ['/api/state', '/api/backup', '/api/cron', '/api/unknown']) {
        const answer = await call(path, null, {authorization:'Basic ' + Buffer.from('aiac:' + (env.AIAC_PREVIEW_PASSWORD ?? 'undefined')).toString('base64')});
        assert.equal(answer.status, 503); assert.match((await answer.json()).error, /尚未設定登入密碼/);
      }
    }
    assert.equal((await client({AIAC_PREVIEW_PASSWORD:password})('/api/state')).status, 503);
  } finally { DB.close(); }
});

test('on Cloudflare the API keeps the login, blocked operations, origin check and headers', async () => {
  const DB = await openD1(), call = client({DB, AIAC_PREVIEW_PASSWORD:password, CRON_SECRET:'cron'});
  try {
    const refused = await call('/api/state', null, {});
    assert.equal(refused.status, 401); assert.match(refused.headers.get('www-authenticate'), /^Basic/); assert.equal(refused.headers.get('cache-control'), 'no-store');
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) assert.equal(refused.headers.get(name), value);
    assert.match(refused.headers.get('x-robots-tag'), /noindex/);
    const unknown = await call('/favicon.ico', null, {}); assert.equal(unknown.status, 404); assert.equal(unknown.headers.get('www-authenticate'), null);
    // The daily sync has no public address here, not even with a cron secret.
    assert.equal((await call('/api/cron', null, {authorization:'Bearer cron'})).status, 401);
    assert.equal((await call('/api/cron')).status, 404);
    for (const path of ['reset', 'connections', 'mcp-call', 'strava-authorize']) assert.equal((await call('/api/' + path, {confirm:'DELETE'})).status, 404);
    const state = await (await call('/api/state')).json(), body = {profile:{...state.profile, name:'雲端測試'}, context:state.context};
    assert.equal((await call('/api/settings', body, {authorization, origin:'https://other.example'})).status, 403);
    assert.equal((await call('/api/settings', body, {authorization, origin:site})).status, 200);
    assert.equal((await (await call('/api/state')).json()).profile.name, '雲端測試');
    assert.equal(DB.sqlite.prepare('SELECT count(*) AS n FROM aiac_lock').get().n, 0);
  } finally { DB.close(); }
});

test('plain http is sent to https before the login, and pages come from the static files', async () => {
  const env = {AIAC_ORIGIN:site, AIAC_PREVIEW_PASSWORD:password, ASSETS:{fetch:async request => new Response('page ' + new URL(request.url).pathname)}};
  const get = url => worker.fetch(new Request(url, {headers:{authorization}}), env, {waitUntil() {}});
  for (const path of ['/', '/demo/', '/api/state?x=1']) {
    const answer = await get('http://aiac.example' + path);
    assert.equal(answer.status, 308); assert.equal(answer.headers.get('location'), site + path); assert.equal(answer.headers.get('www-authenticate'), null);
  }
  assert.equal(await (await get(site + '/demo/')).text(), 'page /demo/');
  // The test address on this computer keeps working over http.
  assert.equal(await (await get('http://127.0.0.1:8787/')).text(), 'page /');
});

test('the daily sync without intervals.icu keys changes nothing', async t => {
  const DB = await openD1(); t.mock.method(console, 'error', () => {});
  try { await worker.scheduled({}, {DB, AIAC_ORIGIN:site}); assert.equal(DB.sqlite.prepare('SELECT count(*) AS n FROM aiac_state').get().n, 0); }
  finally { DB.close(); }
});

test('D1 state is split over rows, one request works at a time, and a stale lock frees itself', async () => {
  const DB = await openD1(); let clock = 1_000_000; const now = () => clock;
  try {
    const text = '😀記'.repeat(PART_LENGTH), parts = splitState(JSON.stringify({text}));
    assert.ok(parts.length > 2 && parts.every(part => Buffer.byteLength(part) < 2_000_000 && part.isWellFormed()));
    await withD1State(DB, async store => {
      await store.save({text}); assert.deepEqual(await withD1State(DB, () => assert.fail('concurrent work ran'), {now}), {busy:true});
    }, {now});
    assert.equal((await withD1State(DB, store => store.get(), {now})).value.text, text);
    await withD1State(DB, store => store.save({text:'short'}), {now});
    assert.equal(DB.sqlite.prepare('SELECT count(*) AS n FROM aiac_state').get().n, 1);
    // A request that outlived its lock must not overwrite the newer one.
    await assert.rejects(withD1State(DB, async slow => {
      clock += LOCK_MS; await withD1State(DB, store => store.save({text:'newer'}), {now}); await slow.save({text:'late'});
    }, {now}), /lock expired/);
    assert.deepEqual((await withD1State(DB, store => store.get(), {now})).value, {text:'newer'});
    await assert.rejects(withD1State(DB, () => { throw Error('abort'); }, {now}), /abort/);
    assert.equal(DB.sqlite.prepare('SELECT count(*) AS n FROM aiac_lock').get().n, 0);
  } finally { DB.close(); }
});

test('a save that did not happen is reported as a storage failure, not as success or a user mistake', async t => {
  const DB = await openD1(), call = client({DB, AIAC_PREVIEW_PASSWORD:password}); t.mock.method(console, 'error', () => {});
  try {
    await call('/api/strength', {action:'equipment', equipment:['dumbbell']}); const batch = DB.batch;
    DB.batch = async () => { throw Error('D1_ERROR: disk'); };
    const answer = await call('/api/strength', {action:'equipment', equipment:[]});
    assert.equal(answer.status, 500); assert.match((await answer.json()).error, /暫時無法保存/); DB.batch = batch;
    assert.deepEqual((await (await call('/api/state')).json()).strength.equipment, ['dumbbell']);
  } finally { DB.close(); }
});

test('original FIT files stay private in R2, and without a bucket nothing is imported', async () => {
  const bucket = openR2(), store = r2FitStore(bucket), hash = 'a'.repeat(64);
  await store.save(hash, Buffer.from('fit')); assert.deepEqual([...bucket.files.keys()], [`aiac/fit/${hash}.fit`]);
  assert.equal((await store.read(hash)).toString(), 'fit'); await assert.rejects(store.read('b'.repeat(64)), /找不到/); await assert.rejects(store.read('../x'), /識別碼/);
  await store.clear(); assert.equal(bucket.files.size, 0);
  await assert.rejects(r2FitStore(undefined).save(hash, Buffer.from('fit')), /尚未開啟/);
});

test('requests with a key never follow a redirect, without the option Cloudflare rejects', async () => {
  for (const status of [301, 302, 307, 308]) await assert.rejects(directFetch('https://api.example/', {}, async (url, init) => {
    assert.equal(init.redirect, 'manual'); return new Response(null, {status, headers:{Location:'https://other.example/'}});
  }), /fetch failed/);
  assert.equal((await directFetch('https://api.example/', {}, async () => new Response('ok'))).status, 200);
});

test('Cloudflare sends the same security headers as Vercel', async () => {
  const listed = JSON.parse(await readFile('vercel.json', 'utf8')).headers[0].headers;
  assert.deepEqual(SECURITY_HEADERS, Object.fromEntries(listed.map(({key, value}) => [key, value])));
});
