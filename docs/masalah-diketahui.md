# Masalah yang diketahui dan ide pengembangan

## Sudah diperbaiki (jangan dicari lagi)

- **Narasi gagal `spawn EFTYPE`** (18 Des 2026): `node_modules/ffmpeg-static/ffmpeg.exe` rusak/kepotong.
  Diperbaiki dengan `node install.js` di folder itu; sekarang `narration.ts` memberi pesan yang menyebut
  cara memperbaikinya. Bila muncul lagi setelah clone ulang, ulangi langkah tersebut.
- **Extension "Belum tersambung" padahal tab Canvas terbuka**: service worker MV3 mati saat idle. Diganti
  `chrome.alarms` + ping/pong (pola sama dengan referensi).
- **App Canvas hasil publish tidak punya `bqCanvas`**: script hasil paste tidak bisa di-parse (stub
  `callInteractions` nyangkut). Verifikasi tiap publish dengan `node --check` pada HTML dari link share.

## Masalah terbuka

| Masalah | Keterangan | Petunjuk |
|---|---|---|
| Gerak kamera di atas **video** bergetar di **pratinjau** | Hasil ekspor sudah halus; yang bergetar hanya pratinjau editor. Overlay hardware sudah dimatikan dan opasitasnya 0,999, tapi pemilik aplikasi masih melihat getaran (kartu grafis NVIDIA). | Kemungkinan lain: konten video 24 fps vs transform 60 fps, atau compositor. Ide: gambar frame video ke `<canvas>` dan terapkan transform di canvas, atau putar pratinjau dari frame yang sudah diskalakan. |
| Belum ada undo/redo | Hapus overlay, caption, atau suara langsung terjadi (hapus klip ada konfirmasi). | Undo bisa dibuat di store renderer (riwayat snapshot) + IPC untuk aksi di main (split, setWords). |
| Whisper hanya untuk Windows | Biner yang disertakan hanya `whisper-cli.exe`. Di macOS, narasi baru otomatis kembali ke waktu perkiraan (`whisperTimes` menangkap error-nya), tapi tombol sinkron caption akan error. | Tambahkan biner whisper.cpp macOS, pilih sesuai `process.platform` di `cliPath()` (`whisper.ts`), dan sembunyikan fitur ini kalau binernya tidak ada. |
| Installer hanya Windows | `npm run dist` menghasilkan NSIS Windows. | Tambahkan target `mac` di `electron-builder.yml` (perlu sertifikat untuk distribusi). |
| Rekam ulang narasi mereset durasi | Durasi klip dan potongan suara manual kembali mengikuti suara baru. | Disengaja; bisa ditambah opsi "pertahankan durasi". |
| Sinkron Whisper menimpa edit caption manual | `syncCaptions` menulis ulang `meta.words` dari naskah, jadi teks caption yang diedit tangan kembali ke naskah. Ini terjadi pada mode "semua klip", dan pada klip yang memang perlu disinkronkan. | Lewati klip dengan `meta.editedWords`, atau tanya pengguna dulu. |
| Riwayat versi aset setelah split | Bagian kedua memakai gambar/video milik klip asal; riwayat versinya ada di klip asal. | Salin baris aset untuk klip baru kalau riwayat per bagian diperlukan. |
| Caption sulit digeser utuh | Potongan caption berdempetan, jadi menyeret badannya sering tidak punya ruang. | Tarik tepinya; atau izinkan geser yang ikut mendorong potongan tetangga. |
| Ejaan TEKS di gambar Tipografi belum dijamin | Model gambar bisa salah mengeja atau mengubah tipografi walau prompt mengutip frasa persis; typecheck dan prompt test tidak membuktikan hasil visual. | Periksa gambar setelah generate live; bila ejaannya salah, ubah TEKS atau generate ulang sebelum ekspor final. |
| Banner Tipografi kompatibilitas lama hanya Poppins (Latin) | `Poppins-ExtraBold.ttf` dipakai hanya untuk aset lama yang prompt-nya memuat marker banner lawas; font tidak punya glyph non-Latin lengkap. | Aset baru meminta model menanamkan teks; dukungan overlay non-Latin hanya perlu jika kompatibilitas aset lama diperluas. |
| Aset Tipografi lama tidak otomatis diberi TEKS | Migrasi 16 mengisi `display_text` kosong; overlay hanya muncul untuk aset lama yang prompt-nya menandai banner lawas, bukan untuk semua gambar lama. | Isi **Teks di gambar** lalu generate ulang untuk membuat gambar baru dengan lettering tertanam. |
| Lettering Tipografi di kartu storyboard kecil | Bitmap sudah berisi lettering, tetapi ukuran kartu grid bisa membuatnya sulit dibaca. | Gunakan pratinjau besar di panel kanan dan editor untuk memeriksa hasil. |

| Canvas Gemini menampilkan gambar kecil di tab-nya | Panggilan dari ekstensi tidak memperbesar pratinjau; hasil di app sudah benar. Kosmetik, diparkir oleh Ardan. | Kalau perlu: tampilkan thumbnail besar dari `catatSukses` di app Canvas. |
| Naskah lewat Canvas bisa keluar bentuk lain | `bqCanvas.text` hanya punya toggle `schema: boolean`; skema ditempel di prompt. Mitigasi: validasi `required` + retry sekali + pesan memuat potongan balasan. | Kalau sering meleset: kirim objek skema native ke `bqCanvas` (perlu ubahan di app Gemini Canvas). |
| Gambar proyek lama belum lengkap | "Kisah Nyata Kelahiran iPhone" 29/33 klip tanpa gambar; "Kenapa Hujan Itu Air?" 4/11. | Generate bertahap (batas harian Canvas), utamakan proyek yang mau dipakai. |

## Ide pengembangan

- Undo/redo dan riwayat versi per klip di editor.
- Ekspor langsung ke YouTube (OAuth) dengan judul dan deskripsi dari naskah.
- Template intro/outro dan watermark tersimpan per channel.
- Pilihan TTS lokal (tanpa API) untuk pengguna tanpa kunci.
- Dukungan macOS penuh (Whisper, installer).
- Unit test untuk modul `src/shared/` (caption, timeline, motion) dengan Vitest.
