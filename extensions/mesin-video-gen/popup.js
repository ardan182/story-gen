// Dua status yang berbeda, ditampilkan terpisah:
//   besar  : sambungan ke aplikasi Pabrik Cerita (WebSocket) — "tersambung sendiri" saat app dibuka
//   kecil  : app Canvas Gemini siap dipakai (window.bqCanvas ditemukan)
// Tombol: Sambungkan (coba lagi), Buka Canvas, Salin detail (laporan untuk admin).
const body = document.body;
const titleEl = document.getElementById('title');
const detailEl = document.getElementById('detail');
const canvasEl = document.getElementById('canvas');
const canvasBox = document.getElementById('canvasBox');
const btn = document.getElementById('connect');
const btnOpen = document.getElementById('open');
const btnCopy = document.getElementById('copy');
const MIN_REACH_MS = 800;
let shown = 'off';
let appOn = false;
let triedAt = 0;
let timer = null;

function show(name, extra) {
  shown = name;
  body.dataset.state = name;
  const map = {
    off: ['Buka aplikasi Pabrik Cerita', 'App akan tersambung sendiri di komputer ini.'],
    try: ['Menyambungkan…', 'Mencari aplikasi Pabrik Cerita dan app Canvas di Chrome ini.'],
    on: ['Tersambung ke aplikasi', 'Pabrik Cerita bisa memakai Canvas Gemini di Chrome ini.']
  };
  const [t, d] = map[name];
  titleEl.textContent = t;
  detailEl.textContent = extra || d;
  detailEl.className = name === 'off' && extra ? 'err' : '';
  btn.disabled = name === 'on' || name === 'try';
  btn.textContent = name === 'on' ? 'Tersambung' : name === 'try' ? 'Menyambungkan…' : 'Sambungkan';
}

function showCanvas(info) {
  const c = info || {};
  canvasBox.dataset.state = c.ready ? 'ok' : c.reason === 'warning' || c.reason === 'signin' ? 'warn' : 'bad';
  canvasEl.textContent = c.ready
    ? `Canvas siap${c.version ? ' (app v' + c.version + ')' : ''}`
    : c.reason === 'no-tab'
      ? 'Canvas: tab app belum dibuka'
      : c.error || 'Canvas belum siap';
}

function send(msg) {
  return new Promise((resolve) =>
    chrome.runtime.sendMessage(msg, (r) => {
      if (chrome.runtime.lastError) resolve({ ok: false, error: chrome.runtime.lastError.message });
      else resolve(r || { ok: false, error: 'tidak ada jawaban' });
    })
  );
}

async function probe() {
  const started = Date.now();
  const r = await send({ cmd: 'probe' });
  const settle = Math.max(0, MIN_REACH_MS - (Date.now() - started));
  await new Promise((res) => setTimeout(res, settle));
  if (!r.ok) {
    appOn = false;
    show('off', r.error);
    showCanvas(null);
    return;
  }
  const { canvas, app } = r.data;
  appOn = !!app;
  show(appOn ? 'on' : 'off', appOn ? undefined : 'Canvas boleh siap, tapi aplikasinya belum terbuka di komputer ini.');
  showCanvas(canvas);
}

btn.addEventListener('click', () => {
  triedAt = Date.now();
  show('try');
  void probe();
});

btnOpen.addEventListener('click', async () => {
  btnOpen.disabled = true;
  const r = await send({ cmd: 'openCanvas' });
  btnOpen.disabled = false;
  if (!r.ok) showCanvas({ ready: false, error: r.error });
  else {
    showCanvas({ ready: true });
    void probe();
  }
});

btnCopy.addEventListener('click', async () => {
  const r = await send({ cmd: 'diag' });
  const text = JSON.stringify(r.ok ? r.data : r, null, 2);
  try {
    await navigator.clipboard.writeText(text);
    btnCopy.textContent = 'Detail disalin';
  } catch (e) {
    btnCopy.textContent = 'Gagal menyalin';
  }
  setTimeout(() => (btnCopy.textContent = 'Salin detail'), 1800);
});

chrome.storage.session.get(['canvas', 'app']).then(({ canvas, app }) => {
  appOn = !!(app && app.connected);
  show(appOn ? 'on' : 'off');
  showCanvas(canvas ? { ready: !!canvas.ready, reason: canvas.reason, error: canvas.error } : null);
  // Opening the popup is the customer's way of asking: try now, quietly.
  void probe();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'session') return;
  if (changes.app) {
    const on = !!(changes.app.newValue || {}).connected;
    appOn = on;
    if (on) show('on');
    else if (shown === 'on') show('off', 'Aplikasi Pabrik Cerita ditutup. Buka lagi, nanti tersambung sendiri.');
  }
  if (changes.canvas) {
    const v = changes.canvas.newValue || {};
    showCanvas({ ready: !!v.ready, reason: v.reason, error: v.error });
  }
});
