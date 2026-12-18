# Analisa browser bridge PLANET STORY

Catatan analisa referensi `refferensi/` (PLANET STORY 0.2.46 + extension Chrome 1.8.2) untuk
merencanakan alur generate gambar/video tanpa API di Pabrik Cerita. **Bukan kode, bukan janji fitur** —
dokumen ini menjawab "bagaimana alurnya bekerja" supaya keputusan scope bisa diambil.

Tanggal analisa: 17 Desember 2026. Sumber: `refferensi/PLANET STORY/resources/app_extracted/out/main/index.js`
(bundle main process, 1,2 MB), `refferensi/flow-extension/` (8 file, lihat manifest v1.8.2).

## 1. Ringkasan

PLANET STORY tidak memanggil API gambar/video. Aplikasi desktop menjadi **server WebSocket lokal**,
dan sebuah **extension Chrome MV3** (yang jalan di profil Chrome pribadi pengguna) mengendalikan
Google Flow / Gemini Canvas / Muse / Nexa atas perintah aplikasi. Artinya:

- Tidak ada kunci API untuk gambar/video; kredit memakai kuota akun Google pengguna.
- Semua bergantung pada DOM situs pihak ketiga → rapuh, harus dirawat.
- Ada pacing ketat karena akun bisa kena penanda "unusual activity".

## 2. Komponen

| Komponen | Lokasi di referensi | Peran |
|---|---|---|
| Main process bridge | `out/main/index.js` (`class FlowBridge`, `BRIDGE_PORT`, `EXTENSION_ID`, `STORE_EXTENSION_ID`) | WS server `127.0.0.1:47613/flow`, JSON-RPC, pacing, simpan aset |
| Service worker | `flow-extension/background.js` (89 KB) | konek ke app, jalankan perintah di tab Flow/Canvas/Muse/Nexa |
| Adapter DOM | `flow-extension/pf-dom.js` (55 KB) | 31 method: prompt, tombol Generate, slider, tile, unduh |
| Popup + grant | `popup.html/js`, `grant.html/js` | status koneksi, izin host opsional (muse.ai, nexabot.id) |
| Manifest | `flow-extension/manifest.json` | MV3, izin `debugger`, `scripting`, `downloads`, `storage`, `alarms` |

### Protokol

- App buka WS `ws://127.0.0.1:47613/flow`, `protocol 3`, `maxPayload` 16 MB, `verifyClient` hanya
  menerima `Origin: chrome-extension://<id>` (id folder dan id store di-hardcode).
- Extension kirim `{type:'hello', protocol, protocols:[3], store, version}`; app balas `appInfo` lalu
  `supports` (cek versi adapter DOM). Ada peta `adapters/<versi>` supaya extension store tetap
  kompatibel dengan app lama/baru.
- Ping tiap 7 detik.

### Perintah extension (36)

`note, appInfo, supports, status, prepare, focus, forget, canvasStatus, canvasShow, canvasImage,
canvasText, museStatus, museGrant, museShow, museSend, musePoll, museFile, nexaStatus, nexaGrant,
nexaShow, nexaSend, nexaVoiceSend, nexaPoll, nexaClean, nexaFile, dom, clickMarked, armChooser,
chooseFiles, disarmChooser, screenshot, watchDownload, downloadState, awaitDownload, cancelDownload,
eraseDownload`

### Method adapter DOM (`__pfDom`, 31)

`setFlowOutput, lepasBahan, pasangTile, animasikanTile, chipsCount, media, hitungGagal, downloadTile,
bukaKelompok, ikat, statusKelompok, tungguTileUpload, tutupKelompok, tandaiMedia, tandaiMenu,
tulisTanda, siapkanKirim, konfirmasiKirim, bukaUploadMedia, siapkanUploadMedia, armFileInput,
lupakanInputFileLama, klikTombol, snapshotTiles, tileSiap, potret, ping, ...`

### Klik & file

- Flow mengabaikan klik sintetis → extension `chrome.debugger.attach` lalu kirim
  `Input.dispatchMouseEvent` (CDP). Sebelum klik, elemen dicek tidak tertutup dan sudah `:hover`;
  kalau gagal → error "Tombol di Flow tertutup atau bergeser".
- Unggah lewat file input Flow (chooser/`DOM.setFileInputFiles`), unduh lewat `chrome.downloads`.
- Nama file diverifikasi ekstensi (`.png/.jpg/.webp` atau `.mp4/.webm/.mov`) sebelum disimpan.

## 3. Alur produksi versi referensi

1. **Ide → naskah** (LLM, Gemini/Canvas) → adegan `{title, story, narration}`.
2. **Naskah → rencana visual** (LLM) → `world`, karakter, per adegan: setting, action, wardrobe,
   framing, avoid, kamera, motion, transition.
3. **Gambar**: `mediaProvider = "flow"` (hardcode). Gambar klip & lembar karakter lewat Flow; cadangan
   9Router (gateway lokal `http://localhost:20128/v1`) atau Gemini Canvas.
4. **Video**: wajib Flow (sejak 10 Nov 2026, `VIDEO_FLOW_ONLY`). Alternatif per project: `opts.via`
   `muse` atau `nexa` (khusus tema Dialog tetap lewat Flow).
5. **Narasi**: default `narrationSource = "file"` (upload manual dari Google AI Studio/ElevenLabs);
   Nexa bisa jadi sumber suara (`nexaVoiceSend`) bila diizinkan; API tetap ada untuk TTS.
6. **Caption**: Whisper lokal (`whisper-cli`, model Small) + pencocokan kata naskah, seperti Bang
   Story sekarang.

### Canvas

Naskah (story writer) dan gambar bisa lewat **Gemini Canvas** — Gemini shared app "PlanetSoft Canvas"
yang mengekspos `window.psCanvas.image` dan `window.psCanvas.text`. URL share diambil dari API
member mereka, dengan fallback hardcoded. `canvasText` timeout 300 dtk; `canvasImage` 75 dtk.

## 4. Pacing dan batas (penting)

Konstanta di bundle:

- `FLOW_PACING_DEFAULTS = { flowPauseSec: 60, flowVideoPauseSec: 60, flowRestEvery: 8, flowRestMinutes: [4, 7], flowImageBatch: 4 }`
- Batas input: jeda 10–1800 dtk, `restEvery` 2–100, `restMinutes` 1–120, `imageBatch` 1–4.
- Timeout: gambar 5 menit, video 10 menit, poll 5 dtk.
- Pesan error khusus: `Google Flow menolak generate ini: "We noticed some unusual activity"` —
  kredit tidak terpakai, klip bisa dibuat lagi setelah beberapa menit.
- Komentar di kode menyebut pernah kena setelah ±16 gambar berjarak 1,5 menit.

Artinya pacing bukan hiasan: itu pengaman akun Google. Implementasi baru wajib punya jeda,
istirahat, dan batch yang setara.

## 5. Yang harus dibuat ulang di Pabrik Cerita

Tiga lapis, urut dari yang paling bisa dikerjakan sekarang:

1. **FlowBridge di `src/main/`** — WS server (port sendiri, bukan 47613), JSON-RPC, handshake,
   pacing, simpan hasil ke tabel `assets`. Perkiraan: 500–800 baris + migrasi job/asset.
2. **Extension MV3 sendiri** — nama, ikon, manifest key, ID baru. Izin sama (`debugger` berat untuk
   review Chrome Web Store → sebar cukup via unpacked/internal).
3. **Adapter DOM Flow** — 55 KB, 31 method, isi pengetahuan struktur halaman Flow. **Bagian termahal**:
   ditulis dari nol, dan tetap harus dirawat tiap Flow berubah.

**Bukan copy-paste.** Kode referensi milik PLANET STORY (produk lain). "Alurnya sama" = pola sama,
kode baru; nama/ikon/teks/ID milik Pabrik Cerita.

**Bentrok yang dicegah:** port `47613` dan dua ID extension referensi di-hardcode. Kalau dua app
bareng jalan → `EADDRINUSE`; `verifyClient` menolak extension asing. Pakai port & ID sendiri.

**Risiko produk:** ToS Google (otomasi UI), akun ter-flag, DOM berubah sewaktu-waktu, permission
`debugger` sensitif, dan app harus jalan di Chrome pengguna (tidak headless).

## 6. Saran tahapan

| Fase | Isi | Keluaran |
|---|---|---|
| 1 | Putuskan scope: **Flow saja** (gambar + lembar karakter + video). Skip Canvas/Muse/Nexa dulu. | keputusan |
| 2 | Spike terpisah dari repo: WS server mini + extension minimal + 1 gambar + 1 video | bukti layak atau tidak |
| 3 | Bridge + handshake + pacing | koneksi "Connected" di Settings |
| 4 | Generate gambar klip + unduhan ke assets | gambar masuk |
| 5 | Video dari gambar klip | video masuk |
| 6 | Lembar karakter + referensi | konsistensi karakter |

Higgsfield tetap default (stabil, berbayar). Browser bridge jadi **opsi kedua** (opt-in), bukan
pengganti.

## 7. Keputusan yang menunggu Ardan

1. Scope: Flow saja atau semua (Flow + Canvas + Muse + Nexa)?
2. Higgsfield tetap default, bridge opsi kedua?
3. Konfirmasi referensi dipakai untuk pola, bukan salin kode/aset?
4. Folder `refferensi/` (680 MB, 2.660 file) di-ignore `.gitignore` — jangan sampai masuk GitHub.
5. Nama produk/extension baru untuk Pabrik Cerita.

## 8. Referensi lokasi

- `refferensi/flow-extension/` — manifest.json, background.js, pf-dom.js, popup.*, grant.*
- `refferensi/PLANET STORY/resources/app_extracted/` — bundle main `out/main/index.js` (0.2.46)
- `refferensi/PLANET STORY/resources/flow-extension/` — salinan extension yang dibundel installer
- `refferensi/PLANET STORY/resources/whisper/` — whisper-cli + DLL
- `refferensi/PLANET STORY/resources/music/` — musik tema (9 file)

**Catatan:** seluruh isi `refferensi/` tidak di-commit (lihat `.gitignore`); dokumen ini hanya
merangkum temuannya.
