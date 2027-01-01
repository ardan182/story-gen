import { randomUUID } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { dialog, nativeImage } from 'electron'
import type { ProductCategory, VideoProduct, VideoProductInput } from '@shared/types'
import { getDb } from './db'
import { productAssetFilePaths } from './product-assets'
import { videoProductsRoot } from './paths'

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
