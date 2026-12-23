// Today's four moves, the move library and the strength log. Rules live in src/strength-coach.mjs;
// this file only shows its result and sends what the user did. Nothing here calls an LLM.
import {CATALOG, EQUIPMENT, MUSCLES, PRESETS, SLOTS, TYPES, UNITS, targetText} from './strength-catalog.js';
import {SUPPORTED, VIEW_TEXT, supportsCamera} from './pose-core.js';

const demoModule = './strength-demo.js', cameraModule = './pose-ui.js';
const thumb = id => `./thumbs/${id}.webp`;
const kindOf = m => m.need.includes('dumbbell') ? 'dumbbell' : m.need.every(x => x === 'chair') ? 'bodyweight' : 'other';
const KINDS = {simple:'徒手與啞鈴', bodyweight:'只看徒手', dumbbell:'只看啞鈴', other:'其他器材', all:'全部'};
const REASONS = {'no-equipment':'沒有器材或被占用', 'too-hard':'太難了', other:'想換別的'};
const setText = (log, m) => log.sets.map(s => `${s.reps} ${UNITS[m.unit]}${s.kg ? ` × ${s.kg} kg` : ''}`).join('、');

export function mountStrength({getState, submit, escape:esc}) {
  const $ = s => document.querySelector(s), dialog = $('#move-dialog'), reduced = matchMedia('(prefers-reduced-motion:reduce)');
  let library = {kind:'simple', slot:'', query:'', shown:40}, data = null, live = null, camera = null, counted = [], editing = false;
  const view = () => getState().strengthView;

  /* ---------- Today ---------- */
  function equipmentForm(current) {
    const chosen = new Set(current ?? PRESETS.dumbbell.equipment);
    return `<article class="card st-setup"><h2>${current ? '更改器材' : '你有哪些器材？'}</h2><p class="muted">只推薦你做得到的動作。沒有器材也能練。</p>
      <div class="st-presets" role="group" aria-label="快速選擇">${Object.entries(PRESETS).map(([key, p]) => `<button type="button" class="secondary" data-st-preset="${key}" aria-pressed="${p.equipment.length === chosen.size && p.equipment.every(x => chosen.has(x))}">${p.label}</button>`).join('')}</div>
      <form id="st-equipment"><fieldset><legend>再微調</legend>${Object.entries(EQUIPMENT).map(([key, e]) => `<label class="st-check"><input type="checkbox" name="equipment" value="${key}"${chosen.has(key) ? ' checked' : ''}> ${e.label}</label>`).join('')}</fieldset>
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
      <div class="actions"><button type="button" class="${p.log ? 'secondary' : 'primary'}" data-st-open="${id}">${p.log ? '修改紀錄' : '開始'}</button>${p.log ? '' : `<button type="button" class="secondary" data-st-swap="${id}">換一個</button>`}</div></div></article>`;
  }

  function renderToday() {
    const v = view(), root = $('#st-today');
    if (!v.ready || editing) { root.innerHTML = equipmentForm(v.equipment); return; }
    const finished = v.total > 0 && v.done === v.total;
    root.innerHTML = `${status(v)}${finished ? `<article class="card st-finish"><h2>今天的 ${v.total} 個動作都完成了</h2><p>這 7 天練了 ${v.week} 天。明天會依恢復狀況和今天的紀錄重新安排。</p><button type="button" class="text-button" data-tab="records">查看紀錄 →</button></article>` : ''}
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
      <p class="small st-credit">動作名稱、肌群與器材：Exercise data by <a href="https://movekit.com" target="_blank" rel="noreferrer">MoveKit</a>, licensed under <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>（已節錄並轉為繁體）。3D 示範與要領由 AIAC 製作。</p>`;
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
      ${v.days.map(date => `<article class="card st-day"><h2>${date}</h2><ul>${logs.filter(l => l.date === date).map(l => { const m = CATALOG[l.move]; return `<li><strong>${m.name}</strong><span>${setText(l, m)}</span><span class="small">${[l.rpe ? `RPE ${l.rpe}` : '', l.camera ? '鏡頭計次' : ''].filter(Boolean).join(' · ')}</span><button type="button" class="text-button" data-st-remove="${l.move}" data-date="${date}" aria-label="刪除 ${date} ${m.name}">刪除</button></li>`; }).join('')}</ul></article>`).join('')}`;
  }

  /* ---------- One move: demo, cues, record ---------- */
  const row = (m, set, i) => `<div class="st-set"><span>第 ${i + 1} 組</span><label>${m.unit === 'seconds' ? '秒數' : m.unit === 'side' ? '每邊次數' : '次數'}<input name="reps" type="number" inputmode="numeric" min="1" max="${m.unit === 'seconds' ? 600 : 100}" required value="${set.reps}"></label>${m.weight ? `<label>重量（kg）<input name="kg" type="number" inputmode="decimal" min="0" max="300" step="0.25" value="${set.kg ?? ''}" placeholder="選填"></label>` : ''}<button type="button" class="text-button" data-st-drop aria-label="移除第 ${i + 1} 組">移除</button></div>`;
  const readSets = () => [...dialog.querySelectorAll('.st-set')].map(r => ({reps:Number(r.querySelector('[name=reps]').value), kg:r.querySelector('[name=kg]')?.value || null}));
  const drawSets = (m, sets) => { dialog.querySelector('.st-sets').innerHTML = sets.map((s, i) => row(m, s, i)).join(''); };

  function openMove(id) {
    const m = CATALOG[id], v = view(), pick = v.ready ? v.picks.find(p => p.move === id) : null, log = pick?.log, before = pick?.previous;
    const sets = log?.sets ?? (pick ? Array.from({length:v.sets}, (_, i) => ({reps:m.target[0], kg:before?.sets[Math.min(i, before.sets.length - 1)]?.kg ?? null})) : []);
    close(); dialog.dataset.move = id; dialog.dataset.camera = log?.camera ? '1' : '';
    dialog.innerHTML = `<div class="st-dialog-head"><div><h2 id="move-title">${m.name}</h2><p class="small">${SLOTS[m.slot]} · ${TYPES[m.type]} · ${m.need.length ? m.need.map(x => EQUIPMENT[x].label).join('、') : '徒手'}</p></div><button type="button" class="st-close" data-st-close aria-label="關閉">×</button></div><p class="st-notice" role="alert"></p>
      <div class="st-dialog-body"><div class="st-visual"><div class="st-cam"></div><div class="st-stage"><canvas role="img" aria-label="${m.name}的 3D 示範，可左右拖曳旋轉"></canvas><p class="st-stage-note" role="status">載入 3D 示範…</p></div>
        <div class="st-controls" role="group" aria-label="示範控制"><button type="button" class="secondary" data-st-play>暫停</button><button type="button" class="secondary" data-st-slow aria-pressed="false">慢速</button><button type="button" class="secondary" data-st-view="0">正面</button><button type="button" class="secondary" data-st-view="1.571">側面</button><button type="button" class="secondary" data-st-view="3.142">背面</button></div>
        <p class="small"><span class="st-dot"></span>發光處：${m.work.map(x => MUSCLES[x]).join('、')}。亮度是示意，不是量測值。</p></div>
      <div class="st-info"><h3>這樣做</h3><ol>${m.cues.map(c => `<li>${c}</li>`).join('')}</ol><h3>常見錯誤</h3><ul>${m.mistakes.map(c => `<li>${c}</li>`).join('')}</ul>
        ${pick ? supportsCamera(id) ? `<div class="st-camera-offer"><button type="button" class="secondary" data-st-camera>開前鏡頭跟練並計次</button><p class="small">${VIEW_TEXT[SUPPORTED[id].view]}，和示範並排對照。影像不離開這台裝置。</p></div>` : '<p class="small st-camera-offer">這個動作用鏡頭看不清楚，請看示範並手動記錄。</p>' : ''}
        ${pick ? `<form id="st-log"><h3>${log ? '修改今天的紀錄' : '記錄今天'}</h3>${before ? `<p class="small">上次 ${before.date}：${setText(before, m)}</p>` : ''}<div class="st-sets"></div><button type="button" class="text-button" data-st-add>＋ 加一組</button>
          <label>這個動作有多累？<select name="rpe"><option value="">不記錄</option>${[[5, '輕鬆，還能做很多下'], [6, '還能做 4 下'], [7, '還能做 3 下'], [8, '還能做 2 下'], [9, '還能做 1 下'], [10, '到極限']].map(([n, t]) => `<option value="${n}"${log?.rpe === n ? ' selected' : ''}>RPE ${n} · ${t}</option>`).join('')}</select></label>
          <div class="actions"><button class="primary" type="submit">${log ? '儲存修改' : '完成並記錄'}</button><button type="button" class="danger" data-st-pain="${id}">會痛，停止這個動作</button></div></form>` : v.ready && v.exclusions.some(e => e.move === id) ? '<p class="st-rest">這個動作因疼痛停用中。</p>' : '<p class="small">這個動作不在今天的清單裡，可以先看示範。</p>'}</div></div>`;
    if (pick) drawSets(m, sets);
    counted = []; dialog.showModal(); void startDemo(id, m);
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
  function close() { const entry = live; live = null; stopCamera(); entry?.demo?.dispose(); if (dialog.open) dialog.close(); }

  /* The camera only fills in the number of repetitions. Nothing is saved until the user presses the record button. */
  function stopCamera() { const c = camera; camera = null; dialog.classList.remove('is-camera'); c?.stop?.(); }
  async function openCamera() {
    if (camera) return; const id = dialog.dataset.move, m = CATALOG[id], entry = camera = {};
    dialog.classList.add('is-camera'); dialog.scrollTo(0, 0);
    if (live) { live.angle = SUPPORTED[id].view === 'side' ? Math.PI / 2 : 0; live.demo?.view(live.angle); }
    try {
      const {startCamera} = await import(cameraModule); if (camera !== entry) return;
      entry.stop = startCamera(dialog.querySelector('.st-cam'), id, {
        onSet:({reps}) => { counted.push(m.unit === 'side' ? Math.max(1, Math.round(reps / 2)) : reps); fill(counted.slice(-10)); },
        onFacing:way => { if (live) { live.angle = way * Math.PI / 2; live.demo?.view(live.angle); } },
        onStop:() => { if (camera === entry) { camera = null; dialog.classList.remove('is-camera'); } dialog.querySelector('[data-st-camera]')?.focus(); },
      }).stop;
    } catch { if (camera === entry) { stopCamera(); dialog.querySelector('.st-notice').textContent = '無法載入鏡頭跟練，請用手動方式記錄。'; } }
  }
  function fill(sets) { const m = CATALOG[dialog.dataset.move]; if (!dialog.querySelector('.st-sets')) return; const old = readSets(); drawSets(m, sets.map((reps, i) => ({reps, kg:old[Math.min(i, old.length - 1)]?.kg ?? null}))); dialog.dataset.camera = '1'; }

  function openSwap(id) {
    const m = CATALOG[id], pick = view().picks.find(p => p.move === id); close(); delete dialog.dataset.move;
    dialog.innerHTML = `<div class="st-dialog-head"><div><h2 id="move-title">換掉「${m.name}」</h2><p class="small">告訴我原因，會影響之後的推薦。</p></div><button type="button" class="st-close" data-st-close aria-label="關閉">×</button></div><p class="st-notice" role="alert"></p>
      <div class="st-swap"><div class="actions">${Object.entries(REASONS).map(([key, text]) => `<button type="button" class="secondary" data-st-reason="${key}" data-move="${id}">${text}</button>`).join('')}<button type="button" class="danger" data-st-pain="${id}">會痛</button></div>
      ${pick?.options.length ? `<h3>或自己選一個</h3><div class="st-library-grid">${pick.options.slice(0, 8).map(o => `<button type="button" class="st-tile" data-st-to="${o}" data-move="${id}"><img src="${thumb(o)}" width="480" height="400" alt="" loading="lazy"><strong>${CATALOG[o].name}</strong><span>${TYPES[CATALOG[o].type]}</span></button>`).join('')}</div>` : ''}</div>`;
    dialog.showModal();
  }

  /* ---------- Events ---------- */
  const send = (body, done, after) => submit(body, done, after);
  document.addEventListener('click', event => {
    const b = event.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.stOpen) openMove(d.stOpen);
    else if (d.stSwap) openSwap(d.stSwap);
    else if ('stClose' in d) close();
    else if (d.stPreset) { const want = new Set(PRESETS[d.stPreset].equipment); for (const box of document.querySelectorAll('#st-equipment input')) box.checked = want.has(box.value); for (const x of document.querySelectorAll('[data-st-preset]')) x.setAttribute('aria-pressed', String(x === b)); }
    else if ('stEdit' in d) { editing = true; renderToday(); $('#st-today').scrollIntoView({block:'start'}); }
    else if ('stCancel' in d) { editing = false; renderToday(); }
    else if (d.stReason) send({action:'swap', move:d.move, reason:d.stReason}, '已換成另一個動作。', close);
    else if (d.stTo) send({action:'swap', move:d.move, reason:'choose', to:d.stTo}, `已換成${CATALOG[d.stTo].name}。`, close);
    else if (d.stPain) { if (window.confirm(`停止「${CATALOG[d.stPain].name}」並不再推薦，直到你自己恢復它？`)) send({action:'swap', move:d.stPain, reason:'pain'}, null, close); }
    else if (d.stClear) send({action:'clear-pain', move:d.stClear}, '已恢復推薦這個動作。');
    else if (d.stRemove) { if (window.confirm(`刪除 ${d.date}「${CATALOG[d.stRemove].name}」的紀錄？`)) send({action:'remove-log', date:d.date, move:d.stRemove}, '已刪除這筆紀錄。'); }
    else if ('stMore' in d) { library.shown += 60; renderLibrary(); }
    else if (d.stKind) { library = {...library, kind:d.stKind, shown:40}; for (const x of document.querySelectorAll('[data-st-kind]')) x.setAttribute('aria-pressed', String(x === b)); renderLibrary(); }
    else if (dialog.dataset.move && dialog.contains(b)) {
      const m = CATALOG[dialog.dataset.move];
      if ('stCamera' in d) void openCamera();
      else if ('stAdd' in d) { const sets = readSets(); if (sets.length < 10) drawSets(m, [...sets, {...(sets.at(-1) ?? {reps:m.target[0], kg:null})}]); }
      else if ('stDrop' in d) { const i = [...dialog.querySelectorAll('.st-set')].indexOf(b.closest('.st-set')), sets = readSets(); if (sets.length > 1) drawSets(m, sets.filter((_, k) => k !== i)); }
      else if (live?.demo && 'stPlay' in d) { live.playing = !live.playing; live.demo.play(live.playing); b.textContent = live.playing ? '暫停' : '播放'; }
      else if (live?.demo && 'stSlow' in d) { const slow = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', String(slow)); live.demo.speed(slow ? .45 : 1); }
      else if (live?.demo && d.stView) { live.angle = Number(d.stView); live.demo.view(live.angle); }
    }
  });
  document.addEventListener('submit', event => {
    if (event.target.id === 'st-equipment') { event.preventDefault(); const equipment = new FormData(event.target).getAll('equipment'); send({action:'equipment', equipment}, '已依你的器材安排今天的動作。', () => { editing = false; renderToday(); }); }
    if (event.target.id === 'st-log') { event.preventDefault(); const move = dialog.dataset.move; send({action:'log', move, sets:readSets(), rpe:event.target.elements.rpe.value || null, camera:dialog.dataset.camera === '1'}, `已記錄${CATALOG[move].name}。`, close); }
  });
  $('#st-search').addEventListener('input', event => { library = {...library, query:event.target.value, shown:40}; renderLibrary(); });
  $('#st-slot').addEventListener('change', event => { library = {...library, slot:event.target.value, shown:40}; renderLibrary(); });
  dialog.addEventListener('close', () => { if (live && !dialog.open) close(); });
  dialog.addEventListener('click', event => { if (event.target === dialog) close(); });
  document.addEventListener('visibilitychange', () => { if (live?.demo && live.playing) live.demo.play(!document.hidden); });
  $('#st-kinds').innerHTML = Object.entries(KINDS).map(([key, text]) => `<button type="button" data-st-kind="${key}" aria-pressed="${key === library.kind}">${text}</button>`).join('');
  $('#st-slot').innerHTML = `<option value="">全部部位</option>${Object.entries(SLOTS).map(([key, text]) => `<option value="${key}">${text}</option>`).join('')}`;

  return {render() { if (!view()) return; renderToday(); renderRecords(); }, show(page) { if (page === 'library') void openLibrary(); }};
}
