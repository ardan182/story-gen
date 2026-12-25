import type { LlmProvider, StoryCategory } from './types'

export const LLM_PROVIDERS: { id: LlmProvider; name: string; note: string; link: string | null; linkLabel: string }[] = [
  {
    id: 'gemini',
    name: 'Google Gemini',
    note: 'Kunci ini juga dipakai untuk suara narator Gemini TTS.',
    link: 'https://aistudio.google.com/apikey',
    linkLabel: 'Buat kunci di Google AI Studio'
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    note: 'Satu kunci untuk ratusan model dari banyak penyedia, termasuk model gratis.',
    link: 'https://openrouter.ai/settings/keys',
    linkLabel: 'Buat kunci di OpenRouter'
  },
  {
    id: 'groq',
    name: 'Groq',
    note: 'Inferensi sangat cepat untuk model open-source seperti Llama, Qwen, dan GPT-OSS.',
    link: 'https://console.groq.com/keys',
    linkLabel: 'Buat kunci di console Groq'
  },
  {
    id: 'custom',
    name: 'Endpoint custom',
    note: 'Server apa pun yang kompatibel dengan OpenAI API, misalnya Ollama, LM Studio, vLLM, DeepSeek, atau xAI Grok.',
    link: null,
    linkLabel: ''
  }
]

export function llmName(id: LlmProvider): string {
  return LLM_PROVIDERS.find((p) => p.id === id)?.name ?? id
}

/**
 * Gemini 3.8 TTS Voice Library voices that ship with a sample in the app (assets/voices/<id>.mp3). Used
 * when the live voice list cannot be fetched; the tone comes from each sample's persona.
 */
export const GEMINI_LIBRARY_VOICES: { id: string; name: string; tone: string }[] = [
  { id: 'en-us-arlo', name: 'Arlo', tone: 'asisten pribadi' },
  { id: 'en-us-bodi', name: 'Bodi', tone: 'pengajar sastra' },
  { id: 'en-us-brio', name: 'Brio', tone: 'pembaca berita bisnis' },
  { id: 'en-us-cruz', name: 'Cruz', tone: 'penasihat keuangan' },
  { id: 'en-us-daro', name: 'Daro', tone: 'layanan pelanggan, empatik' },
  { id: 'en-us-elio', name: 'Elio', tone: 'formal, resmi' },
  { id: 'en-us-enya', name: 'Enya', tone: 'pemandu teknis' },
  { id: 'en-us-enzo', name: 'Enzo', tone: 'pencerita petualangan' },
  { id: 'en-us-finn', name: 'Finn', tone: 'asisten pribadi' },
  { id: 'en-us-fola', name: 'Fola', tone: 'layanan pelanggan' },
  { id: 'en-us-gero', name: 'Gero', tone: 'hangat, menenangkan' },
  { id: 'en-us-hali', name: 'Hali', tone: 'layanan pelanggan' },
  { id: 'en-us-jett', name: 'Jett', tone: 'pemandu teknis' },
  { id: 'en-us-lora', name: 'Lora', tone: 'concierge elegan' },
  { id: 'en-us-ludo', name: 'Ludo', tone: 'pengajar teknologi' },
  { id: 'en-us-lumi', name: 'Lumi', tone: 'pengajar sastra' },
  { id: 'en-us-mako', name: 'Mako', tone: 'presentasi produk' },
  { id: 'en-us-neno', name: 'Neno', tone: 'lembut, pendengar' },
  { id: 'en-us-nika', name: 'Nika', tone: 'lembut, pendengar' },
  { id: 'en-us-nyla', name: 'Nyla', tone: 'pemandu teknis' },
  { id: 'en-us-rami', name: 'Rami', tone: 'pembaca berita' },
  { id: 'en-us-riko', name: 'Riko', tone: 'pencerita fantasi' },
  { id: 'en-us-rina', name: 'Rina', tone: 'hangat, menenangkan' },
  { id: 'en-us-tari', name: 'Tari', tone: 'tenang, menenangkan' },
  { id: 'en-us-tavi', name: 'Tavi', tone: 'concierge elegan' },
  { id: 'en-us-tova', name: 'Tova', tone: 'formal, resmi' },
  { id: 'en-us-varo', name: 'Varo', tone: 'pengajar matematika' },
  { id: 'en-us-veda', name: 'Veda', tone: 'pembaca berita' },
  { id: 'en-us-zali', name: 'Zali', tone: 'dramatis, fantasi gelap' },
  { id: 'en-us-zeno', name: 'Zeno', tone: 'pembawa acara' }
]

/** Tone of any Gemini voice we know, by id. */
export function geminiVoiceTone(id: string): string | undefined {
  return GEMINI_LIBRARY_VOICES.find((v) => v.id === id)?.tone ?? GEMINI_VOICES.find((v) => v.id === id)?.tone
}

export function geminiVoiceName(id: string): string {
  return GEMINI_LIBRARY_VOICES.find((v) => v.id === id)?.name ?? id
}

/** The 30 classic prebuilt voices. */
export const GEMINI_VOICES: { id: string; tone: string }[] = [
  { id: 'Charon', tone: 'informatif' },
  { id: 'Kore', tone: 'tegas' },
  { id: 'Puck', tone: 'ceria' },
  { id: 'Zephyr', tone: 'cerah' },
  { id: 'Fenrir', tone: 'bersemangat' },
  { id: 'Leda', tone: 'muda' },
  { id: 'Orus', tone: 'tegas' },
  { id: 'Aoede', tone: 'santai' },
  { id: 'Callirrhoe', tone: 'santai' },
  { id: 'Autonoe', tone: 'cerah' },
  { id: 'Enceladus', tone: 'berbisik' },
  { id: 'Iapetus', tone: 'jernih' },
  { id: 'Umbriel', tone: 'santai' },
  { id: 'Algieba', tone: 'halus' },
  { id: 'Despina', tone: 'halus' },
  { id: 'Erinome', tone: 'jernih' },
  { id: 'Algenib', tone: 'serak' },
  { id: 'Rasalgethi', tone: 'informatif' },
  { id: 'Laomedeia', tone: 'ceria' },
  { id: 'Achernar', tone: 'lembut' },
  { id: 'Alnilam', tone: 'tegas' },
  { id: 'Schedar', tone: 'stabil' },
  { id: 'Gacrux', tone: 'dewasa' },
  { id: 'Pulcherrima', tone: 'lugas' },
  { id: 'Achird', tone: 'ramah' },
  { id: 'Zubenelgenubi', tone: 'kasual' },
  { id: 'Vindemiatrix', tone: 'lembut' },
  { id: 'Sadachbia', tone: 'hidup' },
  { id: 'Sadaltager', tone: 'berwawasan' },
  { id: 'Sulafat', tone: 'hangat' }
]

export const LANGUAGES: { code: string; label: string; english: string }[] = [
  { code: 'id', label: 'Indonesia', english: 'Indonesian' },
  { code: 'en', label: 'English', english: 'English' },
  { code: 'ms', label: 'Melayu', english: 'Malay' },
  { code: 'jv', label: 'Jawa', english: 'Javanese' },
  { code: 'su', label: 'Sunda', english: 'Sundanese' },
  { code: 'es', label: 'Español', english: 'Spanish' },
  { code: 'ar', label: 'العربية', english: 'Arabic' }
]

export interface DurationOption {
  sec: number
  label: string
  /** Listed but not pickable yet (shown muted in the Dashboard dropdown). */
  soon?: boolean
}

export const DURATIONS: DurationOption[] = [
  { sec: 30, label: '30 detik' },
  { sec: 60, label: '1 menit' },
  { sec: 90, label: '1.5 menit' },
  { sec: 120, label: '2 menit' },
  { sec: 180, label: '3 menit' },
  { sec: 300, label: '5 menit' },
  { sec: 420, label: '7 menit' },
  { sec: 600, label: '10 menit' },
  { sec: 1200, label: '20 menit', soon: true }
]

/** How many recurring characters a video may have; everyone else is an extra. */
export const MAX_CHARACTERS = 5

/**
 * Target seconds per scene. Scenes are 5 to 10 seconds long (12 to 20 spoken words); 7 is the middle the
 * script and the storyboard both aim at, so one image covers one scene without wasting frames.
 */
export const SCENE_SECONDS = 7

/** Bounds the script writer is held to, in milliseconds of estimated narration. */
export const SCENE_MIN_MS = 5000
export const SCENE_MAX_MS = 10000

/** Roughly one clip every SCENE_SECONDS of narration (at least 3 clips, at most 120). */
export function clipCountFor(durationSec: number, seconds: number = SCENE_SECONDS): number {
  return Math.max(3, Math.min(120, Math.round(durationSec / seconds)))
}


/** Tema cerita di mode Narasi. id sama dengan kategori Planet Story. */
export interface StoryCategoryInfo {
  id: StoryCategory
  name: string
  note: string
  placeholder: string
  suggestions: string[]
  /** Target detik per adegan (dipakai untuk menghitung jumlah klip). */
  sceneSec: number
  /** Durasi bawaan saat proyek baru dibuat, kalau ada. */
  usualSec?: number
}

export const STORY_CATEGORIES: StoryCategoryInfo[] = [
  {
    id: 'story',
    name: 'Cerita Bernarasi',
    note: 'Cerita bersambung dengan tokoh dan alur: legenda, misteri, dongeng, atau kisah sehari-hari yang dibungkus narasi.',
    placeholder: 'Contoh: Legenda gunung yang namanya pantang disebut malam hari…',
    suggestions: [
      'Legenda gunung yang namanya pantang disebut malam hari',
      'Misteri kapal yang hilang di Laut Jawa',
      'Penjaga perpustakaan yang menemukan buku berisi ramalan'
    ],
    sceneSec: 5.5,
    usualSec: 600
  },
  {
    id: 'pov',
    name: 'Video POV',
    note: 'Judul "POV: Kamu …". Penonton ikut menjalani hidup seseorang di masa lalu, dari lahir sampai akhir, lengkap dengan fakta zamannya.',
    placeholder: 'Contoh: Kamu lahir di pelabuhan tua abad ke-16 dan jadi juru catat muatan kapal…',
    suggestions: [
      'Kamu juru tulis di pelabuhan Sunda Kelapa abad ke-16',
      'Kamu pengukir relief di Candi Borobudur',
      'Kamu penjaga mercusuar saat Krakatau meletus'
    ],
    sceneSec: 3.5,
    usualSec: 600
  },
  {
    id: 'sejarah',
    name: 'Sejarah',
    note: 'Dokumenter sejarah: kerajaan, perang, tokoh, atau peristiwa. Diceritakan berurutan dengan tahun, angka, dan fakta unik, sesekali humor.',
    placeholder: 'Contoh: Kenapa Kerajaan Sriwijaya dijuluki penguasa selat paling ditakuti…',
    suggestions: [
      'Kenapa Sriwijaya menguasai jalur laut Nusantara',
      'Sejarah pembangunan Candi Borobudur',
      'Peristiwa yang paling mengubah wajah Jakarta'
    ],
    sceneSec: 7.5,
    usualSec: 600
  },
  {
    id: 'tipografi',
    name: 'Tipografi',
    note: 'Penjelasan singkat: tiap adegan menampilkan kalimat yang dibacakan sebagai teks besar di atas gambar.',
    placeholder: 'Contoh: Kenapa harga cabai bisa naik turun tanpa peringatan…',
    suggestions: [
      'Kenapa harga cabai naik turun',
      'Kenapa uang rupiah tidak pernah kembali ke nilai lama',
      'Apa arti deflasi bagi penjual di pasar'
    ],
    sceneSec: 2.5
  },
  {
    id: 'ensiklopedia',
    name: 'Ensiklopedia',
    note: 'Dokumenter alam: serangga, hewan, dan makhluk hidup lain, dengan fakta akurat dan gambar macro sinematik seperti film dokumenter alam.',
    placeholder: 'Contoh: Bagaimana semut pemotong daun menjalankan pertanian jamur di bawah tanah…',
    suggestions: [
      'Cara semut pemotong daun mengelola jamur kebunnya',
      'Kehidupan satu koloni rayap di balik dinding rumah',
      'Kenapa capung disebut pemburu terbaik di udara'
    ],
    sceneSec: 7.5,
    usualSec: 600
  },
  {
    id: 'bisnis',
    name: 'Bedah Bisnis',
    note: 'Bedah usaha sehari-hari: dari mana sebenarnya untungnya, dengan hitungan sederhana. Ada pembawa acara di gambar, gambar berganti tiap 3–4 detik.',
    placeholder: 'Contoh: Kenapa warung sate yang nggak pernah ramai tetap bisa bertahan bertahun-tahun…',
    suggestions: [
      'Kenapa warung sate di pinggir jalan tetap untung',
      'Dari mana keuntungan kantor jasa fotokopi',
      'Hitung-hitungan di balik usaha katering rumahan'
    ],
    sceneSec: 3.5,
    usualSec: 600
  }
]

export function categoryOf(id: string | null | undefined): StoryCategoryInfo {
  return STORY_CATEGORIES.find((c) => c.id === id) ?? STORY_CATEGORIES[0]
}
