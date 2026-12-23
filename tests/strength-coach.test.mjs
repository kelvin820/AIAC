import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {CATALOG, EQUIPMENT, MUSCLES, PRESETS, PULL_KIT, canDo} from '../public/strength-catalog.js';
import {getClip} from '../public/strength-motion.js';
import {emptyStrength, prescribe, progressFor, restoreStrength, strengthAction, strengthForCoach, strengthView} from '../src/strength-coach.mjs';
import {initialState} from '../src/initial-state.mjs';
import {exportBackup, restoreBackup} from '../src/backup.mjs';
import {createDemoService} from '../src/demo-service.mjs';

const today = '2026-12-20', now = '2026-12-20T08:00:00.000Z';
const back = n => new Date(Date.parse(`${today}T12:00:00Z`) - n * 86400000).toISOString().slice(0, 10);
const setup = (equipment, extra = {}) => { const s = initialState(); s.strength = {...emptyStrength(), equipment, ...extra}; return s; };
const log = (move, daysAgo, reps = 10, rpe = 6, kg = null) => ({date:back(daysAgo), at:`${back(daysAgo)}T08:00:00.000Z`, move, sets:[{reps, kg}, {reps, kg}, {reps, kg}], rpe, camera:false});
const ids = view => view.picks.map(p => p.move);
const good = {status:'good', label:'良好', signals:[]};

test('curated moves exist in the data, have a demo, and use its muscles; no MoveKit media', async () => {
  const raw = await readFile(new URL('../public/exercises.json', import.meta.url), 'utf8'), data = new Map(JSON.parse(raw).exercises.map(e => [e.id, e]));
  assert.doesNotMatch(raw, /previews\.movekit\.com|\.mp4|\.webm|\.webp/);
  for (const [id, move] of Object.entries(CATALOG)) {
    assert.ok(getClip(id), id); assert.equal(data.has(id), !move.own, id); assert.ok(move.work.length && move.work.every(x => MUSCLES[x]), id);
    if (!move.own) assert.deepEqual([...move.work].sort(), [...data.get(id).primary].sort(), id);
    for (const other of [move.easier, move.harder]) if (other) assert.ok(CATALOG[other], `${id} -> ${other}`);
  }
});

test('every equipment combination fills the four slots with moves it can do', () => {
  const items = Object.keys(EQUIPMENT);
  for (let bits = 0; bits < 2 ** items.length; bits++) {
    const own = items.filter((_, i) => bits >> i & 1), view = strengthView(setup(own), today);
    assert.deepEqual(view.picks.map(p => p.slot), ['lower', 'push', 'pull', 'core']);
    assert.equal(new Set(ids(view)).size, 4);
    for (const id of ids(view)) assert.ok(id && canDo(id, own), `${own}: ${id}`);
  }
});

test('training every other day in a gym brings up the four example moves, mostly with bodyweight and dumbbells', () => {
  const s = setup([...PRESETS.gym.equipment]), seen = new Set(); let simple = 0, total = 0;
  for (let i = 0; i < 120; i += 2) {
    const date = back(-i), first = strengthView(s, date);
    assert.deepEqual(ids(strengthView(s, date)), ids(first), 'same list on reload');
    for (const id of ids(first)) { seen.add(id); total++; if (CATALOG[id].need.every(item => ['dumbbell', 'chair', 'bench'].includes(item))) simple++; strengthAction(s, {action:'log', move:id, sets:[{reps:10}], rpe:7}, date, `${date}T08:00:00.000Z`); }
  }
  assert.ok(simple / total >= .75, `${simple}/${total}`);
  for (const id of ['dumbbell-goblet-squat', 'dumbbell-seated-overhead-press', 'lat-pulldown', 'supermans']) assert.ok(seen.has(id), id);
});

// Trains every other day and returns the pull moves the coach chose.
const pulls = (equipment, sessions = 24) => { const s = setup(equipment), out = []; for (let i = 0; i < sessions * 2; i += 2) { const date = back(-i), move = strengthView(s, date).picks[2].move; out.push(move); strengthAction(s, {action:'log', move, sets:[{reps:8}], rpe:7}, date, `${date}T08:00:00.000Z`); } return out; };

test('without pulling equipment four pull moves rotate and alternate direction', () => {
  for (const equipment of [[], ['chair'], ['bench', 'machine']]) {
    const list = pulls(equipment);
    assert.deepEqual([...new Set(list)].sort(), ['prone-t-raise', 'prone-w-pull', 'prone-y-t-raises', 'reverse-snow-angel']);
    for (let i = 1; i < list.length; i++) assert.notEqual(CATALOG[list[i]].type, CATALOG[list[i - 1]].type);
  }
});

test('with any pulling equipment the bodyweight stand-ins are never suggested, not even after doing them', () => {
  for (const item of PULL_KIT) for (const id of pulls([item])) assert.ok(!CATALOG[id].noKitOnly, `${item}: ${id}`);
  const s = setup([]);
  s.strength.day = {date:today, key:'strength:false', picks:[{slot:'pull', move:'prone-w-pull'}]}; assert.equal(strengthView(s, today).picks[2].move, 'prone-w-pull');
  strengthAction(s, {action:'equipment', equipment:['dumbbell']}, today, now);
  const pick = strengthView(s, today).picks[2]; assert.ok(!CATALOG[pick.move].noKitOnly); assert.ok(pick.options.every(id => !CATALOG[id].noKitOnly));
  // A workout that already started keeps its list.
  const m = setup([]); m.strength.day = {date:today, key:'strength:false', picks:[{slot:'lower', move:'glute-bridge'}, {slot:'pull', move:'prone-w-pull'}]};
  strengthAction(m, {action:'log', move:'glute-bridge', sets:[{reps:8}]}, today, now); strengthAction(m, {action:'equipment', equipment:['dumbbell']}, today, now);
  assert.ok(ids(strengthView(m, today)).includes('prone-w-pull'));
});

test('without history, bodyweight and dumbbell moves come before other equipment', () => {
  for (let i = 0; i < 30; i++) for (const id of ids(strengthView(setup([...PRESETS.gym.equipment]), back(-i)))) assert.ok(CATALOG[id].need.every(item => ['dumbbell', 'chair', 'bench'].includes(item)), id);
});

test('lower-body and push types alternate, and yesterday\'s move is avoided', () => {
  const view = strengthView(setup([...PRESETS.gym.equipment], {logs:[log('dumbbell-goblet-squat', 1), log('dumbbell-bench-press', 1)]}), today);
  assert.notEqual(CATALOG[view.picks[0].move].type, CATALOG['dumbbell-goblet-squat'].type);
  assert.notEqual(CATALOG[view.picks[1].move].type, CATALOG['dumbbell-bench-press'].type);
});

test('recovery only lowers the amount', () => {
  const full = prescribe({ready:good}); assert.equal(full.sets, 3); assert.equal(full.mode, 'strength');
  for (const status of ['watch', 'low', 'insufficient', 'none']) assert.ok(prescribe({ready:{status, label:'', signals:[]}}).sets < full.sets, status);
  assert.equal(prescribe({ready:{status:'low', label:'', signals:[]}}).mode, 'mobility');
  assert.ok(prescribe({ready:{status:'none', label:'', signals:[]}}).missing.length);
  assert.equal(prescribe({ready:good, tsb:-25}).light, false); assert.equal(prescribe({ready:good, tsb:-26}).light, true);
  assert.equal(prescribe({ready:good, yesterdayLoad:100, avgDailyLoad:50}).light, false); assert.equal(prescribe({ready:good, yesterdayLoad:101, avgDailyLoad:50}).light, true);
  const rest = prescribe({ready:good, streak:3}); assert.equal(rest.mode, 'mobility'); assert.equal(rest.rest, true);
});

test('three training days in a row lead to mobility and a rest suggestion', () => {
  const view = strengthView(setup([], {logs:[log('glute-bridge', 3), log('front-plank', 2), log('bodyweight-squat', 1)]}), today);
  assert.equal(view.rest, true); assert.ok(view.picks.every(p => p.slot === 'mobility'));
});

test('pain excludes a move until cleared; too hard gives the easier one', () => {
  const s = setup(['dumbbell', 'chair']), first = strengthView(s, today).picks[0].move;
  assert.match(strengthAction(s, {action:'swap', move:first, reason:'pain'}, today, now).notice, /就醫/);
  for (let i = 0; i < 30; i++) assert.ok(!ids(strengthView(s, back(-i))).includes(first));
  strengthAction(s, {action:'clear-pain', move:first}, today, now); assert.equal(s.strength.exclusions.length, 0);
  const h = setup(['dumbbell'], {day:{date:today, key:'strength:false', picks:[{slot:'lower', move:'dumbbell-goblet-squat'}]}});
  strengthAction(h, {action:'swap', move:'dumbbell-goblet-squat', reason:'too-hard'}, today, now);
  assert.equal(strengthView(h, today).picks[0].move, CATALOG['dumbbell-goblet-squat'].easier);
});

test('after the first record the list is locked and the move cannot be swapped', () => {
  const s = setup(['dumbbell']), before = ids(strengthView(s, today));
  strengthAction(s, {action:'log', move:before[0], sets:[{reps:10, kg:8}], rpe:6}, today, now);
  assert.deepEqual(ids(strengthView(s, today)), before); assert.equal(strengthView(s, today).done, 1);
  s.strength.day.key = 'mobility:false'; assert.deepEqual(ids(strengthView(s, today)), before);
  assert.throws(() => strengthAction(s, {action:'swap', move:before[0], reason:'other'}, today, now), /已經記錄/);
  strengthAction(s, {action:'log', move:before[0], sets:[{reps:12}]}, today, now); assert.equal(s.strength.logs.length, 1);
});

test('progress is only suggested after two full, easy sessions on a good day', () => {
  const top = CATALOG['dumbbell-goblet-squat'].target[1], full = [log('dumbbell-goblet-squat', 5, top, 7, 10), log('dumbbell-goblet-squat', 2, top, 7, 10)];
  assert.equal(progressFor(full, 'dumbbell-goblet-squat', 'good', today).kind, 'weight');
  assert.equal(progressFor(full, 'dumbbell-goblet-squat', 'watch', today), null);
  assert.equal(progressFor(full.slice(1), 'dumbbell-goblet-squat', 'good', today), null);
  assert.equal(progressFor([full[0], {...full[1], rpe:8}], 'dumbbell-goblet-squat', 'good', today), null);
  assert.equal(progressFor([full[0], log('dumbbell-goblet-squat', 2, top - 1, 7, 10)], 'dumbbell-goblet-squat', 'good', today), null);
});

test('bad input is refused', () => {
  const s = setup([]), move = 'glute-bridge';
  for (const body of [{action:'log', move:'nope', sets:[{reps:5}]}, {action:'log', move, sets:[]}, {action:'log', move, sets:[{reps:0}]}, {action:'log', move, sets:[{reps:5, kg:-1}]}, {action:'log', move, sets:[{reps:5}], rpe:11}, {action:'equipment', equipment:['rocket']}, {action:'swap', move, reason:'nope'}, {}]) assert.throws(() => strengthAction(s, body, today, now));
  assert.throws(() => strengthAction(setup(null), {action:'log', move, sets:[{reps:5}]}, today, now), /器材/);
});

test('backups carry strength data, old backups restore empty, damaged ones are refused', () => {
  const s = setup(['dumbbell']); strengthAction(s, {action:'log', move:strengthView(s, today).picks[0].move, sets:[{reps:10, kg:8}], rpe:6}, today, now);
  const backup = JSON.parse(JSON.stringify(exportBackup(s)));
  assert.deepEqual(restoreBackup(initialState(), backup).strength, s.strength);
  const old = structuredClone(backup); delete old.data.strength; assert.deepEqual(restoreBackup(initialState(), old).strength, emptyStrength());
  const bad = structuredClone(backup); bad.data.strength.logs[0].move = 'nope'; assert.throws(() => restoreBackup(initialState(), bad), /肌力/);
  for (const value of [null, [], {equipment:null}, {...emptyStrength(), exclusions:[{move:'nope', date:today}]}]) assert.throws(() => restoreStrength(value));
});

test('views tolerate stored state without strength data, and the coach summary is compact', () => {
  const s = initialState(); delete s.strength; assert.equal(strengthView(s, today).ready, false); assert.equal(strengthForCoach(s, today), null);
  const summary = strengthForCoach(setup(['dumbbell'], {logs:[log('glute-bridge', 2)]}), today);
  assert.equal(summary.today.moves.length, 4); assert.equal(summary.recent.length, 1); assert.ok(JSON.stringify(summary).length < 4000);
});

test('the browser demo uses the same strength action', async () => {
  const kept = new Map(), service = createDemoService({getItem:k => kept.get(k) ?? null, setItem:(k, v) => kept.set(k, v), removeItem:k => kept.delete(k)});
  const call = service.request ?? service.api ?? service;
  const view = await call('strength', {action:'equipment', equipment:['dumbbell']});
  assert.equal(view.strengthView.picks.length, 4);
});
