import test from 'node:test';
import assert from 'node:assert/strict';
import {axis, change, moveHistory, movesByLatest, points} from '../public/strength-progress.js';

const log = (move, date, sets, rpe = 6) => ({move, date, at:`${date}T08:00:00.000Z`, rpe, camera:false, sets:sets.map(([reps, kg = null]) => ({reps, kg}))});

test('a session keeps its heaviest set and its longest set apart', () => {
  const [s] = moveHistory([log('a', '2026-12-01', [[12, 8], [8, 10], [9, 10]])], 'a').sessions;
  assert.deepEqual([s.kg, s.kgReps, s.reps, s.repsKg], [10, 9, 12, 8]);
});

test('records: heavier wins, then more repetitions; the first time is kept', () => {
  const h = moveHistory([log('a', '2026-12-08', [[10, 10]]), log('a', '2026-12-01', [[10, 8]]), log('a', '2026-12-05', [[8, 10]]), log('a', '2026-12-10', [[10, 10]]), log('b', '2026-12-11', [[30, 50]])], 'a');
  assert.deepEqual(h.sessions.map(s => s.date), ['2026-12-01', '2026-12-05', '2026-12-08', '2026-12-10']);
  assert.equal(h.bestKg.date, '2026-12-08'); assert.equal(h.bestReps.date, '2026-12-01');
});

test('missing weight is left out, never read as zero', () => {
  const h = moveHistory([log('a', '2026-12-01', [[10, 8]]), log('a', '2026-12-03', [[11]]), log('a', '2026-12-05', [[9, 12]])], 'a');
  assert.deepEqual(points(h, 'kg').map(p => p.value), [8, 12]); assert.equal(points(h, 'reps').length, 3);
  assert.deepEqual(change(h), {metric:'kg', from:8, to:12});
  const once = moveHistory([log('a', '2026-12-01', [[10, 8]]), log('a', '2026-12-03', [[7]])], 'a'); assert.deepEqual(change(once), {metric:'reps', from:10, to:7}, 'a drop is shown as it is');
  const bare = moveHistory([log('a', '2026-12-01', [[10]])], 'a'); assert.deepEqual(bare.metrics, ['reps']); assert.equal(bare.bestKg, null); assert.equal(change(bare), null);
});

test('moves are listed by the latest session, and the log itself is not changed', () => {
  const logs = [log('a', '2026-12-05', [[5]]), log('b', '2026-12-09', [[5]]), log('a', '2026-12-01', [[5]])], before = structuredClone(logs);
  assert.deepEqual(movesByLatest(logs).map(h => h.id), ['b', 'a']); assert.deepEqual(logs, before); assert.deepEqual(movesByLatest([]), []);
});

test('axis lines cover the data with round steps', () => {
  for (const values of [[8], [8, 8.5], [2.5, 40], [6, 100], [.5, .5], [1, 600]]) {
    const t = axis(values); assert.ok(t[0] <= Math.min(...values) && t.at(-1) >= Math.max(...values), `${values}: ${t}`); assert.ok(t.length >= 2 && t.length <= 6, `${values}: ${t}`); assert.ok(t[0] >= 0);
  }
  assert.ok(axis([8, 9], true).every(Number.isInteger));
});
