// Mesin Video Gen — konektor antara aplikasi Pabrik Cerita dan app Canvas Gemini di Chrome.
//
// Dua sambungan, dua status:
//   1. Koneksi ke aplikasi: WebSocket ke ws://127.0.0.1:47700/bridge
//   2. App Canvas siap: window.bqCanvas ditemukan di dalam frame tab Gemini
//
// Service worker MV3 mati saat menganggur, jadi koneksi dirawat chrome.alarms (tetap hidup walau worker
// mati) dan ping-pong tiap 20 detik (menahan umur service worker selama socket terbuka).
//
// Mencari app Canvas mengikuti pola yang terbukti di extension referensi: ingat {tabId, frameId} terakhir,
// urutkan tab /share/ dulu lalu tab aktif, buka sendiri tabnya bila tidak ada, dan tunggu sampai 40 detik
// sebelum menyatakan gagal. Pesan gagal selalu menyebut apa yang terlihat (warning / login / belum termuat).

const CANVAS_PATTERNS = ['https://share.gemini.google/*', 'https://gemini.google.com/*'];
const SHARE_URL = 'https://share.gemini.google/VfNu3tEJijTh';
const APP_URL = 'ws://127.0.0.1:47700/bridge';
const PROTOCOL = 1;
const ALARM_NAME = 'mvg-connect';
const PING_MS = 20000;
const OPEN_WAIT_MS = 40000;

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

let socket = null;
let connecting = false;
let appConnected = false;
let pingTimer = null;
/** Where window.bqCanvas was found last, per function, so a probe does not rescan every frame blindly. */
const canvasAt = { image: null, text: null };
/** App requests that failed while the tab was still loading wait here, so they share one opened tab. */
let canvasOpening = null;

// ---------------------------------------------------------------- app Canvas: cari & tunggu

function isCanvasTabUrl(url) {
  if (!url) return false;
  return CANVAS_PATTERNS.some((p) => url.startsWith(p.slice(0, -1)));
}

/** Frames of a tab whose page offers window.bqCanvas[fn]; empty when the tab cannot be scripted. */
async function canvasFrames(tabId, fn = 'image') {
  const found = await chrome.scripting
    .executeScript({
      target: { tabId, allFrames: true },
      world: 'MAIN',
      func: (name) => {
        const c = window.bqCanvas;
        if (!c) return false;
        return name === 'text' ? typeof c.text === 'function' : typeof c.image === 'function';
      },
      args: [fn]
    })
    .catch(() => []);
  return found.filter((r) => r.result === true).map((r) => r.frameId);
}

/**
 * Whether the app in this tab sends reference images to Gemini (Canvas v6+). An old app accepts refs
 * and silently drops them, so a character sheet would look like it was used while the face still changes.
 */
async function canvasRefsFrame(tabId, frameId) {
  const [res] = await chrome.scripting
    .executeScript({
      target: { tabId, frameIds: [frameId] },
      world: 'MAIN',
      func: () => ({
        refs: window.bqCanvas?.refs === true,
        version: window.bqCanvas?.version ?? null,
        // v6 shipped its refs fix before the explicit flag existed, so the major version is enough.
        v6: Number(String(window.bqCanvas?.version ?? '0').split('.')[0]) >= 6
      })
    })
    .catch(() => [null]);
  return res?.result ?? null;
}

/** Every frame of a tab with where it lives, for the copyable report. Needs no extra permission: the frame tells its own URL. */
async function canvasDiagFrames(tabId) {
  const found = await chrome.scripting
    .executeScript({
      target: { tabId, allFrames: true },
      world: 'MAIN',
      func: () => ({
        href: location.href,
        readyState: document.readyState,
        canvas: !!window.bqCanvas,
        image: typeof window.bqCanvas?.image === 'function',
        text: typeof window.bqCanvas?.text === 'function',
        version: window.bqCanvas?.version ?? null,
        refs: window.bqCanvas?.refs === true
      })
    })
    .catch((e) => [{ frameId: 0, error: String((e && e.message) || e) }]);
  return found.map((r) => ({ frameId: r.frameId, ...(r.result || {}) }));
}

function scoreTab(t) {
  const url = t.url || '';
  // The tab holding the configured app wins over any other Gemini share tab, so an old v5 tab that is
  // still open cannot be picked by accident.
  return (url.startsWith(SHARE_URL) ? 8 : 0) + (/\/share\//.test(url) ? 2 : 0) + (t.active ? 1 : 0);
}

async function canvasTabs() {
  const tabs = await chrome.tabs.query({ url: CANVAS_PATTERNS });
  return tabs.filter((t) => !t.discarded).sort((a, b) => scoreTab(b) - scoreTab(a) || (b.lastAccessed || 0) - (a.lastAccessed || 0));
}

/** The tab and frame holding window.bqCanvas[fn]; remembered first, then a scored scan. */
async function findCanvas(fn = 'image') {
  const known = canvasAt[fn];
  if (known) {
    const t = await chrome.tabs.get(known.tabId).catch(() => null);
    if (t && !t.discarded && (await canvasFrames(t.id, fn)).includes(known.frameId)) return known;
    canvasAt[fn] = null;
  }
  for (const t of await canvasTabs()) {
    const frames = await canvasFrames(t.id, fn);
    if (frames.length) {
      canvasAt[fn] = { tabId: t.id, frameId: frames[0] };
      return canvasAt[fn];
    }
  }
  return null;
}

/** What the top page shows instead of the app: the "made by another person" warning, or a sign-in. */
async function canvasHint(tabId) {
  const [res] = await chrome.scripting
    .executeScript({
      target: { tabId },
      func: () => {
        const text = document.body?.innerText ?? '';
        return {
          warning: /created by another person|dibuat oleh orang lain/i.test(text),
          signIn: /need to sign in|perlu login|harus login|sign in to continue/i.test(text),
          blank: text.trim().length < 20
        };
      }
    })
    .catch(() => []);
  return res?.result ?? { warning: false, signIn: false, blank: true };
}

/** The tab to open the app in when no tab holds it yet: the last one used, else the active one. */
async function targetWindowId() {
  const win = await chrome.windows.getLastFocused({ windowTypes: ['normal'] }).catch(() => null);
  return win?.id;
}

/**
 * Opens the app's link and waits up to OPEN_WAIT_MS for window.bqCanvas. Stops early when the page shows
 * the warning or a sign-in, because then only the customer can move on.
 */
async function openCanvas(fn = 'image', focus = false) {
  if (canvasOpening) return canvasOpening;
  canvasOpening = (async () => {
    const windowId = await targetWindowId();
    const tab = await chrome.tabs.create({ url: SHARE_URL, active: true, ...(windowId ? { windowId } : {}) });
    if (focus && windowId) await chrome.windows.update(windowId, { focused: true }).catch(() => {});
    const end = Date.now() + OPEN_WAIT_MS;
    while (Date.now() < end) {
      await wait(1000);
      const now = await chrome.tabs.get(tab.id).catch(() => null);
      if (!now) throw new Error('Tab Canvas ditutup sebelum app-nya siap.');
      if (now.status !== 'complete') continue;
      const frames = await canvasFrames(tab.id, fn);
      if (frames.length) {
        canvasAt[fn] = { tabId: tab.id, frameId: frames[0] };
        return canvasAt[fn];
      }
      const hint = await canvasHint(tab.id);
      if (hint.warning || hint.signIn) break;
    }
    throw await canvasProblem(tab.id);
  })().finally(() => {
    canvasOpening = null;
  });
  return canvasOpening;
}

async function canvasProblem(tabId) {
  const hint = await canvasHint(tabId);
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  const where = tab?.url ? ` (${tab.url.replace(/^https:\/\//, '').slice(0, 60)})` : '';
  if (hint.warning) {
    return new Error(
      `Gemini menampilkan "This app was created by another person"${where}. Buka tab Canvas-nya, klik Continue sekali, lalu tekan Sambungkan lagi.`
    );
  }
  if (hint.signIn) {
    return new Error(`Belum login Google di tab Canvas${where}. Login dulu, lalu tekan Sambungkan lagi.`);
  }
  if (hint.blank) {
    return new Error(`Tab Canvas masih memuat${where}. Tunggu sampai halaman app-nya tampil, lalu tekan Sambungkan lagi.`);
  }
  return new Error(
    `App Canvas terbuka${where}, tapi window.bqCanvas tidak ada di frame mana pun. Pastikan tab itu memakai link app yang benar (${SHARE_URL}), bukan link lama.`
  );
}

/** The tab and frame with the app, opening the app's link when no tab holds it. */
async function canvasFor(fn = 'image', opts = {}) {
  const at = await findCanvas(fn);
  if (at) return at;
  return openCanvas(fn, !!opts.focus);
}

/** Whether the app Canvas is reachable right now, with a specific reason when it is not. */
async function probeCanvas() {
  const at = await findCanvas('image');
  if (at) {
    const tab = await chrome.tabs.get(at.tabId).catch(() => null);
    const frames = await canvasDiagFrames(at.tabId);
    const hit = frames.find((f) => f.frameId === at.frameId) || null;
    return {
      ready: true,
      tabId: at.tabId,
      frameId: at.frameId,
      title: tab?.title ?? null,
      url: tab?.url ?? null,
      version: hit?.version ?? null,
      refs: hit?.refs === true
    };
  }
  const tabs = await canvasTabs();
  if (!tabs.length) return { ready: false, reason: 'no-tab', error: 'Belum ada tab app Canvas Gemini yang terbuka di Chrome ini.' };
  for (const t of tabs) {
    const hint = await canvasHint(t.id);
    if (hint.warning) return { ready: false, reason: 'warning', tabId: t.id, error: `Klik Continue di tab Canvas (${t.url?.replace(/^https:\/\//, '').slice(0, 50)}).` };
    if (hint.signIn) return { ready: false, reason: 'signin', tabId: t.id, error: 'Login Google dulu di tab Canvas.' };
  }
  return { ready: false, reason: 'not-ready', tabId: tabs[0].id, error: 'Tab Canvas terbuka tapi app-nya belum tampil.' };
}

/** Capability of the Canvas app currently open: version and whether it forwards reference images. */
async function canvasCapability() {
  const at = await findCanvas('image');
  if (!at) return { ready: false, refs: false, version: null };
  const cap = await canvasRefsFrame(at.tabId, at.frameId);
  return { ready: true, refs: !!(cap && (cap.refs === true || cap.v6)), version: cap?.version ?? null };
}

/** True when this call carries character sheets, i.e. it needs an app that forwards them (v6+). */
function needsRefs(mode, payload) {
  return mode === 'image' && Array.isArray(payload?.refs) && payload.refs.length > 0;
}

async function callCanvas(mode, payload) {
  const at = await canvasFor(mode);
  if (needsRefs(mode, payload)) {
    const cap = await canvasRefsFrame(at.tabId, at.frameId);
    if (!cap || !(cap.refs === true || cap.v6)) {
      const seen = cap && cap.version ? `versi ${cap.version}` : 'versi lama';
      throw new Error(
        `App Canvas yang terbuka masih ${seen} dan tidak mengirim lembar karakter ke Gemini, ` +
          `jadi wajah tokoh tidak akan cocok. Buka ${SHARE_URL} (app v6), tutup tab Canvas lama, lalu klik ↻ di chrome://extensions.`
      );
    }
  }
  const [res] = await chrome.scripting.executeScript({
    target: { tabId: at.tabId, frameIds: [at.frameId] },
    world: 'MAIN',
    func: async (mode2, payload2) => {
      try {
        const c = window.bqCanvas;
        if (!c) return { ok: false, error: 'bqCanvas hilang dari frame (halaman dimuat ulang?)' };
        const fn = mode2 === 'image' ? c.image : c.text;
        if (typeof fn !== 'function') return { ok: false, error: 'bqCanvas.' + mode2 + ' tidak tersedia' };
        return await fn.call(c, payload2);
      } catch (e) {
        return { ok: false, error: String((e && e.message) || e) };
      }
    },
    args: [mode, payload]
  });
  const out = res?.result;
  if (!out) {
    canvasAt[mode] = null;
    throw new Error('App Canvas tidak menjawab. Muat ulang tab Canvas lalu coba lagi.');
  }
  if (!out.ok) throw new Error(out.error || 'Canvas gagal tanpa pesan.');
  return out;
}

// ---------------------------------------------------------------- websocket ke aplikasi

function stopPing() {
  if (pingTimer !== null) {
    clearInterval(pingTimer);
    pingTimer = null;
  }
}

function startPing(ws) {
  stopPing();
  pingTimer = setInterval(() => {
    if (!socket || socket.readyState !== 1) return;
    try {
      socket.send(JSON.stringify({ type: 'ping' }));
    } catch (e) {}
  }, PING_MS);
}

function connectApp() {
  if (socket || connecting) return;
  connecting = true;
  let ws;
  try {
    ws = new WebSocket(APP_URL);
  } catch (e) {
    connecting = false;
    return;
  }
  ws.onopen = async () => {
    connecting = false;
    socket = ws;
    appConnected = true;
    const cap = await canvasCapability().catch(() => null);
    try {
      ws.send(
        JSON.stringify({
          type: 'hello',
          protocol: PROTOCOL,
          version: chrome.runtime.getManifest().version,
          refs: !!(cap && cap.refs)
        })
      );
    } catch (e) {}
    void chrome.storage.session.set({ app: { connected: true } });
    startPing(ws);
  };
  ws.onmessage = (event) => void onAppMessage(ws, event.data);
  ws.onclose = () => {
    connecting = false;
    if (socket === ws) socket = null;
    appConnected = false;
    stopPing();
    void chrome.storage.session.set({ app: { connected: false } });
  };
  ws.onerror = () => {
    try {
      ws.close();
    } catch (e) {}
  };
}

function maybeConnect(force) {
  if (socket || connecting) return;
  if (!force) return; // the app is a local program: try on alarms/startup, not only when a tab exists
  connectApp();
}

async function onAppMessage(ws, raw) {
  let msg;
  try {
    msg = JSON.parse(raw);
  } catch (e) {
    return;
  }
  if (msg.type === 'welcome' || msg.type === 'pong') return;
  if (msg.type !== 'request') return;
  const { id, mode, payload } = msg;
  try {
    if (mode === 'openTab') {
      const at = await findCanvas('image');
      if (at) {
        await chrome.tabs.update(at.tabId, { active: true });
        const tab = await chrome.tabs.get(at.tabId).catch(() => null);
        if (tab?.windowId) await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
      } else {
        await openCanvas('image', true);
      }
      ws.send(JSON.stringify({ type: 'result', id, ok: true, data: { ok: true } }));
      return;
    }
    if (mode !== 'image' && mode !== 'text') throw new Error('mode tidak dikenal: ' + mode);
    const out = await callCanvas(mode, payload || {});
    ws.send(JSON.stringify({ type: 'result', id, ok: true, data: out }));
  } catch (e) {
    ws.send(JSON.stringify({ type: 'result', id, ok: false, error: String((e && e.message) || e) }));
  }
}

// ---------------------------------------------------------------- hidup walau service worker mati

function scheduleAlarm() {
  chrome.alarms.create(ALARM_NAME, { periodInMinutes: 0.5 });
}

chrome.runtime.onInstalled.addListener(() => {
  scheduleAlarm();
  maybeConnect(true);
});
chrome.runtime.onStartup.addListener(() => {
  scheduleAlarm();
  maybeConnect(true);
});
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM_NAME) maybeConnect(true);
});

// ---------------------------------------------------------------- pesan dari popup

async function diag() {
  const tabs = await chrome.tabs.query({ url: CANVAS_PATTERNS }).catch(() => []);
  const out = { at: canvasAt, app: appConnected, extension: chrome.runtime.getManifest().version, tabs: [] };
  for (const t of tabs) {
    const hint = await canvasHint(t.id);
    out.tabs.push({
      id: t.id,
      url: t.url,
      title: t.title,
      status: t.status,
      discarded: !!t.discarded,
      active: !!t.active,
      hint,
      frames: await canvasDiagFrames(t.id)
    });
  }
  return out;
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  (async () => {
    try {
      if (msg.cmd === 'probe') {
        maybeConnect(true);
        const canvas = await probeCanvas();
        await chrome.storage.session.set({ canvas: { ready: canvas.ready, reason: canvas.reason || null, error: canvas.error || null, at: Date.now() } });
        sendResponse({ ok: true, data: { canvas, app: appConnected } });
      } else if (msg.cmd === 'diag') {
        sendResponse({ ok: true, data: await diag() });
      } else if (msg.cmd === 'openCanvas') {
        const at = await openCanvas('image', true);
        sendResponse({ ok: true, data: { tabId: at.tabId, frameId: at.frameId } });
      } else if (msg.cmd === 'focusCanvas') {
        const at = await canvasFor('image', { focus: true });
        await chrome.tabs.update(at.tabId, { active: true });
        sendResponse({ ok: true, data: { tabId: at.tabId } });
      } else if (msg.cmd === 'image') sendResponse({ ok: true, data: await callCanvas('image', msg.payload) });
      else if (msg.cmd === 'text') sendResponse({ ok: true, data: await callCanvas('text', msg.payload) });
      else if (msg.cmd === 'app') sendResponse({ ok: true, data: { connected: appConnected } });
      else if (msg.cmd === 'tabs') {
        const tabs = await canvasTabs();
        sendResponse({ ok: true, data: tabs.map((t) => ({ id: t.id, title: t.title, url: t.url, active: t.active })) });
      } else sendResponse({ ok: false, error: 'perintah tidak dikenal: ' + msg.cmd });
    } catch (e) {
      sendResponse({ ok: false, error: String((e && e.message) || e) });
    }
  })();
  return true;
});

// Tab changes only matter for the cached frame: drop it when a tab navigates or closes.
chrome.tabs.onUpdated.addListener((tabId, info) => {
  if (info.status !== 'complete') return;
  for (const fn of ['image', 'text']) if (canvasAt[fn]?.tabId === tabId) canvasAt[fn] = null;
});
chrome.tabs.onRemoved.addListener((tabId) => {
  for (const fn of ['image', 'text']) if (canvasAt[fn]?.tabId === tabId) canvasAt[fn] = null;
});

scheduleAlarm();
maybeConnect(true);
