// Camera check for the strength moves (rule S6 in docs/ALGORITHMS.md). Pure functions, no DOM and no storage:
// landmarks in, repetitions and one short cue out. The reference is AIAC's own demonstration seen from the same side.
// It never scores a movement and never judges injury risk. When joints cannot be seen it says so and does not count.
import {getClip, skeleton} from './strength-motion.js';

export const MIN_CONFIDENCE = .5;
const FULL = .8, HALF = .4, BACK = .25, START_TOLERANCE = 15, HOLD_MS = 400, SHOW_MS = 1500, LOST_MS = 1000, MIN_REP_MS = 600;

// MediaPipe landmark numbers, [left, right].
const POINTS = {shoulders:[11, 12], elbows:[13, 14], wrists:[15, 16], hips:[23, 24], knees:[25, 26], ankles:[27, 28]};
const NAMES = {shoulders:'肩膀', elbows:'手肘', wrists:'手腕', hips:'臀部', knees:'膝蓋', ankles:'腳踝'};
const JOINTS = {knee:['hips', 'knees', 'ankles'], hip:['shoulders', 'hips', 'knees'], elbow:['shoulders', 'elbows', 'wrists'], arm:['hips', 'shoulders', 'elbows']};

const CHECKS = {
  chest:{measure:'lean', over:20, text:'胸口抬高一點'},
  still:{measure:'lean', over:15, text:'身體不要晃，手肘以外保持不動'},
  hinge:{measure:'knee', under:25, text:'臀部往後推，膝蓋少彎一點'},
  line:{measure:'hip', both:20, text:'身體收緊，臀部不要下沉或抬高'},
  even:{text:'兩手高度不一樣，一起出力'},
  high:{measure:'arm', over:20, text:'舉到肩膀高度就好'},
};
const squat = {view:'side', main:'knee', checks:['chest'], range:'再蹲低一點'};
const lunge = {view:'side', main:'knee', legs:true, checks:['chest'], range:'後腳膝蓋再放低一點'};
const hinge = {view:'side', main:'hip', checks:['hinge'], range:'臀部再往後推一點'};
const pushUp = {view:'side', main:'elbow', checks:['line'], full:.6, range:'胸口再放低一點'};
const press = {view:'front', space:'頭頂上方留一個手臂的空間', main:'arm', checks:['even'], range:'手再往上推，推到手臂伸直'};
export const SUPPORTED = {
  'bodyweight-squat':squat, 'bodyweight-box-squat':{...squat, range:'坐到輕碰椅子再站起'}, 'dumbbell-goblet-squat':squat, 'kettlebell-goblet-squat':squat,
  'bodyweight-reverse-lunge':lunge, 'dumbbell-goblet-reverse-lunge':lunge,
  'good-mornings':hinge, 'dumbbell-deadlift':hinge, 'kettlebell-romanian-deadlift':hinge, 'band-romanian-deadlift':hinge,
  'glute-bridge':{view:'side', main:'hip', checks:[], range:'臀部再抬高，身體成一直線'},
  'bodyweight-knee-push-ups':pushUp, 'incline-push-up':pushUp, 'push-up':pushUp,
  'dumbbell-seated-overhead-press':press, 'standing-dumbbell-overhead-press':press, 'band-overhead-press':press,
  'dumbbell-single-arm-neutral-overhead-press':{...press, checks:[], one:true},
  'dumbbell-curl':{view:'side', main:'elbow', checks:['still'], range:'再彎高一點，放下時伸直'},
  'dumbbell-lateral-raise':{view:'front', main:'arm', checks:['high', 'even'], range:'再抬高一點，到肩膀高度'},
};
export const supportsCamera = id => Object.hasOwn(SUPPORTED, id);
export const VIEW_TEXT = {side:'側身對著鏡頭', front:'面向鏡頭'};

const angle = (a, b, c) => {
  const ux = a[0] - b[0], uy = a[1] - b[1], vx = c[0] - b[0], vy = c[1] - b[1], size = Math.hypot(ux, uy) * Math.hypot(vx, vy);
  return size < 1e-9 ? null : Math.acos(Math.max(-1, Math.min(1, (ux * vx + uy * vy) / size))) * 180 / Math.PI;
};
// Angles of one body side from flat [x, y] joints, y up.
function measure(joints, i) {
  const at = name => joints[name][i], out = {};
  for (const [name, [a, b, c]] of Object.entries(JOINTS)) out[name] = joints[a]?.[i] && joints[b]?.[i] && joints[c]?.[i] ? angle(at(a), at(b), at(c)) : null;
  const s = joints.shoulders?.[i], h = joints.hips?.[i];
  out.lean = s && h ? Math.atan2(Math.abs(s[0] - h[0]), s[1] - h[1]) * 180 / Math.PI : null;
  return out;
}

// The demonstration as a table: how far through the movement (0-1) and every angle at that point.
const references = new Map();
export function reference(id) {
  if (references.has(id)) return references.get(id);
  const spec = SUPPORTED[id], clip = getClip(id), axis = spec.view === 'side' ? 2 : 0, rows = [];
  for (let k = 0; k <= 20; k++) {
    const s = skeleton(clip.pose(k / 20, 1)), flat = Object.fromEntries(Object.keys(POINTS).map(name => [name, s[name].map(p => [p[axis], p[1]])]));
    rows.push(measure(flat, 1));
  }
  const start = rows[0][spec.main], end = rows[20][spec.main], back = Math.max(BACK, START_TOLERANCE / Math.abs(end - start));
  const table = rows.map(row => ({...row, progress:(row[spec.main] - start) / (end - start)}));
  const value = {start, end, back:Math.min(back, .5), partial:Math.max(HALF, back + .03), table};
  references.set(id, value);
  return value;
}
function expected(ref, name, progress) {
  const p = Math.max(0, Math.min(1, progress)), at = Math.max(1, ref.table.findIndex(row => row.progress >= p)), a = ref.table[at - 1], b = ref.table[at];
  const t = b.progress - a.progress > 1e-6 ? (p - a.progress) / (b.progress - a.progress) : 0;
  return a[name] + (b[name] - a[name]) * Math.max(0, Math.min(1, t));
}

// One camera frame: 33 landmarks {x, y, visibility} with x, y in 0-1, and the picture's width / height.
export function readFrame(id, landmarks, aspect = 1) {
  const spec = SUPPORTED[id], ref = reference(id), needed = new Set(['shoulders', 'hips', ...JOINTS[spec.main], ...spec.checks.flatMap(c => JOINTS[CHECKS[c].measure] ?? [])]);
  if (!landmarks?.length) return {ok:false, reason:'nobody', text:'看不到人。讓全身入鏡，並占畫面高度約三分之二'};
  const sees = (name, i) => { const p = landmarks[POINTS[name][i]]; return p && (p.visibility ?? 0) >= MIN_CONFIDENCE && p.x > -.02 && p.x < 1.02 && p.y > -.02 && p.y < 1.02; };
  const total = i => [...needed].reduce((n, name) => n + (landmarks[POINTS[name][i]]?.visibility ?? 0), 0);
  const near = total(0) >= total(1) ? 0 : 1, sides = spec.view === 'front' && !spec.one ? [0, 1] : [near];
  const missing = [...needed].filter(name => (spec.one ? [0, 1] : sides).some(i => !sees(name, i)));
  if (missing.length) return {ok:false, reason:'unclear', text:`看不清楚${missing.slice(0, 2).map(n => NAMES[n]).join('和')}，無法判斷`};
  const joints = Object.fromEntries(Object.entries(POINTS).map(([name, ids]) => [name, ids.map((n, i) => sees(name, i) ? [landmarks[n].x * aspect, 1 - landmarks[n].y] : null)]));
  const flatten = name => POINTS[name].map(n => [landmarks[n].x * aspect, 1 - landmarks[n].y]), [sa, sb] = flatten('shoulders'), [ha, hb] = flatten('hips');
  const trunk = Math.hypot((sa[0] + sb[0] - ha[0] - hb[0]) / 2, (sa[1] + sb[1] - ha[1] - hb[1]) / 2), width = Math.hypot(sa[0] - sb[0], sa[1] - sb[1]) / (trunk || 1);
  const both = [0, 1].map(i => measure(joints, i)), through = m => (m[spec.main] - ref.start) / (ref.end - ref.start);
  // Raised arms pull the shoulders together in the picture, so facing the camera is checked with the arms low.
  if (spec.view === 'side' ? width > .55 : width < .45 && !both.some(m => m.arm !== null && through(m) > .4)) return {ok:false, reason:'view', text:`請${VIEW_TEXT[spec.view]}`};
  // In a lunge both knees bend, but one often hides the other: follow the one that is seen bending most.
  const legs = spec.legs ? [0, 1].filter(i => both[i].knee !== null).sort((a, b) => both[a].knee - both[b].knee).slice(0, 1) : sides;
  const used = spec.one ? [through(both[0]) >= through(both[1]) ? 0 : 1] : legs, values = {};
  for (const name of ['knee', 'hip', 'elbow', 'arm', 'lean']) { const list = used.map(i => both[i][name]).filter(v => v !== null); values[name] = list.length ? list.reduce((n, v) => n + v, 0) / list.length : null; }
  if (values[spec.main] === null) return {ok:false, reason:'unclear', text:'看不清楚動作，無法判斷'};
  // The detector sometimes sees a standing or sitting person upside down.
  if (values.lean > 110 && ref.table.every(row => row.lean < 90)) return {ok:false, reason:'unclear', text:'看不清楚姿勢，無法判斷'};
  return {ok:true, values, gap:sides.length === 2 ? Math.abs(both[0][spec.main] - both[1][spec.main]) : 0};
}

// Counts repetitions and picks one cue at a time. Times are milliseconds.
export function createTracker(id) {
  const spec = SUPPORTED[id], ref = reference(id);
  let smooth = null, last = null, lostSince = null, phase = 'wait', peak = 0, full = 0, startedAt = 0, reps = 0, partial = 0, shown = null, faults = new Map();
  const seen = new Map();
  const show = (key, text, t) => { if (!shown || shown.key === key || t - shown.at >= SHOW_MS) { if (shown?.key !== key) seen.set(text, (seen.get(text) ?? 0) + 1); shown = {key, text, at:shown?.key === key ? shown.at : t, until:t + SHOW_MS}; } };

  function update(landmarks, t, aspect) {
    const frame = readFrame(id, landmarks, aspect);
    if (!frame.ok) {
      lostSince ??= t; faults.clear();
      if (t - lostSince >= LOST_MS) { phase = 'wait'; peak = 0; full = 0; smooth = null; shown = null; }
      return {ok:false, reps, partial, progress:null, cue:frame.text, kind:frame.reason};
    }
    // A repetition that was partly out of sight is not counted.
    if (lostSince !== null) { if (t - lostSince >= LOST_MS) phase = 'wait'; lostSince = null; }
    const k = smooth && last !== null ? 1 - Math.exp(-Math.max(0, t - last) / 90) : 1;
    smooth = smooth ? Object.fromEntries(Object.entries(frame.values).map(([n, v]) => [n, v === null ? null : smooth[n] === null ? v : smooth[n] + (v - smooth[n]) * k])) : {...frame.values};
    const step = last === null ? 0 : t - last; last = t;
    const progress = (smooth[spec.main] - ref.start) / (ref.end - ref.start);

    if (phase === 'wait') { if (progress <= ref.back) { phase = 'start'; peak = 0; full = 0; } }
    else if (phase === 'start') {
      if (progress <= ref.back) {
        if (peak >= ref.partial) { partial++; show('range', spec.range, t); }
        peak = 0; full = 0; startedAt = t;
      } else { peak = Math.max(peak, progress); full = progress >= (spec.full ?? FULL) ? full + 1 : 0; if (full >= 2 || full && step >= 150) phase = 'end'; }
    } else if (progress <= ref.back) { if (t - startedAt >= MIN_REP_MS) reps++; phase = 'start'; peak = 0; full = 0; startedAt = t; }

    for (const key of spec.checks) {
      const c = CHECKS[key]; let wrong;
      if (key === 'even') wrong = frame.gap > 20;
      else { const v = smooth[c.measure], diff = v === null ? 0 : v - expected(ref, c.measure, progress); wrong = c.over !== undefined ? diff > c.over : c.under !== undefined ? -diff > c.under : Math.abs(diff) > c.both; }
      if (!wrong) { faults.delete(key); continue; }
      if (!faults.has(key)) faults.set(key, t);
      if (t - faults.get(key) >= HOLD_MS) { show(key, c.text, t); break; }
    }
    if (shown && t > shown.until) shown = null;
    return {ok:true, reps, partial, progress:Math.max(0, Math.min(1, progress)), cue:shown?.text ?? '', kind:shown ? 'cue' : phase === 'wait' ? 'ready' : 'good'};
  }
  return {update, reset() { smooth = null; last = null; lostSince = null; phase = 'wait'; peak = 0; full = 0; reps = 0; partial = 0; shown = null; faults = new Map(); seen.clear(); },
    summary:() => ({reps, partial, cues:[...seen].sort((a, b) => b[1] - a[1]).map(([text]) => text)})};
}
