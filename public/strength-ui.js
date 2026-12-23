// Today's four moves, the move library and the strength log. Rules live in src/strength-coach.mjs;
// this file only shows its result and sends what the user did. Nothing here calls an LLM.
import {CATALOG, EQUIPMENT, MUSCLES, PRESETS, SLOTS, TYPES, UNITS, targetText} from './strength-catalog.js';
import {SUPPORTED, VIEW_TEXT, supportsCamera} from './pose-core.js';
import {REST_CHOICES, createSets, nextMove, restSeconds} from './workout-core.js';
import {METRICS, axis, change, moveHistory, movesByLatest, points} from './strength-progress.js';

const demoModule = './strength-demo.js', cameraModule = './pose-ui.js';
const thumb = id => `./thumbs/${id}.webp`;
const kindOf = m => m.need.includes('dumbbell') ? 'dumbbell' : m.need.every(x => x === 'chair') ? 'bodyweight' : 'other';
const KINDS = {simple:'徒手與啞鈴', bodyweight:'只看徒手', dumbbell:'只看啞鈴', other:'其他器材', all:'全部'};
const REASONS = {'no-equipment':'沒有器材或被占用', 'too-hard':'太難了', other:'想換別的'};
const setText = (log, m) => log.sets.map(s => `${s.reps} ${UNITS[m.unit]}${s.kg ? ` × ${s.kg} kg` : ''}`).join('、');

const clock = seconds => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
// Rest length and sound are screen preferences of this browser, not training data.
function loadPrefs() { try { const p = JSON.parse(localStorage.getItem('aiac-workout')) ?? {}; return {rest:restSeconds(p.rest), sound:p.sound !== false}; } catch { return {rest:restSeconds(), sound:true}; } }
function savePrefs(prefs) { try { localStorage.setItem('aiac-workout', JSON.stringify(prefs)); } catch { /* private window: the choice lasts until the page closes */ } }

export function mountStrength({getState, submit, escape:esc}) {
  const $ = s => document.querySelector(s), dialog = $('#move-dialog'), reduced = matchMedia('(prefers-reduced-motion:reduce)');
  let library = {kind:'simple', slot:'', query:'', shown:40}, data = null, live = null, camera = null, counted = [], editing = false, allMoves = false, chart = null;
  let run = null, session = false, audio = null, wake = null; const prefs = loadPrefs(), drafts = new Map();
  const view = () => getState().strengthView;

  /* ---------- Today ---------- */
  function equipmentForm(current) {
    const chosen = new Set(current ?? PRESETS.dumbbell.equipment);
    return `<article class="card st-setup"><h2>${current ? '更改器材' : '你有哪些器材？'}</h2><p class="muted">只推薦你做得到的動作。沒有器材也能練。</p>
      <div class="st-presets" role="group" aria-label="快速選擇">${Object.entries(PRESETS).map(([key, p]) => `<button type="button" class="secondary" data-st-preset="${key}" aria-pressed="${p.equipment.length === chosen.size && p.equipment.every(x => chosen.has(x))}">${p.label}</button>`).join('')}</div>
      <form id="st-equipment"><fieldset><legend>再微調</legend>${Object.entries(EQUIPMENT).map(([key, e]) => `<label class="st-kit"><input type="checkbox" name="equipment" value="${key}"${chosen.has(key) ? ' checked' : ''}> ${e.label}</label>`).join('')}</fieldset>
      <div class="actions"><button class="primary" type="submit">${current ? '儲存器材' : '看今天的 4 個動作'}</button>${current ? '<button type="button" class="secondary" data-st-cancel>取消</button>' : ''}</div></form></article>`;
  }

  function status(v) {
    const amount = v.mode === 'mobility' ? `活動度 · ${v.setsLabel}` : `${v.setsLabel} · RPE ${v.sets >= 3 ? '6–7' : '6 以下'}`;
    return `<article class="card st-status" data-status="${v.status}"><div class="st-status-line"><span class="st-chip">${esc(v.statusLabel)}</span><strong>${amount}</strong><button type="button" class="text-button" data-tab="health">${v.missing.length ? '補上恢復資料' : '查看恢復'}</button></div>
      <ul>${v.reasons.map(r => `<li>${esc(r.text)}</li>`).join('')}</ul>${v.missing.length ? `<p class="small">還缺：${v.missing.map(esc).join('、')}</p>` : ''}${v.rest ? '<p class="st-rest">今天休息也算照計畫。</p>' : ''}${v.note ? `<p class="small">${esc(v.note)}</p>` : ''}</article>`;
  }

  function card(p, v) {
    if (!p.move) return `<article class="st-card st-empty"><span class="st-slot">${SLOTS[p.slot]}</span><p>${esc(p.text)}</p></article>`;
    const m = CATALOG[p.move], id = p.move;
    return `<article class="st-card${p.log ? ' is-done' : ''}"><button type="button" class="st-thumb" data-st-open="${id}" aria-label="看${m.name}的 3D 示範"><img src="${thumb(id)}" width="480" height="400" alt="" loading="lazy"><span class="st-slot">${SLOTS[p.slot]}</span>${p.log ? '<span class="st-done">已完成</span>' : ''}</button>
      <div class="st-body"><h2>${m.name}</h2><p class="st-target">${p.log ? setText(p.log, m) : `${v.setsLabel} × ${targetText(m)}`}</p>
      <p class="st-muscles">${m.work.map(x => MUSCLES[x]).join('、')}</p>${p.log ? '' : `<ul class="st-why">${p.reasons.map(r => `<li>${esc(r)}</li>`).join('')}</ul>`}${p.progress ? `<p class="st-progress">${esc(p.progress.text)}</p>` : ''}
      <div class="actions"><button type="button" class="secondary" data-st-open="${id}">${p.log ? '修改紀錄' : '開始'}</button>${p.log ? '' : `<button type="button" class="secondary" data-st-swap="${id}">換一個</button>`}</div></div></article>`;
  }

  function renderToday() {
    const v = view(), root = $('#st-today');
    if (!v.ready || editing) { root.innerHTML = equipmentForm(v.equipment); return; }
    const finished = v.total > 0 && v.done === v.total;
    const start = finished || !v.total ? '' : `<button type="button" class="${v.rest || v.mode === 'mobility' && v.done ? 'secondary' : 'primary'} st-start" data-st-start>${v.done ? `繼續訓練（還有 ${v.total - v.done} 個）` : v.mode === 'mobility' ? '開始活動度' : '開始訓練'}</button>`;
    root.innerHTML = `${status(v)}${start}${finished ? `<article class="card st-finish"><h2>今天的 ${v.total} 個動作都完成了</h2><p>這 7 天練了 ${v.week} 天。明天會依恢復狀況和今天的紀錄重新安排。</p><button type="button" class="text-button" data-tab="records">查看紀錄 →</button></article>` : ''}
      <div class="st-grid">${v.picks.map(p => card(p, v)).join('')}</div>
      <p class="st-foot small"><span>器材：${v.equipment.length ? v.equipment.map(x => EQUIPMENT[x].label).join('、') : '徒手'}</span><button type="button" class="text-button" data-st-edit>更改器材</button></p>${excluded(v)}`;
  }
  const excluded = v => v.exclusions.length ? `<article class="card st-excluded"><h2>因疼痛停用的動作</h2><p class="small">不會再推薦。疼痛持續、加劇或影響日常活動時，請就醫檢查。</p><ul>${v.exclusions.map(e => `<li>${CATALOG[e.move].name}<span class="small">${e.date} 起</span><button type="button" class="text-button" data-st-clear="${e.move}">已經不痛，恢復推薦</button></li>`).join('')}</ul></article>` : '';

  /* ---------- Library ---------- */
  function renderLibrary() {
    const root = $('#st-library'), q = library.query.trim().toLowerCase();
    const match = (names, kind, slot) => (!q || names.some(n => n.toLowerCase().includes(q))) && (library.kind === 'all' || library.kind === kind || library.kind === 'simple' && kind !== 'other') && (!library.slot || library.slot === slot);
    const own = Object.entries(CATALOG).filter(([id, m]) => match([m.name, id.replaceAll('-', ' '), ...m.work.map(x => MUSCLES[x])], kindOf(m), m.slot));
    const rest = !data || library.slot ? [] : data.exercises.filter(e => !CATALOG[e.id] && match([e.name, e.en, ...e.primary.map(x => MUSCLES[x] ?? x)], e.equipment.some(x => !['Bodyweight', 'Dumbbell', 'Bench', 'Chair'].includes(x)) ? 'other' : e.equipment.includes('Dumbbell') ? 'dumbbell' : 'bodyweight', ''));
    root.innerHTML = `<h2 class="st-section">新手精選 <span class="small">${own.length} 個，都有 3D 示範與要領</span></h2>
      <div class="st-library-grid">${own.map(([id, m]) => `<button type="button" class="st-tile" data-st-open="${id}"><img src="${thumb(id)}" width="480" height="400" alt="" loading="lazy"><strong>${m.name}</strong><span>${SLOTS[m.slot]} · ${m.work.map(x => MUSCLES[x]).join('、')}</span></button>`).join('') || '<p class="muted">沒有符合的精選動作。</p>'}</div>
      ${library.slot ? '' : `<h2 class="st-section">完整資料庫 <span class="small">${data ? `${rest.length} 個，僅供查詢，不會自動推薦` : '載入中…'}</span></h2>
      <ul class="st-list">${rest.slice(0, library.shown).map(e => `<li><a href="${esc(e.url)}" target="_blank" rel="noreferrer">${esc(e.name)} ↗</a><span>${e.primary.map(x => MUSCLES[x] ?? esc(x)).join('、')}</span></li>`).join('')}</ul>${rest.length > library.shown ? '<button type="button" class="secondary" data-st-more>顯示更多</button>' : ''}`}
      <p class="small st-credit">動作名稱、肌群與器材：Exercise data by <a href="https://movekit.com" target="_blank" rel="noreferrer">MoveKit</a>, licensed under <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>（已節錄並轉為繁體）。${Object.values(CATALOG).filter(m => m.own).map(m => m.name).join('、')}為 AIAC 自編。3D 示範與要領由 AIAC 製作。</p>`;
  }
  async function openLibrary() {
    renderLibrary(); if (data) return;
    try { const response = await fetch('./exercises.json'); if (!response.ok) throw Error(); data = await response.json(); } catch { data = {exercises:[]}; }
    renderLibrary();
  }

  /* ---------- Records ---------- */
  function renderRecords() {
    const v = view(), logs = getState().strength?.logs ?? [], root = $('#st-records');
    if (!logs.length) { root.innerHTML = '<article class="card"><h2>還沒有肌力紀錄</h2><p class="muted">完成今天的第一個動作後，組數、次數和重量會出現在這裡。</p><button type="button" class="primary" data-tab="today">看今天的動作</button></article>'; return; }
    root.innerHTML = `<div class="kpi-row st-kpis"><div class="kpi lead"><span>近 7 天</span><strong>${v.week}<small>天</small></strong></div><div class="kpi"><span>累計</span><strong>${new Set(logs.map(l => l.date)).size}<small>天</small></strong></div><div class="kpi"><span>練過的動作</span><strong>${new Set(logs.map(l => l.move)).size}<small>種</small></strong></div></div>
      ${moveList(logs)}<h2 class="st-section">每天的紀錄</h2>
      ${v.days.map(date => `<article class="card st-day"><h2>${date}</h2><ul>${logs.filter(l => l.date === date).map(l => { const m = CATALOG[l.move]; return `<li><strong>${m.name}</strong><span>${setText(l, m)}</span><span class="small">${[l.rpe ? `RPE ${l.rpe}` : '', l.camera ? '鏡頭計次' : ''].filter(Boolean).join(' · ')}</span><button type="button" class="text-button" data-st-remove="${l.move}" data-date="${date}" aria-label="刪除 ${date} ${m.name}">刪除</button></li>`; }).join('')}</ul></article>`).join('')}`;
  }

  const unitOf = (m, metric) => metric === 'kg' ? 'kg' : UNITS[m.unit];
  const shortDate = date => `${Number(date.slice(5, 7))}/${Number(date.slice(8))}`;
  function moveList(logs) {
    const list = movesByLatest(logs), shown = allMoves ? list : list.slice(0, 6);
    return `<h2 class="st-section">每個動作的變化 <span class="small">第一次 → 最近一次</span></h2><div class="st-moves">${shown.map(h => { const m = CATALOG[h.id], c = change(h); return `<button type="button" data-st-progress="${h.id}"><img src="${thumb(h.id)}" width="480" height="400" alt="" loading="lazy"><span><strong>${m.name}</strong><span>${h.sessions.length} 次 · 最近 ${shortDate(h.sessions.at(-1).date)}</span></span><span class="st-change">${c ? `${METRICS[c.metric]}<b>${c.from === c.to ? c.to : `${c.from} → ${c.to}`} ${unitOf(m, c.metric)}</b>` : '再練一次就能比較'}</span></button>`; }).join('')}</div>${list.length > shown.length ? `<button type="button" class="text-button" data-st-all>顯示全部 ${list.length} 個動作</button>` : ''}`;
  }

  /* ---------- One move over time ---------- */
  function openProgress(id) {
    const m = CATALOG[id], h = moveHistory(getState().strength?.logs ?? [], id); if (!h.sessions.length) return;
    close(); delete dialog.dataset.move; chart = {h, m, metric:h.metrics[0], at:null};
    const tile = (label, value, note) => `<div class="kpi"><span>${label}</span><strong>${value}</strong><small>${note}</small></div>`;
    dialog.innerHTML = `<div class="st-dialog-head"><div><h2 id="move-title">${m.name}的變化</h2><p class="small">共 ${h.sessions.length} 次，${h.sessions[0].date} 起</p></div><button type="button" class="st-close" data-st-close aria-label="關閉">×</button></div><p class="st-notice" role="alert"></p>
      <div class="st-progress-body"><div class="kpi-row st-best">${h.bestKg ? tile(METRICS.kg, `${h.bestKg.kg}<small>kg</small>`, `${h.bestKg.kgReps} ${UNITS[m.unit]} · ${h.bestKg.date}`) : ''}${tile(METRICS.reps, `${h.bestReps.reps}<small>${UNITS[m.unit]}</small>`, `${h.bestReps.repsKg ? `${h.bestReps.repsKg} kg · ` : ''}${h.bestReps.date}`)}</div>
      ${h.metrics.length > 1 ? `<div class="st-kinds" role="group" aria-label="圖表數值">${h.metrics.map(k => `<button type="button" data-st-metric="${k}" aria-pressed="${k === chart.metric}">${k === 'kg' ? '重量' : m.unit === 'seconds' ? '秒數' : '次數'}</button>`).join('')}</div>` : ''}
      <figure class="st-chart"><figcaption></figcaption><div class="st-plot"></div><p class="small st-chart-note"></p></figure>
      <div class="st-table"><table><caption class="small">歷次紀錄，新的在上面</caption><thead><tr><th scope="col">日期</th><th scope="col">每組</th><th scope="col">RPE</th></tr></thead><tbody>${[...h.sessions].reverse().map(s => `<tr><th scope="row">${s.date}</th><td>${setText(s, m)}${s.camera ? ' <span class="small">鏡頭計次</span>' : ''}</td><td>${s.rpe ?? '—'}</td></tr>`).join('')}</tbody></table></div>
      <p class="small">數字都來自你的紀錄，沒有估算。沒填重量的那次不會畫在重量圖上。</p><button type="button" class="secondary" data-st-open="${id}">看示範與要領</button></div>`;
    dialog.showModal(); dialog.scrollTo(0, 0); drawChart();
  }

  function drawChart() {
    const plot = dialog.querySelector('.st-plot'); if (!plot || !chart) return;
    const {h, m, metric} = chart, list = points(h, metric), unit = unitOf(m, metric), W = Math.max(260, plot.clientWidth), H = 220, L = 40, R = 48, T = 16, B = 30;
    const ticks = axis(list.map(p => p.value), metric !== 'kg'), day = p => Date.parse(`${p.date}T12:00:00Z`), first = day(list[0]), span = day(list.at(-1)) - first;
    const x = p => span ? L + 8 + (day(p) - first) / span * (W - L - R - 8) : (L + W - R) / 2, y = v => T + (ticks.at(-1) - v) / (ticks.at(-1) - ticks[0]) * (H - T - B), last = list.at(-1);
    dialog.querySelector('.st-chart figcaption').textContent = `每次訓練${metric === 'kg' ? '最重一組的重量' : m.unit === 'seconds' ? '撐最久的一組' : '次數最多的一組'}（${unit}）`;
    plot.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" tabindex="0" role="img" aria-label="${m.name}，${list.length > 1 ? `${list.length} 次，從 ${list[0].value} 到 ${last.value} ${unit}。用左右方向鍵逐次查看。` : `只有 1 次，${last.value} ${unit}`}">${ticks.map(t => `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}"/><text class="axis" x="${L - 8}" y="${y(t) + 4}" text-anchor="end">${t}</text>`).join('')}
      <text class="axis" x="${span ? L + 8 : x(last)}" y="${H - 8}" text-anchor="${span ? 'start' : 'middle'}">${shortDate(list[0].date)}</text>${span ? `<text class="axis" x="${W - R}" y="${H - 8}" text-anchor="end">${shortDate(last.date)}</text>` : ''}
      <line class="cross" y1="${T}" y2="${H - B}" visibility="hidden"/>${span ? `<polyline class="line" points="${list.map(p => `${x(p).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ')}"/>` : ''}${list.length <= 40 ? list.map(p => `<circle class="dot" cx="${x(p).toFixed(1)}" cy="${y(p.value).toFixed(1)}" r="4.5"/>`).join('') : ''}<circle class="dot now" r="6.5" visibility="hidden"/><text class="end" x="${x(last) + 10}" y="${y(last.value) + 4}">${last.value}</text></svg><div class="st-tip" role="status" hidden></div>`;
    dialog.querySelector('.st-chart-note').textContent = list.length < 2 ? '只有 1 次紀錄，再練一次就能比較。' : metric === 'reps' && h.bestKg ? '加重後次數變少，不代表退步，請和重量一起看。' : '';
    const svg = plot.querySelector('svg'), tip = plot.querySelector('.st-tip'), cross = svg.querySelector('.cross'), now = svg.querySelector('.now');
    const hide = () => { chart.at = null; tip.hidden = true; for (const el of [cross, now]) el.setAttribute('visibility', 'hidden'); };
    const show = i => {
      const p = list[chart.at = Math.max(0, Math.min(list.length - 1, i))], px = x(p), s = p.session;
      cross.setAttribute('x1', px); cross.setAttribute('x2', px); now.setAttribute('cx', px); now.setAttribute('cy', y(p.value)); for (const el of [cross, now]) el.setAttribute('visibility', 'visible');
      tip.innerHTML = `<strong>${p.value} ${unit}</strong><span>${p.date}</span><span>${setText(s, m)}</span>${s.rpe ? `<span>RPE ${s.rpe}</span>` : ''}`; tip.hidden = false;
      tip.style.left = `${Math.max(0, Math.min(W - tip.offsetWidth, px < W / 2 ? px + 12 : px - tip.offsetWidth - 12))}px`;
    };
    svg.onpointermove = svg.onpointerdown = e => { const at = (e.clientX - svg.getBoundingClientRect().left) * W / svg.getBoundingClientRect().width; show(list.reduce((best, p, i) => Math.abs(x(p) - at) < Math.abs(x(list[best]) - at) ? i : best, 0)); };
    svg.onpointerleave = e => { if (e.pointerType === 'mouse') hide(); }; svg.onblur = hide;
    svg.onkeydown = e => { const step = {ArrowLeft:-1, ArrowRight:1}[e.key]; if (!step) return; e.preventDefault(); show(chart.at === null ? step > 0 ? 0 : list.length - 1 : chart.at + step); };
  }
  addEventListener('resize', () => { if (chart && dialog.open) drawChart(); });

  /* ---------- One move: demo, cues, record ---------- */
  const row = (m, set, i) => `<div class="st-set${run && i < run.sets.done ? ' is-done' : ''}"><span>第 ${i + 1} 組${run && i < run.sets.done ? ' ✓' : ''}</span><label>${m.unit === 'seconds' ? '秒數' : m.unit === 'side' ? '每邊次數' : '次數'}<input name="reps" type="number" inputmode="numeric" min="1" max="${m.unit === 'seconds' ? 600 : 100}" required value="${set.reps}"></label>${m.weight ? `<label>重量（kg）<input name="kg" type="number" inputmode="decimal" min="0" max="300" step="0.25" value="${set.kg ?? ''}" placeholder="選填"></label>` : ''}<button type="button" class="text-button" data-st-drop aria-label="移除第 ${i + 1} 組">移除</button></div>`;
  const readSets = () => [...dialog.querySelectorAll('.st-set')].map(r => ({reps:Number(r.querySelector('[name=reps]').value), kg:r.querySelector('[name=kg]')?.value || null}));
  const drawSets = (m, sets) => { dialog.querySelector('.st-sets').innerHTML = sets.map((s, i) => row(m, s, i)).join(''); };

  function openMove(id, keep = false) {
    const m = CATALOG[id], v = view(), pick = v.ready ? v.picks.find(p => p.move === id) : null, log = pick?.log, before = pick?.previous;
    const kept = pick && !log && drafts.get(id)?.date === v.today ? drafts.get(id) : null;
    const sets = log?.sets ?? kept?.sets ?? (pick ? Array.from({length:v.sets}, (_, i) => ({reps:m.target[0], kg:before?.sets[Math.min(i, before.sets.length - 1)]?.kg ?? null})) : []);
    close(keep); dialog.dataset.move = id; dialog.dataset.camera = log?.camera || kept?.camera ? '1' : '';
    if (pick && !log) run = {id, sets:createSets({total:sets.length, done:kept?.done ?? 0, rest:prefs.rest, hold:m.unit === 'seconds' ? m.target : null}), timer:0};
    const order = session && pick ? `動作 ${v.picks.filter(p => p.move).indexOf(pick) + 1}／${v.total} · ` : '';
    dialog.innerHTML = `<div class="st-dialog-head"><div><h2 id="move-title">${m.name}</h2><p class="small">${order}${SLOTS[m.slot]} · ${TYPES[m.type]} · ${m.need.length ? m.need.map(x => EQUIPMENT[x].label).join('、') : '徒手'}</p></div><button type="button" class="st-close" data-st-close aria-label="關閉">×</button></div><p class="st-notice" role="alert"></p>
      <div class="st-dialog-body"><div class="st-visual"><div class="st-cam"></div><div class="st-stage"><canvas role="img" aria-label="${m.name}的 3D 示範，可左右拖曳旋轉"></canvas><p class="st-stage-note" role="status">載入 3D 示範…</p></div>
        <div class="st-controls" role="group" aria-label="示範控制"><button type="button" class="secondary" data-st-play>暫停</button><button type="button" class="secondary" data-st-slow aria-pressed="false">慢速</button><button type="button" class="secondary" data-st-view="0">正面</button><button type="button" class="secondary" data-st-view="1.571">側面</button><button type="button" class="secondary" data-st-view="3.142">背面</button></div>
        <p class="small"><span class="st-dot"></span>發光處：${m.work.map(x => MUSCLES[x]).join('、')}。亮度是示意，不是量測值。</p></div>
      <div class="st-info"><h3>這樣做</h3><ol>${m.cues.map(c => `<li>${c}</li>`).join('')}</ol><h3>常見錯誤</h3><ul>${m.mistakes.map(c => `<li>${c}</li>`).join('')}</ul>
        ${pick ? supportsCamera(id) ? `<div class="st-camera-offer"><button type="button" class="secondary" data-st-camera>開前鏡頭跟練並計次</button><p class="small">${VIEW_TEXT[SUPPORTED[id].view]}，和示範並排對照。影像不離開這台裝置。</p></div>` : '<p class="small st-camera-offer">這個動作用鏡頭看不清楚，請看示範並手動記錄。</p>' : ''}
        ${pick ? `<form id="st-log"><h3>${log ? '修改今天的紀錄' : '記錄今天'}</h3>${run ? `<div class="st-prefs"><label>組間休息<select data-st-rest>${REST_CHOICES.map(n => `<option value="${n}"${n === prefs.rest ? ' selected' : ''}>${n} 秒</option>`).join('')}</select></label><label class="st-kit"><input type="checkbox" data-st-sound${prefs.sound ? ' checked' : ''}> 提示音</label></div>` : ''}${before ? `<p class="small">上次 ${before.date}：${setText(before, m)}${session ? '' : ` <button type="button" class="text-button" data-st-progress="${id}">看歷次變化</button>`}</p>` : ''}<div class="st-sets"></div><button type="button" class="text-button" data-st-add>＋ 加一組</button>
          <label>這個動作有多累？<select name="rpe"><option value="">不記錄</option>${[[5, '輕鬆，還能做很多下'], [6, '還能做 4 下'], [7, '還能做 3 下'], [8, '還能做 2 下'], [9, '還能做 1 下'], [10, '到極限']].map(([n, t]) => `<option value="${n}"${log?.rpe === n ? ' selected' : ''}>RPE ${n} · ${t}</option>`).join('')}</select></label>
          <div class="actions"><button class="primary" type="submit" data-st-save>${log ? '儲存修改' : '完成並記錄'}</button>${log ? '' : `<button type="button" class="secondary" data-st-swap="${id}">換一個</button>`}<button type="button" class="danger" data-st-pain="${id}">會痛，停止這個動作</button></div></form>` : v.ready && v.exclusions.some(e => e.move === id) ? '<p class="st-rest">這個動作因疼痛停用中。</p>' : '<p class="small">這個動作不在今天的清單裡，可以先看示範。</p>'}</div></div>${run ? '<div class="st-guide" role="group" aria-label="帶練"></div>' : ''}`;
    if (pick) drawSets(m, sets);
    counted = []; drawGuide(); dialog.showModal(); dialog.scrollTo(0, 0); if (session) void keepAwake(); void startDemo(id, m);
  }

  async function startDemo(id, m) {
    const canvas = dialog.querySelector('canvas'), note = dialog.querySelector('.st-stage-note'), entry = live = {id, playing:!reduced.matches, angle:0, demo:null};
    const lost = () => { note.hidden = false; note.textContent = '這個瀏覽器目前無法顯示 3D，請看文字要領。'; };
    try {
      const [{createStrengthDemo}, helpers] = await Promise.all([import(demoModule), helpersOf(id)]); if (live !== entry) return;
      entry.demo = createStrengthDemo(canvas, id, {muscles:m.work, helpers}); entry.angle = entry.demo.defaultView; await entry.demo.ready; if (live !== entry) return entry.demo.dispose();
      note.hidden = true; if (entry.playing) entry.demo.play(true); else { entry.demo.seek(.5); dialog.querySelector('[data-st-play]').textContent = '播放'; }
      canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); if (live === entry) lost(); });
      let from = null; canvas.onpointerdown = e => { from = e.clientX; canvas.setPointerCapture(e.pointerId); }; canvas.onpointerup = canvas.onpointercancel = () => { from = null; };
      canvas.onpointermove = e => { if (from === null) return; entry.angle -= (e.clientX - from) * .01; from = e.clientX; entry.demo.view(entry.angle); };
    } catch { if (live === entry) lost(); }
  }
  let helperData; const helpersOf = async id => { helperData ??= fetch('./exercises.json').then(r => r.json()).then(d => new Map(d.exercises.map(e => [e.id, e.secondary]))).catch(() => new Map()); return (await helperData).get(id) ?? []; };
  // keep: another move of the same workout opens next. Sets already done but not recorded come back when the move is reopened today.
  function close(keep = false) {
    const entry = live; live = null; chart = null; stopCamera(); entry?.demo?.dispose();
    if (run) { clearInterval(run.timer); if (run.sets.done) drafts.set(run.id, {date:view().today, sets:readSets(), done:run.sets.done, camera:dialog.dataset.camera === '1'}); else drafts.delete(run.id); run = null; }
    if (!keep) { session = false; void wake?.release().catch(() => {}); wake = null; }
    if (dialog.open) dialog.close();
  }
  function forget(id) { drafts.delete(id); if (run?.id === id) { clearInterval(run.timer); run = null; } }
  // After a record or a swap: go on with the workout, or go back to today's list.
  function proceed(current) { const next = session ? nextMove(view().picks, current) : null; if (next) openMove(next, true); else close(); }

  /* Guided sets: a bar at the bottom of the dialog with the current set, the hold timer and the rest. */
  async function keepAwake() { if (wake || !navigator.wakeLock) return; try { const lock = await navigator.wakeLock.request('screen'); if (!dialog.open) return void lock.release(); wake = lock; lock.addEventListener('release', () => { if (wake === lock) wake = null; }); } catch { /* the screen may turn off; the timer still keeps the right time */ } }
  function signal(times) {
    if (!prefs.sound) return; navigator.vibrate?.(times > 1 ? [180, 120, 180] : 120); if (!audio) return;
    for (let i = 0; i < times; i++) { const at = audio.currentTime + i * .28, tone = audio.createOscillator(), gain = audio.createGain(); tone.frequency.value = 880; gain.gain.setValueAtTime(.0001, at); gain.gain.exponentialRampToValueAtTime(.25, at + .02); gain.gain.exponentialRampToValueAtTime(.0001, at + .2); tone.connect(gain).connect(audio.destination); tone.start(at); tone.stop(at + .22); }
  }
  // Browsers only allow sound after a tap, so this runs from the buttons.
  function wakeUp() { void keepAwake(); if (!prefs.sound) return; try { audio ??= new AudioContext(); void audio.resume(); } catch { /* no sound here */ } }

  function drawGuide() {
    const bar = dialog.querySelector('.st-guide'); if (!bar || !run) return;
    const m = CATALOG[run.id], s = run.sets, t = s.tick(Date.now()), hold = m.unit === 'seconds', reps = dialog.querySelectorAll('.st-set [name=reps]')[t.done]?.value ?? m.target[0];
    const say = (title, text) => `<p role="status"><strong>${title}</strong><span>${text}</span></p>`, number = text => `<output class="st-time">${text}</output>`, button = (name, text, kind = 'secondary') => `<button type="button" class="${kind}" data-st-${name}>${text}</button>`;
    bar.dataset.phase = t.phase;
    bar.innerHTML = {
      ready:() => say(`第 ${t.done + 1} 組`, `共 ${t.total} 組 · ${targetText(m)}`) + (hold ? button('hold', '開始計時', 'primary') : `<div class="st-step"><button type="button" data-st-minus aria-label="少一下">−</button><output>${reps}</output><button type="button" data-st-plus aria-label="多一下">＋</button></div>${button('set', '完成這組', 'primary')}`),
      prepare:() => say('準備', '擺好姿勢') + number(t.seconds) + button('halt', '取消'),
      hold:() => say('撐住', `目標 ${targetText(m)}，自然呼吸`) + number(t.seconds) + button('halt', '停止', 'primary'),
      rest:() => say('休息', `下一組：第 ${t.done + 1} 組，共 ${t.total} 組`) + number(clock(t.seconds)) + button('longer', '＋15 秒') + button('skip', '開始下一組', 'primary'),
      finished:() => say(`${t.done} 組都完成了`, '最後選一下有多累，再記錄') + button('feel', '選感受並記錄', 'primary'),
    }[t.phase]();
    const save = dialog.querySelector('[data-st-save]'), more = session && nextMove(view().picks, run.id);
    save.textContent = `${t.done && t.done < t.total ? `記錄已完成的 ${t.done} 組` : t.done ? '記錄' : '完成並記錄'}${more ? '，做下一個' : ''}`;
    clearInterval(run.timer); run.timer = ['prepare', 'hold', 'rest'].includes(t.phase) ? setInterval(tickGuide, 200) : 0;
  }
  function tickGuide() {
    if (!run) return; const t = run.sets.tick(Date.now()), time = dialog.querySelector('.st-guide .st-time');
    if (t.event === 'hold-done') setDone(t.done - 1, t.held);
    if (t.event) { signal(t.event === 'hold-start' ? 1 : 2); redraw(); return; }
    if (time) { const text = t.phase === 'rest' ? clock(t.seconds) : String(t.seconds); if (time.textContent !== text) time.textContent = text; }
  }
  const setDone = (i, reps) => { const input = dialog.querySelectorAll('.st-set [name=reps]')[i]; if (input) input.value = reps; };
  const redraw = () => { if (run) drawSets(CATALOG[run.id], readSets()); drawGuide(); };
  function guideAction(d) {
    const now = Date.now(), s = run.sets, input = dialog.querySelectorAll('.st-set [name=reps]')[s.done]; wakeUp();
    if ('stMinus' in d || 'stPlus' in d) { input.value = Math.min(100, Math.max(1, Number(input.value) + ('stPlus' in d ? 1 : -1))); dialog.querySelector('.st-step output').textContent = input.value; return; }
    if ('stSet' in d) { if (!input.reportValidity()) return; s.complete(now); }
    else if ('stHold' in d) s.startHold(now);
    else if ('stHalt' in d) { const at = s.done, held = s.stopHold(now); if (held) setDone(at, held); }
    else if ('stSkip' in d) s.skipRest();
    else if ('stLonger' in d) s.addRest();
    else if ('stFeel' in d) { stopCamera(); const select = dialog.querySelector('#st-log [name=rpe]'); select.scrollIntoView({block:'center'}); select.focus({preventScroll:true}); return; }
    else return;
    redraw(); dialog.querySelector('.st-guide .primary')?.focus({preventScroll:true});
  }

  /* The camera only fills in the number of repetitions. Nothing is saved until the user presses the record button. */
  function stopCamera() { const c = camera; camera = null; dialog.classList.remove('is-camera'); c?.stop?.(); }
  async function openCamera() {
    if (camera) return; const id = dialog.dataset.move, m = CATALOG[id], entry = camera = {};
    dialog.classList.add('is-camera'); dialog.scrollTo(0, 0);
    if (live) { live.angle = SUPPORTED[id].view === 'side' ? Math.PI / 2 : 0; live.demo?.view(live.angle); }
    try {
      const {startCamera} = await import(cameraModule); if (camera !== entry) return;
      entry.stop = startCamera(dialog.querySelector('.st-cam'), id, {
        onSet:({reps}) => { if (run) return cameraSet(m.unit === 'side' ? Math.max(1, Math.round(reps / 2)) : reps); counted.push(m.unit === 'side' ? Math.max(1, Math.round(reps / 2)) : reps); fill(counted.slice(-10)); },
        onFacing:way => { if (live) { live.angle = way * Math.PI / 2; live.demo?.view(live.angle); } },
        onStop:() => { if (camera === entry) { camera = null; dialog.classList.remove('is-camera'); } dialog.querySelector('[data-st-camera]')?.focus(); },
      }).stop;
    } catch { if (camera === entry) { stopCamera(); dialog.querySelector('.st-notice').textContent = '無法載入鏡頭跟練，請用手動方式記錄。'; } }
  }
  // A set counted by the camera goes into the current row and starts the rest.
  function cameraSet(reps) {
    const sets = readSets(), s = run.sets; if (s.done >= 10) return; s.skipRest(); wakeUp();
    if (s.done >= sets.length) { sets.push({reps, kg:sets.at(-1)?.kg ?? null}); s.setTotal(sets.length); } else sets[s.done].reps = reps;
    s.complete(Date.now()); dialog.dataset.camera = '1'; drawSets(CATALOG[run.id], sets); drawGuide();
  }
  function fill(sets) { const m = CATALOG[dialog.dataset.move]; if (!dialog.querySelector('.st-sets')) return; const old = readSets(); drawSets(m, sets.map((reps, i) => ({reps, kg:old[Math.min(i, old.length - 1)]?.kg ?? null}))); dialog.dataset.camera = '1'; }

  function openSwap(id) {
    const m = CATALOG[id], pick = view().picks.find(p => p.move === id); close(session); delete dialog.dataset.move;
    dialog.innerHTML = `<div class="st-dialog-head"><div><h2 id="move-title">換掉「${m.name}」</h2><p class="small">告訴我原因，會影響之後的推薦。</p></div><button type="button" class="st-close" data-st-close aria-label="關閉">×</button></div><p class="st-notice" role="alert"></p>
      <div class="st-swap"><div class="actions">${Object.entries(REASONS).map(([key, text]) => `<button type="button" class="secondary" data-st-reason="${key}" data-move="${id}">${text}</button>`).join('')}<button type="button" class="danger" data-st-pain="${id}">會痛</button></div>
      ${pick?.options.length ? `<h3>或自己選一個</h3><div class="st-library-grid">${pick.options.slice(0, 8).map(o => `<button type="button" class="st-tile" data-st-to="${o}" data-move="${id}"><img src="${thumb(o)}" width="480" height="400" alt="" loading="lazy"><strong>${CATALOG[o].name}</strong><span>${TYPES[CATALOG[o].type]}</span></button>`).join('')}</div>` : ''}</div>`;
    dialog.showModal();
  }

  /* ---------- Events ---------- */
  const send = (body, done, after) => submit(body, done, after);
  document.addEventListener('click', event => {
    const b = event.target.closest('button'); if (!b) return; const d = b.dataset;
    if ('stStart' in d) { const next = nextMove(view().picks); if (next) { session = true; wakeUp(); openMove(next, true); } }
    else if (d.stOpen) openMove(d.stOpen);
    else if (d.stSwap) openSwap(d.stSwap);
    else if ('stClose' in d) close();
    else if (d.stPreset) { const want = new Set(PRESETS[d.stPreset].equipment); for (const box of document.querySelectorAll('#st-equipment input')) box.checked = want.has(box.value); for (const x of document.querySelectorAll('[data-st-preset]')) x.setAttribute('aria-pressed', String(x === b)); }
    else if ('stEdit' in d) { editing = true; renderToday(); $('#st-today').scrollIntoView({block:'start'}); }
    else if ('stCancel' in d) { editing = false; renderToday(); }
    else if (d.stReason) send({action:'swap', move:d.move, reason:d.stReason}, '已換成另一個動作。', () => { forget(d.move); proceed(null); });
    else if (d.stTo) send({action:'swap', move:d.move, reason:'choose', to:d.stTo}, `已換成${CATALOG[d.stTo].name}。`, () => { forget(d.move); proceed(null); });
    else if (d.stPain) { if (window.confirm(`停止「${CATALOG[d.stPain].name}」並不再推薦，直到你自己恢復它？`)) send({action:'swap', move:d.stPain, reason:'pain'}, null, () => { forget(d.stPain); close(); }); }
    else if (d.stClear) send({action:'clear-pain', move:d.stClear}, '已恢復推薦這個動作。');
    else if (d.stRemove) { if (window.confirm(`刪除 ${d.date}「${CATALOG[d.stRemove].name}」的紀錄？`)) send({action:'remove-log', date:d.date, move:d.stRemove}, '已刪除這筆紀錄。'); }
    else if (d.stProgress) openProgress(d.stProgress);
    else if ('stAll' in d) { allMoves = true; renderRecords(); }
    else if (d.stMetric && chart) { chart.metric = d.stMetric; for (const x of dialog.querySelectorAll('[data-st-metric]')) x.setAttribute('aria-pressed', String(x === b)); drawChart(); }
    else if ('stMore' in d) { library.shown += 60; renderLibrary(); }
    else if (d.stKind) { library = {...library, kind:d.stKind, shown:40}; for (const x of document.querySelectorAll('[data-st-kind]')) x.setAttribute('aria-pressed', String(x === b)); renderLibrary(); }
    else if (dialog.dataset.move && dialog.contains(b)) {
      const m = CATALOG[dialog.dataset.move];
      if ('stCamera' in d) void openCamera();
      else if ('stAdd' in d) { const sets = readSets(); if (sets.length < 10) drawSets(m, [...sets, {...(sets.at(-1) ?? {reps:m.target[0], kg:null})}]); run?.sets.setTotal(Math.min(10, sets.length + 1)); drawGuide(); }
      else if ('stDrop' in d) { const i = [...dialog.querySelectorAll('.st-set')].indexOf(b.closest('.st-set')), sets = readSets(); if (sets.length > 1) { run?.sets.remove(i); drawSets(m, sets.filter((_, k) => k !== i)); drawGuide(); } }
      else if (run && b.closest('.st-guide')) guideAction(d);
      else if (live?.demo && 'stPlay' in d) { live.playing = !live.playing; live.demo.play(live.playing); b.textContent = live.playing ? '暫停' : '播放'; }
      else if (live?.demo && 'stSlow' in d) { const slow = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', String(slow)); live.demo.speed(slow ? .45 : 1); }
      else if (live?.demo && d.stView) { live.angle = Number(d.stView); live.demo.view(live.angle); }
    }
  });
  document.addEventListener('submit', event => {
    if (event.target.id === 'st-equipment') { event.preventDefault(); const equipment = new FormData(event.target).getAll('equipment'); send({action:'equipment', equipment}, '已依你的器材安排今天的動作。', () => { editing = false; renderToday(); }); }
    if (event.target.id === 'st-log') { event.preventDefault(); const move = dialog.dataset.move; const sets = readSets(), done = run?.sets.done; send({action:'log', move, sets:done ? sets.slice(0, done) : sets, rpe:event.target.elements.rpe.value || null, camera:dialog.dataset.camera === '1'}, `已記錄${CATALOG[move].name}。`, () => { forget(move); proceed(move); }); }
  });
  dialog.addEventListener('change', event => {
    const t = event.target;
    if ('stRest' in t.dataset) { prefs.rest = restSeconds(t.value); run?.sets.setRest(prefs.rest); savePrefs(prefs); }
    else if ('stSound' in t.dataset) { prefs.sound = t.checked; savePrefs(prefs); if (prefs.sound) { wakeUp(); signal(1); } }
    else if (t.name === 'reps') { const shown = dialog.querySelector('.st-step output'), now = dialog.querySelectorAll('.st-set [name=reps]')[run?.sets.done]; if (shown && now) shown.textContent = now.value; }
  });
  $('#st-search').addEventListener('input', event => { library = {...library, query:event.target.value, shown:40}; renderLibrary(); });
  $('#st-slot').addEventListener('change', event => { library = {...library, slot:event.target.value, shown:40}; renderLibrary(); });
  dialog.addEventListener('close', () => { if (!dialog.open) close(); });
  dialog.addEventListener('click', event => { if (event.target === dialog) close(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && run) { if (session) void keepAwake(); tickGuide(); } if (live?.demo && live.playing) live.demo.play(!document.hidden); });
  $('#st-kinds').innerHTML = Object.entries(KINDS).map(([key, text]) => `<button type="button" data-st-kind="${key}" aria-pressed="${key === library.kind}">${text}</button>`).join('');
  $('#st-slot').innerHTML = `<option value="">全部部位</option>${Object.entries(SLOTS).map(([key, text]) => `<option value="${key}">${text}</option>`).join('')}`;

  return {render() { if (!view()) return; renderToday(); renderRecords(); }, show(page) { if (page === 'library') void openLibrary(); }};
}
