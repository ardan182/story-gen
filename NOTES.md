# NOTES — catatan kerja antar sesi

Ditulis oleh Dadang (Hermes) untuk dipakai lintas sesi. **Bukan kode, bukan dokumentasi produk** — dokumen produk tetap di `docs/` dan `AGENTS.md`.

## Lokasi & remote

- Folder eksekusi: `D:\_ARDAN\_project\story generate` (Windows, user `ardan`).
- Remote: `origin` = `https://github.com/ardan182/story-gen.git`, branch `main`.
- Commit awal: `174ed77` "push pertama story gen"; `ad15b52` "lockfile: install dengan --ignore-scripts (prebuild napi better-sqlite3)".
- Repo lain di `D:\_ARDAN\_project` (`affiliate remotion`, `affiliate video`, `video-generator`) — **bukan** repo ini, jangan disentuh.

## Akses dari VM Hermes

- SSH: `ssh -i /home/ardan/.ssh/id_ed25519_pc ardan@192.168.2.233` (key-only, user `ardan`).
- opencode v2.5.1 di `C:\Users\ardan\AppData\Roaming\npm\opencode`.
- PowerShell dari sesi SSH: pakai `-EncodedCommand` (UTF-16LE base64), jangan quoting berlapis lewat `cmd /c`.
- Proses `git`/`ssh` yang dipanggil dari sesi SSH non-interaktif sering hang -> jalankan lewat `Start-Job` + `Wait-Job -Timeout`, atau bat + schtasks, lalu poll log.

## Aturan mode (berlaku untuk semua sesi)

- Default **`--agent plan`** (read-only). Nggak boleh nulis file sebelum Ardan kasih aba-aba build.
- **`--agent build`** hanya setelah Ardan bilang jelas (gas / kerjain / build). Satu izin = satu tugas.
- **Jangan pernah `--auto`** di PC ini: `run` non-interaktif, prompt izin nggak bisa nyampe ke Ardan.
- Alur: plan -> lapor apa yang mau diubah -> tunggu -> build pakai session id sama (`-s ses_...`).

## Status dependency (per 17 Dec 2026)

- `node_modules/` ada (419 paket), di-install dengan `--ignore-scripts` karena nggak ada Visual Studio Build Tools.
- `better-sqlite3` v13 punya `prebuilds/win32-x64.node` (N-API 10) -> jalan di Node 24 DAN Electron 44 tanpa compile. Sudah dites: `SQLITE_OK`, `ELECTRON_SQLITE_OK`.
- Electron 44.5.1 terpasang via `node node_modules/electron/install.js` (postinstall di-skip waktu install).
- `npm run typecheck` bersih; `npm run build` sukses (~4.7 dtk); `npm run dev` jalan (app muncul di layar Ardan).
- Yang belum: `npm run dist` (electron-builder) -> bakal manggil `node-gyp rebuild` -> butuh MSVC. Belum dites.
- `node_modules/` dan `out/` di-ignore `.gitignore`. File berubah setelah install: `package-lock.json` (sudah di-commit).

## Push dari sesi SSH — penting

- `git ls-remote` via SSH kadang bisa, tapi `git push` via SSH **hang** dari sesi SSH non-interaktif (upload-pack).
- HTTPS + Git Credential Manager gagal dari sesi SSH (`Unable to persist credentials ... wincredman` + `could not read Username`).
- Jalan yang terbukti: `.bat` berisi `git push origin main > log`, dijalankan via `schtasks /create ... /it` + `/run`, poll log, lalu hapus task & log.
- Perbaikan jangka panjang (belum dilakukan): `gh auth login` + `gh auth setup-git` di PC (gh v2.106.1 sudah terpasang, belum login).
- `gh.exe`: `C:\Users\ardan\AppData\Local\Microsoft\WinGet\Links\gh.exe`.

## Model opencode

- Default: `opencode/deepseek-v4.1-flash-free`, variant `high`. Model free lain ada 10 (`muse-ember-1.1-free`, `flint-v1.1-free`, dll).
- Tidak ada provider berbayar yang login (`opencode auth list` -> kosong). Jatah harian free nggak terlihat dari CLI.

## Aturan kerja yang dipegang

- Jangan pernah minta kunci API / password lewat chat; Ardan yang isi sendiri di Settings app.
- Verifikasi harus nyata: `npm run typecheck` + `npm run build` sebelum bilang selesai.
- Sebelum ubah kode: baca `AGENTS.md` + `docs/` (arsitektur, data-model, alur-produksi, konvensi).

## Acuan & referensi (menunggu dari Ardan)

- Sample hasil jadi (video acuan) — Ardan belum kasih path; nanti disimpan di folder kerja project.
- Exe referensi: `C:\Users\ardan\Documents\planet story app\PlanetStory-Setup-0.2.44.exe` (150 MB, 7 Dec 2026). Sudah terpasang di Windows; path `C:\Program Files\...` belum dikonfirmasi.
- `C:\Users\ardan\Documents\bang story\Pabrik Cerita v1.0.0.zip` = **source zip**, bukan exe. Ekstrakannya di folder sebelahnya (18,8 MB, tanpa node_modules).
- Ardan akan extract sendiri dan memberi tahu folder referensinya.

## Arsitektur "tanpa API" PLANET STORY (browser bridge)

Catatan lengkap: `.opencode/plan/pabrik-cerita-flow-extension-bridge.md`.

- App desktop membuka WebSocket lokal `ws://127.0.0.1:47613/flow` (protocol 3). Extension Chrome MV3 "PLANET STORY untuk Google Flow" v1.8.2 konek ke situ.
- Permission extension: `debugger`, `scripting`, `downloads`, `storage`, `alarms`. Host: `flow.google.com`, `labs.google`, `gemini.google.com`, `*.scf.usercontent.goog`; opsional `muse.ai`, `nexabot.id`.
- Adapter DOM `pf-dom.js` mencari prompt box, tombol Generate, slider durasi, file input lembar karakter, tile hasil, menu download.
- Klik sintetis diabaikan Flow -> dikirim sebagai trusted click lewat `chrome.debugger` / CDP `Input.dispatchMouseEvent`.
- Unggah lewat file input Flow; unduh lewat `chrome.downloads`.
- Memakai profil Chrome pribadi pengguna, karena profil terpisah ditolak Flow sebagai "unusual activity".
- Butuh dua tab: Flow (generate video) + Gemini Canvas share yang mengekspos `window.psCanvas.image` dan `window.psCanvas.text`.
- Jalur alternatif: `muse.ai` (video), `nexabot.id` (video + suara narasi).

Risiko yang sudah tercatat: DOM Flow berubah sewaktu-waktu, ToS Google / penandaan akun akibat otomasi UI, permission `debugger` sensitif untuk review Chrome Web Store, dan bridge lokal wajib bind `127.0.0.1` + token per sesi.

## Rencana aktif: ganti Higgsfield -> Canvas Gemini (diputuskan 17-18 Dec 2026)

Keputusan final dari Ardan:
- **Higgsfield dihapus total** (fix, bukan opsi). Semua generate gambar lewat browser.
- Pondasi: **Canvas app sendiri** di Gemini Canvas, di-share live, link-nya dipakai Pabrik Cerita.
- Urutan kerja: **Canvas dulu** (naskah + gambar), baru rombak Pabrik Cerita. Jangan buang Higgsfield sebelum Canvas terbukti.
- Nama objek global di Canvas app: `bqCanvas` (bukan `psCanvas`).

Fakta teknis kunci (dari bedah referensi PLANET STORY 0.2.46 + riset):
- Canvas app yang berisi `const apiKey = "";` akan diisi Gemini dengan API key asli saat compile: tanpa kuota per-menit sendiri, hanya untuk model sesi itu, mati saat tab ditutup. App memanggil `https://generativelanguage.googleapis.com` dengan key itu.
- Di referensi: `PICTURES_CANVAS_ONLY = true` -> SEMUA gambar (klip + lembar karakter) lewat Canvas `psCanvas.image`; video wajib Google Flow (sejak 10 Nov 2026); cadangan gambar 9Router/Higgsfield.
- Extension memanggil `window.psCanvas.image/text` via `chrome.scripting.executeScript({world:'MAIN', allFrames:true})` di iframe sandbox; tanpa ubah halaman.
- `canvasUrl` diambil dari `https://story.planetsoft.id/member-api/public` (sekarang kosong) dengan fallback hardcoded.
- Canvas nggak bikin video. Video nanti: Nexa (nexabot.id) pilihan pertama, Flow belakangan, Muse opsional. Semua butuh login user di Chrome.

Langkah besok (Ardan bikin Canvas di Gemini; Dadang siapkan panduan):
1. `canvasApp.md` — instruksi + isi app (bqCanvas.image + bqCanvas.text + UI tes minimal).
2. Extension kecil `pabrik-cerita-canvas` (manifest + popup/content, TANPA debugger).
3. Baru sentuh `src/main/` Pabrik Cerita: modul `canvas.ts`, ganti sumber gambar, hapus higgsfield.

Belum pasti & harus dites dulu: apakah kunci suntikan Canvas masih jalan di app buatan sendiri, dan seberapa cepat kena limit. Kalau gagal -> rencana B, jangan maksa.

Pertanyaan terbuka: link Canvas app dari Ardan; apakah Ardan punya akun Nexa/Muse.

# PABRIK CERITA — catatan nama produk

Nama produk resmi: **PABRIK CERITA** (ditulis biasa: **Pabrik Cerita**).

- package name: `pabrik-cerita` · productName: `Pabrik Cerita` · appId: `id.bangtutorial.pabrikcerita`
- artifact installer: `PabrikCerita-Setup-<versi>.exe`
- folder data: `%APPDATA%\Pabrik Cerita` (folder lama `Bang Story` dan `Studio Cerita` dipindah otomatis)
- sumber awal / referensi: Bang Story v1.0.0 (source sendiri) dan PLANET STORY 0.2.46 (referensi alur, bukan kode)
- nama penulis/atribusi `Bang Tutorial` dipertahankan (channel + author di package.json) sampai Ardan memutuskan lain.
- extension Chrome: "Mesin Video Gen" (folder `D:\_ARDAN\_project\mesin-video-gen`)
- app Canvas Gemini: `window.bqCanvas`, share link `https://share.gemini.google/OUaPo8VACIyG`
- app Canvas v4 (v4.0.0): log panggilan + status bar di app Canvas (baris Gambar: N berhasil... dan riwayat), file sumber q-canvas-v4.html di Downloads PC.
- app Canvas v5: perbaikan dari app yang dipublikasikan Gemini (versi hasil paste-nya membuang stub `callInteractions` yang tersisa -> SyntaxError -> `window.bqCanvas` tidak pernah terdaftar -> ekstensi bilang 'bqCanvas belum ada'). File sumber: C:\Users\ardan\Downloads\bq-canvas-v5.html. Cara cek cepat: ambil HTML dari link share (lihat skill gemini-canvas-bridge) lalu `node --check` script-nya.
- ffmpeg-static: bila `node_modules\ffmpeg-static\ffmpeg.exe` rusak/kepotong, semua job narasi gagal `spawn EFTYPE` di progress 0.05 (panggilan TTS Gemini sendiri sukses; yang gagal memanggil ffmpeg). Perbaiki: `cd node_modules\ffmpeg-static; node install.js` (unduh ulang ~82 MB) lalu tes `node -e "require('child_process').execFile(require('ffmpeg-static'), ['-version'], (e,o)=>console.log(e?e.message:o.split('\n')[0]))"`. whisper-cli.exe + ggml-small.bin juga sudah dites jalan (~8 dtk untuk 2 dtk audio).
