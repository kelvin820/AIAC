// AIAC's own demonstrations for the strength catalogue. One source drives two things: the 3D figure
// (strength-demo.js) and the reference angles for the camera check (pose-core.js).
//
// Units are metres on the 1.8 m anatomy figure (strength-body.js). y is up, the figure faces +z, x is its left(-)/right(+) as drawn.
// Each clip has pose(u, side): u goes from 0 (start of the repetition) to 1 (its far end).
export const BODY = {shin:.445, thigh:.442, trunk:.46, upper:.263, fore:.269, shoulder:.205, hip:.109, ankle:.073, head:.30};
const {shin, thigh, trunk, upper, fore} = BODY;
const STAND = BODY.ankle + shin + thigh - .008;
const REACH = upper + fore - .004;

const rad = deg => deg * Math.PI / 180;
const mix = (a, b, t) => a + (b - a) * t;
const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k);
const sub = (a, b) => a.map((v, i) => v - b[i]);
const dot = (a, b) => a.reduce((n, v, i) => n + v * b[i], 0);
const norm = a => Math.hypot(...a);
const unit = a => { const n = norm(a) || 1; return a.map(v => v / n); };
const pair = make => [make(-1, 0), make(1, 1)];

// Trunk direction (hip to shoulders) and the way the chest faces, from the forward pitch in degrees.
// 0 is upright, 90 lies face down with the head towards +z, -90 lies on the back.
export const trunkDir = pitch => [0, Math.cos(rad(pitch)), Math.sin(rad(pitch))];
export const frontDir = pitch => [0, -Math.sin(rad(pitch)), Math.cos(rad(pitch))];

// Middle joint of a two-part limb: exact lengths, bending towards the pole. The tip is pulled in when out of reach.
export function solveLimb(root, tip, first, second, pole) {
  const line = sub(tip, root);
  const distance = clamp(norm(line), Math.abs(first - second) + .02, first + second - .001);
  const ray = unit(line);
  const along = (first ** 2 - second ** 2 + distance ** 2) / (2 * distance);
  let side = add(pole, ray, -dot(pole, ray));
  if (norm(side) < 1e-6) side = Math.abs(ray[1]) < .9 ? [0, 1, 0] : [0, 0, 1];
  const bend = Math.sqrt(Math.max(0, first ** 2 - along ** 2));
  return {middle:add(add(root, ray, along), unit(side), bend), tip:add(root, ray, distance), pole:unit(side)};
}

// The middle joint is given; its pole is the way it points away from the straight line.
function fixedLimb(root, middle, tip, straight) {
  const ray = unit(sub(tip, root)), offset = sub(middle, root), side = add(offset, ray, -dot(offset, ray));
  return {middle, tip, pole:norm(side) > .012 ? unit(side) : unit(add(straight, ray, -dot(straight, ray)))};
}

// Joint positions for a pose. Index 0 is x-negative, 1 is x-positive.
export function skeleton(pose) {
  const dir = trunkDir(pose.pitch), front = frontDir(pose.pitch);
  const chest = add(pose.hip, dir, trunk);
  const roll = rad(pose.roll ?? 0);
  const across = add([Math.cos(roll), 0, 0], front, Math.sin(roll));
  const shoulders = pair(s => add(chest, across, s * BODY.shoulder));
  const hips = pair(s => add(pose.hip, [s * BODY.hip, 0, 0]));
  const arms = pair((s, i) => {
    if (pose.elbows?.[i]) return fixedLimb(shoulders[i], pose.elbows[i], pose.hands[i], front.map(v => -v));
    return solveLimb(shoulders[i], pose.hands[i], upper, fore, pose.elbowPole?.[i] ?? [s * .5, -.7, -.5]);
  });
  const legs = pair((s, i) => {
    if (pose.knees?.[i]) return fixedLimb(hips[i], pose.knees[i], pose.feet[i], front);
    return solveLimb(hips[i], pose.feet[i], thigh, shin, (Array.isArray(pose.kneePole?.[0]) ? pose.kneePole[i] : pose.kneePole) ?? [s * .16, 0, 1]);
  });
  const nod = pose.nod ?? 0;
  return {
    pelvis:pose.hip, chest, spine:add(add(pose.hip, dir, trunk * .5), front, -Math.tan(rad(pose.bend ?? 0)) * trunk / 2),
    head:add(chest, trunkDir(pose.pitch + nod), BODY.head), front, dir, headPitch:pose.pitch + nod,
    shoulders, elbows:arms.map(a => a.middle), wrists:arms.map(a => a.tip),
    hips, knees:legs.map(l => l.middle), ankles:legs.map(l => l.tip), footPitch:pose.footPitch ?? [0, 0],
    pitch:pose.pitch, bend:pose.bend ?? 0, roll:pose.roll ?? 0, toeOut:pose.toeOut ?? 0, toes:pose.toes ?? [0, 0],
    armPoles:arms.map(a => a.pole), legPoles:legs.map(l => l.pole), grips:Array.isArray(pose.grip) ? pose.grip : [pose.grip, pose.grip],
  };
}

/* ---------- Building blocks ---------- */
const feetApart = (x = .13, z = 0) => pair(s => [s * x, BODY.ankle, z]);
const shoulderAt = (hip, pitch, s) => add(add(hip, trunkDir(pitch), trunk), [s * BODY.shoulder, 0, 0]);
const hang = (hip, pitch, x = .03, z = 0) => pair(s => add(shoulderAt(hip, pitch, s), [s * x, -REACH, z]));
const atChest = (hip, pitch, x, out, down) => pair(s => {
  const chest = add(add(hip, trunkDir(pitch), trunk - down), frontDir(pitch), out);
  return [s * x, chest[1], chest[2]];
});
const PULL_POLE = pitch => pair(s => add([s * .25, 0, 0], frontDir(pitch), -1));

function squat(load) {
  const seat = load === 'chair';
  return u => {
    const pitch = mix(3, seat ? 36 : 31, u);
    const hip = [0, mix(STAND, seat ? .555 : .50, u), mix(0, seat ? -.30 : -.255, u)];
    const a = rad(u * 82);
    const reach = pair(s => add(shoulderAt(hip, pitch, s), [0, -REACH * Math.cos(a), REACH * Math.sin(a)]));
    return {hip, pitch, nod:-pitch * .6, toeOut:14, grip:load === 'hold' ? 'cup' : 'down', feet:feetApart(.17), hands:load === 'hold' ? atChest(hip, pitch, .075, .185, .075) : reach, elbowPole:load === 'hold' ? pair(s => [s * .35, -1, -.1]) : undefined};
  };
}

// Back foot travels first, then the hips drop between the feet.
function reverseLunge(u, side) {
  const step = clamp(u / .5), drop = clamp((u - .3) / .7);
  const back = side ? 1 : 0;
  const feet = feetApart(.1);
  feet[back] = [feet[back][0], BODY.ankle + .08 * step + .05 * Math.sin(Math.PI * step), -.80 * step];
  const hip = [0, mix(STAND, .50, drop) - .05 * step * (1 - drop), -.37 * step];
  const pitch = mix(2, 9, u);
  const footPitch = [0, 0];
  footPitch[back] = 52 * step;
  return {hip, pitch, nod:-6, grip:'hip', feet, footPitch, kneePole:[0, -.1, 1], hands:pair(s => add(hip, [s * .20, .06, .06])), elbowPole:pair(s => [s, 0, -.4])};
}

const lungeGoblet = (u, side) => { const p = reverseLunge(u, side); return {...p, grip:'cup', hands:atChest(p.hip, p.pitch, .075, .185, .075), elbowPole:pair(s => [s * .35, -1, -.1])}; };
function sumoSquat(u) {
  const pitch = mix(3, 16, u), hip = [0, mix(STAND - .06, .56, u), mix(0, -.13, u)], a = rad(mix(9, 14, u));
  return {hip, pitch, nod:-pitch * .5, toeOut:34, grip:'cup', feet:feetApart(.33), kneePole:pair(s => [s * .75, 0, .8]), hands:pair(s => add([s * .055, shoulderAt(hip, pitch, s)[1], shoulderAt(hip, pitch, s)[2]], [0, -.49 * Math.cos(a), .49 * Math.sin(a)]))};
}

function hinge(depth, hands) {
  return u => {
    const pitch = mix(2, depth.pitch, u);
    const hip = [0, mix(STAND, depth.y, u), mix(0, depth.z, u)];
    return {hip, pitch, nod:-pitch * .35, feet:feetApart(.12), ...hands(hip, pitch, u)};
  };
}
const armsHang = (hip, pitch, u) => {
  // Dumbbells and band ends hang beside the legs, palms in.
  const free = hang(hip, pitch, .02);
  return {grip:'grip', hands:free.map(h => [h[0], h[1], Math.min(h[2], mix(.16, .19, u))])};
};
const armsCrossed = (hip, pitch) => ({grip:'chest', hands:atChest(hip, pitch, -.10, .13, .10), elbowPole:pair(s => [s * .6, -.6, .4])});

function bridge(u) {
  const rise = mix(.10, .385, u), down = .11;
  const run = Math.sqrt(trunk ** 2 - (rise - down) ** 2);
  const hip = [0, rise, -.58 + run];
  const pitch = -Math.atan2(run, down - rise) * 180 / Math.PI;
  return {hip, pitch, nod:-90 - pitch, grip:'down', feet:feetApart(.12, .33), kneePole:[0, 1, .2], hands:pair(s => [s * .32, .045, -.12]), elbowPole:pair(s => [s, .1, 0])};
}

// One foot pushes, the other leg stays long and in line with the working thigh.
function bridgeOne(u, side = 1) {
  const p = bridge(u), free = side ? 0 : 1, a = rad(mix(28, 40, u)), feet = [...p.feet], footPitch = [0, 0];
  feet[free] = add(p.hip, [(free ? 1 : -1) * BODY.hip, (thigh + shin - .01) * Math.sin(a), (thigh + shin - .01) * Math.cos(a)]); footPitch[free] = -60;
  return {...p, feet, footPitch};
}

// Straight body from its pivot (toes or knees) to the shoulders, lowering between fixed hands.
function pushUp({surface = 0, knees = false}) {
  const length = trunk + thigh + (knees ? 0 : shin), pivotY = knees ? .07 : .13;
  const top = surface + REACH - .01, reachZ = y => Math.sqrt(length ** 2 - (y - pivotY) ** 2);
  const pivotZ = -reachZ(top);
  return u => {
    const y = mix(top, surface + .17, u), z = pivotZ + reachZ(y);
    const dir = [0, (y - pivotY) / length, (z - pivotZ) / length];
    const pitch = Math.atan2(dir[2], dir[1]) * 180 / Math.PI;
    const hip = add([0, y, z], dir, -trunk);
    const pose = {hip, pitch, nod:-12, grip:'floor', toes:knees ? undefined : [62, 62], hands:pair(s => [s * .25, surface + .03, .02]), elbowPole:pair(s => [s * .7, .1, -.7]), footPitch:[62, 62]};
    if (!knees) return {...pose, feet:pair(s => [s * .10, pivotY, pivotZ])};
    return {...pose, knees:pair(s => [s * .10, pivotY, pivotZ]), feet:pair(s => [s * .10, pivotY + .20, pivotZ - .37])};
  };
}

function lyingPress(bench) {
  const back = bench ? .54 : .11;
  return u => {
    const hip = [0, back, 0], shoulderY = back;
    const low = bench ? shoulderY + .06 : .33;
    return {hip, pitch:-90, nod:0, grip:'over', feet:feetApart(bench ? .22 : .14, bench ? .42 : .44), kneePole:[0, 1, .4],
      hands:pair(s => [s * mix(.44, .20, u), mix(low, shoulderY + REACH - .01, u), -.46]), elbowPole:pair(s => [s, -.55, .15])};
  };
}

const SEAT = .53;
const seatedLegs = {feet:feetApart(.15, .42), kneePole:[0, 1, .5]};
function overheadPress({seated = false, one = false}) {
  return (u, side = 1) => {
    const hip = [0, seated ? SEAT : STAND, 0], y = hip[1] + trunk;
    const active = side ? 1 : 0;
    const hands = pair((s, i) => one && i !== active ? [s * .22, hip[1] + .05, .05] : [s * (mix(.27, .20, u) + .07 * Math.sin(Math.PI * u)), y + mix(.05, REACH - .01, u), mix(.08, .02, u)]);
    const elbowPole = pair((s, i) => one && i !== active ? [s, 0, -.5] : [s * .6, -1, .15]);
    return {hip, pitch:0, grip:one ? pair((s, i) => i === active ? one === 'neutral' ? 'grip' : 'over' : 'hip') : 'over', hands, elbowPole, ...(seated ? seatedLegs : {feet:feetApart(.13)})};
  };
}

function lateralRaise(u) {
  const hip = [0, STAND, 0], a = rad(mix(8, 86, u));
  return {hip, pitch:2, grip:'side', feet:feetApart(.12), hands:pair(s => add(shoulderAt(hip, 2, s), [s * REACH * .985 * Math.sin(a), -REACH * .985 * Math.cos(a), .05])), elbowPole:pair(() => [0, -.2, -1])};
}

function curl(u) {
  const hip = [0, STAND, 0], a = rad(mix(8, 138, u));
  const elbows = pair(s => add(shoulderAt(hip, 1, s), [s * .03, -upper + .002, .01]));
  return {hip, pitch:1, grip:'under', feet:feetApart(.12), elbows, hands:elbows.map(e => add(e, [0, -fore * Math.cos(a), fore * Math.sin(a)]))};
}

function bentRow(one) {
  const pitch = 52, hip = [0, .84, -.20];
  const ribs = s => add(add(add(hip, trunkDir(pitch), .20), frontDir(pitch), .03), [s * .22, 0, 0]);
  return (u, side = 1) => {
    const active = side ? 1 : 0, low = hang(hip, pitch, 0, .02);
    const hands = pair((s, i) => one && i !== active ? [s * .15, .56, .13] : low[i].map((v, k) => mix(v, ribs(s)[k], u)));
    return {hip, pitch, nod:-18, grip:one ? pair((s, i) => i === active ? 'grip' : 'chest') : 'grip', feet:feetApart(.14), hands, elbowPole:PULL_POLE(pitch)};
  };
}

// One hand on a chair or bench, flat back.
function supportedRow(u, side = 1) {
  const pitch = 73, hip = [0, .83, -.43], active = side ? 1 : 0, low = hang(hip, pitch, 0, .02);
  const top = add(add(hip, trunkDir(pitch), .20), frontDir(pitch), .02);
  return {hip, pitch, nod:-10, grip:pair((s, i) => i === active ? 'grip' : 'floor'), feet:feetApart(.15, -.30), elbowPole:PULL_POLE(pitch),
    hands:pair((s, i) => i === active ? low[i].map((v, k) => mix(v, [s * .23, top[1], top[2]][k], u)) : [s * BODY.shoulder, .49, .03])};
}
function reverseFly(u) {
  const pitch = 62, hip = [0, .84, -.24], a = rad(mix(6, 78, u));
  return {hip, pitch, nod:-16, grip:'side', feet:feetApart(.13), hands:pair(s => add(shoulderAt(hip, pitch, s), [s * REACH * .965 * Math.sin(a), -REACH * .965 * Math.cos(a), .03])), elbowPole:PULL_POLE(pitch)};
}

function seatedRow({seat, footZ, footY}) {
  return u => {
    const hip = [0, seat, 0], pitch = mix(8, -4, u), chest = shoulderAt(hip, pitch, 0);
    return {hip, pitch, grip:'grip', feet:pair(s => [s * .10, footY, footZ]), footPitch:[-65, -65], kneePole:[0, 1, 0],
      hands:pair(s => [s * mix(.10, .15, u), mix(chest[1] - .10, hip[1] + .22, u), mix(chest[2] + .50, .16, u)]), elbowPole:pair(s => [s * .35, -.35, -1])};
  };
}

function pulldown(kneeling) {
  return u => {
    const hip = [0, kneeling ? .50 : SEAT, 0], pitch = mix(-2, -13, u), chest = shoulderAt(hip, pitch, 0);
    const legs = kneeling ? {knees:pair(s => [s * .11, .07, .02]), feet:pair(s => [s * .11, .06, -.40]), footPitch:[88, 88]} : {...seatedLegs, feet:feetApart(.15, .38)};
    return {hip, pitch, nod:-6, grip:'over', ...legs, hands:pair(s => [s * mix(kneeling ? .24 : .37, kneeling ? .24 : .33, u), chest[1] + mix(kneeling ? .50 : .46, .0, u), mix(.05, chest[2] + .17, u)]), elbowPole:pair(s => [s * .7, -1, -.15])};
  };
}

function chestPressMachine(u) {
  const hip = [0, SEAT, 0], pitch = -8, chest = shoulderAt(hip, pitch, 0);
  return {hip, pitch, nod:6, grip:'grip', ...seatedLegs, hands:pair(s => [s * mix(.30, .19, u), chest[1] - .12, chest[2] + mix(.10, .50, u)]), elbowPole:pair(s => [s, -.25, -.4])};
}

function legPress(u) {
  const hip = [0, .45, 0], pitch = -38, d = mix(.835, .47, u), a = rad(24);
  return {hip, pitch, nod:22, grip:'grip', feet:pair(s => [s * .15, hip[1] + d * Math.sin(a), d * Math.cos(a)]), footPitch:[-62, -62], kneePole:[0, 1, -.1], hands:pair(s => [s * .28, .36, -.02]), elbowPole:pair(s => [s, -.2, -.6])};
}

const PRONE = {hip:[0, .11, 0]};
function yRaise(u) {
  const pitch = mix(90, 85, u);
  return {...PRONE, pitch, nod:-4, bend:pitch - 90, feet:pair(s => [s * .10, .08, -.845]), footPitch:[88, 88], hands:pair(s => add(shoulderAt(PRONE.hip, pitch, s), [s * .30, mix(-.05, .17, u), .43])), elbowPole:pair(s => [s, .3, 0])};
}
// Arms straight out to the sides, thumbs up.
function tRaise(u) {
  const pitch = mix(90, 85, u);
  return {...PRONE, pitch, nod:-4, bend:pitch - 90, feet:pair(s => [s * .10, .08, -.845]), footPitch:[88, 88], hands:pair(s => add(shoulderAt(PRONE.hip, pitch, s), [s * mix(.52, .50, u), mix(-.06, .15, u), .02])), elbowPole:pair(() => [0, .3, -1])};
}
// Chest stays a little off the floor; the elbows travel from overhead to the ribs.
function wPull(u) {
  const pitch = 84;
  return {...PRONE, pitch, nod:-4, bend:pitch - 90, grip:'down', feet:pair(s => [s * .10, .08, -.845]), footPitch:[88, 88], hands:pair(s => add(shoulderAt(PRONE.hip, pitch, s), [s * mix(.06, .20, u), mix(.03, .07, u), mix(.51, .03, u)])), elbowPole:pair(s => [s * mix(1, .5, u), .25, mix(0, -1, u)])};
}
function snowAngel(u) {
  const pitch = 85, a = rad(mix(8, 158, u));
  return {...PRONE, pitch, nod:-4, bend:pitch - 90, grip:'down', feet:pair(s => [s * .10, .08, -.845]), footPitch:[88, 88], hands:pair(s => add(shoulderAt(PRONE.hip, pitch, s), [s * REACH * .99 * Math.sin(a), mix(.04, .05, u), REACH * .99 * Math.cos(a)])), elbowPole:pair(() => [0, 1, 0])};
}
function superman(u) {
  const pitch = mix(90, 76, u);
  return {...PRONE, pitch, nod:-4, bend:pitch - 90, grip:'down', feet:pair(s => [s * .10, mix(.08, .27, u), -.82]), footPitch:[88, 88], kneePole:[0, -1, 0], hands:pair(s => add(shoulderAt(PRONE.hip, pitch, s), [s * .02, mix(-.05, .10, u), .52])), elbowPole:pair(s => [s, 0, 0])};
}

const FOURS = {hip:[0, .505, 0], pitch:84};
const foursKnees = () => pair(s => [s * BODY.hip, .075, 0]);
const foursHands = () => pair(s => [s * BODY.shoulder, .03, .50]);
function birdDog(u, side = 1) {
  const arm = side ? 1 : 0, leg = 1 - arm, a = rad(u * 92), t = rad(u * 90);
  const hands = foursHands(), knees = foursKnees(), feet = pair(s => [s * BODY.hip, .07, -.415]);
  const root = shoulderAt(FOURS.hip, FOURS.pitch, arm ? 1 : -1);
  hands[arm] = add(root, [0, -REACH * Math.cos(a), REACH * Math.sin(a)]);
  knees[leg] = add(FOURS.hip, [(leg ? 1 : -1) * BODY.hip, -thigh * Math.cos(t), -thigh * Math.sin(t)]);
  feet[leg] = add(knees[leg], [0, 0, -shin]);
  return {...FOURS, nod:4, grip:'floor', hands, knees, feet, footPitch:[88, 88], elbowPole:pair(() => [0, 0, -1])};
}
function deadBug(u, side = 1) {
  const arm = side ? 1 : 0, leg = 1 - arm, hip = [0, .11, 0], a = rad(u * 78), t = rad(u * 76);
  const hands = pair((s, i) => add(shoulderAt(hip, -90, s), i === arm ? [0, REACH * Math.cos(a), -REACH * Math.sin(a)] : [0, REACH, 0]));
  const knees = pair((s, i) => add(hip, [s * BODY.hip, thigh * Math.cos(i === leg ? t : 0), thigh * Math.sin(i === leg ? t : 0)]));
  return {hip, pitch:-90, hands, knees, feet:knees.map(k => add(k, [0, 0, shin])), elbowPole:pair(s => [s, 0, 0])};
}
function plank(u) {
  const y = .335 + .006 * u, pivotY = .13, length = trunk + thigh + shin, run = Math.sqrt(length ** 2 - (y - pivotY) ** 2);
  const dir = [0, (y - pivotY) / length, run / length];
  const chest = [0, y, 0];
  return {hip:add(chest, dir, -trunk), pitch:Math.atan2(dir[2], dir[1]) * 180 / Math.PI, nod:-4, grip:'fist', toes:[62, 62], feet:pair(s => [s * .10, pivotY, -run]), footPitch:[62, 62],
    elbows:pair(s => [s * BODY.shoulder, .055, .01]), hands:pair(s => [s * .13, .045, .265])};
}

function catCamel(u) {
  const w = Math.sin(u * Math.PI * 2);
  return {...FOURS, bend:19 * w, grip:'floor', nod:mix(-25, 40, (w + 1) / 2) - 5, hands:foursHands(), knees:foursKnees(), feet:pair(s => [s * BODY.hip, .07, -.415]), footPitch:[88, 88], elbowPole:pair(() => [0, 0, -1])};
}
function threadNeedle(u, side = 1) {
  const arm = side ? 1 : 0, s = arm ? 1 : -1, hands = foursHands();
  const pitch = mix(84, 97, u);
  hands[arm] = [mix(s * BODY.shoulder, -s * .42, u), mix(.03, .09, u) + .10 * Math.sin(Math.PI * u), mix(.50, .40, u)];
  return {hip:FOURS.hip, pitch, roll:s * 34 * u, nod:4, grip:'floor', hands, knees:foursKnees(), feet:pair(k => [k * BODY.hip, .07, -.415]), footPitch:[88, 88], elbowPole:pair(k => [k * .3, .3, -1])};
}
function hipFlexorRock(u, side = 1) {
  const front = side ? 1 : 0, back = 1 - front, z = mix(-.02, .16, u), hip = [0, mix(.505, .475, u), z];
  const feet = [], knees = [];
  feet[front] = [(front ? 1 : -1) * .10, BODY.ankle, .42];
  feet[back] = [(back ? 1 : -1) * .10, .07, -.44];
  knees[back] = [(back ? 1 : -1) * .10, .075, -.02];
  return {hip, pitch:0, grip:'hip', feet, knees, kneePole:[0, .6, 1], footPitch:back ? [0, 88] : [88, 0], hands:pair(s => add(hip, [s * .20, .06, .05])), elbowPole:pair(s => [s, 0, -.4])};
}
function armCircles(u) {
  const hip = [0, STAND, 0], a = u * Math.PI * 2;
  return {hip, pitch:0, feet:feetApart(.12), hands:pair(s => add(shoulderAt(hip, 0, s), [s * .13, -.50 * Math.cos(a), .50 * Math.sin(a)])), elbowPole:pair(s => [s, -.2, -.3])};
}
function pressUp(u) {
  const pitch = mix(88, 56, u);
  return {...PRONE, pitch, nod:-10 * u, bend:pitch - 88, grip:'floor', feet:pair(s => [s * .10, .08, -.845]), footPitch:[88, 88], hands:pair(s => [s * .25, .035, .43]), elbowPole:pair(s => [s * .5, .5, -1])};
}

/* ---------- Clips ---------- */
// view: suggested angle (degrees from the front). props are drawn by strength-demo.js.
const clip = (pose, options = {}) => ({pose, seconds:4.4, view:52, alternate:false, props:[], floor:false, ...options});
const RDL = {pitch:62, y:.86, z:-.24}, DEEP = {pitch:56, y:.68, z:-.26};

export const clips = {
  'bodyweight-squat':clip(squat('free')), 'bodyweight-box-squat':clip(squat('chair'), {props:['chair']}),
  'dumbbell-goblet-squat':clip(squat('hold'), {props:['goblet-dumbbell']}), 'kettlebell-goblet-squat':clip(squat('hold'), {props:['goblet-kettlebell']}),
  'bodyweight-reverse-lunge':clip(reverseLunge, {alternate:true, seconds:5}), 'machine-leg-press':clip(legPress, {props:['leg-press'], view:68}),
  'dumbbell-goblet-reverse-lunge':clip(lungeGoblet, {props:['goblet-dumbbell'], alternate:true, seconds:5}), 'dumbbell-sumo-squat':clip(sumoSquat, {props:['goblet-dumbbell'], view:28}), 'single-leg-glute-bridge':clip(bridgeOne, {floor:true, view:74, alternate:true}),
  'glute-bridge':clip(bridge, {floor:true, view:74}), 'good-mornings':clip(hinge({pitch:68, y:.865, z:-.22}, armsCrossed), {view:66}),
  'dumbbell-deadlift':clip(hinge(DEEP, armsHang), {props:['dumbbells'], view:62}), 'kettlebell-romanian-deadlift':clip(hinge(RDL, (h, p, u) => ({grip:'over', hands:armsHang(h, p, u).hands.map((v, i) => [(i ? 1 : -1) * .055, v[1] + .05 * (1 - u), Math.max(v[2], .155)])})), {props:['kettlebell'], view:62}),
  'band-romanian-deadlift':clip(hinge(RDL, armsHang), {props:['band-feet'], view:62}),
  'bodyweight-knee-push-ups':clip(pushUp({knees:true}), {floor:true, view:70}), 'push-up':clip(pushUp({}), {floor:true, view:70}), 'incline-push-up':clip(pushUp({surface:.46}), {floor:true, view:70, props:['push-bench']}),
  'floor-press':clip(lyingPress(false), {floor:true, view:40, props:['dumbbells-across']}), 'dumbbell-bench-press':clip(lyingPress(true), {view:40, props:['dumbbells-across', 'flat-bench']}),
  'machine-chest-press':clip(chestPressMachine, {props:['seat', 'press-handles'], view:58}),
  'standing-dumbbell-overhead-press':clip(overheadPress({}), {props:['dumbbells-across'], view:24}), 'dumbbell-seated-overhead-press':clip(overheadPress({seated:true}), {props:['dumbbells-across', 'seat'], view:28}),
  'band-overhead-press':clip(overheadPress({}), {props:['band-feet'], view:24}), 'single-arm-kettlebell-military-press-to-side':clip(overheadPress({one:true}), {props:['kettlebell-one'], view:24, alternate:true}),
  'selectorized-overhead-press-machine':clip(overheadPress({seated:true}), {props:['seat', 'shoulder-machine'], view:34}), 'dumbbell-lateral-raise':clip(lateralRaise, {props:['dumbbells'], view:18}),
  'dumbbell-single-arm-neutral-overhead-press':clip(overheadPress({one:'neutral'}), {props:['dumbbell-one'], view:24, alternate:true}), 'dumbbell-single-arm-row':clip(supportedRow, {props:['dumbbell-one', 'hand-stool'], view:48, alternate:true}), 'dumbbell-rear-delt-fly':clip(reverseFly, {props:['dumbbells'], view:42}),
  'dumbbell-row-bilateral':clip(bentRow(false), {props:['dumbbells'], view:64}), 'kettlebell-single-arm-row':clip(bentRow(true), {props:['kettlebell-one'], view:64, alternate:true}),
  'band-row':clip(seatedRow({seat:.11, footZ:.80, footY:.12}), {floor:true, props:['band-soles'], view:68}), 'machine-seated-cable-row':clip(seatedRow({seat:.42, footZ:.70, footY:.40}), {props:['row-bench', 'low-cable'], view:66}),
  'prone-y-t-raises':clip(yRaise, {floor:true, view:58}), 'prone-t-raise':clip(tRaise, {floor:true, view:48}), 'prone-w-pull':clip(wPull, {floor:true, view:48}), 'reverse-snow-angel':clip(snowAngel, {floor:true, view:48, seconds:6}), 'dumbbell-curl':clip(curl, {props:['dumbbells-across'], view:48}),
  'lat-pulldown':clip(pulldown(false), {props:['seat-flat', 'lat-bar'], view:36}), 'band-kneeling-pulldown':clip(pulldown(true), {props:['band-high'], view:40}),
  supermans:clip(superman, {floor:true, view:72}), 'bird-dog':clip(birdDog, {floor:true, view:72, alternate:true, seconds:5}), 'dead-bug':clip(deadBug, {floor:true, view:64, alternate:true, seconds:5}), 'front-plank':clip(plank, {floor:true, view:74}),
  'cat-camel':clip(catCamel, {floor:true, view:80, cycle:true, seconds:6}), 'thread-the-needle':clip(threadNeedle, {floor:true, view:35, alternate:true, seconds:6}),
  'half-kneeling-hip-flexor-rock':clip(hipFlexorRock, {view:78, alternate:true, seconds:5}), 'arm-circles-front-back':clip(armCircles, {view:60, cycle:true, seconds:3.6}), 'prone-press-up-spinal-extension':clip(pressUp, {floor:true, view:74, seconds:6}),
};

export const getClip = id => Object.hasOwn(clips, id) ? clips[id] : null;

// Where the repetition is after t seconds: pause, go, pause, return.
export function progressAt(clip, elapsed) {
  const loop = Math.floor(elapsed / clip.seconds), t = elapsed / clip.seconds - loop;
  const side = clip.alternate && loop % 2 ? 0 : 1;
  if (clip.cycle) return {u:t, side, phase:'move'};
  const ease = v => v * v * (3 - 2 * v);
  if (t < .08) return {u:0, side, phase:'start'};
  if (t < .46) return {u:ease((t - .08) / .38), side, phase:'go'};
  if (t < .56) return {u:1, side, phase:'hold'};
  if (t < .96) return {u:1 - ease((t - .56) / .40), side, phase:'return'};
  return {u:0, side, phase:'start'};
}
