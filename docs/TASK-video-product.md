# TASK: Video Product + Product Sheet Maker + Asset Presenter + Asset Background

**Status:** Fase 1–8 selesai (contract test lulus; uji live Step Produk–Render/Canvas/TTS pending) — 1 Jan 2027  
**Estimasi:** 81 SP (~80–160 jam kerja)  
**Keputusan pending:** 6 item (lihat bagian akhir)

---

## Fase 1: Fondasi & Database (prerequisite untuk semua)

**Estimasi:** 5 SP

### Task 1.1: Database schema & migrasi 25→26
- [ ] Tambah tabel `product_assets` (id, name, category, description, style_id, sheet_path, photos_json, created_at, updated_at, favorite)
- [ ] Tambah tabel `presenter_assets` (id, name, description, voice_note, sheet_path, portrait_path, photos_json, created_at, updated_at, favorite)
- [ ] Tambah tabel `background_assets` (id, name, category, is_template, file_path, created_at, updated_at, favorite)
- [ ] Tambah tabel `video_products` (id, name, product_photos_json, category, price, benefits_json, problem, target_audience, cta, format, duration_sec, language, narrator_voice, narration_format, visual_style, presenter_id, background_id, script_json, scenes_json, status, output_path, created_at, updated_at)
- [ ] Migrasi aditif user_version 25→26
- [ ] Test migrasi di DB lokal

### Task 1.2: File structure & protokol
- [ ] Buat folder global `presenter-assets/`, `product-assets/`, `background-assets/`, `video-products/`
- [ ] Tambah protokol `studio://presenterlib/`, `studio://prodlib/`, `studio://bglib/` di main process
- [ ] Tambah 10 template background di `assets/backgrounds/` (placeholder dulu, nanti diganti gambar real)
- [ ] Test akses file via protokol

### Task 1.3: Constants & types
- [ ] Tambah `PRODUCT_CATEGORIES` (11 kategori)
- [ ] Tambah `PRODUCT_SHOWCASE_STYLES` (12 gaya showcase)
- [ ] Tambah `NARRATION_FORMATS` (6 format: vo, presenter, dialog, asmr, tutorial, review)
- [ ] Tambah `VIDEO_VISUAL_STYLES` (10 gaya: selfie-mirror, unboxing, ugc, product-hero, lifestyle, hands-demo, close-up, pov, flat-lay, split-screen)
- [ ] Tambah `BACKGROUND_CATEGORIES` (5: Indoor, Outdoor, Studio, Abstract, Custom)
- [ ] Tambah `VOICE_CHARACTERISTICS` (6: Casual, Profesional, Energik, Tenang, Hangat, Authoritative)
- [ ] TypeScript types untuk semua tabel baru

---

## Fase 2: Product Sheet Maker (analog Character Sheet)

**Estimasi:** 13 SP

### Task 2.1: Backend Product Assets
- [ ] `src/main/product-assets.ts` — CRUD operations
- [ ] `generateProductSheet(photos, name, category, description, styleId)` — Canvas integration
- [ ] `saveProductAsset(data)` — simpan ke DB + file
- [ ] `listProductAssets()`, `getProductAsset(id)`, `deleteProductAsset(id)`
- [ ] `toggleProductFavorite(id)`, `duplicateProductAsset(id)`
- [ ] IPC handlers `productAssets:*`
- [ ] Preload API `window.api.productAssets.*`
- [ ] Progress event `event:productAssets`

### Task 2.2: UI Buat Sheet Produk
- [x] `src/renderer/src/pages/ProductSheetMaker.tsx` — parent dengan 2 tab
- [x] Tab "Buat Sheet Produk" — form upload 1–8 foto + nama + kategori + deskripsi + template picker
- [x] Upload drag/drop + reorder foto (max 8)
- [x] Grid `PRODUCT_SHOWCASE_STYLES` (12 gaya showcase)
- [x] Tombol Generate + progress + preview hasil
- [x] Status basi bila input berubah setelah generate
- [x] Tombol Simpan ke Asset Produk (disabled bila belum generate atau nama kosong)

### Task 2.3: UI Asset Produk
- [x] Tab "Asset Produk" — grid card
- [x] Card: cover sheet, nama, badge kategori, badge template, waktu
- [x] Search nama + filter kategori (dropdown)
- [x] Menu titik tiga: Lihat detail, Favorit, Download, Ganti nama, Hapus
- [x] Detail modal: preview sheet, foto sumber, metadata, Generate ulang, Duplikat, Hapus
- [x] Favorit pin atas

### Task 2.4: Canvas integration untuk Product Sheet
- [x] Update Canvas prompt untuk showcase produk (bukan karakter)
- [x] Tentukan output: sheet 16:9 composite showcase (fleksibel per template)
- [ ] Test generate live dengan berbagai template — butuh Canvas tersambung + foto produk
- [x] Guard: produk tidak berubah bentuk/warna/logo (prompt reference identity)

Catatan: jalur Canvas sudah di-wire (`canvas.canvasImage`, queue `canvas`), tetapi generate live belum dijalankan.

### Task 2.5: Test Product Sheet Maker
- [x] Contract test `scripts/product-assets-test.cjs` — DB migrations copy 25→29, wiring IPC/preload/API, UI markers
- [ ] Test live upload 1–8 foto produk
- [ ] Test live generate dengan 3 template berbeda
- [ ] Test live simpan ke Asset Produk
- [ ] Test live search + filter kategori
- [ ] Test live favorit, download, duplikat, hapus
- [ ] Test live regenerate dari detail modal

---

## Fase 3: Asset Presenter (orang untuk video)

**Estimasi:** 8 SP

### Task 3.1: Backend Presenter Assets
- [x] `src/main/presenter-assets.ts` — CRUD operations
- [x] `generatePresenterSheet(photos, name, description)` — Canvas integration (sheet + portrait)
- [x] `savePresenterAsset(data)` — simpan ke DB + file
- [x] `listPresenterAssets()`, `getPresenterAsset(id)`, `removePresenterAsset(id)`
- [x] `togglePresenterFavorite(id)`, rename, duplicate, download sheet + portrait
- [x] IPC handlers `presenterAssets:*`
- [x] Preload API `window.api.presenterAssets.*`
- [x] Progress event `event:presenterAssets`

### Task 3.2: UI Asset Presenter
- [x] Lokasi: menu terpisah di TOOLS (bukan tab Character Sheet Maker)
- [x] Form upload 1–5 foto + nama + deskripsi + karakteristik suara
- [x] Generate sheet presenter (Canvas)
- [x] Grid library: card foto presenter, nama, badge suara, waktu
- [x] Search + filter karakteristik suara
- [x] Detail modal: preview, foto sumber, Generate ulang, Duplikat, Favorit, Ganti nama, Download, Hapus

### Task 3.3: Canvas integration untuk Presenter
- [x] Update Canvas prompt untuk foto orang realistic (bukan karakter stylized)
- [x] Output: sheet 9 panel + portrait 1:1 (pola sama Character Sheet)
- [ ] Test generate live dengan foto orang berbeda — butuh Canvas tersambung + foto asli

### Task 3.4: Test Asset Presenter
- [x] Contract test `scripts/presenter-assets-test.cjs` — schema DB, wiring IPC/preload/API, UI/route/sidebar
- [ ] Test live upload foto presenter
- [ ] Test live generate sheet presenter
- [ ] Test live simpan + list + detail
- [ ] Test live favorit, duplikat, hapus

---

## Fase 4: Asset Background (latar video)

**Estimasi:** 5 SP

### Task 4.1: Backend Background Assets
- [x] `src/main/background-assets.ts` — seeding template + CRUD
- [x] `uploadBackground(dataUrl, name, category)` — upload user background (resize maks 1920, JPEG 90)
- [x] `listBackgroundAssets()` — return user uploads + built-in templates
- [x] `getBackgroundAsset(id)`, `removeBackgroundAsset(id)` (template bawaan ditolak)
- [x] `toggleBackgroundFavorite(id)`
- [x] `getBackgroundTemplates()` — return 10 built-in template
- [x] IPC handlers `backgroundAssets:*`
- [x] Preload API `window.api.backgroundAssets.*`

### Task 4.2: Template backgrounds
- [x] Siapkan 10 gambar background template JPG 1080×1920 di `resources/backgrounds/`
- [x] Nama file: `kamar-aesthetic.jpg`, `studio-putih.jpg`, dll; `ensureBackgroundTemplates()` menyalin ke userData dan seed DB
- [x] Metadata built-in (id `tpl-*`, nama, kategori, `is_template=1`); `extraResources` electron-builder ditambah
- Catatan: gambar template saat ini placeholder abstrak (gradasi/bokeh); siap diganti foto real tanpa ubah kode.

### Task 4.3: UI Asset Background
- [x] Lokasi: modal picker langsung (`BackgroundPicker.tsx`, tanpa menu sidebar)
- [x] Form upload background + nama + kategori
- [x] Grid library: thumbnail bg, nama, badge kategori/template/favorit, waktu
- [x] Tab "Template" dan "Background saya"
- [x] Search + filter kategori
- [x] Detail modal: preview, Favorit (semua), Download, Hapus (user uploads)
- [x] Entri uji di halaman Video Product placeholder (tombol Pilih background)

### Task 4.4: Test Asset Background
- [x] Contract test `scripts/background-assets-test.cjs` — DB schema, 10 file template, wiring, UI markers
- [ ] Test live upload background
- [ ] Test live list template + user uploads
- [ ] Test live filter + search
- [ ] Test live favorit, download, hapus

---

## Fase 5: Video Product — Step Produk (MVP pertama)

**Estimasi:** 13 SP

### Task 5.1: Backend Video Product CRUD
- [x] `src/main/video-product.ts` — CRUD + folder project `userData/video-products/<id>/`
- [x] `createVideoProduct()` — draft project default (9:16, 30 detik, CTA keranjang kuning)
- [x] `updateVideoProduct(id, patch)` — update field info produk, setting video, presenter/background
- [x] `listVideoProducts()`, `getVideoProduct(id)`, `removeVideoProduct(id)`
- [x] `duplicateVideoProduct(id)` — salin row + folder project
- [x] Foto produk: `addVideoProductPhotos` (maks 8, resize 1600 JPEG), `removeVideoProductPhoto`, `promoteVideoProductPhoto`, `setVideoProductPhotosFromAsset`
- [x] IPC handlers `videoProduct:*`
- [x] Preload API `window.api.videoProduct.*`
- [x] Protocol `studio://vprod` untuk file project

### Task 5.2: UI Dashboard Video Product
- [x] Dashboard di `src/renderer/src/pages/Product.tsx` (route `product`) + workspace `src/renderer/src/pages/video-product/VideoProductPage.tsx` (route `videoproduct`)
- [x] Header: title + tagline + tombol "+ Buat video product"
- [x] Grid card project: thumbnail foto utama, nama, status, format, durasi, waktu
- [x] Menu titik tiga: Buka, Duplikat, Ganti nama, Hapus
- [x] Route `videoproduct` dengan id di router; sidebar item "Video Product" aktif
- [x] Pencarian nama video + empty state

### Task 5.3: UI Step Produk — layout 3 kolom
- [x] `src/renderer/src/pages/video-product/ProductStep.tsx`
- [x] Kolom kiri: upload 1–8 foto produk (drag & drop, utama, hapus) + tombol "Ambil dari Asset Produk"
- [x] Kolom tengah: form info produk (nama, kategori, harga, keunggulan, masalah, target, CTA) + setting video (format, durasi, bahasa, suara)
- [x] Kolom kanan: Gaya Video (format narasi, gaya visual, presenter, background) + sticky
- [x] Tombol "Simpan produk" + "Lanjut ke naskah" (validasi nama/kategori/foto)
- [x] Stepper 5 tahap; tahap Naskah–Render masih placeholder menuju fase berikutnya

### Task 5.4: Picker "Ambil dari Asset Produk"
- [x] Modal picker Asset Produk (`ProductPicker.tsx`)
- [x] Grid card produk (sheet, nama, kategori)
- [x] Search + filter kategori
- [x] Pilih produk → copy foto produk ke project
- [x] Konfirmasi bila sudah ada foto

### Task 5.5: Picker "Pilih Presenter"
- [x] Modal picker Asset Presenter (`PresenterPicker.tsx`)
- [x] Grid card presenter (foto/sheet, nama, suara)
- [x] Search + filter karakteristik suara
- [x] Pilih presenter → assign + simpan ke project
- [x] Shortcut "Buat presenter baru" membuka menu Asset Presenter (generate sheet tetap di menu terpisah, bukan inline di modal)

### Task 5.6: Picker "Pilih Background"
- [x] Modal picker Asset Background (`BackgroundPicker.tsx` dipakai ulang)
- [x] Tab "Template" (10 built-in) dan "Background saya"
- [x] Grid card background
- [x] Pilih background → assign + simpan ke project
- [x] Upload background baru tersedia inline di picker

### Task 5.7: Test Step Produk
- [x] Contract test `scripts/video-product-test.cjs` — schema, wiring, dashboard/step/picker markers
- [ ] Test live buat project + buka workspace lewat tombol Buat video product
- [ ] Test live upload foto produk manual + utama + hapus
- [ ] Test live ambil dari Asset Produk + konfirmasi ganti foto
- [ ] Test live isi form info produk + simpan
- [ ] Test live pilih format narasi + gaya visual + presenter + background
- [ ] Test live duplikat, ganti nama, hapus project

---

## Fase 6: Video Product — Step Naskah

**Estimasi:** 8 SP

### Task 6.1: Backend generate script
- [x] `generateVideoProductScript(projectId, options)` — LLM generate script affiliate via `generateJson`
- [x] Prompt template 5 blok: hook, masalah, solusi, bukti, CTA (`SCRIPT_SCHEMA`)
- [x] Input: info produk + format narasi + gaya visual + durasi + bahasa + CTA
- [x] Output: `script_json` (5 blok editable + estimated_sec + tone + generated_at); status `script-ready`
- [x] Opsi: full/regenerate, hook (schema terpisah, blok lain dipertahankan), soft, hard, short, urgency, no-medical, tone
- [x] `saveVideoProductScript(projectId, script)` untuk simpan editan manual
- [x] Guard klaim berbahaya: instruksi prompt + hint regex di UI (bukan validasi otomatis)

### Task 6.2: UI Step Naskah — layout 3 kolom
- [x] `src/renderer/src/pages/video-product/ScriptStep.tsx`
- [x] Kolom kiri: brief read-only (produk, foto, kategori, harga, keunggulan, masalah, target, format, gaya, durasi, CTA)
- [x] Kolom tengah: 5 blok editable (Hook, Masalah, Solusi, Bukti, CTA) + hitung kata/estimasi durasi + peringatan klaim
- [x] Kolom kanan: opsi naskah (Buat ulang hook, pilih gaya bahasa + Ubah gaya, soft/hard selling, lebih singkat, urgency, hindari klaim medis)
- [x] Tombol "Buat naskah" / "Buat ulang naskah", "Simpan naskah", "Lanjut ke storyboard"
- [x] Stepper aktif sampai Naskah; buka project berstatus `script-ready` langsung ke Step Naskah

### Task 6.3: Test Step Naskah
- [x] Contract test `scripts/video-script-test.cjs` — tipe, schema, wiring IPC/preload/API, marker UI
- [ ] Test live generate naskah dari data produk (butuh kredensial LLM; belum dijalankan)
- [ ] Test live edit blok naskah + simpan
- [ ] Test live buat ulang hook
- [ ] Test live ubah gaya bahasa + opsi soft/hard/short/urgency/no-medical
- [ ] Test live peringatan klaim berbahaya
- [ ] Test live navigasi Step Produk → Naskah → simpan

### Catatan referensi gaya visual (Fase 7)
- Referensi Threads `@inisial_ands` (faceless unboxing playful, 5 scene 9:16 10 detik, prompt storyboard sheet di balasan; hasil akhir dibuat per scene via Google Flow). Jadi kandidat preset "Faceless Unboxing Playful" + acuan prompt visual di Fase Storyboard, bukan pengganti gaya yang sudah ada.

---

## Fase 7: Video Product — Step Storyboard

**Estimasi:** 8 SP

### Task 7.1: Backend generate storyboard
- [x] `generateVideoProductStoryboard(projectId)` — LLM generate scene plan via `generateJson` + schema `VIDEO_SCRIPT_SCHEMA`
- [x] Input: script + gaya visual + durasi + info produk + format narasi
- [x] Output: `scenes_json` (3–10 scene; durasi dinormalisasi tepat ke durasi project; status `storyboard-ready`)
- [x] Default scene count: 15s→3–4, 30s→5–6, 45s→6–8, 60s→8–10
- [x] Jenis scene: product-hero, close-up, cara-pakai, before-after, masalah, benefit, lifestyle, cta
- [x] Referensi produk terkunci (foto produk asli jadi referensi wajib); `product_photo` per scene
- [x] `saveVideoProductStoryboard(projectId, storyboard)` — simpan edit scene
- [x] `generateVideoProductSceneImage(projectId, sceneId)` — Canvas + ref foto produk/background/presenter (presenter tidak dipakai untuk gaya faceless)
- [x] Gaya visual baru `faceless-unboxing` (Faceless Unboxing) dari referensi Threads

### Task 7.2: UI Step Storyboard
- [x] `src/renderer/src/pages/video-product/StoryboardStep.tsx`
- [x] Reuse layout Storyboard yang sekarang (roster + inspector), full-height work area
- [x] Card scene: nomor, durasi, tipe scene, foto produk/gambar, narasi, teks overlay, status
- [x] Inspector: preview, narasi, teks overlay, foto produk acuan, prompt visual, tipe scene, durasi, generate gambar per scene manual
- [x] Tombol generate gambar per scene + "Pakai foto produk" untuk melepas gambar AI; generate tidak otomatis
- [x] Footer total durasi + validasi mismatch + Simpan storyboard + "Lanjut ke editor"
- [x] Workspace Video Product dirapikan full width ala menu Cerita: header 3 kolom, tab 1 Produk–2 Naskah–3 Storyboard–4 Editor, badge Canvas, tombol Render di kanan atas (placeholder menuju Fase 8)

### Task 7.3: Test Step Storyboard
- [x] Contract test `scripts/video-storyboard-test.cjs` — tipe, schema, wiring IPC/preload/API, marker UI workspace + storyboard
- [ ] Test live generate storyboard dari naskah (butuh kredensial LLM; belum dijalankan)
- [ ] Test live edit scene + simpan
- [ ] Test live ubah foto produk per scene
- [ ] Test live generate gambar scene (butuh Canvas + kredit; belum dijalankan)
- [ ] Test live navigasi tab 1–4 + Layout full width + tombol Render

---

## Fase 8: Video Product — Step Editor & Render

**Estimasi:** 13 SP

### Task 8.1: UI Step Editor
- [x] `src/renderer/src/pages/video-product/EditorStep.tsx`
- [x] Layout 3 kolom ala editor Cerita: rail tab 84px + preview + inspector 360px + strip scene bawah
- [x] Panel Audio: narator AI on/off, suara dari Step Produk, volume, musik (picker file), volume, fade
- [x] Panel Caption: aktif/nonaktif, gaya basic/bold/boxed, ukuran, warna, warna highlight, highlight kata, posisi
- [x] Panel Overlay: headline, harga, badge promo
- [x] Panel Product CTA: teks, posisi, durasi tampil, gaya pill/banner/bold
- [x] Autosave pengaturan editor ke `editor.json` per project
- [x] Tombol "Lanjut ke render" (buka panel render) + tab Render header

### Task 8.2: Panel Render (dipicu tombol Render di kanan atas)
- [x] Tidak ada tab Render terpisah; tab workspace hanya 1 Produk–2 Naskah–3 Storyboard–4 Editor
- [x] Tombol Render di kanan atas membuka modal `RenderModal`; tombol "Lanjut ke render" di Editor juga membuka modal yang sama
- [x] Panel render: format/durasi/scene, resolusi 720p/1080p, fps 24/30, nama file (default nama-produk-angle-01.mp4)
- [x] Tombol "Render MP4"/"Render ulang"
- [x] Progress render: preparing → audio → scene → captions → encode → done (% dan pesan)
- [x] Setelah selesai: preview video, Putar video, Buka folder, Unduh MP4, Render ulang, Buat versi lain
- Catatan: folder output tetap folder project (`userData/video-products/<id>/`), belum ada pilihan folder eksternal; Unduh MP4 memakai dialog simpan.

### Task 8.3: Backend render engine
- [x] `renderVideoProduct(projectId, options, onProgress)` di `src/main/video-product-render.ts`
- [x] Pipeline FFmpeg sendiri (tidak reuse langsung exporter Motion karena terikat ProjectBundle): Gemini TTS per scene + cache WAV, encode scene H.264/AAC, concat, caption/overlay/CTA via ASS libass, musik + amix/fade
- [x] Progress event `event:videoProductRender` + requestId
- [x] Output MP4 di `video-products/<id>/<nama-file>.mp4`; DB `output_path`, status `rendered`
- [x] `getVideoProductEditorSettings`/`saveVideoProductEditorSettings` via `editor.json`, `pickVideoProductMusic`
- [x] FFmpeg build sudah dicek punya filter ass/drawtext/amix/concat

### Task 8.4: Test Step Editor & Render
- [x] Contract test `scripts/video-editor-test.cjs` — tipe, setting editor, pipeline render, event IPC/preload/API, marker UI Editor & RenderModal
- [ ] Test live atur audio, caption, overlay, CTA
- [ ] Test live render MP4 (720p/1080p, 24/30 fps)
- [ ] Test live progress render
- [ ] Test live putar video hasil + buka folder + unduh
- [ ] Test live buat versi lain (duplikasi)

---

## Fase 9: Polish & Integration

**Estimasi:** 8 SP

### Task 9.1: Sidebar & routing
- [ ] Tambah menu "Product Sheet Maker" di sidebar (group TOOLS)
- [ ] Tambah menu "Video Product" di sidebar (group TOOLS)
- [ ] Update `DashboardLayout` untuk section="product-sheet" dan section="video-product"
- [ ] Route `/product-sheet-maker`, `/video-product`, `/video-product/:id`

### Task 9.2: Preset kombinasi (optional)
- [ ] Halaman awal Video Product: grid preset template kombinasi (10 preset)
- [ ] Preset: Review Jujur, Unboxing, Product Hero, Tutorial, ASMR, Problem→Solution, POV, Lifestyle, Hard Selling, Dialog
- [ ] Tombol "Kustom sendiri" → form 3 kolom penuh

### Task 9.3: Guard & validation
- [ ] Validasi foto produk wajib sebelum lanjut ke naskah
- [ ] Validasi nama produk wajib
- [ ] Guard klaim berbahaya di naskah (hint UI)
- [ ] Validasi presenter wajib bila format = Presenter/Dialog
- [ ] Validasi background wajib

### Task 9.4: Documentation
- [ ] Update PRD dengan keputusan final (lokasi Asset Presenter, Asset Background, preset, scope fase pertama)
- [ ] Screenshot UI untuk dokumentasi
- [ ] Video demo alur end-to-end

### Task 9.5: Test end-to-end
- [ ] Test alur lengkap: upload foto produk → generate sheet → simpan Asset Produk → buat Video Product → ambil dari Asset Produk → generate naskah → generate storyboard → editor → render MP4
- [ ] Test dengan berbagai kombinasi (VO+Product Hero, Presenter+UGC, Dialog+Split Screen)
- [ ] Test dengan 15s, 30s, 45s, 60s
- [ ] Test dengan format 9:16, 1:1, 16:9

---

## KEPUTUSAN FINAL (1 Jan 2027)

✅ Semua keputusan sudah diambil:

1. **Asset Presenter:** tab ketiga di Character Sheet Maker
2. **Asset Background:** modal picker langsung
3. **Preset kombinasi:** preset di halaman awal Video Product
4. **Scope fase pertama:** **langsung lengkap dengan Presenter** (Opsi B)
5. **Template showcase produk:** 12 gaya
6. **Output Canvas untuk produk:** flexible

**Catatan implementasi:**
- Fase 1–9 semua aktif (tidak ada fase yang diskip)
- Fase 3 (Asset Presenter) dikerjakan penuh dengan Canvas integration
- Sambil berjalan akan direview untuk perbaikan

---

## ESTIMASI EFFORT

| Fase | Task Count | Estimasi (story points) |
|------|-----------|-------------------------|
| Fase 1: Fondasi & Database | 3 | 5 SP |
| Fase 2: Product Sheet Maker | 5 | 13 SP |
| Fase 3: Asset Presenter | 4 | 8 SP |
| Fase 4: Asset Background | 4 | 5 SP |
| Fase 5: Video Product Step Produk | 7 | 13 SP |
| Fase 6: Step Naskah | 3 | 8 SP |
| Fase 7: Step Storyboard | 3 | 8 SP |
| Fase 8: Step Editor & Render | 4 | 13 SP |
| Fase 9: Polish & Integration | 5 | 8 SP |
| **TOTAL** | **38 tasks** | **81 SP** |

**Catatan:** 1 SP ≈ 1–2 jam kerja ideal (tanpa blocker). Total estimasi kasar: 80–160 jam kerja.

**Dependencies:**
- Fase 1–4 bisa paralel (fondasi + 3 asset makers)
- Fase 5–8 sequential (Video Product step by step)
- Fase 9 paralel dengan testing

**Jalur kritis:** Fase 1 → Fase 2/3/4 → Fase 5 → Fase 6 → Fase 7 → Fase 8 → Fase 9

**MVP minimum:** Fase 1 + Fase 2 + Fase 5 (Product Sheet + Video Product Step Produk saja, tanpa Presenter/Background) = ~30 SP (~30–60 jam).
