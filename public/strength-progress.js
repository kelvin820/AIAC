// What the strength log says about each move over time. Only sorts and picks out numbers the user recorded:
// no one-rep maximum, no score, no estimate.
export const METRICS = {kg:'最重一組', reps:'單組最多'};

const session = log => {
  const loaded = log.sets.filter(s => s.kg), kg = loaded.length ? Math.max(...loaded.map(s => s.kg)) : null;
  const best = log.sets.reduce((a, b) => b.reps > a.reps ? b : a);
  return {date:log.date, sets:log.sets, rpe:log.rpe, camera:log.camera, kg, kgReps:kg === null ? null : Math.max(...loaded.filter(s => s.kg === kg).map(s => s.reps)), reps:best.reps, repsKg:best.kg ?? null};
};
// The first time a value was reached is the one worth remembering.
const top = (list, better) => list.reduce((a, b) => a === null || better(b, a) ? b : a, null);

export function moveHistory(logs, id) {
  const sessions = logs.filter(l => l.move === id).sort((a, b) => a.date.localeCompare(b.date)).map(session), weighted = sessions.filter(s => s.kg !== null);
  const metrics = [...(weighted.length ? ['kg'] : []), 'reps'];
  return {id, sessions, metrics, bestKg:top(weighted, (a, b) => a.kg > b.kg || a.kg === b.kg && a.kgReps > b.kgReps), bestReps:top(sessions, (a, b) => a.reps > b.reps)};
}
export const points = (history, metric) => history.sessions.filter(s => s[metric] !== null).map(s => ({date:s.date, value:s[metric], session:s}));
// First and latest value of the metric that says most: weight when it was recorded at least twice, otherwise repetitions.
export function change(history) {
  const metric = points(history, 'kg').length >= 2 ? 'kg' : 'reps', list = points(history, metric);
  return list.length < 2 ? null : {metric, from:list[0].value, to:list.at(-1).value};
}
export const movesByLatest = logs => [...new Set([...logs].sort((a, b) => b.date.localeCompare(a.date) || String(b.at).localeCompare(String(a.at))).map(l => l.move))].map(id => moveHistory(logs, id));

// Round axis steps with at least two lines; repetitions and seconds never get half steps.
export function axis(values, whole = false) {
  const low = Math.min(...values), high = Math.max(...values), span = high - low;
  const step = [.5, 1, 2, 5, 10, 20, 50, 100, 200].filter(s => !whole || s >= 1).find(s => span / s <= 3) ?? 500;
  let from = Math.floor(low / step) * step, to = Math.ceil(high / step) * step;
  if (from === to) { from = Math.max(0, from - step); to += step; }
  return Array.from({length:Math.round((to - from) / step) + 1}, (_, i) => Math.round((from + i * step) * 100) / 100);
}
