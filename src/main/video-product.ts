import { randomUUID } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { dialog, nativeImage } from 'electron'
import type {
  ProductCategory,
  VideoProduct,
  VideoProductInput,
  VideoProductScene,
  VideoProductSceneType,
  VideoProductScript,
  VideoProductScriptOptions,
  VideoProductStoryboard
} from '@shared/types'
import { NARRATION_FORMATS, PRODUCT_CATEGORIES, VIDEO_VISUAL_STYLES } from '@shared/styles'
import { getDb } from './db'
import { productAssetFilePaths } from './product-assets'
import { videoProductsRoot } from './paths'
import { generateJson } from './services/llm'
import * as canvas from './canvas'
import { withQueueSlot } from './jobs'
import { backgroundAssetAbsPath } from './background-assets'
import { presenterAssetFilePaths } from './presenter-assets'

interface Row {
  id: string
  name: string
  product_photos_json: string
  category: string
  price: string | null
  benefits_json: string | null
  problem: string | null
  target_audience: string | null
  cta: string
  format: string
  duration_sec: number
  language: string
  narrator_voice: string
  narration_format: string
  visual_style: string
  presenter_id: string | null
  background_id: string | null
  script_json: string | null
  scenes_json: string | null
  status: string
  output_path: string | null
  created_at: number
  updated_at: number
}

const MAX_PHOTOS = 8
const MAX_STORED_PX = 1600

function projectDir(id: string): string {
  const dir = join(videoProductsRoot(), id)
  mkdirSync(dir, { recursive: true })
  return dir
}

function photoDir(id: string): string {
  const dir = join(projectDir(id), 'product-photos')
  mkdirSync(dir, { recursive: true })
  return dir
}

function parsePhotos(raw: string): string[] {
  try {
    const list = JSON.parse(raw) as unknown
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

function toVideoProduct(r: Row): VideoProduct {
  return {
    id: r.id,
    name: r.name,
    product_photos_json: r.product_photos_json,
    category: r.category as ProductCategory,
    price: r.price,
    benefits_json: r.benefits_json,
    problem: r.problem,
    target_audience: r.target_audience,
    cta: r.cta,
    format: r.format as VideoProduct['format'],
    duration_sec: r.duration_sec,
    language: r.language,
    narrator_voice: r.narrator_voice,
    narration_format: r.narration_format as VideoProduct['narration_format'],
    visual_style: r.visual_style as VideoProduct['visual_style'],
    presenter_id: r.presenter_id,
    background_id: r.background_id,
    script_json: r.script_json,
    scenes_json: r.scenes_json,
    status: r.status as VideoProduct['status'],
    output_path: r.output_path,
    created_at: r.created_at,
    updated_at: r.updated_at
  }
}

function rowOf(id: string): Row {
  const r = getDb().prepare('SELECT * FROM video_products WHERE id = ?').get(id) as Row | undefined
  if (!r) throw new Error(`Video Product ${id} not found`)
  return r
}

function compressPhoto(dataUrl: string): Buffer {
  const img = nativeImage.createFromDataURL(dataUrl)
  if (img.isEmpty()) throw new Error('Foto produk tidak bisa dibaca. Coba pilih foto lain.')
  const size = img.getSize()
  const longest = Math.max(size.width, size.height)
  const out =
    longest > MAX_STORED_PX
      ? img.resize({
          width: Math.round((size.width * MAX_STORED_PX) / longest),
          height: Math.round((size.height * MAX_STORED_PX) / longest),
          quality: 'good'
        })
      : img
  return out.toJPEG(90)
}

function touch(id: string): void {
  getDb().prepare('UPDATE video_products SET updated_at = ? WHERE id = ?').run(Date.now(), id)
}

export function listVideoProducts(): VideoProduct[] {
  const rows = getDb().prepare('SELECT * FROM video_products ORDER BY updated_at DESC').all() as Row[]
  return rows.map(toVideoProduct)
}

export function getVideoProduct(id: string): VideoProduct {
  return toVideoProduct(rowOf(id))
}

export function createVideoProduct(): VideoProduct {
  const id = randomUUID()
  projectDir(id)
  photoDir(id)
  mkdirSync(join(projectDir(id), 'scenes'), { recursive: true })
  mkdirSync(join(projectDir(id), 'audio'), { recursive: true })
  const now = Date.now()
  getDb()
    .prepare(
      `INSERT INTO video_products
       (id, name, product_photos_json, category, price, benefits_json, problem, target_audience, cta,
        format, duration_sec, language, narrator_voice, narration_format, visual_style,
        presenter_id, background_id, script_json, scenes_json, status, output_path, created_at, updated_at)
       VALUES (?, ?, '[]', 'other', NULL, '[]', NULL, NULL, 'Cek keranjang kuning',
        '9:16', 30, 'Indonesia', 'Kore', 'vo', 'product-hero',
        NULL, NULL, NULL, NULL, 'draft', NULL, ?, ?)`
    )
    .run(id, 'Video produk baru', now, now)
  return getVideoProduct(id)
}

export function updateVideoProduct(id: string, patch: VideoProductInput): VideoProduct {
  rowOf(id)
  const sets: string[] = []
  const vals: unknown[] = []
  const add = (column: string, value: unknown): void => {
    sets.push(`${column} = ?`)
    vals.push(value)
  }
  if (patch.name !== undefined) add('name', patch.name.trim() || 'Video produk baru')
  if (patch.category !== undefined) add('category', patch.category)
  if (patch.price !== undefined) add('price', patch.price?.trim() || null)
  if (patch.benefits !== undefined) add('benefits_json', JSON.stringify(patch.benefits))
  if (patch.problem !== undefined) add('problem', patch.problem?.trim() || null)
  if (patch.target_audience !== undefined) add('target_audience', patch.target_audience?.trim() || null)
  if (patch.cta !== undefined) add('cta', patch.cta.trim() || 'Cek keranjang kuning')
  if (patch.format !== undefined) add('format', patch.format)
  if (patch.duration_sec !== undefined) add('duration_sec', patch.duration_sec)
  if (patch.language !== undefined) add('language', patch.language)
  if (patch.narrator_voice !== undefined) add('narrator_voice', patch.narrator_voice)
  if (patch.narration_format !== undefined) add('narration_format', patch.narration_format)
  if (patch.visual_style !== undefined) add('visual_style', patch.visual_style)
  if (patch.presenter_id !== undefined) add('presenter_id', patch.presenter_id || null)
  if (patch.background_id !== undefined) add('background_id', patch.background_id || null)
  if (sets.length === 0) return getVideoProduct(id)
  sets.push('updated_at = ?')
  vals.push(Date.now(), id)
  getDb().prepare(`UPDATE video_products SET ${sets.join(', ')} WHERE id = ?`).run(...vals)
  return getVideoProduct(id)
}

export function addVideoProductPhotos(id: string, dataUrls: string[]): VideoProduct {
  const row = rowOf(id)
  const existing = parsePhotos(row.product_photos_json)
  if (existing.length + dataUrls.length > MAX_PHOTOS) {
    throw new Error(`Maksimal ${MAX_PHOTOS} foto produk`)
  }
  const dir = photoDir(id)
  const added: string[] = []
  const base = Date.now()
  dataUrls.forEach((dataUrl, i) => {
    const fileName = `photo-${base}-${i + 1}.jpg`
    writeFileSync(join(dir, fileName), compressPhoto(dataUrl))
    added.push(fileName)
  })
  const next = [...existing, ...added]
  getDb()
    .prepare('UPDATE video_products SET product_photos_json = ?, updated_at = ? WHERE id = ?')
    .run(JSON.stringify(next), Date.now(), id)
  return getVideoProduct(id)
}

export function removeVideoProductPhoto(id: string, fileName: string): VideoProduct {
  const row = rowOf(id)
  const existing = parsePhotos(row.product_photos_json)
  if (!existing.includes(fileName)) return getVideoProduct(id)
  const target = join(photoDir(id), fileName)
  if (existsSync(target)) rmSync(target, { force: true })
  const next = existing.filter((p) => p !== fileName)
  getDb()
    .prepare('UPDATE video_products SET product_photos_json = ?, updated_at = ? WHERE id = ?')
    .run(JSON.stringify(next), Date.now(), id)
  return getVideoProduct(id)
}

export function promoteVideoProductPhoto(id: string, fileName: string): VideoProduct {
  const row = rowOf(id)
  const existing = parsePhotos(row.product_photos_json)
  if (!existing.includes(fileName)) return getVideoProduct(id)
  const next = [fileName, ...existing.filter((p) => p !== fileName)]
  getDb()
    .prepare('UPDATE video_products SET product_photos_json = ?, updated_at = ? WHERE id = ?')
    .run(JSON.stringify(next), Date.now(), id)
  return getVideoProduct(id)
}

export function setVideoProductPhotosFromAsset(id: string, assetId: string): VideoProduct {
  rowOf(id)
  const { photosPaths } = productAssetFilePaths(assetId)
  if (photosPaths.length === 0) throw new Error('Asset produk tidak punya foto sumber')
  const dir = photoDir(id)
  for (const file of readdirSync(dir)) rmSync(join(dir, file), { force: true })
  const next: string[] = []
  const base = Date.now()
  photosPaths.slice(0, MAX_PHOTOS).forEach((src, i) => {
    if (!existsSync(src)) return
    const fileName = `asset-${base}-${i + 1}.jpg`
    cpSync(src, join(dir, fileName))
    next.push(fileName)
  })
  if (next.length === 0) throw new Error('Foto asset produk tidak ditemukan di disk')
  getDb()
    .prepare('UPDATE video_products SET product_photos_json = ?, updated_at = ? WHERE id = ?')
    .run(JSON.stringify(next), Date.now(), id)
  return getVideoProduct(id)
}

export function renameVideoProduct(id: string, name: string): VideoProduct {
  if (!name.trim()) throw new Error('Nama video product tidak boleh kosong')
  getDb().prepare('UPDATE video_products SET name = ?, updated_at = ? WHERE id = ?').run(name.trim(), Date.now(), id)
  return getVideoProduct(id)
}

export function duplicateVideoProduct(id: string): VideoProduct {
  const row = rowOf(id)
  const newId = randomUUID()
  const srcDir = projectDir(id)
  const dstDir = join(videoProductsRoot(), newId)
  rmSync(dstDir, { recursive: true, force: true })
  cpSync(srcDir, dstDir, { recursive: true })
  const now = Date.now()
  getDb()
    .prepare(
      `INSERT INTO video_products
       (id, name, product_photos_json, category, price, benefits_json, problem, target_audience, cta,
        format, duration_sec, language, narrator_voice, narration_format, visual_style,
        presenter_id, background_id, script_json, scenes_json, status, output_path, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      newId,
      `${row.name} (copy)`,
      row.product_photos_json,
      row.category,
      row.price,
      row.benefits_json,
      row.problem,
      row.target_audience,
      row.cta,
      row.format,
      row.duration_sec,
      row.language,
      row.narrator_voice,
      row.narration_format,
      row.visual_style,
      row.presenter_id,
      row.background_id,
      row.script_json,
      row.scenes_json,
      row.status,
      null,
      now,
      now
    )
  touch(newId)
  return getVideoProduct(newId)
}

export function removeVideoProduct(id: string): void {
  rowOf(id)
  rmSync(projectDir(id), { recursive: true, force: true })
  getDb().prepare('DELETE FROM video_products WHERE id = ?').run(id)
}

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')
const VIDEO_SCRIPT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    scenes: {
      type: 'array',
      minItems: 3,
      maxItems: 10,
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          index: { type: 'integer', minimum: 1, maximum: 10 },
          duration_sec: { type: 'number', minimum: 0.5, maximum: 60 },
          scene_type: {
            type: 'string',
            enum: ['product-hero', 'close-up', 'cara-pakai', 'before-after', 'masalah', 'benefit', 'lifestyle', 'cta']
          },
          title: { type: 'string' },
          narration: { type: 'string' },
          visual_prompt: { type: 'string' },
          overlay_text: { type: 'string' },
          product_photo: { type: 'integer', minimum: 1, maximum: 8 }
        },
        required: ['index', 'duration_sec', 'scene_type', 'title', 'narration', 'visual_prompt', 'overlay_text', 'product_photo']
      }
    },
    style_reference: { type: 'string' }
  },
  required: ['scenes', 'style_reference']
}

const VIDEO_SCENE_TYPES = new Set<VideoProductSceneType>([
  'product-hero', 'close-up', 'cara-pakai', 'before-after', 'masalah', 'benefit', 'lifestyle', 'cta'
])

function validStoryboardScene(value: unknown): VideoProductScene | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const v = value as Record<string, unknown>
  if (!Number.isFinite(Number(v.duration_sec)) || Number(v.duration_sec) <= 0) return null
  const rawType = String(v.scene_type ?? '') as VideoProductSceneType
  if (!VIDEO_SCENE_TYPES.has(rawType)) return null
  const photo = Number(v.product_photo)
  return {
    id: randomUUID(),
    index: Number(v.index),
    duration_sec: Number(v.duration_sec),
    scene_type: rawType,
    title: str(v.title),
    narration: str(v.narration),
    visual_prompt: str(v.visual_prompt),
    overlay_text: str(v.overlay_text),
    product_photo: Number.isInteger(photo) && photo > 0 ? String(photo - 1) : null,
    image_path: null,
    image_status: 'none'
  }
}

function readStoryboard(raw: string | null): VideoProductStoryboard | null {
  if (!raw) return null
  try {
    const value = JSON.parse(raw) as Partial<VideoProductStoryboard>
    if (!Array.isArray(value.scenes)) return null
    return {
      scenes: value.scenes.filter((s): s is VideoProductScene => !!s && typeof s === 'object'),
      total_sec: Number(value.total_sec) || 0,
      style_reference: typeof value.style_reference === 'string' ? value.style_reference : '',
      generated_at: typeof value.generated_at === 'number' ? value.generated_at : undefined
    }
  } catch {
    return null
  }
}

function clampSceneCount(duration: number): [number, number] {
  if (duration <= 15) return [3, 4]
  if (duration <= 30) return [5, 6]
  if (duration <= 45) return [6, 8]
  return [8, 10]
}

function distributeSceneDurations(count: number, total: number): number[] {
  const base = Math.floor((total / count) * 10) / 10
  const values = Array.from({ length: count }, () => base)
  const remainder = Math.round((total - base * count) * 10) / 10
  values[values.length - 1] = Math.round((values[values.length - 1] + remainder) * 10) / 10
  return values
}

function buildStoryboardPrompt(row: Row, script: VideoProductScript, photoCount: number): string {
  const [min, max] = clampSceneCount(row.duration_sec)
  const style = VIDEO_VISUAL_STYLES.find((s) => s.id === row.visual_style)
  const refs = Array.from({ length: photoCount }, (_, i) => `Foto produk ${i + 1}${i === 0 ? ' (utama)' : ''}`).join(', ')
  const isFaceless = row.visual_style === 'faceless-unboxing'
  const styleRef = isFaceless
    ? [
        'GAYA REFERENSI: faceless unboxing playful, realistis, clean, aesthetic dan premium.',
        'Tidak boleh ada wajah atau identitas orang; tangan boleh terlihat saat membuka kemasan atau memakai produk.',
        'Produk harus menjadi fokus. Pertahankan bentuk, warna, ukuran, material, tekstur, motif, logo dan kemasan dari foto referensi; jangan mendesain ulang.',
        'Gunakan doodle, sparkle, bubble, arrow atau mini infographic kecil yang tidak menutupi produk.',
        'Urutan visual: paket tertutup/unboxing → buka/reveal → detail/fungsi → hero shot + CTA. Variasikan angle dan komposisi per scene.'
      ].join(' ')
    : `Gaya visual terpilih: ${style?.name ?? row.visual_style}. ${style?.description ?? ''}`
  const narrationStyle = narrationGuidance(row.narration_format)
  return [
    `Buat storyboard iklan affiliate berbahasa ${row.language} untuk video format ${row.format}, durasi tepat ${row.duration_sec} detik.`,
    `Produk: ${row.name} (${row.category}). Foto yang tersedia: ${refs}. Foto produk adalah referensi wajib dan sumber kebenaran untuk identitas produk.`,
    row.price ? `Harga: ${row.price}.` : '',
    row.problem ? `Masalah: ${row.problem}.` : '',
    `Keunggulan: ${parseBenefits(row.benefits_json).join('; ') || 'tidak diberikan'}. Target pembeli: ${row.target_audience ?? 'umum'}. CTA: ${row.cta}.`,
    `Naskah tersimpan:\n${formatScriptForPrompt(script)}`,
    `Buat ${min}–${max} scene. Total durasi seluruh scene harus tepat ${row.duration_sec} detik. Scene pertama hook; scene terakhir CTA.`,
    `Format narasi: ${narrationStyle}`,
    styleRef,
    'Setiap scene harus melanjutkan naskah tanpa menambah klaim produk yang tidak ada di brief. Bagi baris naskah menjadi bagian lisan yang utuh dan natural; jangan menghilangkan blok CTA.',
    'visual_prompt harus berupa deskripsi visual untuk satu frame/still saja, tanpa instruksi membuat teks. overlay_text adalah teks pendek terpisah untuk nanti ditambahkan di editor; maksimal 6 kata dan boleh kosong.',
    'product_photo adalah nomor foto referensi 1-based. Pilih foto yang paling relevan untuk tiap scene. Jangan menampilkan teks yang tidak ada di foto referensi.',
    'style_reference ringkas dan menyebut gaya yang dipilih. Jangan memberi instruksi storyboard sheet atau membuat semua scene dalam satu gambar.'
  ].filter(Boolean).join('\n\n')
}

function sceneImageDir(projectId: string): string {
  const dir = join(projectDir(projectId), 'scenes')
  mkdirSync(dir, { recursive: true })
  return dir
}

function refFromFile(absPath: string, name: string): canvas.CanvasRef | null {
  if (!existsSync(absPath)) return null
  const img = nativeImage.createFromPath(absPath)
  if (img.isEmpty()) return null
  const size = img.getSize()
  const longest = Math.max(size.width, size.height)
  const maxPx = 1024
  const out =
    longest > maxPx
      ? img.resize({
          width: Math.round((size.width * maxPx) / longest),
          height: Math.round((size.height * maxPx) / longest),
          quality: 'good'
        })
      : img
  return { name, dataUrl: `data:image/jpeg;base64,${out.toJPEG(85).toString('base64')}` }
}

function sceneRefs(projectId: string, row: Row, scene: VideoProductScene): canvas.CanvasRef[] {
  const refs: canvas.CanvasRef[] = []
  const photoIndex = Number(scene.product_photo)
  const photos = parsePhotos(row.product_photos_json)
  const photo = photos[photoIndex] ?? photos[0]
  if (photo) {
    const ref = refFromFile(join(photoDir(projectId), photo), 'EXACT PRODUCT REFERENCE — preserve product identity')
    if (ref) refs.push(ref)
  }
  if (row.presenter_id && row.visual_style !== 'faceless-unboxing' && ['presenter', 'dialog', 'review'].includes(row.narration_format)) {
    try {
      const presenter = presenterAssetFilePaths(row.presenter_id)
      const abs = presenter.portraitPath ?? presenter.sheetPath
      if (abs) {
        const ref = refFromFile(abs, 'Presenter identity reference')
        if (ref) refs.push(ref)
      }
    } catch { /* optional stale reference */ }
  }
  if (row.background_id) {
    try {
      const ref = refFromFile(backgroundAssetAbsPath(row.background_id), 'Selected background reference')
      if (ref) refs.push(ref)
    } catch { /* optional stale reference */ }
  }
  return refs
}

export function getVideoProductStoryboard(projectId: string): VideoProductStoryboard | null {
  return readStoryboard(rowOf(projectId).scenes_json)
}

export async function generateVideoProductStoryboard(projectId: string): Promise<VideoProduct> {
  const row = rowOf(projectId)
  const script = parseScript(row.script_json)
  if (!script || !scriptTotalText(script)) throw new Error('Buat dan simpan naskah dulu sebelum membuat storyboard.')
  const photos = parsePhotos(row.product_photos_json)
  if (!photos.length) throw new Error('Unggah minimal satu foto produk sebelum membuat storyboard.')
  const prompt = buildStoryboardPrompt(row, script, photos.length)
  const result = await generateJson<{ scenes?: unknown[]; style_reference?: string }>({
    system: 'You are a storyboard planner for short product affiliate videos. Return only valid JSON matching the schema. Use the provided script and product facts only. Never invent product claims. Keep visual prompts descriptive for one individual frame, not a multi-panel sheet.',
    prompt,
    schema: VIDEO_SCRIPT_SCHEMA,
    name: 'video_product_storyboard'
  })
  const rawScenes = Array.isArray(result.scenes) ? result.scenes : []
  if (rawScenes.length < 3 || rawScenes.length > 10) throw new Error('Storyboard harus berisi 3–10 scene. Coba buat ulang.')
  const [min, max] = clampSceneCount(row.duration_sec)
  if (rawScenes.length < min || rawScenes.length > max) throw new Error(`Untuk durasi ${row.duration_sec} detik, storyboard perlu ${min}–${max} scene. Coba buat ulang.`)
  const scenes = rawScenes.map(validStoryboardScene)
  if (scenes.some((s) => !s || !s.title || !s.visual_prompt)) throw new Error('Ada scene yang belum lengkap. Coba buat ulang storyboard.')
  const valid = scenes as VideoProductScene[]
  const durations = distributeSceneDurations(valid.length, row.duration_sec)
  valid.forEach((scene, i) => { scene.index = i + 1; scene.duration_sec = durations[i] })
  valid[valid.length - 1].scene_type = 'cta'
  valid[valid.length - 1].narration = valid[valid.length - 1].narration || script.cta
  valid[valid.length - 1].overlay_text = valid[valid.length - 1].overlay_text || row.cta
  const storyboard: VideoProductStoryboard = {
    scenes: valid,
    total_sec: row.duration_sec,
    style_reference: str(result.style_reference),
    generated_at: Date.now()
  }
  getDb().prepare('UPDATE video_products SET scenes_json = ?, status = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(storyboard), 'storyboard-ready', Date.now(), projectId)
  return getVideoProduct(projectId)
}

export function saveVideoProductStoryboard(projectId: string, storyboard: VideoProductStoryboard): VideoProduct {
  rowOf(projectId)
  if (!Array.isArray(storyboard.scenes) || storyboard.scenes.length < 1 || storyboard.scenes.length > 10) throw new Error('Storyboard harus berisi 1–10 scene.')
  const scenes = storyboard.scenes.map((raw, i) => {
    const s = validStoryboardScene(raw)
    if (!s) throw new Error(`Data scene ${i + 1} tidak valid.`)
    return { ...s, id: raw.id || s.id, index: i + 1, image_path: raw.image_path ?? null, image_status: raw.image_status ?? 'none' }
  })
  const total = Math.round(scenes.reduce((sum, s) => sum + s.duration_sec, 0) * 10) / 10
  const clean: VideoProductStoryboard = { ...storyboard, scenes, total_sec: total, generated_at: storyboard.generated_at ?? Date.now() }
  getDb().prepare('UPDATE video_products SET scenes_json = ?, status = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(clean), 'storyboard-ready', Date.now(), projectId)
  return getVideoProduct(projectId)
}

export async function generateVideoProductSceneImage(projectId: string, sceneId: string): Promise<VideoProduct> {
  const row = rowOf(projectId)
  const storyboard = readStoryboard(row.scenes_json)
  if (!storyboard) throw new Error('Buat storyboard dulu sebelum generate gambar scene.')
  const scene = storyboard.scenes.find((s) => s.id === sceneId)
  if (!scene) throw new Error('Scene tidak ditemukan.')
  if (!scene.visual_prompt.trim()) throw new Error('Isi prompt visual scene dulu.')
  const status = canvas.canvasStatus()
  if (!status.connected) throw new Error('Canvas belum tersambung. Buka tab Canvas Gemini dulu lewat ekstensi Chrome.')
  const refs = sceneRefs(projectId, row, scene)
  if (refs.length && status.refs === false) throw new Error('Canvas yang terbuka belum mendukung foto referensi. Perbarui tab Canvas dulu.')
  const result = await withQueueSlot('canvas', async (signal) => canvas.canvasImage(scene.visual_prompt, row.format, refs, signal))
  if (!result?.data) throw new Error('Canvas selesai tanpa file gambar scene.')
  const fileName = `scene-${String(scene.index).padStart(2, '0')}-${Date.now()}.png`
  writeFileSync(join(sceneImageDir(projectId), fileName), Buffer.from(result.data, 'base64'))
  scene.image_path = fileName
  scene.image_status = 'ready'
  const next = { ...storyboard, scenes: storyboard.scenes.map((s) => s.id === scene.id ? scene : s) }
  getDb().prepare('UPDATE video_products SET scenes_json = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(next), Date.now(), projectId)
  return getVideoProduct(projectId)
}

export function videoProductSceneImageUrl(projectId: string, fileName: string): string {
  return `studio://vprod/${projectId}/scenes/${encodeURIComponent(fileName)}`
}


function parseScript(raw: string | null): VideoProductScript | null {
  if (!raw) return null
  try {
    const obj = JSON.parse(raw) as Partial<VideoProductScript>
    if (!obj || typeof obj !== 'object') return null
    return {
      hook: typeof obj.hook === 'string' ? obj.hook : '',
      problem: typeof obj.problem === 'string' ? obj.problem : '',
      solution: typeof obj.solution === 'string' ? obj.solution : '',
      proof: typeof obj.proof === 'string' ? obj.proof : '',
      cta: typeof obj.cta === 'string' ? obj.cta : '',
      estimated_sec: typeof obj.estimated_sec === 'number' ? obj.estimated_sec : undefined,
      tone: typeof obj.tone === 'string' ? obj.tone : undefined,
      generated_at: typeof obj.generated_at === 'number' ? obj.generated_at : undefined
    }
  } catch {
    return null
  }
}

function parseBenefits(raw: string | null): string[] {
  if (!raw) return []
  try {
    const list = JSON.parse(raw) as unknown
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

function scriptTotalText(s: Pick<VideoProductScript, 'hook' | 'problem' | 'solution' | 'proof' | 'cta'>): string {
  return [s.hook, s.problem, s.solution, s.proof, s.cta].join(' ').trim()
}

function estimateScriptSec(text: string): number {
  const words = text.split(/\s+/).filter(Boolean).length
  return Math.max(1, Math.round(words / 2.4))
}

function formatScriptForPrompt(s: VideoProductScript): string {
  return [
    `HOOK: ${s.hook}`,
    `MASALAH: ${s.problem}`,
    `SOLUSI: ${s.solution}`,
    `BUKTI: ${s.proof}`,
    `CTA: ${s.cta}`
  ].join('\n')
}

function narrationGuidance(id: string): string {
  switch (id) {
    case 'vo':
      return 'Voice-over tanpa pembicara di layar. Naskah dibaca narator; jangan menulis dialog atau aksi kamera sebagai narasi.'
    case 'presenter':
      return 'Presenter berbicara langsung ke kamera dengan bahasa natural, pertama orang ("aku"), seperti merekomendasikan produk ke penonton.'
    case 'dialog':
      return 'Tulis dialog antara dua orang (A dan B). Beri label "A:" dan "B:" di dalam blok naskah. Percakapan harus terdengar natural dan bergantian membahas produk.'
    case 'asmr':
      return 'Nada suara lembut, pelan, dan sensori. Kalimat pendek, banyak ruang jeda, minim klaim berlebihan, fokus pengalaman memakai produk.'
    case 'tutorial':
      return 'Gaya tutorial langkah demi langkah yang praktis. Jelaskan cara memakai atau mencoba produk dengan urutan yang jelas dan mudah diikuti.'
    case 'review':
      return 'Testimoni personal yang jujur dan masuk akal. Ceritakan pengalaman memakai produk, sebutkan plus-minus secara wajar, hindari klaim berlebihan.'
    default:
      return 'Gunakan bahasa lisan yang natural dan mudah diucapkan.'
  }
}

const SCRIPT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    hook: { type: 'string', description: 'Pembuka singkat 1–2 kalimat yang menarik perhatian dalam 2–4 detik pertama.' },
    problem: { type: 'string', description: 'Masalah atau kebutuhan penonton yang relevan dengan produk, 1–2 kalimat.' },
    solution: { type: 'string', description: 'Cara produk menyelesaikan masalah, fokus pada keunggulan yang diberikan di brief.' },
    proof: { type: 'string', description: 'Bukti, detail produk, atau alasan percaya; hanya gunakan fakta dari brief.' },
    cta: { type: 'string', description: 'Ajakan bertindak singkat sesuai CTA yang diminta.' }
  },
  required: ['hook', 'problem', 'solution', 'proof', 'cta']
}

const HOOK_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    hook: { type: 'string', description: 'Hook baru yang singkat dan menarik, 1–2 kalimat.' }
  },
  required: ['hook']
}

function buildScriptBrief(row: Row): string {
  const cat = PRODUCT_CATEGORIES.find((c) => c.id === row.category)?.name ?? row.category
  const fmt = NARRATION_FORMATS.find((f) => f.id === row.narration_format)
  const style = VIDEO_VISUAL_STYLES.find((s) => s.id === row.visual_style)
  const benefits = parseBenefits(row.benefits_json)
  const aspect = row.format === '9:16' ? 'vertical 9:16' : row.format === '1:1' ? 'square 1:1' : 'landscape 16:9'
  const targetWords = Math.max(25, Math.round(row.duration_sec * 2.4))
  return [
    'BRIEF PRODUK:',
    `Nama produk: ${row.name}`,
    `Kategori: ${cat}`,
    row.price ? `Harga: ${row.price}` : 'Harga: tidak diberikan',
    benefits.length ? `Keunggulan:\n- ${benefits.join('\n- ')}` : 'Keunggulan: tidak diberikan',
    row.problem ? `Masalah yang diselesaikan: ${row.problem}` : 'Masalah yang diselesaikan: tidak diberikan',
    row.target_audience ? `Target pembeli: ${row.target_audience}` : 'Target pembeli: tidak diberikan',
    `CTA: ${row.cta}`,
    `Pengaturan video: ${aspect}, durasi target ${row.duration_sec} detik, bahasa ${row.language}`,
    `Format narasi: ${fmt?.name ?? row.narration_format} — ${fmt?.description ?? ''}`,
    `Pedoman format narasi: ${narrationGuidance(row.narration_format)}`,
    `Gaya visual: ${style?.name ?? row.visual_style} — ${style?.description ?? ''}`,
    `Target panjang naskah: sekitar ${targetWords} kata lisan total (boleh lebih kurang 15%), agar pas untuk ${row.duration_sec} detik.`
  ].join('\n')
}

const SCRIPT_SYSTEM = [
  'You are a senior affiliate short-video scriptwriter for TikTok and Shopee Affiliate in Indonesia.',
  'Write natural spoken-language scripts that fit the exact product brief and selected narration format.',
  'Return JSON only with exactly five fields: hook, problem, solution, proof, cta.',
  'Use only facts in the product brief. Never invent ingredients, certifications, prices, discounts, test results, or guarantees.',
  'Never claim the product cures, treats, or prevents disease. Avoid absolute guarantees such as "100%", "dijamin", "pasti sembuh", or "tanpa efek samping".',
  'Keep sentences short and easy to read aloud for text-to-speech.',
  'Every field must be non-empty. Write in the requested language.'
].join(' ')

function actionInstruction(options: VideoProductScriptOptions): string {
  switch (options.action) {
    case 'soft':
      return 'Lebih soft selling: turunkan tekanan jual, gunakan bahasa mengajak dan berbagi pengalaman yang lebih halus.'
    case 'hard':
      return 'Lebih hard selling: lebih langsung, tegas, dan persuasif, tetapi semua klaim tetap jujur dan berdasar brief.'
    case 'short':
      return 'Lebih singkat: padatkan naskah ke sekitar 65–75% panjang sebelumnya, buang kalimat berulang, tetap lengkap lima blok.'
    case 'urgency':
      return 'Tambah urgency yang wajar (misalnya promo atau stok terbatas) tanpa mengarang fakta atau menakut-nakuti penonton.'
    case 'no-medical':
      return 'Hindari semua klaim medis atau kesehatan: jangan sebut penyakit, pengobatan, penyembuhan, atau efek samping. Gunakan bahasa kosmetik/pengalaman pemakaian yang aman.'
    case 'tone':
      return `Ubah gaya bahasa menjadi: ${options.tone || 'Santai'}. Pertahankan inti informasi produk dan struktur lima blok.`
    default:
      return ''
  }
}

export function parseVideoProductScriptInput(raw: string | null): VideoProductScript | null {
  return parseScript(raw)
}

export async function generateVideoProductScript(
  projectId: string,
  options: VideoProductScriptOptions = {}
): Promise<VideoProduct> {
  const row = rowOf(projectId)
  const photos = parsePhotos(row.product_photos_json)
  if (!row.name.trim() || row.name.trim() === 'Video produk baru') {
    throw new Error('Isi nama produk dulu di Step Produk.')
  }
  if (photos.length === 0) throw new Error('Unggah minimal satu foto produk dulu di Step Produk.')
  const existing = parseScript(row.script_json)
  const action = options.action ?? 'full'
  const brief = buildScriptBrief(row)

  if (action === 'hook') {
    if (!existing) throw new Error('Buat naskah utama dulu sebelum membuat ulang hook.')
    const prompt = [
      brief,
      `NASKAH SAAT INI:\n${formatScriptForPrompt(existing)}`,
      'Tulis ulang HANYA bagian hook agar lebih segar dan menarik. Jangan mengubah blok lain. Kembalikan JSON berisi field hook saja.'
    ].join('\n\n')
    const res = await generateJson<{ hook?: string }>({
      system: SCRIPT_SYSTEM,
      prompt,
      schema: HOOK_SCHEMA,
      name: 'video_product_hook'
    })
    const hook = str(res.hook)
    if (!hook) throw new Error('Model tidak menghasilkan hook baru. Coba lagi.')
    const next: VideoProductScript = {
      ...existing,
      hook,
      estimated_sec: estimateScriptSec(scriptTotalText({ ...existing, hook })),
      generated_at: Date.now()
    }
    const clean: VideoProductScript = {
      hook: next.hook,
      problem: next.problem,
      solution: next.solution,
      proof: next.proof,
      cta: next.cta,
      estimated_sec: next.estimated_sec,
      tone: existing.tone,
      generated_at: next.generated_at
    }
    getDb()
      .prepare('UPDATE video_products SET script_json = ?, status = ?, updated_at = ? WHERE id = ?')
      .run(JSON.stringify(clean), 'script-ready', Date.now(), projectId)
    return getVideoProduct(projectId)
  }

  const instruction = actionInstruction({ ...options, action })
  const useExisting = action !== 'full' && action !== 'regenerate' && existing !== null
  const prompt = [
    brief,
    useExisting ? `NASKAH SAAT INI YANG PERLU DISEMPURNAKAN:\n${formatScriptForPrompt(existing)}` : '',
    instruction ? `INSTRUKSI PERUBAHAN: ${instruction}` : '',
    action === 'no-medical'
      ? 'Gunakan bahasa yang aman: fokus pada tampilan, kenyamanan, dan pengalaman pemakaian; jangan menyebut penyakit atau pengobatan.'
      : 'Tetap jujur, hanya gunakan fakta dari brief, dan tulis kelima blok secara lengkap.'
  ]
    .filter(Boolean)
    .join('\n\n')

  const res = await generateJson<Partial<VideoProductScript>>({
    system: SCRIPT_SYSTEM,
    prompt,
    schema: SCRIPT_SCHEMA,
    name: 'video_product_script'
  })
  const prev = useExisting ? existing : null
  const next: VideoProductScript = {
    hook: str(res.hook) || prev?.hook || '',
    problem: str(res.problem) || prev?.problem || '',
    solution: str(res.solution) || prev?.solution || '',
    proof: str(res.proof) || prev?.proof || '',
    cta: str(res.cta) || prev?.cta || '',
    tone: options.tone ?? prev?.tone,
    generated_at: Date.now()
  }
  if (!scriptTotalText(next)) throw new Error('Model tidak menghasilkan naskah. Coba lagi atau pilih model lain di Pengaturan.')
  next.estimated_sec = estimateScriptSec(scriptTotalText(next))
  getDb()
    .prepare('UPDATE video_products SET script_json = ?, status = ?, updated_at = ? WHERE id = ?')
    .run(JSON.stringify(next), 'script-ready', Date.now(), projectId)
  return getVideoProduct(projectId)
}

export function saveVideoProductScript(projectId: string, script: VideoProductScript): VideoProduct {
  rowOf(projectId)
  const clean: VideoProductScript = {
    hook: str(script.hook),
    problem: str(script.problem),
    solution: str(script.solution),
    proof: str(script.proof),
    cta: str(script.cta),
    tone: str(script.tone) || undefined,
    generated_at: Date.now()
  }
  if (!scriptTotalText(clean)) throw new Error('Naskah masih kosong. Isi minimal satu blok naskah dulu.')
  clean.estimated_sec = estimateScriptSec(scriptTotalText(clean))
  getDb()
    .prepare('UPDATE video_products SET script_json = ?, status = ?, updated_at = ? WHERE id = ?')
    .run(JSON.stringify(clean), 'script-ready', Date.now(), projectId)
  return getVideoProduct(projectId)
}

export async function downloadVideoProductOutput(id: string): Promise<void> {
  const row = rowOf(id)
  if (!row.output_path) throw new Error('Video ini belum punya output MP4')
  const abs = join(videoProductsRoot(), row.output_path)
  const result = await dialog.showSaveDialog({
    title: 'Unduh video product',
    defaultPath: `${row.name.replace(/[^a-z0-9]+/gi, '-')}.mp4`,
    filters: [{ name: 'MP4 Video', extensions: ['mp4'] }]
  })
  if (result.canceled || !result.filePath) return
  cpSync(abs, result.filePath)
}
