// The daily four: which beginner moves to do today, how much, and why.
//
// Rules are docs/ALGORITHMS.md S1–S5 (first version, approved 2026-12-23, AIAC's own thresholds).
// Pure functions with no LLM and no I/O. Recovery only ever scales the session down.
import {CATALOG, EQUIPMENT, MUSCLES, PULL_KIT, SLOTS, TYPES, UNITS, canDo, getMove, owned, suits} from '../public/strength-catalog.js';
import {WELLNESS_FIELDS, readiness} from './wellness.mjs';
import {loadInputs} from './daily-budget.mjs';

export const RULE_VERSION = 'S-v2';
export const STRENGTH_SLOTS = ['lower', 'push', 'pull', 'core'];
export const MAX_LOGS = 5000, MAX_FEEDBACK = 500;
const FEEDBACK = {'no-equipment':'沒有器材或被占用', 'too-hard':'太難', pain:'會痛', other:'想換一個', choose:'自己選的'};
const PAIN_ADVICE = '已停止並排除這個動作。如果疼痛持續、加劇或影響日常活動，請就醫檢查。';

export const emptyStrength = () => ({equipment:null, day:null, logs:[], feedback:[], exclusions:[]});
const isDate = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(`${v}T12:00:00Z`).toISOString().slice(0, 10) === v;
const isTime = v => typeof v === 'string' && Number.isFinite(Date.parse(v));
const record = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const addDays = (date, n) => { const d = new Date(`${date}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const dayNumber = date => Math.round(Date.parse(`${date}T12:00:00Z`) / 86400000);
const fail = text => { throw Error(text); };
const strengthOf = state => ({...emptyStrength(), ...(state.strength ?? {})});

/* ---------- S3: how much ---------- */
export function prescribe({ready, tsb = null, yesterdayLoad = 0, avgDailyLoad = 0, streak = 0}) {
  const reasons = [], missing = [];
  for (const signal of ready?.signals ?? []) if (signal.state === 'flag') reasons.push({key:signal.key, text:`${signal.label} ${signal.value}${/^1/.test(WELLNESS_FIELDS[signal.key]?.unit ?? '') ? '' : ` ${WELLNESS_FIELDS[signal.key]?.unit ?? ''}`}：${signal.text}`});
  const status = ready?.status ?? 'none';
  if (status === 'none' || status === 'insufficient') {
    const have = new Set((ready?.signals ?? []).filter(s => s.state !== 'building').map(s => s.key));
    for (const s of ready?.signals ?? []) if (s.state === 'building') missing.push(`${s.label}${s.text}`);
    for (const key of ['sleepHours', 'hrv', 'restingHr']) if (!have.has(key) && !(ready?.signals ?? []).some(s => s.key === key)) missing.push(`今天的${WELLNESS_FIELDS[key].label}`);
  }
  let plan;
  if (streak >= 3) { plan = {mode:'mobility', sets:1, setsLabel:'1–2 組', rpe:null, rest:true}; reasons.push({key:'streak', text:`已連續 ${streak} 天做肌力訓練，今天建議休息，或只做活動度`}); }
  else if (status === 'low') { plan = {mode:'mobility', sets:1, setsLabel:'1–2 組', rpe:null, rest:false}; reasons.push({key:'low', text:'恢復偏低，今天改做活動度，不做肌力'}); }
  else if (status === 'watch') { plan = {mode:'strength', sets:2, setsLabel:'2 組', rpe:6, rest:false}; reasons.push({key:'watch', text:'有 1 個恢復警訊，今天減為 2 組'}); }
  else if (status === 'good') { plan = {mode:'strength', sets:3, setsLabel:'3 組', rpe:7, rest:false}; reasons.push({key:'good', text:'恢復狀態良好，照正常份量 3 組'}); }
  else { plan = {mode:'strength', sets:2, setsLabel:'2 組', rpe:6, rest:false}; reasons.push({key:'no-data', text:'恢復資料不足，先用保守的 2 組'}); }
  let light = false;
  if (plan.mode === 'strength') {
    if (typeof tsb === 'number' && tsb < -25) { light = true; reasons.push({key:'tsb', text:`狀態值 ${tsb.toFixed(0)}（低於 −25），下肢改低負荷動作`}); }
    if (avgDailyLoad > 0 && yesterdayLoad > 2 * avgDailyLoad) { light = true; reasons.push({key:'yesterday', text:`昨天訓練負荷 ${Math.round(yesterdayLoad)}，超過近 4 週日平均的 2 倍，下肢改低負荷動作`}); }
  }
  return {...plan, light, status, statusLabel:ready?.label ?? '今天還沒有紀錄', reasons, missing};
}

/* ---------- S1, S2: which moves ---------- */
const count = (items, test) => items.reduce((n, item) => n + (test(item) ? 1 : 0), 0);

function rank(slot, ctx) {
  const {date, logs, equipment, blocked, avoid, light, adopted, tooHard} = ctx, yesterday = addDays(date, -1);
  const pool = Object.keys(CATALOG).filter(id => CATALOG[id].slot === slot && suits(id, equipment) && !blocked.has(id) && !avoid.has(id) && (!CATALOG[id].advanced || adopted.has(id)));
  const lowLoad = light && slot === 'lower' ? pool.filter(id => CATALOG[id].light) : [];
  const list = lowLoad.length ? lowLoad : pool, past = logs.filter(l => l.date < date && CATALOG[l.move].slot === slot).at(-1);
  const worked = new Set(logs.filter(l => l.date === yesterday).flatMap(l => CATALOG[l.move].work));
  return list.map((id, i) => {
    const m = CATALOG[id], same = logs.filter(l => l.date < date && CATALOG[l.move].slot === slot && CATALOG[l.move].type === m.type).reverse(), at = same.findIndex(l => l.move !== id), run = at < 0 ? same.length : at, notes = [];
    let score = 0;
    if (past && CATALOG[past.move].type !== m.type) { score += 3; notes.push(`上次練${TYPES[CATALOG[past.move].type]}，今天換${TYPES[m.type]}`); }
    // Bodyweight and dumbbell moves come first; other kit only wins when it adds something, such as a vertical pull.
    const kit = m.need.filter(item => !['chair', 'bench'].includes(item)); if (kit.every(item => item === 'dumbbell')) { score += 2; notes.push(kit.length ? '啞鈴動作優先' : '徒手就能做'); }
    if (run >= 1 && run <= 2) { score += 1.5; notes.push(`已連續練 ${run} 次，再練一次更熟`); } else if (run >= 3) score -= 1;
    const tired = m.work.filter(x => worked.has(x)); score -= 2 * tired.length;
    if (logs.some(l => l.date === yesterday && l.move === id)) score -= 4;
    if (tooHard.has(id)) score -= 3;
    if (!run) notes.push(logs.some(l => l.move === id) ? '一陣子沒練了' : '第一次做，先學動作');
    if (worked.size && !tired.length) notes.push('避開昨天練過的部位');
    return {id, score, notes, last:logs.filter(l => l.move === id && l.date < date).at(-1)?.date ?? '', tie:(i + dayNumber(date)) % list.length};
  }).sort((a, b) => b.score - a.score || a.last.localeCompare(b.last) || a.tie - b.tie);
}

function context(state, date) {
  const s = strengthOf(state), recent = s.feedback.filter(f => f.date >= addDays(date, -28));
  return {date, equipment:s.equipment ?? [], logs:s.logs, blocked:new Set(s.exclusions.map(e => e.move)),
    avoid:new Set(s.feedback.filter(f => f.date === date && f.kind !== 'choose').map(f => f.move)), tooHard:new Set(recent.filter(f => f.kind === 'too-hard').map(f => f.move)),
    adopted:new Set([...s.logs.map(l => l.move), ...s.feedback.filter(f => f.kind === 'choose').map(f => f.move)])};
}

function trainingStreak(logs, date) {
  let n = 0;
  while (logs.some(l => l.date === addDays(date, -n - 1) && CATALOG[l.move].slot !== 'mobility')) n++;
  return n;
}

// The picks for today. Moves already recorded or chosen stay; the rest follow the rules.
function buildPicks(state, date, plan) {
  const s = strengthOf(state), ctx = {...context(state, date), light:plan.light}, done = new Set(s.logs.filter(l => l.date === date).map(l => l.move));
  const key = `${plan.mode}:${plan.light}`, stored = s.day?.date === date ? s.day.picks : [], same = s.day?.date === date && s.day.key === key;
  // Once something is recorded the list stays, even if recovery data arrives later; only the amount goes down.
  const started = stored.some(p => done.has(p.move));
  const usable = id => done.has(id) || (same || started) && !ctx.blocked.has(id) && !ctx.avoid.has(id) && (started ? canDo : suits)(id, ctx.equipment);
  const slots = started ? stored.map(p => p.slot) : plan.mode === 'mobility' ? Array(4).fill('mobility') : STRENGTH_SLOTS;
  const keep = started ? stored.filter(p => usable(p.move)) : same ? stored.filter(p => usable(p.move)) : [];
  const taken = new Set(keep.map(p => p.move)), left = [...keep];
  return slots.map(slot => {
    const at = left.findIndex(p => p.slot === slot);
    const kept = at >= 0 ? left.splice(at, 1)[0] : null;
    const options = rank(slot, ctx).filter(o => !taken.has(o.id) || o.id === kept?.move);
    const chosen = kept ? {id:kept.move, notes:kept.why ? [kept.why] : options.find(o => o.id === kept.move)?.notes ?? []} : options[0];
    if (!chosen) return {slot, move:null, notes:[], options:[]};
    taken.add(chosen.id);
    return {slot, move:chosen.id, why:kept?.why, notes:chosen.notes, options:options.filter(o => o.id !== chosen.id).map(o => o.id)};
  });
}

/* ---------- S4: progress ---------- */
const latest = (logs, id) => logs.filter(l => l.move === id);
export function progressFor(logs, id, status, date) {
  if (status !== 'good') return null;
  const m = CATALOG[id], last = latest(logs, id).filter(l => l.date < date).slice(-2);
  if (last.length < 2 || !last.every(l => l.rpe !== null && l.rpe <= 7 && l.sets.length >= 2 && l.sets.every(set => set.reps >= m.target[1]))) return null;
  const heavy = m.weight && last.every(l => l.sets.every(set => set.kg));
  if (heavy) return {kind:'weight', text:`最近 2 次都做滿 ${m.target[1]} ${UNITS[m.unit]}，RPE 7 以下。可以考慮加重一級，例如 +1–2 公斤。`};
  if (m.harder) return {kind:'harder', move:m.harder, text:`最近 2 次都做滿，RPE 7 以下。可以考慮換成「${CATALOG[m.harder].name}」。`};
  return {kind:'slower', text:'最近 2 次都做滿，RPE 7 以下。可以考慮放慢下放速度，或在終點多停 1–2 秒。'};
}

/* ---------- View ---------- */
export function strengthView(state, today) {
  const s = strengthOf(state), base = {today, rule:RULE_VERSION, equipment:s.equipment, exclusions:s.exclusions, ready:s.equipment !== null};
  if (s.equipment === null) return {...base, picks:[], reasons:[], missing:[]};
  const plan = prescribe({ready:readiness(state.wellness ?? [], today), ...loadInputs(state, today), streak:trainingStreak(s.logs, today)});
  const have = owned(s.equipment);
  const picks = buildPicks(state, today, plan).map(p => {
    if (!p.move) return {slot:p.slot, move:null, text:'今天這一格沒有適合的動作，可以跳過。'};
    const log = s.logs.find(l => l.date === today && l.move === p.move) ?? null, previous = latest(s.logs, p.move).filter(l => l.date < today).at(-1) ?? null;
    return {slot:p.slot, move:p.move, sets:plan.sets, setsLabel:plan.setsLabel, reasons:p.notes.slice(0, 2), log, previous, progress:log ? null : progressFor(s.logs, p.move, plan.status, today),
      options:p.options.filter(id => canDo(id, s.equipment))};
  });
  const late = plan.mode === 'mobility' && picks.some(p => p.move && p.slot !== 'mobility');
  const note = late ? '你今天已經開始訓練，所以清單不變。以目前的恢復狀況，建議做到這裡就好。' : plan.mode === 'strength' && !PULL_KIT.some(item => have.has(item)) ? '徒手的「拉」阻力有限，有一條彈力帶或一對啞鈴會更有效。' : null;
  const days = [...new Set(s.logs.map(l => l.date))].sort().reverse();
  return {...base, mode:plan.mode, light:plan.light, rest:plan.rest, sets:plan.sets, setsLabel:plan.setsLabel, rpe:plan.rpe, status:plan.status, statusLabel:plan.statusLabel, reasons:plan.reasons, missing:plan.missing, note, picks,
    done:count(picks, p => p.log), total:count(picks, p => p.move), week:count(days, d => d > addDays(today, -7) && d <= today), days:days.slice(0, 60)};
}

/* ---------- Actions ---------- */
const checkEquipment = list => Array.isArray(list) && list.length <= 20 && list.every(item => Object.hasOwn(EQUIPMENT, item));
function checkLog(input) {
  const m = getMove(input?.move); if (!m) fail('找不到這個動作。');
  if (!Array.isArray(input.sets) || !input.sets.length || input.sets.length > 10) fail('請記錄 1–10 組。');
  const top = m.unit === 'seconds' ? 600 : 100;
  const sets = input.sets.map(set => {
    const reps = Number(set?.reps), kg = set?.kg === null || set?.kg === undefined || set.kg === '' ? null : Number(set.kg);
    if (!Number.isInteger(reps) || reps < 1 || reps > top) fail(`每組請填 1–${top} ${m.unit === 'seconds' ? '秒' : '下'}。`);
    if (kg !== null && (!Number.isFinite(kg) || kg < 0 || kg > 300)) fail('重量請填 0–300 公斤。');
    return {reps, kg:kg === null ? null : Math.round(kg * 100) / 100};
  });
  const rpe = input.rpe === null || input.rpe === undefined || input.rpe === '' ? null : Number(input.rpe);
  if (rpe !== null && (!Number.isFinite(rpe) || rpe < 1 || rpe > 10)) fail('RPE 請填 1–10。');
  return {move:input.move, sets, rpe, camera:input.camera === true};
}

// Shared by the server and the browser demo. Changes state.strength in place.
export function strengthAction(state, body, today, now = new Date().toISOString()) {
  const s = state.strength = strengthOf(state);
  if (body?.action === 'equipment') {
    if (!checkEquipment(body.equipment)) fail('請選擇清單中的器材。');
    s.equipment = Object.keys(EQUIPMENT).filter(item => body.equipment.includes(item)); return;
  }
  if (body?.action === 'remove-log') {
    const before = s.logs.length; s.logs = s.logs.filter(l => !(l.date === body.date && l.move === body.move));
    if (s.logs.length === before) fail('找不到這筆紀錄。'); return;
  }
  if (body?.action === 'clear-pain') {
    if (!s.exclusions.some(e => e.move === body.move)) fail('這個動作沒有被排除。');
    s.exclusions = s.exclusions.filter(e => e.move !== body.move); s.feedback = s.feedback.filter(f => !(f.move === body.move && f.kind === 'pain' && f.date === today)); return;
  }
  if (s.equipment === null) fail('請先選擇你有的器材。');
  // Freeze today's list, so what the user saw is what they change.
  const lock = () => { const view = strengthView(state, today); return {date:today, key:`${view.mode}:${view.light}`, picks:view.picks.filter(p => p.move).map(p => ({slot:p.slot, move:p.move, ...(s.day?.date === today && s.day.picks.find(x => x.move === p.move)?.why ? {why:s.day.picks.find(x => x.move === p.move).why} : {})}))}; };
  if (body?.action === 'log') {
    // Sets recorded without a connection arrive later with their own date and time. A newer record of the same move wins.
    const late = body.date !== undefined || body.at !== undefined, date = late ? body.date : today, at = late ? body.at : now;
    if (late && !(isDate(date) && isTime(at) && date <= today && date >= addDays(today, -30) && Date.parse(at) <= Date.parse(now) + 300_000)) fail('離線紀錄的日期不正確。');
    const log = checkLog(body); if (late && s.logs.some(l => l.date === date && l.move === log.move && Date.parse(l.at) >= Date.parse(at))) return;
    if (date === today) s.day = lock();
    s.logs = s.logs.filter(l => !(l.date === date && l.move === log.move)); s.logs.push({date, at, ...log}); if (date !== today) s.logs.sort((a, b) => a.date.localeCompare(b.date));
    if (s.logs.length > MAX_LOGS) s.logs = s.logs.slice(-MAX_LOGS); return;
  }
  if (body?.action === 'swap') {
    const {move, reason} = body; if (!['no-equipment', 'too-hard', 'pain', 'other', 'choose'].includes(reason)) fail('請選擇更換原因。');
    if (!getMove(move)) fail('找不到這個動作。');
    if (reason === 'pain') { if (!s.exclusions.some(e => e.move === move)) s.exclusions.push({move, date:today}); }
    const day = lock(), pick = day.picks.find(p => p.move === move), logged = s.logs.some(l => l.date === today && l.move === move);
    if (logged && reason !== 'pain') fail('這個動作今天已經記錄，不能更換。');
    if (reason !== 'choose' || !pick) s.feedback.push({date:today, at:now, move, kind:reason === 'choose' ? 'other' : reason});
    if (pick && !logged) {
      const view = strengthView(state, today), current = new Set(day.picks.map(p => p.move)), slot = CATALOG[move].slot;
      const legal = id => id && CATALOG[id]?.slot === slot && !current.has(id) && canDo(id, s.equipment) && !s.exclusions.some(e => e.move === id) && !s.feedback.some(f => f.date === today && f.move === id && f.kind !== 'choose');
      let next = null;
      if (body.to !== undefined) { if (!legal(body.to)) fail('這個替換動作目前不能選。'); next = body.to; s.feedback.push({date:today, at:now, move:next, kind:'choose'}); }
      else if (reason === 'too-hard') { for (let id = CATALOG[move].easier, i = 0; id && i < 6; id = CATALOG[id].easier, i++) if (legal(id)) { next = id; break; } }
      if (!next) next = rank(slot, {...context(state, today), light:view.light}).map(o => o.id).filter(legal).sort((a, b) => (reason === 'no-equipment' ? (CATALOG[b].type === CATALOG[move].type) - (CATALOG[a].type === CATALOG[move].type) : 0))[0] ?? null;
      day.picks = day.picks.flatMap(p => p !== pick ? [p] : next ? [{slot, move:next, why:body.to !== undefined ? '你選的替換動作' : reason === 'too-hard' ? `「${CATALOG[move].name}」太難，先做這個` : `取代「${CATALOG[move].name}」（${FEEDBACK[reason]}）`}] : []);
    }
    s.day = day; if (s.feedback.length > MAX_FEEDBACK) s.feedback = s.feedback.slice(-MAX_FEEDBACK);
    return reason === 'pain' ? {notice:PAIN_ADVICE} : undefined;
  }
  fail('肌力訓練操作不正確。');
}

/* ---------- Coach and backup ---------- */
const setsText = log => log.sets.map(set => `${set.reps}${set.kg ? `@${set.kg}kg` : ''}`).join('、');
export function strengthForCoach(state, today) {
  const s = strengthOf(state), view = strengthView(state, today); if (!view.ready) return null;
  return {equipment:s.equipment.map(item => EQUIPMENT[item].label), today:{mode:view.mode === 'mobility' ? '活動度' : '肌力', amount:view.setsLabel, maxRpe:view.rpe, suggestRest:view.rest, reasons:view.reasons.map(r => r.text), missing:view.missing,
    moves:view.picks.filter(p => p.move).map(p => ({name:CATALOG[p.move].name, slot:SLOTS[p.slot], muscles:CATALOG[p.move].work.map(x => MUSCLES[x]), target:`${CATALOG[p.move].target.join('–')} ${UNITS[CATALOG[p.move].unit]}`, reasons:p.reasons, ...(p.log ? {done:setsText(p.log), rpe:p.log.rpe} : {}), ...(p.progress ? {suggestion:p.progress.text} : {})}))},
    recent:s.logs.filter(l => l.date < today && l.date >= addDays(today, -14)).slice(-24).map(l => ({date:l.date, name:CATALOG[l.move].name, sets:setsText(l), rpe:l.rpe})),
    stoppedForPain:s.exclusions.map(e => ({name:CATALOG[e.move].name, since:e.date}))};
}

export function restoreStrength(input) {
  if (input === undefined) return emptyStrength();
  const check = ok => { if (!ok) throw Error('備份的肌力訓練格式不正確。'); }, known = id => Boolean(getMove(id));
  check(record(input) && (input.equipment === null || checkEquipment(input.equipment)) && Array.isArray(input.logs) && input.logs.length <= MAX_LOGS && Array.isArray(input.feedback) && input.feedback.length <= MAX_FEEDBACK && Array.isArray(input.exclusions));
  const logs = input.logs.map(l => { check(record(l) && isDate(l.date) && isTime(l.at)); try { return {date:l.date, at:l.at, ...checkLog(l)}; } catch { check(false); } });
  check(new Set(logs.map(l => `${l.date}:${l.move}`)).size === logs.length);
  const feedback = input.feedback.map(f => { check(record(f) && isDate(f.date) && isTime(f.at) && known(f.move) && Object.hasOwn(FEEDBACK, f.kind)); return {date:f.date, at:f.at, move:f.move, kind:f.kind}; });
  const exclusions = input.exclusions.map(e => { check(record(e) && isDate(e.date) && known(e.move)); return {move:e.move, date:e.date}; });
  check(new Set(exclusions.map(e => e.move)).size === exclusions.length);
  let day = null;
  if (input.day) {
    check(record(input.day) && isDate(input.day.date) && /^(strength|mobility):(true|false)$/.test(input.day.key) && Array.isArray(input.day.picks) && input.day.picks.length <= 4);
    day = {date:input.day.date, key:input.day.key, picks:input.day.picks.map(p => { check(record(p) && known(p.move) && CATALOG[p.move].slot === p.slot && (p.why === undefined || typeof p.why === 'string' && p.why.length <= 200)); return {slot:p.slot, move:p.move, ...(p.why ? {why:p.why} : {})}; })};
  }
  return {equipment:input.equipment === null ? null : [...input.equipment], day, logs:logs.sort((a, b) => a.date.localeCompare(b.date)), feedback, exclusions};
}
