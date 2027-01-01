export type ProjectStatus = 'draft' | 'script' | 'storyboard' | 'editing' | 'exported'
export type AspectRatio = '16:9' | '9:16'
/** Jenis cerita di sidebar Dashboard: cerita bernarasi, dialog, atau motion grafis. */
export type StoryMode = 'narasi' | 'dialog' | 'motion'
/** Wadah proyek Narasi: satu video lepas atau satu episode dari sebuah series. */
export type ProjectFormat = 'video' | 'series'
/** Tema cerita di dalam mode Narasi (id sama dengan Planet Story). */
export type StoryCategory = 'story' | 'pov' | 'sejarah' | 'tipografi' | 'ensiklopedia' | 'bisnis'
export type TtsProvider = 'gemini' | 'elevenlabs'
export type LlmProvider = 'gemini' | 'openrouter' | 'groq' | 'custom'
export type ApiProvider = 'gemini' | 'elevenlabs' | 'openrouter' | 'groq' | 'custom'
/** Where a live model list comes from: an LLM provider, or a TTS catalog. */
export type ModelSource = LlmProvider | 'gemini-tts' | 'elevenlabs'
export type MotionType = 'camera' | 'video'
export type CameraPresetId = 'zoomin' | 'zoomout' | 'panleft' | 'panright' | 'kenburns' | 'shake' | 'static'
export type MotionStrength = 'halus' | 'sedang' | 'kuat'
export type TransitionId = 'cut' | 'fade' | 'slideleft' | 'zoomin'
export type CaptionStyleId =
  | 'karaoke'
  | 'tebal'
  | 'minimal'
  | 'subtitle'
  | 'pop'
  | 'sorot'
  | 'satukata'
  | 'neon'
  | 'komik'
  | 'film'
  | 'gerak'
  | 'none'
export type CaptionPosition = 'atas' | 'tengah' | 'bawah'
export type CaptionSize = 'kecil' | 'sedang' | 'besar'
/** 1 idea, 2 script, 3 storyboard, 4 editor */
export type Step = 1 | 2 | 3 | 4

export interface EditorSettings {
  captionStyle: CaptionStyleId
  captionPosition: CaptionPosition
  captionSize: CaptionSize
  /** Caption size as a multiple of the style's size (0.5–1.8); overrides captionSize when set. */
  captionScale?: number
  /** Custom look on top of the chosen caption style; unset fields keep the style's own. */
  captionFont?: string
  /** Caption language displayed on screen (project language by default). */
  captionLanguage?: string
  /** Translated caption text keyed by sentence index, per language code. */
  captionTranslations?: Record<string, string>
  /** User-edited overrides for translated sentences. */
  captionEdits?: Record<string, string>
  captionColor?: string
  captionHighlight?: string
  /** Box behind the caption: a color and opacity, or null for no box. */
  captionBg?: { color: string; opacity: number } | null
  musicAssetId: string | null
  musicVolumeDb: number
  duckMusic: boolean
  /** Logos, watermarks and text placed over the video. */
  overlays: Overlay[]
  /** Volume change for all narration, in dB. */
  voiceVolumeDb?: number
  /** Background music on the timeline: from `musicStartMs` to `musicEndMs` (null: the end), `musicInMs` into the song. */
  musicStartMs?: number
  musicEndMs?: number | null
  musicInMs?: number
  /** Last prompt written for making background music in an outside AI (Suno, Udio, …). */
  musicPrompt?: MusicPrompt | null
}

export interface MusicPrompt {
  /** Suno "Style of Music": comma-separated English tags. */
  style: string
  /** Suno "Exclude styles". */
  exclude: string
  title: string
  /** One paragraph for other music AIs (Udio, ElevenLabs Music, Stable Audio, …). */
  description: string
  /** Why this music fits, in Indonesian, for the user. */
  reason: string
  /** Video length when it was written, in seconds. */
  durationSec: number
}

/**
 * Where an overlay sits: `anchor` is a numpad position on the overlay itself (7 top-left, 5 center,
 * 3 bottom-right, the same numbering as ASS n), and `x`/`y` place that point as a fraction of the frame.
 */
interface OverlayBase {
  id: string
  anchor: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9
  x: number
  y: number
  /** Seconds on the final timeline; `end` null means until the video ends. */
  start: number
  end: number | null
}

export interface ImageOverlay extends OverlayBase {
  kind: 'image'
  assetId: string
  /** Width as a fraction of the frame width. */
  width: number
  opacity: number
}

export type TextOverlayStyle = 'plain' | 'outline' | 'box'

export interface TextOverlay extends OverlayBase {
  kind: 'text'
  text: string
  /** Font size as a fraction of the frame height. */
  size: number
  color: string
  style: TextOverlayStyle
  bold: boolean
}

export type Overlay = ImageOverlay | TextOverlay

/** Kinds of cover picture. `tokoh` has no words; the rest burn the headline into the image. */
export type ThumbnailKind = 'tokoh' | 'adegan' | 'wajah' | 'banding' | 'misteri' | 'lingkar' | 'angka' | 'poster'

export interface Thumbnail {
  kind: ThumbnailKind
  /** Headline printed in the image, one line per row. Empty on `tokoh`. */
  text: string
  /** What the cover shows; empty falls back to the synopsis. */
  subject: string
  /** Where the words sit (and where the character looks). */
  side: 'left' | 'right'
}

export const DEFAULT_THUMBNAIL: Thumbnail = { kind: 'adegan', text: '', subject: '', side: 'left' }

/** Up to three headline options the model suggests for a cover, plus the picture it describes. */
export interface ThumbnailIdea {
  options: string[]
  subject: string
  side: 'left' | 'right'
}

export interface SeriesSettings {
  category: StoryCategory
  durationSec: number
  language: string
  aspectRatio: AspectRatio
  styleId: string
  ttsProvider: TtsProvider
  ttsVoice: string
  videoResolution: string | null
}

export interface Series {
  id: string
  title: string
  premise: string
  episodeCount: number
  settings: SeriesSettings | null
  createdAt: number
  updatedAt: number
}

export interface SeriesNotes {
  final: boolean
  summary: string
  cliffhanger: string
  bible: string
}

export interface SeriesEpisode extends Pick<Project, 'id' | 'title' | 'status' | 'step' | 'updatedAt'> {
  episodeNumber: number
  notes: SeriesNotes
  /** Jumlah pemeran episode ini yang belum punya lembar karakter. */
  missingSheets: number
  styleId: string
  coverUrl: string | null
  clipCount: number
  totalMs: number
}

export interface SeriesOverview {
  series: Series
  episodes: SeriesEpisode[]
}

export interface Project {
  id: string
  title: string
  synopsis: string
  durationSec: number
  language: string
  aspectRatio: AspectRatio
  styleId: string
  ttsProvider: TtsProvider
  ttsVoice: string
  /** One of the video model's resolutions, e.g. "720p"; null or unsupported uses the default (1080p when offered). */
  videoResolution: string | null
  status: ProjectStatus
  step: Step
  coverAssetId: string | null
  /** The YouTube cover card shown first in the storyboard; words are burned into the picture. */
  thumbnail: Thumbnail
  thumbnailAssetId: string | null
  editor: EditorSettings
  storyMode: StoryMode
  category: StoryCategory
  seriesId: string | null
  episodeNumber: number | null
  seriesNotes: SeriesNotes | null
  /** True when this episode deliberately keeps its own settings instead of inheriting the series. */
  settingsCustom: boolean
  createdAt: number
  updatedAt: number
  /** Renderer-editable content revision; separate from main-process activity in updatedAt. */
  contentRevision: number
}

export interface Character {
  id: string
  projectId: string
  name: string
  description: string
  sheetAssetId: string | null
  /** Head-and-shoulders portrait that locks the face in every scene; null on older projects. */
  portraitAssetId: string | null
  sort: number
}

export interface Clip {
  id: string
  projectId: string
  sort: number
  title: string
  /** What happens in the scene, in the script's language (the Naskah step). */
  story: string
  visualPrompt: string
  /** The story text the current visual plan was written from; null before any plan. */
  visualSource: string | null
  /** Exact sentence the Tipografi theme draws over the picture (empty for other themes or legacy clips). */
  displayText: string
  narration: string
  durationMs: number
  characterIds: string[]
  motionType: MotionType
  cameraPreset: CameraPresetId
  motionStrength: MotionStrength
  videoPrompt: string
  transition: TransitionId
  /** Camera move drawn over the AI video ('static' keeps the video as it is). */
  videoCamera: CameraPresetId
  videoStrength: MotionStrength
  /** Length of the transition into the next clip; null uses the default (0.4 s). */
  transitionMs: number | null
  /** Volume change for this clip's narration, in dB. */
  voiceGainDb: number
  /** Where the clip's video starts, in ms into the video file (trimmed from the left on the timeline). */
  mediaInMs: number
  /** The clip's voice trimmed to `voiceInMs`–`voiceOutMs` of its audio (null: to the end), placed `voiceStartMs` into the clip. */
  voiceInMs: number
  voiceOutMs: number | null
  voiceStartMs: number
  imageAssetId: string | null
  videoAssetId: string | null
  audioAssetId: string | null
}

export type AssetKind = 'image' | 'video' | 'audio' | 'music' | 'overlay' | 'export'

export interface WordTiming {
  text: string
  start: number
  end: number
}

export interface AssetMeta {
  /** Caption words per language code, written by captions:translate; the voice stays in the project language. */
  captionLanguages?: Record<string, WordTiming[]>
  words?: WordTiming[]
  estimatedTimings?: boolean
  voice?: string
  [key: string]: unknown
}

export interface Asset {
  id: string
  projectId: string
  clipId: string | null
  characterId: string | null
  kind: AssetKind
  provider: string | null
  model: string | null
  prompt: string | null
  remoteId: string | null
  remoteUrl: string | null
  localPath: string
  url: string
  durationMs: number | null
  width: number | null
  height: number | null
  meta: AssetMeta
  createdAt: number
}

/** "narration" voices several scenes in one take and cuts it per scene. */
export type JobKind = 'story' | 'image' | 'sheet' | 'video' | 'tts' | 'narration' | 'align' | 'translate' | 'export' | 'thumbnail'
export type JobStatus = 'queued' | 'running' | 'done' | 'failed' | 'canceled'

export interface Job {
  id: string
  projectId: string
  clipId: string | null
  characterId: string | null
  kind: JobKind
  provider: string
  status: JobStatus
  progress: number
  message: string | null
  error: string | null
  resultAssetId: string | null
  createdAt: number
  updatedAt: number
}

export interface ProjectBundle {
  project: Project
  characters: Character[]
  clips: Clip[]
  assets: Asset[]
  jobs: Job[]
}

export interface ProjectSummary {
  id: string
  title: string
  styleId: string
  status: ProjectStatus
  step: Step
  clipCount: number
  totalMs: number
  coverUrl: string | null
  updatedAt: number
  /** Folder on the Proyek page; null means "Proyek di luar folder". */
  folderId: string | null
  /** Series grouping: null for a single video. */
  seriesId: string | null
  seriesTitle: string | null
  episodeNumber: number | null
  seriesEpisodeCount: number | null
  /** Characters in this episode that do not have a character sheet yet. */
  missingSheets: number
}

/** A shelf on the Proyek page. Deleting one keeps its projects. */
export interface Folder {
  id: string
  name: string
  createdAt: number
  projectCount: number
}

/** Editable parts of a project sent by the renderer. Asset links are owned by the main process and never overwritten by a save. */
export type SnapshotProject = Omit<Project, 'createdAt' | 'updatedAt' | 'contentRevision' | 'coverAssetId' | 'thumbnailAssetId'>
export type SnapshotCharacter = Omit<Character, 'sheetAssetId' | 'portraitAssetId'>
export type SnapshotClip = Omit<Clip, 'imageAssetId' | 'videoAssetId' | 'audioAssetId'>

/** What the renderer sends on save. */
export interface ProjectSnapshot {
  expectedUpdatedAt: number
  project: SnapshotProject
  characters: SnapshotCharacter[]
  clips: SnapshotClip[]
  /** Editable content as last synced with main, used to merge main-owned updates to shared fields. */
  base?: {
    project: SnapshotProject
    characters: SnapshotCharacter[]
    clips: SnapshotClip[]
  }
}

export interface NewProjectInput {
  synopsis?: string
  durationSec?: number
  language?: string
  aspectRatio?: AspectRatio
  styleId?: string
  ttsProvider?: TtsProvider
  storyMode?: StoryMode
  category?: StoryCategory
  /** Series creates Episode 1; only valid for mode Narasi. */
  format?: ProjectFormat
  seriesTitle?: string
  seriesPremise?: string
  seriesEpisodeCount?: number
}

export interface KeyStatus {
  provider: ApiProvider
  configured: boolean
  lastOk: boolean | null
  lastMessage: string | null
  checkedAt: number | null
  /** Masked key for display, e.g. "sk-or-v1…9f3c". Null when there is no readable key. */
  preview: string | null
  /** A key is stored but can no longer be decrypted and must be entered again. */
  unreadable: boolean
}

export interface KeyTestResult {
  ok: boolean
  message: string
}

export interface VoiceOption {
  id: string
  name: string
  description: string
  previewUrl?: string | null
}

export interface AppSettings {
  defaultTtsProvider: TtsProvider
  defaultLanguage: string
  exportFolder: string | null
  /** Which LLM writes stories and narration. */
  llmProvider: LlmProvider
  /** Chosen model per LLM provider, so switching providers keeps each choice. */
  llmModels: Record<LlmProvider, string>
  /** Base URL of an OpenAI-compatible endpoint, e.g. http://localhost:11434/v1 */
  customBaseUrl: string
  geminiTtsModel: string
  elevenModel: string
  /** Time captions against the real voice with Whisper after narration is made (when the model is present). */
  whisperAuto: boolean
  /** Write the script, visual plan, and music prompt through the Canvas Gemini tab (free) instead of the LLM provider. */
  canvasStory: boolean
}

/** The local Whisper model used to time caption words. */
export interface WhisperStatus {
  state: 'missing' | 'downloading' | 'verifying' | 'ready'
  received: number
  total: number
  error: string | null
}

export interface ModelOption {
  id: string
  name: string
  description?: string
  contextLength?: number | null
  /** USD per 1M input / output tokens, when the provider publishes it. */
  priceIn?: number | null
  priceOut?: number | null
  /** Short labels the picker can filter on, e.g. "JSON", "Gratis". */
  tags: string[]
}

export interface ModelList {
  models: ModelOption[]
  fetchedAt: number
}

export interface ExportOptions {
  fileName: string
  resolution: 720 | 1080 | 2160
  fps: 30 | 60
  burnCaptions: boolean
  writeSrt: boolean
  normalizeAudio: boolean
  duckMusic: boolean
  folder: string
}

export interface ClipPatchEvent {
  clipId: string
  patch: Partial<Clip>
}

export interface ProjectPatchEvent {
  projectId: string
  patch: Partial<Project>
}

export interface CharacterPatchEvent {
  characterId: string
  patch: Partial<Character>
}

// ---------- Konten (unggah ke YouTube, dst.) ----------

export type ContentPlatform = 'youtube' | 'facebook' | 'instagram'
export type ContentFormat = 'video' | 'short' | 'reel'
export type ContentPrivacy = 'public' | 'unlisted' | 'private'
export type ContentStatus = 'queued' | 'sending' | 'scheduled' | 'published' | 'failed' | 'uncertain' | 'missed' | 'canceled'

export interface ContentAccount {
  id: string
  platform: ContentPlatform
  externalId: string
  name: string
  pictureUrl: string | null
  createdAt: number
}

export interface ContentConnections {
  /** safeStorage available: tokens can be stored encrypted. */
  secure: boolean
  youtube: { clientSaved: boolean; clientHint: string | null; accounts: ContentAccount[] }
  /** Facebook & Instagram are shown as "belum didukung" until their modules exist. */
  facebook: { accounts: ContentAccount[]; available: boolean }
  instagram: { accounts: ContentAccount[]; available: boolean }
}

export interface ContentTarget {
  id: string
  postId: string
  accountId: string
  accountName: string
  platform: ContentPlatform
  format: ContentFormat
  title: string
  body: string
  tags: string[]
  privacy: ContentPrivacy
  madeForKids: boolean
  aiLabel: boolean
  scheduledAt: number | null
  status: ContentStatus
  progress: number
  message: string | null
  error: string | null
  warning: string | null
  remoteId: string | null
  permalink: string | null
  publishedAt: number | null
  updatedAt: number
}

export interface ContentPost {
  id: string
  projectId: string | null
  title: string
  filePath: string
  width: number
  height: number
  durationMs: number
  sizeBytes: number
  createdAt: number
  targets: ContentTarget[]
}

export interface ContentTargetInput {
  accountId: string
  title?: string
  body?: string
  tags?: string[]
  privacy?: ContentPrivacy
  madeForKids?: boolean
  aiLabel?: boolean
}

export interface ContentInput {
  path: string
  projectId?: string | null
  title: string
  targets: ContentTargetInput[]
  scheduledAt?: number | null
}

export interface LibraryVideo {
  path: string
  name: string
  projectId: string | null
  projectTitle: string | null
  width: number
  height: number
  durationMs: number
  sizeBytes: number
  modifiedAt: number
  /** Local render date: export job finish time, or the file mtime when the job row is gone. */
  renderedAt: number
  coverUrl: string | null
  uploaded: boolean
  /** When it was marked uploaded (or published/scheduled), for the "Diupload 20 Des" label. */
  uploadedAt: number | null
}

export interface Library {
  folder: string
  videos: LibraryVideo[]
}

export interface PickedVideo {
  path: string
  name: string
  width: number
  height: number
  durationMs: number
  sizeBytes: number
}

/** Global character asset saved from the Character Sheet Maker menu. */
export interface CharacterAsset {
  id: string
  name: string
  prompt: string
  styleId: string
  sheetUrl: string
  portraitUrl: string | null
  photoUrls: string[]
  favorite: boolean
  createdAt: number
  updatedAt: number
}

export interface CharacterAssetDraft {
  draftId: string
  sheetUrl: string
  portraitUrl: string | null
}

export interface CharacterAssetProgress {
  requestId: string
  progress: number
  message: string
}

// ============================================================================
// VIDEO PRODUCT TYPES (added 1 Jan 2027)
// ============================================================================

export type ProductCategory =
  | 'skincare'
  | 'makeup'
  | 'fashion'
  | 'food'
  | 'electronics'
  | 'home'
  | 'health'
  | 'books'
  | 'toys'
  | 'services'
  | 'other'

export type ProductShowcaseStyleId =
  | 'clean-white'
  | 'lifestyle-natural'
  | 'flat-lay'
  | 'minimalist'
  | 'premium-luxury'
  | 'ecommerce'
  | 'outdoor-bright'
  | 'warm-cozy'
  | 'tech-futuristic'
  | 'pastel-soft'
  | 'bold-vibrant'
  | 'hands-in-use'

export type NarrationFormat = 'vo' | 'presenter' | 'dialog' | 'asmr' | 'tutorial' | 'review'

export type VideoVisualStyle =
  | 'selfie-mirror'
  | 'unboxing'
  | 'ugc'
  | 'product-hero'
  | 'lifestyle'
  | 'hands-demo'
  | 'close-up'
  | 'pov'
  | 'flat-lay'
  | 'split-screen'
  | 'faceless-unboxing'

export type BackgroundCategory = 'indoor' | 'outdoor' | 'studio' | 'abstract' | 'custom'

export type VoiceCharacteristic =
  | 'casual'
  | 'profesional'
  | 'energik'
  | 'tenang'
  | 'hangat'
  | 'authoritative'

export type VideoProductStatus =
  | 'draft'
  | 'script-ready'
  | 'storyboard-ready'
  | 'ready-to-render'
  | 'rendered'

export interface ProductAsset {
  id: string
  name: string
  category: ProductCategory
  description: string | null
  style_id: ProductShowcaseStyleId
  sheet_path: string
  photos_json: string // JSON array of photo file names
  created_at: number
  updated_at: number
  favorite: number
}

export interface PresenterAsset {
  id: string
  name: string
  description: string | null
  voice_note: VoiceCharacteristic | null
  sheet_path: string
  portrait_path: string | null
  photos_json: string // JSON array of photo file names
  created_at: number
  updated_at: number
  favorite: number
}

export interface BackgroundAsset {
  id: string
  name: string
  category: BackgroundCategory
  is_template: number
  file_path: string
  created_at: number
  updated_at: number
  favorite: number
}

export type VideoProductAspect = '9:16' | '1:1' | '16:9'

export interface VideoProduct {
  id: string
  name: string
  product_photos_json: string // JSON array
  category: ProductCategory
  price: string | null
  benefits_json: string | null // JSON array of benefit strings
  problem: string | null
  target_audience: string | null
  cta: string
  format: VideoProductAspect
  duration_sec: number
  language: string
  narrator_voice: string
  narration_format: NarrationFormat
  visual_style: VideoVisualStyle
  presenter_id: string | null
  background_id: string | null
  script_json: string | null // JSON object with hook/problem/solution/proof/cta
  scenes_json: string | null // JSON array of scene objects
  status: VideoProductStatus
  output_path: string | null
  created_at: number
  updated_at: number
}

export interface VideoProductInput {
  name?: string
  category?: ProductCategory
  price?: string | null
  benefits?: string[]
  problem?: string | null
  target_audience?: string | null
  cta?: string
  format?: VideoProductAspect
  duration_sec?: number
  language?: string
  narrator_voice?: string
  narration_format?: NarrationFormat
  visual_style?: VideoVisualStyle
  presenter_id?: string | null
  background_id?: string | null
}

export interface VideoProductScript {
  hook: string
  problem: string
  solution: string
  proof: string
  cta: string
  estimated_sec?: number
  tone?: string
  generated_at?: number
}

export type VideoProductScriptAction =
  | 'full'
  | 'regenerate'
  | 'hook'
  | 'soft'
  | 'hard'
  | 'short'
  | 'urgency'
  | 'no-medical'
  | 'tone'

export interface VideoProductScriptOptions {
  action?: VideoProductScriptAction
  tone?: string
}

export type VideoProductSceneType =
  | 'product-hero'
  | 'close-up'
  | 'cara-pakai'
  | 'before-after'
  | 'masalah'
  | 'benefit'
  | 'lifestyle'
  | 'cta'

export interface VideoProductScene {
  id: string
  index: number
  duration_sec: number
  scene_type: VideoProductSceneType
  title: string
  narration: string
  visual_prompt: string
  overlay_text: string
  product_photo: string | null
  image_path?: string | null
  image_status?: 'none' | 'ready' | 'failed'
}

export interface VideoProductStoryboard {
  scenes: VideoProductScene[]
  total_sec: number
  style_reference?: string
  generated_at?: number
}

export interface VideoProductCaptionSettings {
  enabled: boolean
  style: 'basic' | 'bold' | 'boxed'
  size: 'kecil' | 'sedang' | 'besar'
  color: string
  highlight_color: string
  position: 'atas' | 'tengah' | 'bawah'
  highlight_words: boolean
}

export interface VideoProductOverlaySettings {
  headline: string
  price: string
  promo_badge: string
}

export interface VideoProductCtaSettings {
  text: string
  position: 'atas' | 'tengah' | 'bawah'
  duration_sec: number
  style: 'pill' | 'banner' | 'bold'
}

export interface VideoProductEditorSettings {
  narrator_enabled: boolean
  narrator_volume: number
  music_file: string | null
  music_volume: number
  music_fade: boolean
  caption: VideoProductCaptionSettings
  overlay: VideoProductOverlaySettings
  cta: VideoProductCtaSettings
}

export interface VideoProductRenderOptions {
  resolution: 720 | 1080
  fps: 24 | 30
  fileName?: string
}

export interface VideoProductRenderProgress {
  requestId: string
  progress: number
  message: string
  stage: 'preparing' | 'audio' | 'scene' | 'captions' | 'encode' | 'done'
}
