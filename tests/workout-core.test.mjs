import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_REST, createSets, nextMove, restSeconds} from '../public/workout-core.js';

test('counted sets: rest runs between sets, not after the last one', () => {
  const s = createSets({total:2, rest:60});
  assert.equal(s.complete(1000), true); assert.equal(s.phase, 'rest'); assert.equal(s.complete(2000), false, 'no second set during the rest');
  assert.equal(s.tick(1000).seconds, 60); assert.equal(s.tick(31000).seconds, 30);
  s.addRest(); assert.equal(s.tick(61000).seconds, 15);
  const over = s.tick(76000); assert.equal(over.event, 'rest-over'); assert.equal(over.phase, 'ready'); assert.equal(s.tick(77000).event, null, 'announced once');
  s.complete(80000); assert.equal(s.phase, 'finished'); assert.equal(s.done, 2); assert.equal(s.complete(81000), false);
});

test('rest can be skipped and its length changed for the next set', () => {
  const s = createSets({total:3, rest:60}); s.complete(0); s.skipRest(); assert.equal(s.phase, 'ready');
  s.setRest(90); s.complete(0); assert.equal(s.tick(0).seconds, 90);
  assert.equal(restSeconds('120'), 120); for (const bad of [null, 'x', 5, 9999]) assert.equal(restSeconds(bad), DEFAULT_REST);
});

test('a hold counts in, counts up and stops at the upper target', () => {
  const s = createSets({total:2, rest:30, hold:[20, 30]});
  assert.equal(s.startHold(0), true); assert.equal(s.tick(500).seconds, 3);
  const start = s.tick(3000); assert.equal(start.event, 'hold-start'); assert.equal(start.seconds, 0); assert.equal(s.tick(13400).seconds, 10);
  const end = s.tick(33000); assert.equal(end.event, 'hold-done'); assert.equal(end.held, 30); assert.equal(end.phase, 'rest'); assert.equal(end.seconds, 30);
});

test('stopping a hold early records the real time, and nothing when it never started', () => {
  const s = createSets({total:1, hold:[20, 30]});
  s.startHold(0); assert.equal(s.stopHold(1000), 0); assert.equal(s.done, 0); assert.equal(s.phase, 'ready');
  s.startHold(10000); s.tick(13000); assert.equal(s.stopHold(13500), 0); assert.equal(s.done, 0);
  s.startHold(20000); s.tick(23000); assert.equal(s.stopHold(35900), 12); assert.equal(s.phase, 'finished');
});

test('a tab that slept through the hold and the rest records one hold and is ready for the next set', () => {
  const s = createSets({total:3, rest:30, hold:[20, 30]}); s.startHold(0);
  const back = s.tick(600000); assert.equal(back.event, 'hold-done'); assert.equal(back.held, 30); assert.equal(back.done, 1); assert.equal(back.phase, 'ready');
});

test('changing the number of rows keeps finished sets', () => {
  const s = createSets({total:3}); s.complete(0); s.setTotal(1); assert.equal(s.phase, 'finished'); assert.equal(s.done, 1);
  s.setTotal(2); assert.equal(s.phase, 'ready'); assert.equal(s.total, 2); assert.equal(createSets({total:2, done:2}).phase, 'finished');
  const r = createSets({total:3}); r.complete(0); r.skipRest(); r.complete(0); r.remove(0); assert.equal(r.done, 1); assert.equal(r.total, 2); r.skipRest(); r.remove(1); assert.equal(r.phase, 'finished'); assert.equal(r.done, 1);
});

test('the next move is the first one without a record, after the current one', () => {
  const picks = [{move:'a', log:{}}, {move:'b', log:null}, {move:null}, {move:'d', log:null}];
  assert.equal(nextMove(picks), 'b'); assert.equal(nextMove(picks, 'b'), 'd'); assert.equal(nextMove(picks, 'd'), 'b');
  assert.equal(nextMove([{move:'a', log:{}}, {move:'b', log:null}], 'b'), null); assert.equal(nextMove([]), null);
});
