// Front camera beside the 3D demonstration. Pictures and joints stay in this tab's memory: nothing here uploads,
// stores or logs them. Only the repetition count leaves this file, and only when the user finishes a set.
import {FilesetResolver, PoseLandmarker} from './vendor/vision_bundle.mjs';
import {MIN_CONFIDENCE, SUPPORTED, VIEW_TEXT, createTracker} from './pose-core.js';

const BONES = [[11, 12], [23, 24], [11, 23], [12, 24], [11, 13], [13, 15], [12, 14], [14, 16], [23, 25], [25, 27], [24, 26], [26, 28]];
const FRAME_MS = 50;

async function createLandmarker() {
  const files = await FilesetResolver.forVisionTasks('./vendor/wasm');
  const options = delegate => ({baseOptions:{modelAssetPath:'./models/pose_landmarker_lite.task', delegate}, runningMode:'VIDEO', numPoses:1, minPoseDetectionConfidence:.5, minTrackingConfidence:.5});
  try { return await PoseLandmarker.createFromOptions(files, options('GPU')); } catch { return PoseLandmarker.createFromOptions(files, options('CPU')); }
}
const explain = error => ({NotAllowedError:'沒有相機權限。請在瀏覽器網址列允許使用相機，再試一次。', NotFoundError:'找不到相機。', NotReadableError:'相機正被其他程式使用。'})[error?.name] ?? '無法啟動鏡頭跟練。可以先看示範，用手動方式記錄。';

// Returns at once, so closing while the permission question or the model is still pending also turns the camera off.
export function startCamera(root, id, {onSet, onStop, onFacing}) {
  const spec = SUPPORTED[id], tracker = createTracker(id);
  let stream = null, landmarker = null, frame = 0, last = 0, stopped = false, sets = 0, facing = 0, turned = 0;
  root.innerHTML = `<div class="cam-stage"><video playsinline muted aria-hidden="true"></video><canvas aria-hidden="true"></canvas><p class="cam-count"><strong>0</strong><span>下</span></p></div><p class="cam-cue" role="status" aria-live="polite" data-kind="ready">正在開啟鏡頭…</p>
    <div class="cam-actions"><button type="button" class="primary" data-cam-set>這組完成</button><button type="button" class="secondary" data-cam-reset>重新計次</button><button type="button" class="secondary" data-cam-stop>關閉鏡頭</button></div>
    <p class="small cam-note">${VIEW_TEXT[spec.view]}，手機放穩，全身入鏡${spec.space ? `，${spec.space}` : ''}。影像只在這台裝置即時處理，不上傳、不錄影、不儲存。</p>`;
  const video = root.querySelector('video'), canvas = root.querySelector('canvas'), count = root.querySelector('.cam-count strong'), cue = root.querySelector('.cam-cue');
  const say = (text, kind) => { if (cue.textContent !== text) cue.textContent = text; cue.dataset.kind = kind; };

  function stop() {
    if (stopped) return; stopped = true; cancelAnimationFrame(frame);
    for (const track of stream?.getTracks() ?? []) track.stop();
    video.srcObject = null; landmarker?.close(); landmarker = null; root.replaceChildren();
    document.removeEventListener('visibilitychange', hidden); root.removeEventListener('click', click); onStop?.();
  }
  const hidden = () => { if (document.hidden) stop(); };
  const click = event => {
    const d = event.target.closest('button')?.dataset; if (!d) return;
    if ('camStop' in d) stop();
    else if ('camReset' in d) { tracker.reset(); count.textContent = '0'; }
    else if ('camSet' in d) {
      const result = tracker.summary(); if (!result.reps) return say('還沒有數到完整的一下', 'cue');
      sets++; onSet?.(result); tracker.reset(); count.textContent = '0'; say(`第 ${sets} 組已記下 ${result.reps} 下，休息一下`, 'good'); pausedUntil = performance.now() + 2500;
    }
  };
  let pausedUntil = 0;

  function draw(points, state) {
    if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) { canvas.width = video.videoWidth; canvas.height = video.videoHeight; canvas.parentElement.style.aspectRatio = `${video.videoWidth} / ${video.videoHeight}`; }
    const c = canvas.getContext('2d'), w = canvas.width, h = canvas.height; c.clearRect(0, 0, w, h); if (!points) return;
    c.lineWidth = Math.max(3, w / 130); c.lineCap = 'round'; c.strokeStyle = !state.ok ? '#84918B' : state.kind === 'cue' ? '#F2A65A' : '#2FE39A'; c.fillStyle = '#E9EFEB';
    const visible = n => (points[n].visibility ?? 0) >= MIN_CONFIDENCE;
    for (const [a, b] of BONES) if (visible(a) && visible(b)) { c.beginPath(); c.moveTo(points[a].x * w, points[a].y * h); c.lineTo(points[b].x * w, points[b].y * h); c.stroke(); }
    for (const n of new Set(BONES.flat())) if (visible(n)) { c.beginPath(); c.arc(points[n].x * w, points[n].y * h, c.lineWidth * .9, 0, 7); c.fill(); }
  }
  function loop(now) {
    if (stopped) return; frame = requestAnimationFrame(loop);
    if (now - last < FRAME_MS || video.readyState < 2 || !video.videoWidth) return; last = now;
    let points; try { points = landmarker.detectForVideo(video, now).landmarks[0]; } catch { say('這台裝置無法辨識動作，請用手動方式記錄', 'unclear'); return; }
    const paused = now < pausedUntil, state = paused ? {ok:true, kind:'good'} : tracker.update(points, now, video.videoWidth / video.videoHeight);
    draw(points, state); if (paused) return;
    // Turn the demonstration the same way as the user: nose against the ears, in the mirrored picture.
    if (state.ok && spec.view === 'side') { const way = points[0].x < (points[7].x + points[8].x) / 2 ? -1 : 1; turned = way === facing ? 0 : turned + 1; if (turned >= 5) { facing = way; turned = 0; onFacing?.(way); } }
    if (count.textContent !== String(state.reps)) count.textContent = state.reps;
    say(state.cue || (state.kind === 'ready' ? '回到起始姿勢就開始計次' : '很好，繼續'), state.kind);
  }

  root.addEventListener('click', click); document.addEventListener('visibilitychange', hidden);
  async function open() { try {
    if (!navigator.mediaDevices?.getUserMedia) { say('這個網址不能使用相機。手機請改用 HTTPS 網址開啟。', 'unclear'); return; }
    stream = await navigator.mediaDevices.getUserMedia({audio:false, video:{facingMode:'user', width:{ideal:640}, height:{ideal:480}}});
    if (stopped) { for (const track of stream.getTracks()) track.stop(); return; }
    video.srcObject = stream; await video.play(); if (stopped) return;
    say('正在載入動作辨識（第一次約 15 MB）…', 'ready');
    const made = await createLandmarker(); if (stopped) { made.close(); return; }
    landmarker = made; frame = requestAnimationFrame(loop);
  } catch (error) { if (!stopped) { for (const track of stream?.getTracks() ?? []) track.stop(); video.srcObject = null; say(explain(error), 'unclear'); } } }
  void open();
  return {stop};
}
