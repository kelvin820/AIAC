import test from 'node:test';
import assert from 'node:assert/strict';
import {createOfflineCopy} from '../src/offline-copy.mjs';
import {emptyStrength, strengthAction, strengthView} from '../src/strength-coach.mjs';

const memory = () => { const map = new Map(); return {map, getItem:k => map.get(k) ?? null, setItem:(k, v) => map.set(k, v), removeItem:k => map.delete(k)}; };
const TODAY = '2026-12-24', AT = `${TODAY}T10:00:00.000Z`, sets = [{reps:10, kg:8}];
function server() {
  const state = {context:{timezone:'Asia/Taipei'}, activities:[{name:'secret run'}], wellness:[{date:TODAY, hrv:50}], messages:[{text:'private'}], strength:{...emptyStrength(), equipment:['dumbbell']}};
  return {...state, strengthView:strengthView(state, TODAY)};
}
const at = iso => ({now:() => new Date(iso)});

test('the phone keeps only the strength part, and sets made offline survive a restart until uploaded', () => {
  const storage = memory(), copy = createOfflineCopy({storage, ...at(AT)}), state = server(), before = structuredClone(state); copy.remember(state);
  assert.ok(![...storage.map.values()].some(v => /secret run|private|hrv/.test(v)));
  const move = state.strengthView.picks[0].move, shown = copy.record(state, {action:'log', move, sets, rpe:6});
  assert.deepEqual(state, before); assert.equal(shown.strengthView.done, 1); assert.equal(shown.strengthView.picks[0].log.sets[0].reps, 10); assert.equal(shown.strengthView.week, 1);
  const again = createOfflineCopy({storage, ...at(AT)}), opened = again.open(); assert.equal(opened.strengthView.done, 1); assert.equal(opened.strength.logs.length, 1);
  assert.deepEqual(opened.strengthView.picks.map(p => p.move), state.strengthView.picks.map(p => p.move));
  again.record(opened, {action:'log', move, sets:[{reps:12, kg:8}]}); assert.equal(again.queued().length, 1, 'a correction replaces the unsent record');
  again.uploaded(again.queued()[0]); assert.deepEqual(again.queued(), []);
  assert.throws(() => copy.record(state, {action:'log', move, sets:[{reps:0}]}), /每組請填/); assert.deepEqual(copy.queued(), []);
});

test('opened offline on the next day, it plans that day instead of showing the old list as today', () => {
  const storage = memory(); createOfflineCopy({storage, ...at(AT)}).remember(server());
  const opened = createOfflineCopy({storage, ...at('2026-12-25T10:00:00.000Z')}).open();
  assert.equal(opened.strengthView.today, '2026-12-25'); assert.equal(opened.strengthView.picks.length, 4); assert.ok(opened.strengthView.missing.length, 'missing recovery data is said, not guessed');
  assert.equal(createOfflineCopy({storage:memory()}).open(), null);
});

test('a full storage is reported instead of losing the sets', () => {
  const storage = memory(), state = server(); storage.setItem = () => { throw Error('full'); };
  assert.throws(() => createOfflineCopy({storage, ...at(AT)}).record(state, {action:'log', move:state.strengthView.picks[0].move, sets}), /存不下/);
});

test('late sets keep their own day, can be sent twice, and never replace a newer record', () => {
  const s = server(), log = {action:'log', move:'glute-bridge', sets, date:'2026-12-22', at:'2026-12-22T09:00:00.000Z'}, now = AT;
  strengthAction(s, log, TODAY, now); strengthAction(s, log, TODAY, now); assert.deepEqual(s.strength.logs.map(l => [l.date, l.at]), [[log.date, log.at]]); assert.equal(s.strength.day, null, 'today is not started by an old record');
  strengthAction(s, {...log, sets:[{reps:5}], at:'2026-12-22T08:00:00.000Z'}, TODAY, now); assert.equal(s.strength.logs[0].sets[0].reps, 10);
  for (const wrong of [{date:'2026-12-25'}, {date:'2026-10-01'}, {date:'x'}, {at:undefined}, {at:'2027-01-01T00:00:00.000Z'}]) assert.throws(() => strengthAction(s, {...log, ...wrong}, TODAY, now), /日期不正確/);
});
