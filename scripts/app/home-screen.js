// Home-screen app for the hosted versions: how to add it, offline files, and moving to a new version.
const standalone = () => matchMedia('(display-mode:standalone)').matches || navigator.standalone === true;
const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || /Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1;
let install = null, draw = () => {};
addEventListener('beforeinstallprompt', event => { event.preventDefault(); install = event; draw(); });
addEventListener('appinstalled', () => { install = null; draw(); });

export function mountHomeScreen({localData = false} = {}) {
  const card = document.createElement('article'); card.className = 'card home-screen'; document.querySelector('.st-more').append(card);
  let ready = false;
  const steps = () => install ? '<button type="button" class="primary" data-app-install>加到主畫面</button>'
    : apple ? '<p>在 Safari 按「分享」，再選「加入主畫面」。</p>' : '<p>在手機瀏覽器的選單選「安裝應用程式」或「加到主畫面」。</p>';
  draw = () => {
    card.innerHTML = `<h2>手機主畫面</h2>${standalone() ? '<p>你正在使用主畫面版。</p>' : steps()}${localData && apple && !standalone() ? '<p class="small">主畫面版和 Safari 的紀錄分開存放。已經有紀錄時，請先匯出備份，再到主畫面版匯入。</p>' : ''}
      <p class="small">${ready ? '離線檔案已備妥：沒有網路也能打開、看 3D 示範和記錄。鏡頭計次仍需要網路。' : '離線檔案準備中，第一次需要網路。'}</p>`;
  };
  draw();
  card.addEventListener('click', event => { if (event.target.closest('[data-app-install]') && install) { void install.prompt(); install = null; draw(); } });
  if (!('serviceWorker' in navigator)) return;
  if (localData && standalone()) void navigator.storage?.persist?.().catch(() => {});

  const offer = worker => {
    if (document.querySelector('#app-update')) return;
    const bar = document.createElement('div'); bar.id = 'app-update'; bar.setAttribute('role', 'status'); bar.innerHTML = '<span>有新版本。</span><button type="button" class="secondary">更新</button>'; document.querySelector('#notice').before(bar);
    // Only the user's tap reloads the page, so a workout is never interrupted.
    bar.querySelector('button').addEventListener('click', () => { navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), {once:true}); worker.postMessage('use-new-version'); });
  };
  navigator.serviceWorker.register('./sw.js', {updateViaCache:'none'}).then(registration => {
    if (registration.waiting && navigator.serviceWorker.controller) offer(registration.waiting);
    registration.addEventListener('updatefound', () => { const worker = registration.installing; worker.addEventListener('statechange', () => { if (worker.state === 'installed' && navigator.serviceWorker.controller) offer(worker); }); });
    let checked = Date.now();
    document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - checked > 3_600_000) { checked = Date.now(); registration.update().catch(() => {}); } });
    return navigator.serviceWorker.ready;
  }).then(() => { ready = true; draw(); }).catch(() => {});
}
