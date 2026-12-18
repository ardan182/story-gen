# PRD — PABRIK CERITA

Dokumen ini adalah **sumber kebenaran tunggal** untuk status produk: apa yang sudah jadi, apa yang
sedang dikerjakan, apa yang belum, dan keputusan yang mengikat. Dibaca oleh manusia dan AI agent
(Dadang/Hermes, opencode, Claude Code) sebelum menyentuh kode, supaya konteks tidak hilang antar sesi.

- Versi dokumen: 1.0 · 18 Desember 2026
- Versi aplikasi saat ini: 1.0.0 (belum naik setelah rename)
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
| Naskah (Ide → Naskah) | ✅ jalan | LLM via Gemini/OpenRouter/Groq/endpoint custom |
| Rencana visual + storyboard | ✅ jalan | prompt gambar/video per adegan, karakter, wardrobe |
| Gambar (klip + lembar karakter) | ✅ jalan | Canvas Gemini lewat Chrome; tanpa kunci API, antrean `canvas` satu per satu |
| Video AI | ❌ belum tersedia | tombol tetap ada tetapi menampilkan pesan; Nexa/Muse/Flow belum disambungkan |
| Narasi (TTS) | ✅ jalan | Gemini TTS, ElevenLabs, atau file unggahan |
| Caption (Whisper) | ✅ jalan | whisper.cpp lokal + pencocokan kata naskah |
| Editor + timeline | ✅ jalan | split, transisi, gerak kamera, overlay, musik |
| Ekspor MP4 | ✅ jalan | FFmpeg, pratinjau konsisten |
| Tema terang/gelap | ✅ selesai | pilihan di Pengaturan › Umum › Tampilan, tersimpan di localStorage |
| Nama produk Pabrik Cerita | ✅ selesai | rename menyeluruh, migrasi folder data |
| Extension "Mesin Video Gen" | ✅ tersambung | WebSocket 47700; status koneksi di Pengaturan dan langkah Ide cerita |
| Canvas Gemini sebagai backend | ✅ jalan | naskah + gambar lewat `src/main/canvas.ts` |
| Jalur video tanpa API | ❌ belum | Nexa/Muse/Flow belum diimplementasikan |
| Higgsfield dihapus dari kode | ✅ selesai | layanan, katalog model, estimasi kredit, dan UI terkait sudah dihapus |

---

## 3. Yang sudah dikerjakan (riwayat keputusan)

### 3.1 Fondasi aplikasi (sampai v1.0.0)

- Empat langkah produksi tersimpan otomatis di SQLite (`studio.db`, `PRAGMA user_version` untuk migrasi).
- 14 model gambar + 34 model video Higgsfield, estimasi kredit dari endpoint `estimate`.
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

**Dipertahankan sengaja:** atribusi "Bang Tutorial" (author, channel YouTube, halaman About).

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
  `https://share.gemini.google/U6vx0Qm0oUpR` (mengarah ke `gemini.google.com/share/...`).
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

## 4. Yang belum dikerjakan (backlog berurutan)

### Fase A — Sambungkan extension ke aplikasi (NEXT)

1. **WebSocket server di main process** (`src/main/canvas.ts`)
   - Bind **hanya** `127.0.0.1`, port **baru** `47700` (jangan pakai 47613 milik PLANET STORY).
   - Verifikasi `Origin` = extension ID milik sendiri + token sekali pakai per sesi.
   - Protokol: `hello` → `image` / `text` → respons `{ok, data, mimeType, model, ms}`.
   - Pacing + timeout; job gagal jelas, bukan menggantung.

2. **WS client di extension** (`background.js`)
   - Reconnect otomatis, backoff; status popup berubah "Tersambung ke aplikasi" hanya bila WS hidup.
   - Teruskan `image`/`text` ke frame `bqCanvas`.

3. **Antarmuka di app**: status koneksi Canvas di Pengaturan + tombol "Buka tab Canvas".

### Fase B — Ganti sumber gambar

4. `src/main/generation.ts`: sumber gambar (klip + lembar karakter) dari `hf` → `canvas.ts`.
5. **Hapus Higgsfield**: `services/higgsfield.ts`, `shared/higgsfield.ts`, `shared/higgsfield-catalog.json`,
   `higgsfield` dari `ApiProvider`/`PROVIDER_NAMES`, Settings, ModelPicker, ModelLogo, ProviderLogo,
   estimasi kredit, `resumeJobs`, docs & README. `npm run typecheck` wajib bersih sesudahnya.
6. Migrasi DB untuk kolom/tipe yang menyebut higgsfield (cek `data-model.md`).

### Fase C — Jalur video tanpa API

7. Pilih satu jalur dulu: **Nexa (nexabot.id)** — menutup video **dan** narasi; lebih sederhana dari Flow.
8. Adapter form: mode (image-to-video / text-to-video), orientasi, resolusi, durasi, upload gambar klip,
   prompt, klik Generate, polling job, unduh hasil.
9. **Belum** mengerjakan Flow (butuh `chrome.debugger` + adapter DOM ~55 KB + pacing ketat + risiko flag
   "unusual activity"). Muse opsional, paling akhir.

### Fase D — Kualitas produk

10. Perbaiki masalah yang tercatat di `docs/masalah-diketahui.md` (gerak kamera bergetar di pratinjau,
    belum ada undo/redo, Whisper hanya Windows, installer hanya Windows).
11. `npm run dist` (installer) belum dites setelah `--ignore-scripts` — `electron-builder install-app-deps`
    masih akan memanggil node-gyp dan butuh MSVC. Perlu keputusan: pasang Build Tools, atau pakai trik
    prebuild N-API yang sudah terbukti.

---

## 5. Batasan & risiko yang harus diingat

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Kunci Canvas mati saat tab ditutup | Generate panjang gagal di tengah | Tab harus tetap terbuka; retry per klip; pesan jelas |
| Kunci terikat model sesi | Ganti model = gagal | Pin model di app Canvas; dokumentasikan |
| Kena limit harian Canvas | Generate berhenti | Jeda antar permintaan; pantau error; batasi batch |
| ToS Google / otomasi | Akun bisa ditandai | Volume wajar; hindari otomasi UI Flow bila bisa |
| DOM pihak ketiga berubah | Fitur video mati | Adapter terisolasi + pesan error yang bisa ditindak |
| Sebelumnya pakai API berbayar | Kualitas/kecepatan beda | Ukur dulu sebelum menghapus jalur lama (sudah: Canvas dulu) |

---

## 6. Definisi selesai (acceptance)

- **Fase A selesai** bila: app bisa meminta 1 gambar lewat extension tanpa membuka popup, dan hasilnya
  tersimpan sebagai `asset` di proyek.
- **Fase B selesai** bila: tidak ada satu pun referensi `higgsfield` di `src/`, `typecheck` bersih,
  `build` sukses, dan gambar klip tetap bisa dibuat.
- **Fase C selesai** bila: satu klip video dihasilkan dari gambar klip lewat Nexa, dari dalam app.
- **Fase D selesai** bila: `npm run dist` menghasilkan installer yang bisa dipasang dan dijalankan.

---

## 7. Cara kerja dengan AI agent (untuk sesi berikutnya)

1. Baca **dokumen ini** lalu `AGENTS.md`, lalu dokumen topik di `docs/` sesuai area yang disentuh.
2. Jangan mengubah nama produk, endpoint Canvas, nama global `bqCanvas`, atau port 47700 tanpa keputusan
   tertulis di sini.
3. Default kerja: **plan dulu** (read-only), laporkan file yang akan diubah, tunggu aba-aba build.
4. Selesai kerja: `npm run typecheck` + `npm run build`, lalu perbarui bagian **Status** di dokumen ini.
5. Temuan baru yang mengubah keputusan → catat di `docs/keputusan-teknis.md` dan ringkas di sini.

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
