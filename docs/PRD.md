# PRD — PABRIK CERITA

Dokumen ini adalah **sumber kebenaran tunggal** untuk status produk: apa yang sudah jadi, apa yang
sedang dikerjakan, apa yang belum, dan keputusan yang mengikat. Dibaca oleh manusia dan AI agent
(Dadang/Hermes, opencode, Claude Code) sebelum menyentuh kode, supaya konteks tidak hilang antar sesi.

- Versi dokumen: 1.12 · 1 Januari 2027
- Versi aplikasi saat ini: 1.0.0 (belum naik setelah rename)
- App Canvas Gemini: **v6.0.0** (`https://share.gemini.google/VfNu3tEJijTh`) — mengirim lembar karakter sebagai
  `inlineData`; file sumber `C:\Users\ardan\Downloads\bq-canvas-v6.html` (`version: '6.0.0'`, `refs: true`).
  Link lama `BVwtQWKD7CDc` (v4.0.0) **jangan dipakai**.
- Extension "Mesin Video Gen": **v0.7.2**, `SHARE_URL = https://share.gemini.google/VfNu3tEJijTh`
- Skema DB: `user_version` **29** (migrasi additive: `character_assets` + `favorite`, `series.settings_json`, `projects.settings_custom`, lalu 4 tabel Video Product: `product_assets`, `presenter_assets`, `background_assets`, `video_products`)
- Commit terakhir fitur: `d0aec2c` (1 Jan 2027) — Fase 8 Video Product Editor & Render MP4 (editor 4 panel Audio/Caption/Overlay/CTA, render FFmpeg + Gemini TTS + ASS caption, modal Render di kanan atas). Sebelumnya: `c81e42c` (Fase 7 Storyboard + workspace full width), `b834f50` (Fase 6 Step Naskah), `ef1032c`/`8f46ff6` (Fase 5 Step Produk), `9a4368b` (Fase 4 Asset Background), `67e8b47` (Fase 3 Asset Presenter), `139e670` (Fase 2 Product Sheet UI), `4b53847` (Fase 2 + migrasi), `0038bbc` (Fase 1), `71930f9` (Sauron + Storyboard responsif).
- Nama produk: **PABRIK CERITA** (`Pabrik Cerita`)
- Repo: `https://github.com/ardan182/story-gen.git` (branch `main`)
- Folder kerja: `D:\_ARDAN\_project\story generate`

---

## 1. Ringkasan produk

Pabrik Cerita adalah aplikasi desktop Windows (Electron + React + TypeScript) yang mengubah **ide cerita**
menjadi **video YouTube siap unggah**: naskah, storyboard, gambar, video klip, narasi, caption, timeline,
dan ekspor MP4 — semuanya di satu aplikasi, tanpa server.

Alur inti (empat langkah, tidak boleh dipecah tanpa keputusan baru):

```
Ide cerita → Naskah → Storyboard → Editor
```

Di dalamnya: AI menyusun naskah dan rencana visual, gambar & video dibuat dari layanan pihak ketiga,
narasi dibuat TTS atau direkam, caption disinkronkan dengan Whisper, semuanya dirangkai di timeline
dan diekspor lewat FFmpeg.

### Masalah yang diselesaikan

Pembuat video cerita pendek (YouTube/TikTok/Reels) harus berpindah antara ChatGPT, generator gambar,
generator video, TTS, editor caption, dan editor video. Pabrik Cerita menyatukan seluruh rantai itu
dengan satu proyek tersimpan, satu timeline, dan hasil ekspor yang konsisten dengan pratinjau.

### Target pengguna

1. **Ardan (primary)** — pembuat video motion-graphics/cerita pendek, bekerja di PC Windows, menghasilkan
   beberapa video per minggu.
2. Kreator cerita pendek lain yang memakai akun layanan sendiri (BYOK atau akun browser), bukan langganan
   layanan pihak ketiga.

### Prinsip produk yang tidak boleh dilanggar

1. **BYOK / akun sendiri.** Aplikasi tidak menjual kredit dan tidak menyimpan kunci di server mana pun.
   Kunci API hanya di perangkat pengguna, terenkripsi (`safeStorage`/DPAPI).
2. **Pratinjau = ekspor.** Semua aturan visual/audio ditulis sekali di `src/shared/`, dipakai kedua sisi.
3. **Data milik pengguna.** Proyek tersimpan lokal di SQLite; tidak ada telemetri.
4. **Bahasa UI Indonesia santai; kode & komentar berbahasa Inggris.**
5. **Tanpa framework unit test.** Verifikasi = `typecheck` + `build` + dev harness + pemeriksaan hasil ekspor.

---

## 2. Status saat ini (ringkas)

| Area | Status | Catatan |
|---|---|---|
| Naskah (Ide → Naskah) | ✅ jalan | default lewat Canvas Gemini (`canvasStory`), cadangan LLM Gemini/OpenRouter/Groq/endpoint custom |
| Rencana visual + storyboard | ✅ jalan | prompt gambar/video per adegan, karakter, wardrobe |
| Gambar (klip + lembar karakter) | ✅ jalan | Canvas Gemini lewat Chrome; tanpa kunci API, antrean satu per satu; skema JSON dikirim di prompt; **lembar karakter terkirim sebagai referensi `inlineData` (app Canvas v6)** |
| Tampilan Ide & Storyboard | ✅ selesai | kartu Canvas/Video AI di tab Ide **dibuang** (24 Des); diganti kartu **Naskah read-only** (ADEGAN/ALUR/NARASI per adegan); status Canvas jadi **badge Connected/Not connected di header** sebelum Simpan |
| Lembar karakter dari file sendiri | ✅ selesai | tiap pemeran (1, 2, dst.) bisa **generate** lewat Canvas atau **unggah** PNG/JPG/WebP maks 6 MB; hasilnya `provider: local`, `kind: image`, mengisi `sheet_asset_id` |
| Pemeran lahir dari naskah | ✅ selesai | `SCRIPT_SCHEMA.characters` (nama, identity, outfit); pemeran disimpan sebelum storyboard, muncul di langkah Naskah |
| Lembar karakter 9 panel + potret | ✅ selesai | `sheetPrompt` 2 section: 4 full-body (atas) + 5 close-up fan sweep (bawah); `portraitPrompt` 1:1 close-up (`characters.portrait_asset_id`); referensi dikirim berurutan potret lalu lembar |
| Pakaian ikut adegan | ✅ selesai | identitas (wajah/rambut/kulit) dikunci lembar; baju dari baris `Wardrobe` adegan (`custom outfit` menang); gaya tanpa baju/pose |
| Durasi & panjang adegan | ✅ selesai | `DURATIONS` 30d·1·1.5·2·3·5·7·10 mnt + 20 mnt `soon`; `SCENE_SECONDS = 7` (12–20 kata), koreksi sekali >10 dtk, `clipCountFor` cap 120 |
| Gaya visual | 18 gaya | grid 4 kolom di tab Ide; grid 6 kolom kompak di Character Sheet Maker; NPC Game punya gambar contoh `assets/styles/npcgame.webp` (640×358); daftar satu sumber `VISUAL_STYLES` |
| Tema Tipografi | ✅ selesai | `Clip.displayText` menyimpan TEKS 1–6 kata persis dari narasi; gambar baru diminta menanamkannya ke ilustrasi dengan gaya pilihan pengguna (termasuk Stickman); banner aplikasi hanya untuk aset lama yang prompt-nya menandai banner lawas; ejaan hasil model tetap perlu cek visual live |
| Thumbnail (sampul YouTube) | ✅ selesai | kartu THUMB pertama di grid + panel kanan; `thumbnail_json` + `thumbnail_asset_id`; 8 jenis; headline dicetak di gambar; tombol **Ide dari AI**; Unggah / Pakai gambar klip |
| Tombol generate semua lembar | ✅ selesai | `generate:characterSheets(projectId, 'missing' \| 'all')`; unggahan sendiri (`meta.imported`) tidak ditimpa |
| Grid storyboard | ✅ selesai | 9:16 → 8 kolom (`gap-2.5`), 16:9 → 4 kolom (`gap-3`), panel kanan 540 px |
| Batas pemeran | ✅ dinamis | Video tunggal tetap `MAX_CHARACTERS = 5`; Series memakai batas dinamis mengikuti cerita (semua tema Narasi; figuran tanpa nama tanpa lembar) |
| Pemeran yatim dibersihkan | ✅ selesai | saat naskah disusun ulang: pemeran tanpa lembar yang tidak disebut naskah baru dihapus; yang punya lembar dipertahankan |
| Kotak "Cari proyek" di beranda | ␡ dihapus 19 Des 2026 | atas keputusan Ardan; filter chip status (`Semua/Draf/Dalam proses/Diekspor`) tetap. Kembalikan bila proyek banyak (cuma di `Home.tsx`) |
| Tagline logo | ✅ selesai | "by Bang Tutorial" → **"pabrik video AI"** (19 Des 2026) |
| Logo produk | ✅ selesai | logo PC dari `PS-logo.png` (latar checkerboard dibuang → transparan), `src/renderer/src/assets/logo.png` 256×256 dipakai `Logo.tsx` (`<img>`); teks & tagline tetap (26–27 Des 2026) |
| Ikon aplikasi Windows | ✅ selesai | `build/icon.ico` multi-size 16–256; `BrowserWindow.icon` (bila file ada) + `electron-builder.yml` `win.icon: build/icon.ico`; sebelumnya ikon default Electron |
| Menu Sound to Text | ⬜ halaman kosong | menu sidebar di bawah Autoclip; `pages/SoundToText.tsx` "Segera hadir" — fitur belum diimplementasikan |
| Menu Gudang Ide | ⬜ halaman kosong | menu paling atas group CERITA sebelum Narasi; `pages/GudangIde.tsx` "Segera hadir" — fitur belum diimplementasikan |
| Menu Character Sheet Maker | ✅ selesai (uji live belum tercatat) | dua tab: **Buat Sheet** (upload 1–5 foto JPG/PNG/WebP maks 6 MB, prompt, template `VISUAL_STYLES` 6 kolom, generate sheet 9 panel + portrait via Canvas) dan **Asset Karakter** (grid, search, filter template, detail, generate ulang, duplikat, hapus); tabel `character_assets`, folder `character-assets/`, protokol `studio://charlib/`; belum tersambung ke menu lain |
| Pustaka Series & Video tunggal | ✅ selesai | Dashboard “Proyek kamu” dan tab Proyek punya section **Series** dan **Video tunggal**; satu series = satu card berbadge `Series · N episode`, video berbadge `1 Video`; folder menghitung series satu item; `Buat Series`/`Buat 1 Video` hanya di tab Proyek (di Home memakai tab format atas) |
| Halaman detail Series | ✅ selesai | klik card series membuka `pages/SeriesDetail.tsx` (route `series`): ringkasan, tombol Lanjutkan Episode N, tabel episode (status, adegan, durasi, karakter kurang, ubah, buka), ganti nama & hapus series |
| Guard ide kosong | ✅ selesai | tombol `Mulai` disabled bila `synopsis.trim()` kosong; `start()` menolak dengan toast; `createProject` menolak premis/sinopsis kosong sebelum insert (berlaku Narasi/Dialog/Motion, single & series) |
| Video AI | ⛔ belum tersedia | tombol tetap ada, pesan "belum tersedia"; Nexa/Muse/Flow belum disambungkan (Fase C) |
| Narasi (TTS) | ⚠️ jalan, **ada PR terbuka** | Gemini TTS (`gemini-3.8-flash-tts`) terbukti; ElevenLabs atau file unggahan sebagai opsi. 25 Des: Ardan bilang "belum beres sih narasi juga" — **detail belum disebut** (lihat §3.18) |
| Caption (Whisper) | ✅ jalan | whisper.cpp lokal (`timedBy: whisper-dtw`), 44/44 klip ber-audio di dua proyek uji |
| Editor + timeline | ✅ jalan | split, transisi, gerak kamera, overlay, musik |
| Ekspor MP4 | ✅ terbukti | `kenapa-hujan-itu-air.mp4` 58,37 dtk, h264 1080x1920 + AAC 48 kHz, 59,7 MB |
| Tema terang/gelap | ✅ selesai | Pengaturan > Umum > Tampilan, tersimpan di localStorage |
| Nama produk Pabrik Cerita | ✅ selesai | rename menyeluruh, migrasi folder data |
| Extension "Mesin Video Gen" | ✅ tersambung | WS 47700 + `chrome.alarms` 0,5 menit + ping 20 dtk (pola sama dengan referensi), status di Pengaturan |
| Canvas Gemini sebagai backend | ✅ jalan | app Canvas **v6.0.0** (`VfNu3tEJijTh`), extension **0.7.2**; lembar karakter dikirim sebagai `inlineData`; WS `maxPayload` 64 MB |
| Naskah dan visual lewat Canvas | ✅ selesai | switch `canvasStory` (default nyala) di Pengaturan > Gambar dan video |
| ffmpeg-static | ✅ diperbaiki | biner rusak menyebabkan `spawn EFTYPE` di semua job narasi; unduh ulang lewat `node install.js` |
| Jalur video tanpa API | ⛔ belum | Nexa/Muse/Flow belum diimplementasikan (satu-satunya fitur inti yang tersisa) |
| Higgsfield dihapus dari kode | ✅ selesai | layanan, katalog model, estimasi kredit, UI terkait dihapus (`56ea0e1`) |

---

## 3. Yang sudah dikerjakan (riwayat keputusan)

### 3.1 Fondasi aplikasi (sampai v1.0.0)

- Empat langkah produksi tersimpan otomatis di SQLite (`studio.db`, `PRAGMA user_version` untuk migrasi).
- ~~14 model gambar + 34 model video Higgsfield, estimasi kredit dari endpoint `estimate`~~ — **dihapus** (lihat 3.3);
  sekarang gambar lewat Canvas.
- Narasi satu rekaman utuh lalu dipotong per adegan; tag ekspresi suara (`<whisper>`, `<long pause>`).
- Whisper lokal (`whisper-cli.exe`, model Small ~488 MB, cek SHA-256) untuk waktu kata presisi;
  ejaan tetap dari naskah, waktu dari Whisper (`meta.timedBy = 'whisper-dtw'`).
- Editor: split klip, transisi, gerak kamera, caption beranimasi, musik tema, overlay.
- Ekspor MP4 lewat FFmpeg dengan aturan yang sama seperti pratinjau.
- Kunci API terenkripsi (`secrets.ts`), halaman About, dev harness untuk uji otomatis.

### 3.2 Rename produk → PABRIK CERITA (18 Des 2026)

Commit `46a95c5`. Yang berubah:

- `package.json`: `name: pabrik-cerita`, `productName: Pabrik Cerita`
- `electron-builder.yml`: `appId: id.bangtutorial.pabrikcerita`, artifact `PabrikCerita-Setup-<versi>.exe`,
  shortcut `Pabrik Cerita`
- Jendela & judul: `index.ts`, `index.html`, `Logo.tsx`, `AboutSection.tsx`, `Settings.tsx`, `devharness.ts`
- Folder data `%APPDATA%\Pabrik Cerita`, dengan **migrasi dua tingkat** (`Bang Story` → baru, `Studio Cerita` → baru)
- `secrets.ts` (salt), header OpenRouter, folder ekspor default, Referer embed YouTube
- Dokumen: `AGENTS.md`, `README.md`, `docs/*`, `CHANGELOG.md`, `NOTES.md`
- Launcher `START - WIN.bat` / `START - MAC.command` + marker file `.pabrikcerita-*`
- Extension: `mesin-video-gen` (manifest + teks popup)

Verifikasi: `npm run typecheck` bersih, `npm run build` sukses.

**Dipertahankan sengaja:** atribusi "Bang Tutorial" (author, channel YouTube, halaman About). **Diubah 19 Des 2026:**
tagline di bawah logo beranda jadi **"pabrik video AI"** (`Logo.tsx`); atribusi di halaman About + `devharness.ts`
tetap "Bang Tutorial".

### 3.3 Keputusan strategis: Higgsfield diganti Canvas (17–18 Des 2026)

- **Higgsfield dihapus total** — bukan opsi, bukan cadangan. Semua pembuatan gambar lewat browser.
- Urutan eksekusi: **Canvas dulu terbukti**, baru kode diganti. Jangan buang provider yang jalan sebelum
  penggantinya menghasilkan output nyata.
- Referensi alur: PLANET STORY 0.2.46 (pola, **bukan** kode/aset/nama).

### 3.4 Canvas Gemini sebagai backend tanpa API (terbukti 18 Des 2026)

Arsitektur:

```
App desktop ←→ (nanti) WebSocket lokal ←→ Extension Chrome MV3 ←→ frame app Gemini Canvas
```

Fakta teknis yang sudah terverifikasi (jangan diubah tanpa alasan kuat):

- App Canvas di-host di Gemini, dibagikan sebagai link publik:
  **`https://share.gemini.google/VfNu3tEJijTh` — app Canvas v6.0.0**, menampilkan status bar + riwayat panggilan
  supaya permintaan dari ekstensi terlihat di tab Canvas. File sumber (yang di-paste ke Canvas):
  `C:\Users\ardan\Downloads\bq-canvas-v6.html`; penanda `version: '6.0.0'` dan `refs: true`.
- Link lama `BVwtQWKD7CDc` (v4.0.0, membuang `refs`) **jangan dipakai**; `OUaPo8VACIyG` rusak (script tidak parse).
- **v6 mengirim lembar karakter ke Gemini sebagai `inlineData`** (bagian `parts` = gambar referensi + teks
  "Gambar referensi di atas adalah lembar karakter (…)"), jadi wajah tokoh mengikuti lembar. Extension 0.7.x
  menolak panggilan yang membawa refs bila app yang terbuka bukan v6 (cek `refs === true` **atau** major ≥ 6).
- Global yang diekspos app: **`window.bqCanvas`** dengan `image({prompt, aspect, refs})` dan
  `text({system, prompt, schema, maxTokens, model})`.
- Kunci API **disuntikkan Canvas** ke baris literal `const apiKey = "";` yang harus jadi statement pertama
  di dalam `<script>`. Aplikasi tidak pernah menyimpan/mengirim kunci.
- Endpoint yang benar: `POST https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={apiKey}`
  (tanpa header `x-goog-api-key`, tanpa `Api-Revision`; `/v1beta/interactions` bukan jalur yang jalan).
- Model: gambar `gemini-3.1-flash-image`, teks `gemini-3-flash-preview`.
- Hasil gambar: `candidates[0].content.parts[]` → part dengan `inlineData.data` (base64) + `inlineData.mimeType`.
- Hasil teks: `candidates[0].content.parts[0].text`.

Bukti kelayakan: app menghasilkan naskah **dan** gambar dari UI-nya sendiri, publik tanpa login tambahan
setelah tab Canvas terbuka.

### 3.5 Extension "Mesin Video Gen" (tahap 1 selesai)

- Lokasi: `D:\_ARDAN\_project\mesin-video-gen` (repo terpisah, bukan di dalam repo app).
- MV3, izin **`scripting` + `tabs` + `storage`** saja. **Tanpa `chrome.debugger`, tanpa `downloads`.**
- Cara kerja: cari tab Gemini/Canvas yang terbuka → `executeScript({allFrames:true, world:'MAIN'})` →
  temukan frame yang mendefinisikan `bqCanvas` → panggil `.image()`/`.text()`.
- Probe **retry 4× dengan jeda ~700 ms** (iframe Canvas telat siap); pesan gagal dibedakan:
  layar "created by another person" (klik Continue), belum login, atau `bqCanvas` belum ada (+ jumlah frame).
- Popup **khusus status**: dua node (Chrome ↔ Canvas) + kabel animasi; tiga keadaan
  Tersambung / Menyambungkan / Belum tersambung. **Tidak ada form generator di popup** (keputusan Ardan).
- Host permission: `share.gemini.google`, `gemini.google.com`, `*.usercontent.goog`, `*.scf.usercontent.goog`.
- Terbukti: status "Tersambung" saat tab Canvas dibuka; merah saat tidak ada tab Canvas.

---

### 3.6 Naskah lewat Canvas + perbaikan service worker (18 Des 2026, malam)

- `canvasStory` (default **nyala**) di Pengaturan > Gambar dan video: `generateJson` memakai `canvasText`
  lebih dulu; naskah, rencana visual, dan prompt musik jadi tanpa kunci API. Cadangan ke provider LLM hanya
  bila Canvas gagal **dan** kunci provider tersimpan.
- JSON Schema **tidak** bisa dikirim native oleh `bqCanvas.text` (hanya toggle `schema: boolean`), jadi skema
  ditempel di prompt + divalidasi terhadap `required` + retry sekali; kegagalan menyertakan potongan balasan mentah.
- Extension: `chrome.alarms` (`mvg-connect`, 0,5 menit) + `onInstalled`/`onStartup` + ping/pong 20 dtk.
  Diagnosis awal (`setInterval` mati bersama service worker MV3) **dikonfirmasi** di `refferensi/flow-extension`:
  jalur referensi memakai `chrome.alarms` dan **tidak** memakai `setInterval` sama sekali.

### 3.7 Ekspor MP4 pertama + ffmpeg rusak (18 Des 2026, malam)

- `kenapa-hujan-itu-air.mp4`: 58,37 dtk, h264 High 1080x1920, AAC 48 kHz stereo, 59,7 MB — dibuka dari
  proyek "Kenapa Hujan Itu Air?" (11 klip, 11 audio, 7 gambar).
- **Bug:** semua job narasi gagal `spawn EFTYPE` di progress 0.05. Penyebab bukan TTS: `node_modules/ffmpeg-static/ffmpeg.exe`
  (82,7 MB) kepotong/tidak bisa dieksekusi. Perbaikan: `node install.js` di folder itu (unduh ulang, jadi 6.1.1);
  `narration.ts` sekarang memberi pesan yang menyebut EFTYPE dan cara memperbaikinya.
- Verifikasi pendukung: `whisper-cli.exe` + `ggml-small.bin` jalan (2 dtk audio → JSON ~8 dtk), silencedetect
  dan cut ffmpeg diuji pada WAV sintetis, TTS `gemini-3.8-flash-tts` diuji langsung untuk `en-us-enya` dan `Charon`.

### 3.8 Lembar karakter bisa diunggah (18 Des 2026, malam)

- Tab Storyboard → baris **Pemeran** → klik pemeran mana pun (bukan hanya pemeran 1) → modal "Lembar karakter":
  selain "Buat lembar karakter"/"Buat ulang lembar" (Canvas), kini ada **"Unggah gambar"** / **"Ganti dengan unggahan"**.
- Handler baru `characters:setSheetFromFile(characterId)` di `src/main/ipc.ts`: dialog file (png/jpg/jpeg/webp),
  tolak > 6 MB (lewat batas ini lembar karakter sebagai data URL membengkakkan payload WS), copy ke
  `projects/<id>/images/<uuid>.<ext>`, `probeSize()` wajib berhasil (file rusak ditolak), lalu
  `insertAsset({ kind:'image', provider:'local', characterId })` + `setCharacterSheet()` + `emit.character`.
- Tidak ada perubahan skema DB (`characters.sheet_asset_id` sudah ada) dan tidak ada perubahan jalur generate.

### 3.9 Pemeran: lahir dari naskah, maksimal tiga (18 Des 2026, malam)

- **Pemeran sekarang dibuat di langkah Naskah**, bukan menunggu storyboard: `SCRIPT_SCHEMA` menambah
  `characters[]` (`name`, `identity`, `outfit`, wajib), `generateScript()` memanggil
  `applyScriptCharacters()` setelah `replaceScript()`. Langkah Naskah menampilkan baris "Pemeran (n)".
- **Batas 5 pemeran berulang** (`MAX_CHARACTERS = 5` di `src/shared/models.ts`, di-re-export `repo.ts`): prompt naskah
  dan prompt visual sama-sama menyebut batas ini; hasil model dipotong di kode — untuk visual, nama baru
  diurutkan menurut berapa adegan yang memakainya, lalu dipotong sesuai sisa slot. Sisanya **figuran**.
- **Pemeran yatim**: `replaceScript()` menerima `keepCharacterNames` dan menghapus pemeran yang tidak
  disebut naskah baru **hanya bila** belum punya `sheet_asset_id` dan tidak punya baris `assets`;
  pemeran yang sudah punya lembar (hasil generate atau unggahan) selalu dipertahankan.
- Diuji pada salinan `studio.db`: "Steve" (disebut naskah baru) dan "Berlembar" (punya sheet) bertahan,
  "Maya"/"Lama" terhapus; penambahan 5 nama berhenti di slot ke-3.

### 3.10 Rombak tampilan sumber gambar + tema terang/gelap (18 Des 2026)

- `ModelSection` di langkah Ide cerita menjadi **dua kartu besar** ala PLANET STORY: kartu **Gambar klip &
  lembar karakter** (Canvas Gemini, status **Connected** di kiri bawah, tombol **Buka tab Canvas**) dan kartu
  **Video AI** nonaktif dengan keterangan "Belum tersedia". Tidak ada pilihan model gambar/video, tidak ada
  angka kredit.
- Storyboard: label "Higgsfield · pakai kredit" diganti **Video AI · belum tersedia**; tombol video tetap ada
  dan langsung menampilkan pesan bahwa sumber video berikutnya (Nexa/Muse/Flow) belum disambungkan.
- Pengaturan › Gambar dan video memakai `CanvasSection`: status koneksi, tombol Buka tab Canvas, penjelasan
  extension "Mesin Video Gen", dan switch naskah lewat Canvas — tanpa input API key.
- Tema terang/gelap: semua warna di `styles.css` menjadi variabel yang bisa ditimpa lewat
  `:root[data-theme='dark']`; pilihan disimpan di localStorage `pabrik-cerita:theme` dan diterapkan sebelum
  render (`main.tsx` + `lib/theme.ts`), dengan pilihan Terang/Gelap di Pengaturan › Umum › Tampilan.

### 3.11 Beranda dirapikan (19 Des 2026)

- Kotak **“Cari proyek”** di header beranda dihapus (`Home.tsx`: import `Search`, state `query`, penyaring `visible`).
  Chip filter status tetap. Alasannya: Ardan akan membuat halaman **Proyek** terpisah untuk mengatur semua
  video, jadi pencarian di beranda tidak perlu.
- Modal tema cerita beranda: grid **2 kolom** → **3 kolom** (`grid-cols-3`); swatch **h-28** → **h-24**
  (`Home.tsx` baris 187 dan 194). Grid kartu proyek di bawah tetap `grid-cols-4` (baris 299).
- Tagline di bawah nama produk (beranda) “by Bang Tutorial” → **“pabrik video AI”** (`Logo.tsx`).
- Atribusi Bang Tutorial yang tersisa: `AboutSection.tsx` (link channel) dan `devharness.ts` (teks uji) —
  dibiarkan sesuai keputusan "ganti Logo saja".

#### Analisa halaman "Proyek saya" PLANET STORY (bahan halaman Proyek berikutnya, BELUM dikerjakan)

Sidebar kiri PLANET STORY: `RUANG KERJA` = Beranda · **Proyek saya** · Konten · Pengaturan · Tutorial · Notifikasi;
kaki sidebar = tombol Canvas + kredit + akun. Pabrik Cerita belum punya sidebar (header + tombol).

Di 142 tempat bundle-nya menyebut **folder** (bukan "kategori"): tabel `folders (id, name, created_at)` +
`projects.folder_id` (satu proyek maksimal satu folder; menghapus folder **tidak** menghapus proyeknya, hanya
melepas `folder_id`). Fitur: **Buat folder**, **Ganti nama folder**, **Hapus folder**, **Pindahkan ke folder**
(lewat menu ⋮ kartu proyek *atau* sret kartunya), "Tanpa folder", seksi **"Proyek di luar folder"**, badge jumlah
di tiap folder, empty state *"Folder ini masih kosong. Pindahkan proyek ke sini lewat menu ⋮ › Pindahkan ke
folder, atau seret kartunya ke folder."* Ada juga ikon `folder-search` / `folder-up`.

**Kategori** = jenis video, kolom `projects.category`, hasil `STORY_CATEGORIES` (21 kategori, 3 grup):
narasi — Story, Video POV, Sejarah, Tipografi, Ensiklopedia, Bedah Bisnis; dialog — Story Dialog, Drama Pendek,
Cerita Anak; animasi — Mini Rescue, Mini Cooking, Cooking, Rust Removal, Mechanical Toy, Food Buddies, Edukasi
Anak, Buah Bicara, Aku Adalah. Dipilih saat membuat proyek (mempengaruhi prompt), lalu muncul sebagai dropdown
filter **Kategori** ("Semua kategori") di halaman Proyek saya. Jadi **kategori ≠ folder**.

Filter lain di halaman itu: chip status (Semua / Draf / Dalam proses / Diekspor, dengan angka), kotak cari
(`Cari proyek.` / `Cari di {folder}.`). Aksi kartu: buka, **Duplikat**, **Hapus**, **Pindahkan ke folder**,
**Jadikan series** (seri = beberapa proyek nyambung sebagai part 1/2/3; kolom `series_id`, `series_part`).

Keputusan yang masih diminta dari Ardan sebelum halaman Proyek dibuat: (1) menu lewat **tombol di header** atau
**sidebar kiri**; (2) grup = **folder**, **kategori**, atau dua-duanya; (3) kalau kategori, pakai 21 daftar
referensi atau daftar Pabrik Cerita sendiri.

### 3.12 Halaman Proyek + folder (19 Des 2026)

Menu bar bersama `AppHeader` (Logo · **Beranda** · **Proyek** · Pengaturan) dipakai di halaman Beranda,
Proyek, dan Pengaturan. Di dalam proyek tetap `ProjectHeader` sendiri, jadi area kerja tidak menyempit (tidak
ada sidebar — keputusan Ardan: menu bar supaya tetap full screen).

- Route baru `{ name: 'projects' }` (`store/app.ts`), halaman `pages/Projects.tsx`.
- **Folder** = rak manual, bukan kategori. Migrasi DB v8: `CREATE TABLE folders (id, name, created_at)`,
  `ALTER TABLE projects ADD COLUMN folder_id TEXT`, index `projects_folder`. Menghapus folder hanya
  `UPDATE projects SET folder_id = NULL` lalu `DELETE FROM folders` — **proyek tidak ikut terhapus**.
- API baru: `window.api.folders.list/create/rename/remove`, `window.api.projects.setFolder(id, folderId|null)`.
  Nama folder dirapikan (spasi dirapatkan, maks 60 karakter, kosong ditolak: "Isi nama foldernya dulu.").
- Halaman Proyek: chip status berangka, kotak cari (`Cari proyek` / `Cari di {folder}`), kartu folder
  ("Semua proyek" + tiap folder dengan jumlah proyek + **Folder baru**), menu ⋮ folder (Ganti nama, Hapus
  folder dengan konfirmasi yang menjelaskan proyeknya aman), menu ⋮ kartu (Buka, **Pindahkan ke folder**,
  Duplikat, Hapus), empty state folder *"Folder ini masih kosong. Pindahkan proyek ke sini lewat menu ⋮ ›
  Pindahkan ke folder."*, dan label folder kecil di kartu saat melihat "Semua proyek".
- Beranda: daftar proyek dibatasi **6 terbaru** + tombol **Lihat semua** ke halaman Proyek. Kotak ide tetap.
- **Belum dikerjakan (sengaja)**: kategori video (`STORY_CATEGORIES` referensi), series/part, seret kartu ke
  folder (baru lewat menu ⋮), dan sidebar.

### 3.13 Menu Konten: unggah YouTube + jadwal (20 Des 2026)

Menu bar bersama menambah **Konten** (`CalendarClock`) di antara Proyek dan Pengaturan; route baru
`{ name: 'content' }`, halaman `pages/Content.tsx` dengan empat tab: **Konten** (daftar) · **Kalender** ·
**Upload** · **Akun**.

- **DB v9** (`db/index.ts`): `content_posts` (satu video), `content_targets` (satu baris per akun tujuan;
  status, progress, message, error, warning, remote_id, permalink, published_at, scheduled_at),
  `content_accounts` (platform, external_id, name, picture_url), `content_secrets` (vault safeStorage).
  `content_targets.post_id` → `content_posts.id` `ON DELETE CASCADE`.
- **`src/main/content.ts`**: OAuth YouTube (loopback `127.0.0.1` port acak + PKCE S256, scope
  `youtube.upload` + `youtube.readonly`), refresh token per channel disimpan di `content_secrets`
  (`yt:refresh:<channelId>`), client ID/secret di `yt:client`; probe video lewat ffmpeg; aturan format
  (tegak ≤180 dtk → Shorts); antrean `pump()` satu per satu dengan upload resumable per chunk 8 MB
  (`308` → lanjut dari offset); status: queued, sending, scheduled, published, failed, uncertain,
  missed, canceled; jadwal YouTube = `privacyStatus private` + `publishAt` (PC boleh mati); jadwal
  diubah setelah upload lewat `PUT videos?part=status`.
- **IPC**: `content:list/connections/pickVideo/create/removePost/retry/cancel/reschedule/revealFile/
  saveYoutubeClient/clearYoutubeClient/connectYoutube/cancelConnect/disconnect`, event `event:content`
  (target diperbarui). `startPublisher()` dipanggil di `registerIpc()`: target `sending` yang terputus
  saat aplikasi ditutup dikembalikan ke `queued`.
- **UI**: Upload = pilih MP4 → pilih channel → judul/deskripsi/tag/privasi/madeForKids/aiLabel → waktu
  (sekarang / jadwalkan). Daftar = kartu per video dengan baris target per akun, badge status, progress,
  aksi Batalkan / Kirim ulang / Ubah jadwal / Buka di YouTube. Kalender = dikelompokkan per hari.
  Akun = form Client ID/Secret, tombol Hubungkan channel YouTube (browser), Putuskan.
- **Belum ada (sengaja, tahap berikut)**: Facebook Page & Instagram (tab Akun menampilkannya sebagai
  "belum didukung"); pilih video dari proyek Pabrik Cerita langsung (sekarang hanya file MP4);
  statistik tayangan; thumbnail kustom; multi-akun lebih dari satu channel tetap didukung lewat
  tabel, tapi UI Upload memilih channel dari daftar yang terhubung.
- **Kekurangan yang gua temukan dan usul dikembangkan** (analisa, belum dikerjakan):
  1. **Ambil video dari proyek** — pilih proyek (hasil ekspor terakhir) alih-alih cari file manual.
  2. **Thumbnail kustom** untuk YouTube (upload gambar ≤ 2 MB) — referensi melakukannya.
  3. **Caption/hashtag per platform** — sekarang satu kolom deskripsi untuk YouTube saja.
  4. **Statistik tayangan** (views/likes/komentar) lewat `videos?part=statistics` + tombol "Perbarui statistik".
  5. **Facebook Page** (video + Reels, jadwal native 11 menit–29 hari) — jalur paling mudah setelah YouTube.
  6. **Instagram Reels** — butuh host publik (Cloudinary/S3) karena IG menarik dari URL; jadwal IG
     tidak native (aplikasi harus nyala di jam tayang; status "Terlewat" bila lewat).
  7. **Pilih beberapa video sekaligus** (antrean batch) dan **drag file** ke halaman Upload.
  8. **Pengingat/notifikasi** kalau ada target gagal atau "Perlu dicek".
  9. **Zona waktu** — `datetime-local` memakai jam komputer; tampilkan WIB eksplisit di daftar.
  10. **Aksesibilitas & keyboard** — modal Ubah jadwal belum punya fokus otomatis; tombol status
      belum bisa dioperasikan lewat keyboard di semua tempat.


- `LibraryVideo` dan `Library` (`types.ts`): tambahan `uploadedAt` (tanggal ditandai / dipublish, untuk label "Diupload 20 Des").
- UI `Content.tsx`: pustaka dikemas sebagai grid dua bentuk (9:16 + 16:9) dengan tabel `marks` (`content_marks`) menyimpan tanda manual. Cover video dihasilkan ffmpeg ke `content-covers/` dan disajikan lewat `studio://content/*`; pemutaran lewat `studio://video/<base64 path>` dengan Range supaya bisa seek.
- Point 1–6 selesai: (1) cari judul, (2) urutkan (terbaru/terlama/terbesar/durasi terlama), (3) ringkasan atas halaman (jumlah video / belum diupload / terjadwal), (4) chip "Cocok Shorts" / "Terlalu panjang untuk Shorts" / "Cocok video biasa", (5) label "Diupload {tanggal}", (6) hover preview video tanpa suara.
- 20 Des: menu **Konten** diganti namanya jadi **Publish** dan tab pertamanya jadi **Video** (`a8dfb4e`); route tetap `content`. Badge **Belum diupload** ditambahkan sebagai pasangan badge hijau `Diupload` (`a8752af`).
### 3.14 Task tertunda tab Konten (belum dikerjakan, tunggu app siap)

Dari brainstorming UX 20 Des 2026, point 7–14 sengaja ditunda:

7. Batch select (checkbox kartu → upload beberapa video sekaligus, antrean berurutan).
8. Drag & drop file dari Explorer ke tab Konten (tanya salin ke folder ekspor bila di luar).
9. Detail video (resolusi, fps, bitrate, path, proyek asal, tombol Buka di Editor).
10. Sampul pilihan (slider frame untuk cover/thumbnail YouTube).
11. Arsip (sembunyikan dari pustaka tanpa hapus file) + filter Arsip.
12. Statistik di kartu (views/likes via YouTube API, tombol Perbarui statistik).
13. Duplikat pengaturan upload ("Upload lagi dengan setting sama").
14. Pengingat slot kosong minggu ini di kalender.

Dikerjakan setelah jalur YouTube terbukti (upload nyata) atau saat Ardan minta.

### 3.15 Fase 1 navigasi: sidebar Dashboard + mode Cerita (Narasi/Dialog/Motion) + halaman kosong (21 Des 2026)

Layar utama dipecah: **menu bar atas** tetap ada di semua halaman dashboard (`Dashboard · Proyek · Publish`
+ Pengaturan), tapi **sidebar kiri 240px hanya muncul di Dashboard**. Proyek, Publish, dan halaman kerja di
dalam proyek tetap fullscreen tanpa sidebar; Pengaturan tetap memakai sidebar internalnya.

- `components/DashboardLayout.tsx` (baru): grid `[240px_minmax(0,1fr)]`; isi sidebar = label **CERITA**
  (selalu terbuka, bukan accordion) → **Gudang Ide** (ditambah 27 Des, §3.20) · **Narasi · Dialog · Motion**, garis pemisah, lalu **Character Sheet Maker** (27 Des) · **Video Product** · **Autoclip** · **Sound to Text** (27 Des). Item aktif `bg-ink text-paper`, item lain `hover:bg-sand`, gaya sama dengan nav Pengaturan.
- **Opsi A**: klik Narasi/Dialog/Motion hanya mengganti `storyMode` di store (`useApp.storyMode`, default
  `narasi`) lalu kembali ke Dashboard. Kotak ide di Dashboard berubah judul, placeholder, 3 contoh ide, dan
  judul halaman per mode; tombol **Mulai** membuat proyek dengan `storyMode` tersimpan.
- **DB v11**: `ALTER TABLE projects ADD COLUMN story_mode TEXT NOT NULL DEFAULT 'narasi'` (aditif, proyek lama
  tetap `narasi`). `types.ts`: `StoryMode`, `Project.storyMode`, `NewProjectInput.storyMode`.
- Route baru: `product`, `autoclip`. Halamannya masih **kosong** ("Segera hadir") — `pages/Product.tsx`
  dan `pages/Autoclip.tsx` — tapi menu sidebar-nya sudah bisa diklik dan menandai item aktif.
- Label menu bar "Beranda" → **Dashboard**. Route tetap `home`.
- **Belum ada di fase ini**: galeri tema ala referensi (Story/Sejarah/Tipografi/…), prompt naskah khusus
  Dialog/Motion, caption per-speaker, isi alur Video Product (Fase 2) dan Autoclip (Fase 3).
- Catatan referensi: PLANET STORY punya 18 `STORY_CATEGORIES` dalam 3 grup (`Narasi` 6, `Dialog` 3,
  `Animasi` 9; satu — Drama Pendek — disembunyikan); di sana tema dipilih di modal buat proyek, bukan menu.

### 3.16 Tampilan storyboard & gaya visual (24 Des 2026)

- **Grid storyboard** dirapikan: `9:16 → 8 kolom` (`gap-2.5`), `16:9 → 4 kolom` (`gap-3`). Panel kanan tetap `540 px`. Teks kartu diperkecil agar tidak pecah di 8 kolom (nomor/durasi `text-[11px]`, judul `text-[12.5px]`, badge `text-[10.5px]`, baris suara `text-[10.5px]`).
- **Kartu THUMB** (sampul YouTube) muncul **pertama di grid**, sebelum klip 01 — tidak ada halaman terpisah, tidak ada modal. Badge `THUMB` kiri atas (klip pakai nomor), judul "Thumbnail", rasio sama dengan klip, badge status `Draf / Proses / Gagal / Siap`, progres overlay, placeholder "Belum ada gambar". Klik card → panel kanan berjadi `<ThumbnailPanel />`, klik klip → kembali ke `<ClipPanel />` (`!showThumb && c.id === sel?.id`).
- **Panel Thumbnail** — jenis (8: adegan dramatis, wajah kaget, tanpa teks/satu tokoh, dulu vs sekarang, siluet misteri, lingkaran merah, angka besar, poster film), teks headline (satu baris = satu baris huruf; `kiri | kanan` untuk banding; disabled pada `tokoh`), "Yang ditampilkan" (kosong = sinopsis), sisi teks (Atas/Bawah pada 9:16, Kiri/Kanan pada 16:9), dan tiga aksi: **Buat thumbnail** (Canvas), **Unggah gambar**, **Pakai gambar klip** (menu daftar klip yang sudah punya gambar).
- **"Ide dari AI" untuk thumbnail** (`story:thumbnailIdea` → `generateThumbnailIdea(projectId, kind)` di `story.ts`): `generateJson` dengan skema ketat `{texts: string[], subject, side}` mengembalikan maksimal 3 opsi headline uppercase dalam bahasa proyek + `subject` dalam Bahasa Inggris; panel menampilkan daftar opsi yang diklik → isi teks headline & subject, lalu tutup. Perlu sinopsis atau skrip, jika tidak ada: "Tulis ide cerita atau susun naskahnya dulu."
- **`thumbnailPrompt`** di `generation.ts`: ganti klausa `NO_TEXT` gaya dengan "No other readable text, no watermark, no logo"; teks dieja huruf per huruf ("spelled exactly letter for letter"), baris terakhir kuning, teks besar tebal putih outline hitam di area yang dikosongkan komposisi.
- DB: `projects.thumbnail_json` (`kind/text/subject/side`, dimiliki renderer) + `projects.thumbnail_asset_id` (dimiliki main, seperti `cover_asset_id`). Tidak ada `AssetKind` baru — gambar sampul adalah aset `kind:'image'` biasa dengan `clipId/characterId` null.

### 3.17 Tombol generate semua lembar karakter (25 Des 2026)

- Baris **Pemeran** di Storyboard mendapat tombol sebelum chip pemeran:
  - `Generate semua lembar (N)` (accent) kalau ada `N` pemeran tanpa `sheetAssetId`;
  - `Buat ulang semua` (secondary, `confirmDialog`) kalau semua sudah punya — dialog bilas: unggahan sendiri tidak ditimpa.
  - Disabled + loading ("Membuat N lembar karakter…") saat ada job `sheet` yang berjalan. Sembunyikan kalau tidak ada pemeran.
- Backend: `generateCharacterSheets(projectId, 'missing' | 'all')` di `generation.ts` memanggil `generateCharacterSheet` per pemeran (sudah dedupe via `activeJobFor`). Mode `all` melewati aset lembar yang `meta.imported === true`. Unggahan (`characters:setSheetFromFile`) menyimpan `meta: { imported: true }` agar redraw tidak menimpa milik Ardan.
- Wiring: IPC `generate:characterSheets` + preload + `api.generate.characterSheets`.
- **Peringatan**: setelah build yang menambah entri preload/IPC, **app harus ditutup total lalu dibuka lagi** — reload renderer masih melaporkan `window.api.generate.characterSheets is not a function`.

### 3.18 Narasi (buka) — detail belum disebut

25 Des: Ardan bilang *"belum beres sih narasi juga"*. Masih belum diketahui bagian mana (TTS / rekap ulang / durasi / Whisper). Diperlakukan sebagai open thread — **jangan diperbaiki sebelum detailnya disebut**. Jangan asumsi ini sama dengan masalah `spawn EFTYPE` lama.

### 3.19 Catatan kecil (25 Des 2026)

- `assets/styles/npcgame.webp` berasal dari screenshot GTA San Andreas yang Ardan kirim lewat chat, di-crop
  dan di-resize ke 640×358 lalu disimpan sebagai webp. Isinya scene penuh (CJ + jalanan Los Santos), bukan
  satu tokoh di latar polos seperti 16 preview lain — Ardan menerima itu.

### 3.20 Logo baru, ikon aplikasi Windows, tiga menu coming soon (26–27 Des 2026)

- **Logo produk**: `PS-logo.png` (1024×1024, aslinya JPEG dengan latar checkerboard ter-print) diolah: komponen
  netral-terang (checkerboard) dijadikan transparan, garis putih kontur P dipertahankan → PNG transparan;
  disimpan `src/renderer/src/assets/logo.png` (256×256). `Logo.tsx` sekarang `import logoUrl` + `<img>`
  (SVG stickman lama dihapus); teks **Pabrik Cerita** + tagline tidak berubah. `PS-logo.png` tetap di root
  repo, tidak dihapus.
- **Ikon aplikasi Windows**: `build/icon.ico` multi-size (16, 24, 32, 48, 64, 128, 256; entri PNG-compressed).
  `src/main/index.ts` → `BrowserWindow({ icon })` hanya bila `../../build/icon.ico` ada (aman di packaged);
  `electron-builder.yml` → `win.icon: build/icon.ico`. Sebelumnya app memakai ikon default Electron.
- **Tiga menu coming soon** (route baru di `store/app.ts`, render di `App.tsx`, tombol di `DashboardLayout.tsx`;
  prop `section` ditambah `soundtotext`, `gudangide`, `charactersheet`):
  - **Gudang Ide** — `pages/GudangIde.tsx` — posisi paling atas group **CERITA**, sebelum Narasi.
  - **Character Sheet Maker** — `pages/CharacterSheetMaker.tsx` — posisi tepat di atas **Video Product**.
  - **Sound to Text** — `pages/SoundToText.tsx` — posisi di bawah **Autoclip**.
  - Ketiganya halaman kosong: ikon + judul + deskripsi + kotak "Segera hadir. Halaman ini masih kosong."
    Fitur aslinya **belum** diimplementasikan.
  - Badge `Coming soon` di sidebar sempat dipasang di tiga menu itu, lalu **dihapus** atas permintaan Ardan
    (27 Des) — menu tampil polos seperti item lain.
- Verifikasi: `typecheck:web` 0, `typecheck:node` 0, `npm run build` lulus, `git diff --check` bersih; push ke
  `main` di commit `57e3484`, working tree bersih.

### 3.21 Series / Episode untuk Narasi (28 Des 2026)

- **Cakupan awal:** hanya mode **Narasi**. Semua tema Narasi termasuk Tipografi boleh dipakai. Dialog dan Motion belum mendukung series.
- **Model data:** `projects` tetap satu unit video/episode yang bisa diedit, diekspor, dan dipublish sendiri. Migration DB menambah tabel `series` (`title`, `premise`, timestamp) serta `projects.series_id`, `episode_number`, `series_json`. Proyek lama tetap one-off (`series_id = null`).
- **Dashboard:** mode Narasi mendapat pilihan **Satu video** atau **Series / Episode** (dengan ikon Film/Layers). Series membuat Series + seluruh draft episode sesuai pilihan **jumlah episode 1–18** dan durasi per episode; pilihan itu ditentukan di awal.
- **Ide Cerita:** episode menampilkan strip Series dan switch **Episode terakhir / Tamat**. Non-final diwajibkan berakhir cliffhanger; final diwajibkan menutup konflik utama.
- **Episode lanjut:** pita Series di workspace menyediakan **Buat Episode berikutnya** hanya pada episode terakhir yang sudah memiliki naskah dan belum tamat. Konfirmasi menjelaskan yang dibawa dan yang tidak.
- **Kesinambungan:** episode baru membawa style, tema, durasi, bahasa, rasio, TTS, karakter, character sheet/portrait/reference, musik, overlay dan file pendukung. Naskah/scene/audio/video lama tidak disalin. Generate naskah membaca premis, bible, ringkasan, dan cliffhanger episode sebelumnya; context dibatasi, bukan seluruh naskah serial.
- **Catatan UI:** daftar episode kini punya halaman khusus **Series detail** (lihat §3.22); toast ringkas sudah diganti halaman penuh.
- **Verifikasi kode:** `npm run typecheck` 0, `npm run build` 0, `git diff --check` 0; `series-contract-test.cjs` dan `series-migration-test.cjs` lulus. Belum ada uji GUI/live generation atau approval visual pengguna.

### 3.22 Series lanjutan, pustaka, dan perbaikan UX (28–31 Des 2026)

- **Series rencana dibuat di awal:** user memilih jumlah episode 1–18 di Dashboard; semua draft episode dibuat sekaligus dengan `blueprint_json`, `script_completed`, antrean naskah tersimpan; generate massal hanya dari Episode 1 dan episode berikutnya bisa generate naskah sendiri. Continuity memakai bible/premis/ringkasan episode sebelumnya, bukan seluruh naskah.
- **Pustaka Series/Video tunggal:** `listProjects()` membawa `seriesId`, `seriesTitle`, `episodeNumber`, `seriesEpisodeCount`, `missingSheets`; `lib/library.ts` mengelompokkan satu card per series. Card seragam `aspect-video` dengan badge `Series · N episode` / `1 Video` + badge gaya visual; status series diagregasi dari episode (`exported > editing > storyboard > script > draft`).
- **Home “Proyek kamu”:** section Series dan Video tunggal; `HOME_LIMIT = 4`; card `Buat Series`/`Buat 1 Video` dihapus karena sudah ada tab format di atas (card buat tetap di tab Proyek). Empty state mengarahkan ke tab format. Tab format memakai ikon Film (Satu video) dan Layers (Series / Episode).
- **Halaman detail Series:** route `series`, daftar/table episode, ringkasan, tombol Lanjutkan Episode terakhir; `series:rename`, `series:remove`, `series:setFolder`; pindah folder series memindahkan semua episodenya; `folders.list` menghitung series satu unit. Hapus series menghapus seluruh project/asetnya dengan konfirmasi.
- **Guard ide kosong:** frontend + backend menolak synopsis/premis kosong atau hanya spasi sebelum `projects.create`/`project/series` dibuat.
- **Perbaikan lain:** probe `flush()`/`content_revision` untuk konflik simpan setelah audio; pindah tab episode tidak menampilkan spinner penuh (konten lama dipertahankan + indikator tipis); jendela default maximize saat dibuka.
- **Ekstensi Chrome:** v0.7.2 memakai canvas link `https://share.gemini.google/VfNu3tEJijTh`; folder ekstensi ikut repo di `extensions/mesin-video-gen/`.
- **Verifikasi:** `npm run typecheck` dan `npm run build` lulus; seluruh `scripts/*test*.cjs` lulus (termasuk `series-library-test.cjs`, `narasi-start-guard-test.cjs`, `character-assets-test.cjs`); `git diff --check` bersih. Uji GUI end-to-end tetap dilakukan Ardan.

### 3.23 Character Sheet Maker (menu global, 30–31 Des 2026)

- **Scope:** hanya menu Character Sheet Maker. Fitur “ambil dari Asset Karakter” di Narasi/Storyboard belum dibuat dan menunggu instruksi Ardan.
- **Tab:** **Buat Sheet** dan **Asset Karakter**. Tidak ada tab Template terpisah; template dipilih di dalam Buat Sheet.
- **Buat Sheet:** upload 1–5 foto JPG/PNG/WebP (maks 6 MB/foto, foto pertama acuan utama, bisa dipindah/dihapus), field nama karakter (wajib saat simpan), textarea prompt opsional (wajib jika tanpa foto), pilih template dari `VISUAL_STYLES` lewat `StylePicker` dengan `columns={6}` (18 gaya → 3 baris; kompak). Status Canvas + tombol buka tab Canvas tampil di halaman.
- **Generate:** `characterAssets:generate` mengirim foto referensi (CanvasRef `inlineData`, dikompres maks 1024 px) + prompt + template ke Canvas lewat antrean `withQueueSlot('canvas')`; hasil lembar 9 panel + portrait 1:1; progress event `event:characterAssets`; input dipertahankan saat gagal. Jika foto/prompt/template berubah setelah generate, hasil ditandai basi dan tombol Simpan dinonaktifkan sampai Generate ulang.
- **Simpan:** hasil baru tersimpan setelah `Simpan ke Asset Karakter`; tabel baru `character_assets` (id, name, prompt, style_id, sheet_path, portrait_path, photos_json, created_at, updated_at); file di folder global `character-assets/<id>/` (sheet, portrait, photos terkompresi maks 1600 px), di luar folder proyek; protokol `studio://charlib/...`; API `characterAssets:*` + preload.
- **Asset Karakter:** grid kartu seragam (cover sheet 16:9, portrait, nama, badge template, waktu), search + filter template memakai komponen `Select` aplikasi dan sejajar dengan input pencarian; detail modal berisi preview, portrait, prompt, foto sumber, tombol Generate ulang (pakai foto/prompt/template tersimpan, hasil menggantikan sheet setelah konfirmasi), Duplikat, Hapus.
- **UI/UX lain:** `DashboardLayout` memperbaiki sidebar dobel — tombol Narasi/Dialog/Motion hanya aktif saat `!section`; di halaman tool hanya item tool yang aktif. AppHeader `active="home"` tetap menandai Dashboard sebagai parent.
- **Belum terbukti di PRD ini:** alur live upload foto → Canvas → sheet di Electron/Canvas; implementasi, typecheck, build, dan test kontrak lulus.

### 3.24 Referensi lembar karakter & Asset Karakter (31 Des 2026 – 1 Jan 2027, `c50fcf1`)

- **Upload manual sheet lebar:** `characters:setSheetFromFile` memotong panel wajah depan kiri-bawah (`nativeImage.crop`, `side = min(19% lebar, 45% tinggi)`) sebagai portrait asset terpisah (`meta.autoPortrait`) saat rasio gambar ≥1.45; upload square/portrait tetap memakai asset yang sama. `referenceSheets()` dedupe berdasarkan asset id; upload lama yang `portrait_asset_id = sheet_asset_id` di-crop saat runtime (`cropSheetFace`) lalu dikirim `(face close-up from sheet)` + `(full body and outfit)`. Prompt scene menegaskan panel referensi adalah sumber identitas.
- **Ambil dari Asset Karakter:** tombol `Ambil dari Asset` di modal Lembar Karakter (empty state dan footer); picker memakai Modal yang sama (bukan modal bertumpuk), search nama tanpa filter template, grid 3 kolom; klik menyalin sheet + portrait ke aset proyek (`characters:setSheetFromAsset`, `characterAssetFilePaths`), konfirmasi bila mengganti sheet.
- **Asset Karakter:** menu titik tiga per card (Lihat detail, favorit, Download sheet, Ganti nama, Hapus); favorit (`character_assets.favorite`) dipin paling atas tanpa filter; download via `dialog.showSaveDialog` (card: sheet; modal: sheet + portrait); rename modal; `CharacterModal` memindahkan semua `useState` sebelum early return (perbaikan modal blank/hooks).

### 3.25 Pengaturan series diwariskan & premis series (1 Jan 2027, `bef8028`)

- **Default series = Episode 1:** migrasi aditif `series.settings_json` + `projects.settings_custom`; `SeriesSettings` berisi `category, durationSec, language, aspectRatio, styleId, ttsProvider, ttsVoice, videoResolution`. `saveSnapshot()` mem-propagate perubahan settings Episode 1 ke semua episode dengan `settings_custom = 0`; episode >1 yang mengubah settings sendiri ditandai custom. `getBundle()` menjalankan `syncUntouchedEpisodeSettings()`: draft tanpa naskah/klip menyalin default series; episode lama berisi yang berbeda ditandai custom agar tidak tertimpa.
- **UI:** banner status di kartu Series IdeaStep (“Pengaturan episode 1 otomatis dipakai untuk semua episode” / “Mengikuti pengaturan series dari Episode 1” / “Pengaturan episode ini khusus” + tombol `Ikuti pengaturan series` → `series:followSettings`).
- **Premis panjang di SeriesDetail:** `line-clamp-3` + toggle `Lihat selengkapnya` / `Ringkas premis`, `whitespace-pre-line`, expanded dibatasi `max-h-[320px] overflow-y-auto scroll-thin`.
- **Data lama:** episode draft 7–10 yang masih memakai voice `Charon` ikut default Episode 1 saat dibuka.

### 3.26 Guard naskah/visual & identitas asli (Sauron) (1 Jan 2027, `71930f9` + repair backend)

- **Rule “pesan” → smartphone:** rule 2a dipersempit ke kanal digital eksplisit; regex `\bpesan\b` dihapus dari `PLACE_WORDS` (ditambah `perpustakaan → library`); validasi era menolak smartphone/laptop/app/keyboard virtual pada dunia sejarah/fantasi dan pass koreksi mengganti dengan surat/gulungan/kurir.
- **Generate ulang gambar:** untuk klip yang sudah punya gambar, `generateClipImage` menyusun ulang `visual_prompt` klip itu dari story + narasi terkini (`generateVisuals(..., onlyClipId)`) sebelum menggambar, bukan mengulang prompt lama.
- **Pemeran bernama:** schema/prompt naskah mewajibkan semua orang bernama masuk `characters`; `discoverMissingNamedCast()` audit pasca-naskah + daftar nama kandidat; `applyVisuals()` fallback menempelkan karakter existing jika disebut di story/narasi.
- **Identitas asli/disguise/alter ego:** schema + prompt naskah + prompt audit + rule visual menyatakan nama identitas asli/penyamaran/reveal adalah entry karakter terpisah bila disebut di episode (contoh Halbrand → Sauron), dengan look sendiri; visual planner tidak boleh mengganti identitas eksplisit dengan nama penyamaran.
- **Repair backend data existing (lokal PC, 1 Jan 2027):** backup `studio-backup-before-sauron-*.db` dibuat; karakter **Sauron** (tanpa sheet) ditambahkan ke episode 5, 8, 9, 10; clip yang menyebut Sauron ditempel ke Sauron (ep5 sort 10; ep8 sort 4,20; ep9 sort 4,13,17,21; ep10 sort 2; di clip Sauron-only pemetaan Halbrand dilepas); baris Sauron ditambahkan ke `series_json.bible` ep8–10. Sheet Sauron dan generate ulang gambar klip terdampak tetap aksi user. Script repair sekali pakai sudah dihapus.
- **Test:** `scripts/story-visual-guards-test.cjs`, `scripts/sauron-identity-test.cjs`.

### 3.27 Layout Storyboard responsif (1 Jan 2027, `71930f9`)

- **Penyebab terpotong:** root Storyboard `grid h-full grid-rows-[...]` memakai kolom implicit `auto`; baris Pemeran yang panjang (10 chip setelah Sauron + tombol generate) memperlebar halaman melewati viewport sehingga inspector kanan 540px terdorong keluar layar.
- **Perbaikan:** root `min-w-0 grid-cols-1 overflow-hidden`; baris Pemeran `min-w-0 overflow-hidden`, strip karakter `flex-1 min-w-0 overflow-x-auto`, spacer dihapus, tombol aksi kanan `shrink-0`; layout utama `min-w-0`, inspector `clamp(360px,36vw,540px)`; grid kartu tetap 8 kolom (9:16) / 4 kolom (16:9) di `xl`, turun responsif (`4/5/6` dan `2/3`) di bawah `xl`; panel kanan `min-w-0 overflow-hidden`, preview `max-w-full`, footer `min-w-0 overflow-hidden` + teks `truncate`.
- **Test:** `scripts/storyboard-layout-test.cjs`.

### 3.28 Menu Video Product — arsitektur & flow (rancangan 1 Jan 2027)

**Scope:** menu global baru untuk membuat video affiliate (output MP4) dengan alur: Produk → Naskah → Storyboard → Editor → Render. Fitur ini membutuhkan tiga menu pendukung: **Product Sheet Maker**, **Asset Presenter**, dan **Asset Background**.

#### Struktur menu sidebar

```
CERITA
  Gudang Ide
  Narasi
  Dialog
  Motion

TOOLS
  Character Sheet Maker
    ├─ Buat Sheet (karakter fiksi)
    └─ Asset Karakter
  
  Asset Presenter ← BARU (menu terpisah, untuk video product)
    ├─ Buat Sheet Presenter
    └─ Asset Presenter
  
  Product Sheet Maker ← BARU
    ├─ Buat Sheet Produk
    └─ Asset Produk
  
  Video Product ← BARU
  Autoclip
  Sound to Text
```

#### Product Sheet Maker (analog Character Sheet)

**Tab 1: Buat Sheet Produk**
- Upload 1–8 foto produk (JPG/PNG/WebP, maks 6 MB/foto)
- Foto pertama = foto utama (bisa digeser)
- Nama produk (wajib saat simpan)
- Kategori produk (dropdown: Skincare, Makeup, Fashion & Accessories, Food & Beverage, Electronics & Gadgets, Home & Living, Health & Fitness, Books & Stationery, Toys & Hobbies, Services, Other)
- Deskripsi singkat (textarea opsional, maks 500 karakter)
- Pilih template visual dari `PRODUCT_SHOWCASE_STYLES` (12 gaya showcase, grid 6 kolom seperti Character Sheet)

**Generate:**
- Canvas membuat sheet produk composite atau multi-angle (output bisa 9 panel produk atau cleaned individual photos tergantung template)
- Pattern sama: `withQueueSlot('canvas')`, progress event `event:productAssets`
- Input dipertahankan saat gagal; hasil ditandai basi bila input berubah

**Simpan:**
- Tabel baru `product_assets`: `(id, name, category, description, style_id, sheet_path, photos_json, created_at, updated_at, favorite)`
- Folder global `product-assets/<id>/` (sheet.png, photos compressed 1600px)
- Protokol `studio://prodlib/<id>/...`
- API `productAssets:*` + preload

**Tab 2: Asset Produk**
- Grid card (cover sheet, nama produk, badge kategori, badge template, waktu)
- Search nama + filter kategori (dropdown)
- Detail modal: preview sheet, foto sumber, metadata, Generate ulang, Duplikat, Favorit, Download, Hapus
- Menu titik tiga per card: Lihat detail, Favorit, Download, Ganti nama, Hapus

**Template Visual Produk (`PRODUCT_SHOWCASE_STYLES`):**
1. Clean White Studio — white seamless, soft shadow, professional
2. Lifestyle Natural — natural setting (meja kayu, greenery)
3. Flat Lay Aesthetic — bird's eye view, organized
4. Minimalist Modern — clean, negative space
5. Premium Luxury — dark bg, dramatic lighting
6. E-commerce Standard — pure white, center product
7. Outdoor Bright — natural light, outdoor, fresh
8. Warm Cozy — warm tone, cozy setting
9. Tech Futuristic — gradient, tech vibe
10. Pastel Soft — pastel bg, soft color
11. Bold Vibrant — vibrant color, energetic
12. Hands In Use — product demo, hands context

#### Asset Presenter (orang untuk video)

**Lokasi:** menu terpisah di TOOLS (bukan tab Character Sheet Maker, karena fungsi berbeda).

**Form Buat Presenter:**
- Upload 1–5 foto presenter (JPG/PNG/WebP, maks 6 MB)
- Nama/label presenter (wajib)
- Deskripsi penampilan (textarea opsional, untuk prompt)
- Karakteristik suara opsional (dropdown: Casual, Profesional, Energik, Tenang, Hangat, Authoritative)
- Generate sheet presenter (9 panel berbagai angle atau portrait set tergantung kebutuhan)

**Simpan:**
- Tabel baru `presenter_assets`: `(id, name, description, voice_note, sheet_path, portrait_path, photos_json, created_at, updated_at, favorite)`
- Folder global `presenter-assets/<id>/`
- Protokol `studio://presenterlib/<id>/...`
- API `presenterAssets:*` + preload

**Asset Presenter library:**
- Grid card (foto presenter, nama, badge karakteristik suara, waktu)
- Search + filter (belum diputuskan kriteria filter)
- Detail modal: preview, Generate ulang, Duplikat, Favorit, Download, Hapus

#### Asset Background (latar video)

**Lokasi:** submenu di Video Product atau tab di Character Sheet Maker (menunggu keputusan).

**Dua kategori:**
1. **Background saya** — upload foto background sendiri
2. **Template background** — built-in 10 template

**Form Upload Background:**
- Upload foto background (JPG/PNG/WebP, maks 10 MB)
- Label/nama background (wajib)
- Kategori (Indoor, Outdoor, Studio, Abstract, Custom)
- Preview

**Simpan:**
- Tabel baru `background_assets`: `(id, name, category, is_template, file_path, created_at, updated_at, favorite)`
- Folder global `background-assets/<id>/` untuk upload user; template di `assets/backgrounds/`
- Protokol `studio://bglib/<id>/...`
- API `backgroundAssets:*` + preload

**Template background built-in (10):**
1. Kamar Aesthetic — pastel wall, plants, string lights
2. Meja Minimalis Putih — white surface, soft light
3. Studio Putih Polos — white seamless, even lighting
4. Outdoor/Taman — greenery blur, natural light
5. Cafe/Resto — wooden table, cafe blur bg
6. Kamar Mandi Modern — white tiles, counter sink
7. Kitchen/Dapur — granite counter, cooking tools bg
8. Bookshelf Background — aesthetic bookshelf
9. Gradient Solid Color — pastel gradient (peach/blue/pink)
10. Bedroom Cozy — bed, linen, pillows, blanket

**Asset Background library:**
- Grid card (thumbnail bg, nama, badge kategori/template, waktu)
- Search + filter kategori + toggle "Template saja" / "Upload saya"
- Detail modal: preview, Favorit, Download (user uploads), Hapus (user uploads)

#### Video Product — flow pembuatan video affiliate

**Project Video Product:** satu project = satu video MP4. Duplikasi untuk versi/angle lain.

**Dashboard Video Product:**
- Header: "Video Product" + "Buat video affiliate dari foto dan informasi produk" + tombol `+ Buat video product`
- Grid card project: thumbnail (foto produk atau frame video), nama produk, status (Draf, Naskah siap, Storyboard siap, Siap render, Sudah dirender), format (9:16 / 1:1 / 16:9), durasi, waktu terakhir diubah
- Menu titik tiga per card: Buka, Duplikat, Ganti nama, Hapus

**Step 1: Produk** — layout 3 kolom: (1) Foto Produk: upload 1–8 foto atau ambil dari Asset Produk; (2) Info Produk: nama, kategori, harga, keunggulan 3–5 poin, masalah, target pembeli, CTA, setting video (format 9:16/1:1/16:9, durasi 15/30/45/60s, bahasa, suara); (3) Gaya Video: format narasi (VO, Presenter, Dialog, ASMR, Tutorial, Review), gaya visual (Selfie Mirror, Unboxing, UGC, Product Hero, Lifestyle, Hands Demo, Close-up, POV, Flat Lay, Split Screen), presenter (bila format = Presenter/Dialog), background.

**Step 2: Naskah** — layout 3 kolom: (1) Brief read-only (produk, target, gaya, durasi, CTA); (2) Struktur Naskah editable (Hook, Masalah, Solusi/Demo, Bukti/Benefit, CTA); (3) Opsi naskah (Buat ulang hook, Ubah gaya, Lebih soft/hard selling, Lebih singkat, Tambah urgency, Hindari klaim medis). Guard klaim berbahaya (hint UI: "Pastikan klaim produk sesuai informasi yang benar. Pabrik Cerita tidak memverifikasi klaim produk secara otomatis").

**Step 3: Storyboard** — reuse fondasi Storyboard yang sekarang. Default scene lebih sedikit: 15s→3–4 scene, 30s→5–6 scene, 45s→6–8 scene, 60s→8–10 scene. Jenis visual per scene: Product Hero, Close-up Detail, Cara Pakai, Before/After, Masalah Pengguna, Benefit Visual, Lifestyle, CTA/Product Closing. Referensi produk wajib terkunci: foto produk asli jadi referensi; AI hanya buat background/lifestyle pendukung.

**Step 4: Editor** — reuse Motion editor, tambah panel khusus: Audio (narator, musik, volume, fade), Caption (gaya, ukuran, warna, posisi, highlight kata, auto dari narasi), Overlay (headline, harga, badge diskon, teks promo, logo), Product CTA (CTA akhir, posisi, durasi tampil, gaya badge).

**Step 5: Render** — panel render: format, resolusi (720p/1080p), durasi, scene, audio, caption; opsi 24/30 fps, folder output, nama file (default: `nama-produk-angle-01.mp4`); tombol Render MP4; progress (menyiapkan scene, menyusun audio, membakar caption, menggabungkan MP4); setelah selesai: Putar video, Buka folder, Render ulang, Buat versi lain (duplikasi).

**Alternatif: Preset Template Kombinasi** — halaman awal Video Product bisa menampilkan preset kombinasi siap pakai: Review Jujur (Presenter+UGC+30s), Unboxing Reaction (Presenter/VO+Unboxing+30s), Product Hero (VO+Product Hero+15s), Tutorial Demo (Tutorial+Hands Demo+45s), ASMR Product (ASMR+Close-up+30s), Problem→Solution (Presenter+Split Screen+30s), POV Pengguna (VO/ASMR+POV+15s), Lifestyle Vibe (VO+Lifestyle+30s), Hard Selling (Presenter+Selfie Mirror+15s), Dialog Testimonial (Dialog+UGC+30s). User bisa pilih preset atau `Kustom sendiri`.

#### Database schema changes

**Tabel baru (migrasi 25→29, additive):**

```sql
CREATE TABLE product_assets (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL,
  description TEXT, style_id TEXT NOT NULL, sheet_path TEXT NOT NULL,
  photos_json TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  favorite INTEGER DEFAULT 0
);

CREATE TABLE presenter_assets (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT,
  voice_note TEXT, sheet_path TEXT NOT NULL, portrait_path TEXT,
  photos_json TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  favorite INTEGER DEFAULT 0
);

CREATE TABLE background_assets (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL,
  is_template INTEGER DEFAULT 0, file_path TEXT NOT NULL,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, favorite INTEGER DEFAULT 0
);

CREATE TABLE video_products (
  id TEXT PRIMARY KEY, name TEXT NOT NULL,
  product_photos_json TEXT NOT NULL, category TEXT NOT NULL, price TEXT,
  benefits_json TEXT, problem TEXT, target_audience TEXT, cta TEXT NOT NULL,
  format TEXT NOT NULL, duration_sec INTEGER NOT NULL, language TEXT NOT NULL,
  narrator_voice TEXT NOT NULL, narration_format TEXT NOT NULL, visual_style TEXT NOT NULL,
  presenter_id TEXT, background_id TEXT, script_json TEXT, scenes_json TEXT,
  status TEXT NOT NULL, output_path TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  FOREIGN KEY (presenter_id) REFERENCES presenter_assets(id) ON DELETE SET NULL,
  FOREIGN KEY (background_id) REFERENCES background_assets(id) ON DELETE SET NULL
);
```

#### File structure changes

```
<userData>/
├─ presenter-assets/<id>/ (sheet.png, portrait.png, photo-*.jpg)
├─ product-assets/<id>/ (sheet.png, photo-*.jpg)
├─ background-assets/<id>/ (background.jpg, user uploads)
└─ video-products/<id>/ (product-photos/, scenes/, audio/, output.mp4)

assets/ (repo)
└─ backgrounds/ (10 template: kamar-aesthetic.webp, studio-putih.webp, dll)
```

#### API surface

**Product Assets:** `productAssets:generate/save/list/get/delete/toggleFavorite/duplicate`  
**Presenter Assets:** `presenterAssets:generate/save/list/get/delete/toggleFavorite`  
**Background Assets:** `backgroundAssets:upload/list/get/delete/toggleFavorite/getTemplates`  
**Video Product:** `videoProduct:create/update/list/get/delete/generateScript/generateStoryboard/render`

#### Keputusan final (1 Jan 2027)

1. **Asset Presenter:** menu terpisah di TOOLS (bukan tab di Character Sheet Maker, karena fungsi berbeda: character untuk fiksi vs presenter untuk video product). ✅
2. **Asset Background:** modal picker langsung (tidak perlu menu sidebar sendiri). ✅
3. **Preset kombinasi:** preset di halaman awal Video Product, tombol "Kustom sendiri" untuk advanced user. ✅
4. **Scope fase pertama:** langsung lengkap dengan Presenter (semua 6 format narasi + 10 gaya visual + 10 preset). ✅
5. **Template showcase produk:** 12 gaya cukup untuk MVP. ✅
6. **Output Canvas untuk produk:** flexible — 9 panel showcase atau composite single image tergantung template. ✅

**Catatan:** implementasi dimulai dengan Opsi B (langsung lengkap). Sambil berjalan akan direview untuk perbaikan.

#### Dependencies & risiko

- **Canvas API:** perlu update prompt untuk Product Sheet (showcase produk), Presenter Sheet (foto orang realistic), dan Background (jika generate background bukan upload).
- **Render engine:** reuse Motion editor, validasi apakah bisa handle overlay CTA, caption auto, dan audio mixing (narator + musik).
- **Storage:** 3 folder baru + 4 tabel baru; user_version 25→29.
- **UI complexity:** Video Product punya 5 step, masing-masing step butuh form/layout baru.
- **Testing scope:** alur end-to-end dari upload produk sampai render MP4 butuh testing manual intensif.



#### Status implementasi (1 Jan 2027)

- ✅ **Fase 1 selesai** (`0038bbc`): migrasi `user_version 25→29` menambah `product_assets`, `presenter_assets`, `background_assets`, `video_products`; types + constants Video Product.
- ✅ **Fase 2 Product Sheet Maker selesai** (`4b53847`): backend CRUD + generate via Canvas + regenerate dari asset tersimpan; UI 2 tab (Buat Sheet Produk, Asset Produk) dengan upload 1–8 foto, 12 gaya showcase, progress, draft stale guard, search/filter kategori, favorit, download, rename, duplikat, hapus, detail modal dengan foto sumber + preview sheet baru.
- ✅ **Verifikasi**: `npm run typecheck`, `npm run build`, 28 `scripts/*test*.cjs` lulus; `scripts/product-assets-test.cjs` membuat DB in-memory + menguji wiring IPC/preload/API/UI; migrasi diuji pada salinan `studio.db` (25→29, 4 tabel muncul); backup DB live dibuat di `backups/studio-before-video-product-20270101130304.db`.
- ⏳ **Belum live**: generate sheet produk lewat Canvas (butuh Canvas tersambung + foto produk nyata), upload/drag-drop, dan tombol-tombol UI belum diklik manusia. Setelah app di-restart, migrasi akan berjalan otomatis.
- ✅ **Fase 3 Asset Presenter selesai** (`67e8b47`): backend `presenter-assets.ts` (CRUD, generate sheet presenter 9 panel + portrait lewat Canvas, regenerate, download, favorit, rename, duplikat, hapus), IPC/preload/API `presenterAssets:*`, UI `AssetPresenter.tsx` 2 tab (**Buat Sheet Presenter**, **Daftar Presenter**) dengan desain sama seperti Character Sheet Maker/Product Sheet, sidebar **Asset Presenter** terpisah, test `scripts/presenter-assets-test.cjs`; total 29 test lulus, typecheck + build lulus.
- ⏳ **Belum live untuk Presenter**: generate sheet presenter dengan foto orang nyata lewat Canvas dan uji tombol UI belum dilakukan Ardan.
- ✅ **Fase 4 Asset Background selesai** (`9a4368b`): 10 template JPG 1080×1920 di `resources/backgrounds/` (placeholder abstrak, siap diganti foto real), seeding ke userData via `ensureBackgroundTemplates()`, backend upload/list/template/favorit/download/hapus (template protected), `studio://bglib`, picker modal `BackgroundPicker` (tab Template/Background saya, search, filter kategori, upload, detail) + entri uji di halaman Video Product placeholder, test `scripts/background-assets-test.cjs`; total 30 test lulus, typecheck + build lulus.
- ⏳ **Belum live untuk Background**: upload background user, ganti template, favorit/download/hapus, dan tampilan template di picker belum diuji Ardan.
- ✅ **Fase 5 Video Product Step Produk selesai** (`8f46ff6`, `ef1032c`): `video-product.ts` (CRUD project + folder `userData/video-products/<id>/`, foto produk maks 8 resize 1600 JPEG, ambil foto dari Asset Produk, duplikat folder, `studio://vprod`), dashboard `Product.tsx` (kartu project, buat/cari/duplikat/ganti nama/hapus), workspace `VideoProductPage` + stepper 5 tahap, `ProductStep` 3 kolom (Foto Produk / Info Produk / Gaya Video dengan picker Product, Presenter, Background), test `scripts/video-product-test.cjs`; total 31 test lulus, typecheck + build lulus.
- ⏳ **Belum live untuk Step Produk**: buat project, upload/ambil foto, simpan info, pilih presenter/background, duplikat/hapus project belum diuji Ardan. Tahap Storyboard–Render masih placeholder (Fase 7+).
- ✅ **Fase 6 Video Product Step Naskah selesai** (`b834f50`): backend `generateVideoProductScript` (LLM `generateJson`, prompt brief + format narasi + gaya visual + durasi, schema 5 blok hook/masalah/solusi/bukti/CTA, opsi full/regenerate/hook/soft/hard/short/urgency/no-medical/tone), `saveVideoProductScript`, `studio://vprod` tetap; UI `ScriptStep` 3 kolom (Brief Produk read-only, editor 5 blok editable + hitung kata/estimasi + hint klaim berbahaya, Opsi Naskah + gaya bahasa), stepper aktif Step Naskah, test `scripts/video-script-test.cjs`; total 32 test lulus, typecheck + build lulus.
- ⏳ **Belum live untuk Step Naskah**: generate naskah via LLM (butuh kredensial/provider), edit/simpan, buat ulang hook, gaya bahasa, opsi soft/hard/short/urgency/no-medical belum diuji Ardan.
- ✅ **Fase 7 Video Product Storyboard selesai** (`c81e42c`): `generateVideoProductStoryboard` (LLM 3–10 scene sesuai durasi, normalisasi durasi tepat target, 5 blok naskah, gaya `faceless-unboxing`), `saveVideoProductStoryboard`, `generateVideoProductSceneImage` (Canvas Gemini + ref foto produk/background/presenter), UI `StoryboardStep` full-height roster + inspector + generate gambar manual, `studio://vprod` scene images, test `scripts/video-storyboard-test.cjs`; total 33 test lulus, typecheck + build lulus. Workspace `VideoProductPage` dirombak full width ala menu Cerita: tanpa AppHeader/sidebar, header 3 kolom, tab 1 Produk–2 Naskah–3 Storyboard–4 Editor, badge Canvas, tombol Render di kanan atas (placeholder Fase 8); style baru **Faceless Unboxing** dari referensi Threads.
- ⚠️ **Catatan review Ardan (1 Jan 2027)**: generate storyboard masih ngaco (perlu perbaiki prompt/normalisasi), tampilan workspace masih jauh dari template menu Cerita dan perlu dirapikan lagi.
- ✅ **Fase 8 Video Product Editor & Render selesai** (`d0aec2c`): `EditorStep` (rail tab Audio/Caption/Overlay/CTA + preview overlay + strip scene + autosave `editor.json`), `RenderModal` (720/1080p, 24/30fps, nama file, konfirmasi kredit TTS, progress event, video preview, Putar/Buka folder/Unduh/Render ulang/Buat versi lain), `video-product-render.ts` (Gemini TTS per scene + cache, FFmpeg scene encode, concat, ASS caption/overlay/CTA, musik volume+fade), progress event `event:videoProductRender`; test `scripts/video-editor-test.cjs`; total 34 test lulus, typecheck + build lulus, filter FFmpeg `ass`/`drawtext`/`amix`/`concat` terkonfirmasi.
- ⏳ **Belum live untuk Editor/Render**: atur audio/caption/overlay/CTA, render MP4 (720p/1080p, 24/30fps), progress, putar hasil, buka folder, unduh, duplikasi versi belum diuji Ardan. Render memakai kredit Gemini TTS bila narasi aktif; uji live belum dijalankan.

## 4. Backlog berurutan (status per 1 Jan 2027)

### Fase A — Sambungkan extension ke aplikasi — ✅ SELESAI

Terbukti: app meminta gambar/naskah lewat extension tanpa membuka popup, hasil tersimpan sebagai `asset`.

- `src/main/canvas.ts`: WS server `127.0.0.1:47700` (bukan 47613), protokol `hello` → `request(image|text)` →
  `result`, ping/pong, timeout, antrean satu per satu.
- Extension: reconnect lewat `chrome.alarms` (`mvg-connect`, 0,5 menit) + `onInstalled`/`onStartup` + ping 20 dtk;
  **bukan `setInterval`** (mati bersama service worker MV3).
- Popup khusus status + tombol "Buka tab Canvas" yang membuka `CANVAS_URL` bila belum ada tab.

### Fase B — Ganti sumber gambar + hapus Higgsfield — ✅ SELESAI

- Gambar klip & lembar karakter dari `canvas.ts`; `typecheck`/`build` bersih; `higgsfield` 0 hit di `src/`.
- Provider gambar di DB: `gemini` / `gemini-3.1-flash-image`.
- **Tambahan sesi ini:** naskah, rencana visual, dan prompt musik juga lewat Canvas (`canvasStory`, default nyala);
  JSON Schema dikirim di prompt + validasi `required` + retry sekali (`src/main/services/llm.ts`).

### Fase C — Jalur video tanpa API (fitur inti yang tersisa; Fase A/B sudah selesai)

1. Pilih **Nexa (nexabot.id)** dulu — menutup video **dan** narasi alternatif; lebih sederhana dari Flow.
2. Adapter form: mode (image-to-video / text-to-video), orientasi, resolusi, durasi, unggah gambar klip,
   prompt, klik Generate, polling job, unduh hasil ke `assets` (`kind='video'`).
3. `generateClipVideo` / `generateMissingVideos` di `generation.ts` masih stub berparameter `_` — isi dengan
   adapter di atas lewat kanal yang sama seperti Canvas (extension + `executeScript` ke tab Nexa).
4. **Belum** mengerjakan Flow (butuh `chrome.debugger`, adapter DOM ~55 KB, pacing ketat, risiko flag
   "unusual activity"). Muse opsional, paling akhir.

### Fase D — Kualitas produk

5. `docs/masalah-diketahui.md`: gerak kamera bergetar di pratinjau (video), belum ada undo/redo, Whisper &
   installer hanya Windows.
6. `npm run dist` (installer) belum dites setelah `--ignore-scripts`; `electron-builder install-app-deps`
   masih memanggil node-gyp (butuh MSVC) — perlu keputusan: pasang Build Tools atau pakai prebuild N-API.
7. Melengkapi gambar proyek lama: "Kisah Nyata Kelahiran iPhone" 29/33 klip belum bergambar,
   "Kenapa Hujan Itu Air?" 4/11 belum (batasi batch karena limit harian Canvas).

### Fase E — Task & QA aktif (status per 1 Jan 2027)

**Sudah selesai (kode + test):**
- [x] Pengaturan series diwariskan dari Episode 1 (`settings_json`, `settings_custom`, follow settings).
- [x] Premis series panjang dilipat di halaman detail Proyek/Series.
- [x] Referensi sheet upload manual diperbaiki (crop portrait, dedupe reference) + `Ambil dari Asset`.
- [x] Guard visual “pesan” → smartphone + validasi era + regenerate gambar refresh visual.
- [x] Pemeran bernama & identitas asli/disguise (Sauron) masuk cast; repair data episode 5, 8, 9, 10 di backend.
- [x] Layout Storyboard responsif; tidak memotong inspector di 1280×720/125%.
- [x] Semua `scripts/*test*.cjs`, `npm run typecheck`, `npm run build`, `git diff --check` lulus.

**Menunggu Ardan (uji live / tindak lanjut):**
- [ ] Generate sheet **Sauron** di episode 5/8/9/10 lalu cek tampilan sheet.
- [ ] Generate ulang gambar klip yang ditempel Sauron (ep5 sort 10; ep8 sort 4,20; ep9 sort 4,13,17,21; ep10 sort 2) dan cek konsistensi.
- [ ] Uji live `Ambil dari Asset Karakter` dan upload manual sheet 16:9.
- [ ] Uji live alur upload foto → Canvas → sheet di Character Sheet Maker.
- [ ] Cek Storyboard ulang di jendela 1280×720 (125% Windows) dan layar lebar.
- [ ] Uji live generasi episode baru: identitas asli/disguise otomatis jadi karakter baru.

## 5. Batasan & risiko yang harus diingat

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Kunci Canvas mati saat tab ditutup | Generate panjang gagal di tengah | Tab harus tetap terbuka; retry per klip; pesan jelas |
| Kunci terikat model sesi | Ganti model = gagal | Pin model di app Canvas; dokumentasikan |
| Kena limit harian Canvas | Generate berhenti | Jeda antar permintaan; pantau error; batasi batch |
| ToS Google / otomasi | Akun bisa ditandai | Volume wajar; hindari otomasi UI Flow bila bisa |
| DOM pihak ketiga berubah | Fitur video mati | Adapter terisolasi + pesan error yang bisa ditindak |
| Sebelumnya pakai API berbayar | Kualitas/kecepatan beda | Ukur dulu sebelum menghapus jalur lama (sudah: Canvas dulu) |
| App Canvas hasil publish bisa rusak (script tidak parse) | `bqCanvas` tidak pernah terdaftar → ekstensi lapor "bqCanvas belum ada" | Ambil HTML dari link share + `node --check` script-nya sebelum dipakai (lihat skill `gemini-canvas-bridge`) |
| `ffmpeg-static` rusak setelah clone/install | Semua narasi & ekspor gagal (`spawn EFTYPE`) | `node install.js` di `node_modules/ffmpeg-static`, lalu tes `-version` dari Node |
| App Canvas lama (v4) masih terbuka di tab lain | `refs` dibuang diam-diam → wajah tokoh tidak cocok, tapi gambar "berhasil" | Extension 0.7.x menolak panggilan yang membawa refs ke app yang bukan v6 (`refs === true` atau major ≥ 6); `scoreTab()` memberi bobot 8 ke `SHARE_URL`; badge status merah di Pengaturan |
| Skema JSON lewat prompt Canvas | Model bisa menjawab bentuk lain | Validasi `required` + retry sekali + pesan berisi potongan balasan |

---

## 6. Definisi selesai (acceptance)

| Fase | Kriteria | Status |
|---|---|---|
| A | app meminta gambar lewat extension tanpa membuka popup, hasil tersimpan sebagai `asset` | ✅ 11–12 gambar tersimpan di 2 proyek |
| B | 0 referensi `higgsfield` di `src/`, `typecheck` & `build` bersih, gambar klip tetap bisa dibuat | ✅ |
| B+ | naskah & rencana visual lewat Canvas, tanpa kunci API | ✅ `canvasStory` (default nyala) |
| Narasi | TTS + caption Whisper untuk semua klip | ⚠️ 44/44 klip ber-audio, `timedBy: whisper-dtw`; **25 Des: Ardan bilang narasi belum beres** (detail belum disebut) |
| Ekspor | satu MP4 utuh dari proyek nyata | ✅ `kenapa-hujan-itu-air.mp4` 58,37 dtk, 1080x1920 h264 + AAC |
| C | satu klip video dihasilkan dari gambar klip lewat Nexa, dari dalam app | ⛔ belum |
| D | `npm run dist` menghasilkan installer yang bisa dipasang dan dijalankan | ⛔ belum dites |

---

## 7. Cara kerja dengan AI agent (untuk sesi berikutnya)

1. Baca **dokumen ini** lalu `AGENTS.md`, lalu dokumen topik di `docs/` sesuai area yang disentuh.
2. Jangan mengubah nama produk, endpoint Canvas, nama global `bqCanvas`, atau port 47700 tanpa keputusan
   tertulis di sini.
3. Default kerja: **plan dulu** (read-only), laporkan file yang akan diubah, tunggu aba-aba build.
4. Selesai kerja: `npm run typecheck` + `npm run build`, lalu perbarui bagian **Status** di dokumen ini.
5. Temuan baru yang mengubah keputusan → catat di `docs/keputusan-teknis.md` dan ringkas di sini.
6. **Jangan percaya klaim agen.** Verifikasi sendiri: `typecheck`/`build` dijalankan ulang, hasil dicocokkan ke
   `studio.db` (`%APPDATA%\Pabrik Cerita\studio.db`) dan file keluaran nyata (MP4/WAV/gambar), bukan ke log agen.
7. **App Canvas yang dipublikasikan wajib diverifikasi:** tarik HTML dari link share, ekstrak isi ```html
   (JSON-escape dua lapis), lalu `node --check` pada isinya. Pernah kejadian: versi publish tidak bisa parse →
   `bqCanvas` hilang → ekstensi melaporkan "bqCanvas belum ada di halaman".
8. Bila menyentuh jalur audio/ekspor: pastikan `ffmpeg-static` benar-benar bisa dieksekusi (`-version`) sebelum
   menyalahkan kode. Gejala khas biner rusak: `spawn EFTYPE` tepat di progress 0.05 pada job narasi.

---


### Di luar cakupan (jangan disentuh)

- `D:\_ARDAN\_project\affiliate remotion` — proyek **berbeda** (workflow affiliate). Masih menyebut
  "Bang Story" sebagai referensi di PRD/ADR/README-nya sendiri. Itu bukan urusan repo ini; jangan diubah
  dari sini, jangan dipakai sebagai basis kode Pabrik Cerita.
- `D:\_ARDAN\_project\video-generator`, `D:\_ARDAN\_project\affiliate video` — juga proyek lain.
- Folder `refferensi/` — hanya bahan analisa (di-`.gitignore`), bukan kode yang ikut dirilis.

## 8. Referensi

- `AGENTS.md` — aturan kode yang tidak boleh dilanggar
- `docs/arsitektur.md`, `docs/data-model.md`, `docs/alur-produksi.md`, `docs/editor-dan-ekspor.md`
- `docs/layanan-ai.md`, `docs/pengembangan.md`, `docs/konvensi.md`, `docs/keputusan-teknis.md`
- `docs/masalah-diketahui.md`, `docs/browser-bridge-analisa.md`
- `NOTES.md` — catatan operasional (cara push dari sesi SSH, status dependency, akses PC)
- `D:\_ARDAN\_project\mesin-video-gen` — extension Chrome
