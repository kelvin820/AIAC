import test from 'node:test';
import assert from 'node:assert/strict';
import {CATALOG} from '../public/strength-catalog.js';
import {getClip, skeleton} from '../public/strength-motion.js';
import {SUPPORTED, createTracker, readFrame, reference, supportsCamera} from '../public/pose-core.js';

const INDEX = {shoulders:[11, 12], elbows:[13, 14], wrists:[15, 16], hips:[23, 24], knees:[25, 26], ankles:[27, 28]};
let seed = 1; const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - .5; };
// A synthetic person: the demonstration skeleton seen by a camera 2.6 m away, turned by yaw degrees, with shaky landmarks.
function person(id, u, {yaw = 0, noise = 0, bend, hide = [], side = 1, aspect = .75} = {}) {
  const s = skeleton(getClip(id).pose(u, side)), turn = ((SUPPORTED[id].view === 'side' ? 90 : 0) + yaw) * Math.PI / 180, points = Array.from({length:33}, () => ({x:.5, y:.5, visibility:.9}));
  const middle = [0, .9, s.pelvis[2]];
  for (const [name, ids] of Object.entries(INDEX)) ids.forEach((n, i) => {
    let p = s[name][i].map((v, k) => v - middle[k]); if (bend) p = bend(name, i, p, s) ?? p;
    const x = p[0] * Math.cos(turn) + p[2] * Math.sin(turn), z = -p[0] * Math.sin(turn) + p[2] * Math.cos(turn), scale = 1 / (2.6 - z);
    points[n] = {x:.5 + (x * scale + random() * noise) / aspect, y:.55 - p[1] * scale + random() * noise, visibility:hide.includes(name) ? .2 : .9};
  });
  return points;
}
const wave = t => t < .1 || t > .9 ? 0 : t < .45 ? (1 - Math.cos((t - .1) / .35 * Math.PI)) / 2 : t < .55 ? 1 : (1 + Math.cos((t - .55) / .35 * Math.PI)) / 2;
function perform(id, reps, {depth = 1, seconds = 3, fps = 20, tracker = createTracker(id), from = 0, ...options} = {}) {
  const frames = []; let t = from;
  for (let i = 0; i < reps * seconds * fps; i++, t += 1000 / fps) { const at = i / fps / seconds; frames.push(tracker.update(person(id, wave(at % 1) * depth, {...options, side:options.side ?? 1}), t, .75)); }
  return {tracker, frames, last:frames.at(-1), t, cues:new Set(frames.map(f => f.cue).filter(Boolean))};
}

test('every supported move exists, has a demonstration, and moves its main joint clearly', () => {
  assert.ok(Object.keys(SUPPORTED).length >= 14);
  for (const id of Object.keys(SUPPORTED)) { assert.ok(CATALOG[id], id); const r = reference(id); assert.ok(Math.abs(r.end - r.start) > 30, id); assert.ok(r.back < r.partial && r.partial < .8, id); }
  assert.equal(supportsCamera('lat-pulldown'), false);
});

test('a clean set is counted exactly, with no correction, also with shaky landmarks and a slightly turned camera', () => {
  for (const id of Object.keys(SUPPORTED)) for (const yaw of [-15, 0, 15]) {
    const r = perform(id, 4, {yaw, noise:.008}); assert.equal(r.last.reps, 4, `${id} ${yaw}`); assert.deepEqual([...r.cues], [], `${id} ${yaw}`);
  }
});

test('a slow phone with five pictures a second still counts every repetition', () => {
  for (const id of Object.keys(SUPPORTED)) assert.equal(perform(id, 4, {fps:5, seconds:3.5}).last.reps, 4, id);
});

test('a shallow repetition is not counted and gets the range cue', () => {
  for (const id of ['bodyweight-squat', 'dumbbell-deadlift', 'dumbbell-lateral-raise', 'bodyweight-knee-push-ups']) {
    const ref = reference(id), depth = [...Array(101).keys()].map(k => k / 100).find(u => ref.table[Math.round(u * 20)].progress >= .6), r = perform(id, 3, {depth});
    assert.equal(r.last.reps, 0, id); assert.equal(r.last.partial, 3, id); assert.ok(r.cues.has(SUPPORTED[id].range), id);
  }
});

test('hidden joints, nobody and the wrong angle are never judged or counted', () => {
  const hidden = perform('bodyweight-squat', 2, {hide:['knees']}); assert.equal(hidden.last.reps, 0); assert.match(hidden.last.cue, /看不清楚膝蓋/); assert.ok(hidden.frames.every(f => !f.ok && f.progress === null));
  assert.equal(readFrame('bodyweight-squat', [], 1).reason, 'nobody');
  const turned = perform('bodyweight-squat', 2, {yaw:-90}); assert.equal(turned.last.reps, 0); assert.match(turned.last.cue, /側身/);
  assert.match(perform('standing-dumbbell-overhead-press', 1, {yaw:90}).last.cue, /面向鏡頭/);
});

test('a repetition that disappears from view is dropped, and the next full one counts', () => {
  const tracker = createTracker('bodyweight-squat'); let t = 0; const step = (u, n, o) => { let r; for (let i = 0; i < n; i++, t += 50) r = tracker.update(person('bodyweight-squat', u, o), t, .75); return r; };
  step(0, 10); step(1, 10); step(1, 30, {hide:['hips']}); assert.equal(step(0, 10).reps, 0);
  assert.equal(perform('bodyweight-squat', 1, {tracker, from:t}).last.reps, 1);
});

test('shaking at the bottom or standing still does not add repetitions', () => {
  const tracker = createTracker('dumbbell-curl'); let t = 0, r;
  for (let i = 0; i < 20; i++, t += 50) r = tracker.update(person('dumbbell-curl', 0, {noise:.02}), t, .75);
  for (let i = 0; i < 100; i++, t += 50) r = tracker.update(person('dumbbell-curl', .86 + random() * .16, {noise:.02}), t, .75);
  assert.equal(r.reps, 0);
  for (let i = 0; i < 20; i++, t += 50) r = tracker.update(person('dumbbell-curl', 0, {noise:.02}), t, .75);
  assert.equal(r.reps, 1);
});

test('form cues: chest dropping, uneven arms, and lifting too high', () => {
  const drop = (name, i, p, s) => ['shoulders', 'elbows', 'wrists'].includes(name) ? (() => { const h = s.pelvis[1] - .9, a = -.6, y = p[1] - h, z = p[2]; return [p[0], h + y * Math.cos(a) + z * Math.sin(a), z * Math.cos(a) - y * Math.sin(a)]; })() : p;
  assert.ok(perform('bodyweight-squat', 2, {bend:drop}).cues.has('胸口抬高一點'));
  const lazy = (name, i, p, s) => i === 0 && ['elbows', 'wrists'].includes(name) ? [p[0], p[1] - .16, p[2]] : p;
  assert.ok(perform('standing-dumbbell-overhead-press', 2, {bend:lazy}).cues.has('兩手高度不一樣，一起出力'));
  assert.ok(perform('dumbbell-lateral-raise', 2, {bend:(name, i, p, s) => name === 'elbows' && p[1] > .3 ? [p[0] * .8, p[1] + .22, p[2]] : p}).cues.has('舉到肩膀高度就好'));
});

test('reset starts a new set and the summary keeps what happened', () => {
  const r = perform('dumbbell-goblet-squat', 2); assert.deepEqual(r.tracker.summary(), {reps:2, partial:0, cues:[]}); r.tracker.reset(); assert.equal(r.tracker.summary().reps, 0);
});
