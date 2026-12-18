# opencode — Pabrik Cerita

Baca `docs/PRD.md` lebih dulu. Itu sumber kebenaran status produk: apa yang sudah jadi, apa yang belum,
urutan backlog, risiko, dan definisi selesai. Kalau isi dokumen lain bertentangan dengan PRD, PRD menang.

## Aturan wajib

- Mulai setiap tugas dengan mode **plan** (read-only). Jangan menulis file sebelum Ardan memberi aba-aba build.
- Jangan pernah memakai `--auto` / auto-approve.
- Sebelum mengubah kode: baca `AGENTS.md` + dokumen topik di `docs/` yang relevan.
- Selesai: `npm run typecheck` dan `npm run build` harus bersih. Tidak ada framework unit test.
- Perbarui bagian **2. Status saat ini** di `docs/PRD.md` setelah pekerjaan selesai.

## Hal yang tidak boleh diubah tanpa keputusan tertulis

- Nama produk: **Pabrik Cerita** (`pabrik-cerita`, `id.bangtutorial.pabrikcerita`).
- Nama global app Canvas: **`bqCanvas`**; endpoint `…/v1beta/models/{model}:generateContent?key=…`;
  model gambar `gemini-3.1-flash-image`, teks `gemini-3-flash-preview`.
- Port WebSocket aplikasi: **47700** (jangan 47613 milik PLANET STORY).
- Atribusi "Bang Tutorial" (author, channel) dipertahankan.

## Konteks singkat

Alur: Ide → Naskah → Storyboard → Editor → ekspor MP4.
Higgsfield **dihapus** dan diganti Canvas Gemini lewat extension Chrome "Mesin Video Gen"
(`D:\_ARDAN\_project\mesin-video-gen`). Lihat `docs/PRD.md` bagian 3.3–3.5 dan 4 (backlog).
