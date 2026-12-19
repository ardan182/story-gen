# Layanan AI dan kunci API

Semua panggilan ke layanan luar dilakukan di **proses utama** (`src/main/services/`). Renderer tidak pernah
memegang kunci API.

## Kunci API (BYOK)

Pengguna memasukkan kuncinya sendiri di **Pengaturan › Layanan AI dan kunci**.

- Disimpan di tabel `secrets` setelah dienkripsi dengan Electron `safeStorage`. Di Windows ini memakai DPAPI,
  terikat ke akun Windows pengguna, jadi salinan `studio.db` di komputer lain tidak bisa membuka kuncinya.
- Kunci kriptonya dibuat saat startup (`warmUpEncryption`) supaya tidak hilang kalau aplikasi ditutup paksa tepat
  setelah menyimpan kunci pertama.
- `requireSecret(provider)` melempar error berbahasa Indonesia kalau kunci belum ada.
- `revealSecret` hanya dipanggil tombol "tampilkan kunci" di Pengaturan.
- **Jangan pernah** menulis kunci ke log, pesan error, file, URL, atau mengirimnya ke layanan lain.

| Penyedia (`ApiProvider`) | Dipakai untuk |
|---|---|
| `gemini` | LLM (naskah/visual) dan Gemini TTS |
| `elevenlabs` | TTS |
| `openrouter`, `groq`, `custom` | LLM lewat API kompatibel OpenAI |

## LLM (`services/llm.ts`, `services/gemini.ts`)

- `generateJson({ system, prompt, schema, name })` memanggil penyedia aktif (`settings.llmProvider` +
  `llmModels[provider]`).
  - Gemini: `@google/genai` dengan `responseJsonSchema` (dan cadangan: skema ditulis di system instruction).
  - Lainnya: `/chat/completions`, dicoba berurutan `json_schema` (strict) → `json_object` → teks biasa, lalu JSON
    diambil dari teks (`extractJson`) untuk model yang tidak mendukung structured output.
- `listModels(source)`: daftar model live dari penyedia, dicache di tabel `cache` dan disegarkan saat basi.
- **Menambah penyedia LLM baru** yang kompatibel OpenAI: tambahkan ke `LlmProvider` dan `ApiProvider`
  (`types.ts`), `LLM_PROVIDERS` (`shared/models.ts`), konfigurasi base URL di `llm.ts`, dan `DEFAULT_SETTINGS.llmModels`.

## TTS

| Penyedia | File | Catatan |
|---|---|---|
| Gemini TTS | `services/gemini.ts` | PCM 24 kHz → WAV; daftar suara dari Voice Library (`listVoices`, cache 24 jam) dengan cadangan statis di `shared/models.ts`; contoh suara bawaan di `renderer/src/assets/voices` |
| ElevenLabs | `services/elevenlabs.ts` | memakai endpoint with-timestamps untuk waktu per kata; tag `<...>` diubah ke `[tag]` untuk model v3, atau ke `<break>` untuk model lama (`toElevenLabsText`) |

Narasi selalu dibuat satu rekaman utuh lalu dipotong. Lihat [alur-produksi.md](alur-produksi.md#4-narasi-srcmainnarrationts).

## Gambar dan video (Canvas Gemini lewat Chrome)

Gambar klip dan lembar karakter tidak memakai kunci API. Aplikasi menjadi server WebSocket lokal di
`127.0.0.1:47700` (`src/main/canvas.ts`), lalu ekstensi Chrome **"Mesin Video Gen"** yang terbuka di tab app
Canvas Gemini memanggil `window.bqCanvas` dan mengembalikan gambar. Semua pemakaian memakai akun Google
pengguna sendiri.

- `canvasImage(prompt, aspect, refs)` mengirim `refs` berupa daftar `{ name, dataUrl }`; `generation.ts`
  mengubah lembar karakter yang tersimpan menjadi data URL dan menunggu job lembar karakter selesai dulu.
- Job gambar dan lembar karakter memakai provider `gemini` dan antrean `canvas` dengan batas 1 job sekaligus.
- Tidak ada pilihan model gambar/video dan tidak ada perkiraan kredit di UI: model gambar dipin di app Canvas
  (`gemini-3.1-flash-image`), dan hasil yang tersimpan mencatat model yang dilaporkan Canvas.
- Error sesi/401 dicoba ulang sampai 3 kali dengan jeda yang makin panjang. Error yang mengandung `limit` atau
  `quota` memicu jeda eksponensial sebelum permintaan berikutnya: 30 menit, 1 jam, 2 jam, maksimal 4 jam.
- Status koneksi ekstensi dan tombol **Buka tab Canvas** ada di Pengaturan › Gambar dan video serta langkah
  Ide cerita (`canvas:status`, `canvas:focusTab`, event `event:canvas`).
- **Video AI belum tersedia.** `generateClipVideo` dan `generateMissingVideos` melempar pesan yang jelas;
  sumber video berikutnya (Nexa/Muse/Flow) belum disambungkan. Sementara itu gerak kamera dirender gratis di
  komputer.

## Whisper lokal (`src/main/whisper.ts`)

- Biner: `resources/whisper/whisper-cli.exe` + DLL (whisper.cpp, lisensi MIT). Saat ini hanya untuk Windows.
- Model: `ggml-small.bin` dari Hugging Face (`ggerganov/whisper.cpp`), diunduh di Pengaturan, bisa dijeda dan
  dilanjutkan (HTTP Range), lalu dicek SHA-256. Untuk pengembangan, `STUDIO_WHISPER_URL` bisa menunjuk salinan lokal.
- Dijalankan di antrean `whisper` (satu per satu). Detail argumennya di [alur-produksi.md](alur-produksi.md#5-caption-akurat-whisper-lokal).

## YouTube (halaman About)

Video tutorial diputar lewat iframe `https://www.youtube.com/embed/<id>`. Sejak 2025 YouTube mewajibkan pemutar
embed mengirim identitas lewat header HTTP Referer (tanpa itu: Error 153). Aplikasi yang memuat halaman dari
`file://` tidak mengirim Referer, jadi `identifyToYouTube()` (`src/main/index.ts`) menambahkan
`Referer: https://id.bangtutorial.pabrikcerita/` (ID aplikasi) hanya untuk permintaan embed. Iframe tanpa
autoplay, supaya putaran dari pengguna terhitung sebagai view.

## Membuka tautan

`app:openExternal` hanya menerima URL `https://` dan membukanya di browser bawaan. Pakai ini untuk semua tautan
ke luar (dokumentasi penyedia, channel YouTube, Suno, dan lainnya).

## Naskah lewat Canvas

Bila `canvasStory` (Pengaturan > Gambar dan video, default nyala) dan ekstensi tersambung, `generateJson` di `services/llm.ts` memakai `canvasText(prompt, { system, schema: true, maxTokens })` lebih dulu; naskah, rencana visual, dan prompt musik tidak memakai kunci API. Bila Canvas gagal dan kunci penyusun cerita tersimpan, permintaan jatuh ke provider LLM; bila tidak ada kunci, pesan error menyebut Canvas.

## Bridge dan service worker

Ekstensi menjaga sambungan dengan `chrome.alarms` (`mvg-connect`, 0,5 menit) plus `onInstalled`/`onStartup`, bukan `setInterval` (mati bersama service worker MV3). Ekstensi mengirim `{type:'ping'}` tiap 20 detik dan `canvas.ts` membalas `{type:'pong'}`.
