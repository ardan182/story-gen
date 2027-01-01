import { randomUUID } from 'node:crypto'
import { dialog } from 'electron'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { join } from 'node:path'
import { nativeImage } from 'electron'
import { PRODUCT_SHOWCASE_STYLES } from '@shared/styles'
import type { ProductAsset, ProductCategory, ProductShowcaseStyleId } from '@shared/types'
import * as canvas from './canvas'
import { canvasStatus } from './canvas'
import { getDb } from './db'
import { withQueueSlot } from './jobs'
import { productLibraryRoot, productLibraryUrl } from './paths'

/** Progress callback for Product Sheet Maker draft flow. */
export type ProductProgress = (progress: number, message: string) => void

interface Row {
  id: string
  name: string
  category: string
  description: string | null
  style_id: string
  sheet_path: string
  photos_json: string
  favorite: number
  created_at: number
  updated_at: number
}

const MAX_PHOTOS = 8
const MAX_REF_PX = 1024
const MAX_STORED_PX = 1600

function compressPhoto(dataUrl: string, maxPx: number, quality: number): Buffer {
  const img = nativeImage.createFromDataURL(dataUrl)
  if (img.isEmpty()) throw new Error('Foto tidak bisa dibaca. Coba pilih foto lain.')
  const size = img.getSize()
  const longest = Math.max(size.width, size.height)
  const out =
    longest > maxPx
      ? img.resize({
          width: Math.round((size.width * maxPx) / longest),
          height: Math.round((size.height * maxPx) / longest),
          quality: 'good'
        })
      : img
  return out.toJPEG(quality)
}

function photosToRefs(photos: string[]): canvas.CanvasRef[] {
  return photos.map((dataUrl, i) => {
    const buf = compressPhoto(dataUrl, MAX_REF_PX, 85)
    return {
      name: `Photo ${i + 1}${i === 0 ? ' (main product)' : ''}`,
      dataUrl: `data:image/jpeg;base64,${buf.toString('base64')}`
    }
  })
}

function parsePhotos(raw: string): string[] {
  try {
    const list = JSON.parse(raw) as unknown
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

function assetDir(id: string): string {
  const dir = join(productLibraryRoot(), id)
  mkdirSync(dir, { recursive: true })
  return dir
}

function draftDir(draftId: string): string {
  const dir = join(productLibraryRoot(), 'drafts', draftId)
  mkdirSync(dir, { recursive: true })
  return dir
}

function toAsset(r: Row): ProductAsset {
  return {
    id: r.id,
    name: r.name,
    category: r.category as ProductCategory,
    description: r.description,
    style_id: r.style_id as ProductShowcaseStyleId,
    sheet_path: r.sheet_path,
    photos_json: r.photos_json,
    created_at: r.created_at,
    updated_at: r.updated_at,
    favorite: r.favorite
  }
}

function rowOf(id: string): Row {
  const db = getDb()
  const r = db.prepare('SELECT * FROM product_assets WHERE id = ?').get(id) as Row | undefined
  if (!r) throw new Error(`Product asset ${id} not found`)
  return r
}

export function productAssetFilePaths(id: string): {
  sheetPath: string
  photosPaths: string[]
  name: string
} {
  const r = rowOf(id)
  const dir = assetDir(id)
  const sheetPath = join(dir, r.sheet_path)
  const photos = parsePhotos(r.photos_json)
  const photosPaths = photos.map((p) => join(dir, p))
  return { sheetPath, photosPaths, name: r.name }
}

export function listProductAssets(): ProductAsset[] {
  const db = getDb()
  const rows = db
    .prepare('SELECT * FROM product_assets ORDER BY favorite DESC, updated_at DESC')
    .all() as Row[]
  return rows.map(toAsset)
}

export function getProductAsset(id: string): ProductAsset {
  return toAsset(rowOf(id))
}

export async function generateProductSheet(
  photos: string[],
  name: string,
  category: ProductCategory,
  description: string | null,
  styleId: ProductShowcaseStyleId,
  onProgress: ProductProgress
): Promise<{ draftId: string; sheetUrl: string }> {
  if (photos.length === 0) throw new Error('Minimal 1 foto produk diperlukan')
  if (photos.length > MAX_PHOTOS) throw new Error(`Maksimal ${MAX_PHOTOS} foto`)
  if (!name.trim()) throw new Error('Nama produk wajib diisi')

  const style = PRODUCT_SHOWCASE_STYLES.find((s) => s.id === styleId)
  if (!style) throw new Error(`Style ${styleId} tidak ditemukan`)

  const status = canvasStatus()
  if (!status.connected)
    throw new Error('Canvas belum tersambung. Buka tab Canvas Gemini dulu lewat ekstensi Chrome.')
  if (photos.length > 0 && status.refs === false) {
    throw new Error('Canvas yang terbuka belum mendukung foto referensi (butuh app Canvas v6+). Perbarui tab Canvas dulu.')
  }

  const draftId = randomUUID()
  const dir = draftDir(draftId)

  return withQueueSlot('canvas', async (signal) => {
    onProgress(0.05, 'Menyiapkan foto…')

    const refs = photosToRefs(photos)
    const storedPhotos: string[] = []

    for (let i = 0; i < photos.length; i++) {
      const storedBuf = compressPhoto(photos[i], MAX_STORED_PX, 90)
      const storedName = `photo-${i + 1}.jpg`
      writeFileSync(join(dir, storedName), storedBuf)
      storedPhotos.push(storedName)
    }

    onProgress(0.14, 'Menggambar sheet produk di Canvas Gemini…')

    const prompt = buildProductSheetPrompt(name, category, description, style, photos.length)
    const sheetResult = await canvas.canvasImage(prompt, '16:9', refs, signal)
    if (!sheetResult?.data) throw new Error('Canvas selesai tanpa file sheet produk')

    onProgress(0.7, 'Menyimpan sheet produk')
    writeFileSync(join(dir, 'sheet.png'), Buffer.from(sheetResult.data, 'base64'))

    onProgress(1, 'Selesai')

    return {
      draftId,
      sheetUrl: productLibraryUrl(`drafts/${draftId}/sheet.png`)
    }
  })
}

export async function generateProductSheetFromSaved(
  id: string,
  onProgress: ProductProgress
): Promise<{ draftId: string; sheetUrl: string }> {
  const r = rowOf(id)
  const photos = parsePhotos(r.photos_json)
  if (photos.length === 0) throw new Error('Foto produk tidak ditemukan untuk sheet ini')

  const dir = assetDir(id)
  const dataUrls = photos.map((photo) => {
    const abs = join(dir, photo)
    if (!existsSync(abs)) throw new Error(`Foto produk tidak ditemukan: ${photo}`)
    return `data:image/jpeg;base64,${readFileSync(abs).toString('base64')}`
  })

  return generateProductSheet(
    dataUrls,
    r.name,
    r.category as ProductCategory,
    r.description,
    r.style_id as ProductShowcaseStyleId,
    onProgress
  )
}

function buildProductSheetPrompt(
  name: string,
  category: ProductCategory,
  description: string | null,
  style: { name: string; prompt: string },
  photoCount: number
): string {
  const photoNote =
    photoCount > 0
      ? `The ${photoCount} reference photo(s) show the EXACT product identity (shape, color, logo, packaging, label). The photos are the source of truth for the product's appearance — preserve every visible detail (brand name, text on packaging, product shape, color scheme, materials) exactly as shown. ${style.prompt}`
      : style.prompt

  const desc = description ? `\n\nProduct details: ${description}` : ''

  return `Product showcase photography: ${name} (${category})${desc}

Style: ${style.name}. ${photoNote}

Create a clean, professional product showcase image. The product must match the reference photos exactly — same shape, colors, packaging, labels, and branding. Do not invent or modify product details.

Output: one composed showcase image suitable for e-commerce or social media, highlighting the product clearly.`
}

export async function saveProductAsset(
  draftId: string,
  name: string,
  category: ProductCategory,
  description: string | null,
  styleId: ProductShowcaseStyleId
): Promise<ProductAsset> {
  const draftPath = draftDir(draftId)
  if (!existsSync(join(draftPath, 'sheet.png'))) {
    throw new Error('Draft sheet tidak ditemukan')
  }

  const id = randomUUID()
  const dir = assetDir(id)
  const sheetName = 'sheet.png'

  copyFileSync(join(draftPath, 'sheet.png'), join(dir, sheetName))

  const photos = readdirSync(draftPath)
    .filter((f) => f.startsWith('photo-') && f.endsWith('.jpg'))
    .sort()

  for (const photo of photos) {
    copyFileSync(join(draftPath, photo), join(dir, photo))
  }

  const db = getDb()
  const now = Date.now()

  db.prepare(
    `INSERT INTO product_assets (id, name, category, description, style_id, sheet_path, photos_json, created_at, updated_at, favorite)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
  ).run(id, name, category, description, styleId, sheetName, JSON.stringify(photos), now, now)

  rmSync(draftPath, { recursive: true, force: true })

  return toAsset(rowOf(id))
}

export async function replaceProductSheet(
  id: string,
  draftId: string
): Promise<ProductAsset> {
  const draftPath = draftDir(draftId)
  if (!existsSync(join(draftPath, 'sheet.png'))) {
    throw new Error('Draft sheet tidak ditemukan')
  }

  const r = rowOf(id)
  const dir = assetDir(id)

  copyFileSync(join(draftPath, 'sheet.png'), join(dir, r.sheet_path))

  rmSync(draftPath, { recursive: true, force: true })

  const db = getDb()
  db.prepare('UPDATE product_assets SET updated_at = ? WHERE id = ?').run(Date.now(), id)

  return toAsset(rowOf(id))
}

export function duplicateProductAsset(id: string): ProductAsset {
  const r = rowOf(id)
  const newId = randomUUID()
  const srcDir = assetDir(id)
  const dstDir = assetDir(newId)

  const photos = parsePhotos(r.photos_json)
  copyFileSync(join(srcDir, r.sheet_path), join(dstDir, r.sheet_path))
  for (const photo of photos) {
    copyFileSync(join(srcDir, photo), join(dstDir, photo))
  }

  const db = getDb()
  const now = Date.now()

  db.prepare(
    `INSERT INTO product_assets (id, name, category, description, style_id, sheet_path, photos_json, created_at, updated_at, favorite)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    newId,
    `${r.name} (copy)`,
    r.category,
    r.description,
    r.style_id,
    r.sheet_path,
    r.photos_json,
    now,
    now,
    0
  )

  return toAsset(rowOf(newId))
}

export function removeProductAsset(id: string): void {
  const dir = assetDir(id)
  rmSync(dir, { recursive: true, force: true })

  const db = getDb()
  db.prepare('DELETE FROM product_assets WHERE id = ?').run(id)
}

export function toggleProductFavorite(id: string): ProductAsset {
  const db = getDb()
  db.prepare('UPDATE product_assets SET favorite = NOT favorite, updated_at = ? WHERE id = ?').run(
    Date.now(),
    id
  )
  return toAsset(rowOf(id))
}

export function renameProductAsset(id: string, name: string): ProductAsset {
  if (!name.trim()) throw new Error('Nama produk tidak boleh kosong')
  const db = getDb()
  db.prepare('UPDATE product_assets SET name = ?, updated_at = ? WHERE id = ?').run(
    name.trim(),
    Date.now(),
    id
  )
  return toAsset(rowOf(id))
}

export async function downloadProductSheet(id: string): Promise<void> {
  const { sheetPath, name } = productAssetFilePaths(id)
  const result = await dialog.showSaveDialog({
    title: 'Unduh sheet produk',
    defaultPath: `${name.replace(/[^a-z0-9]+/gi, '-')}-sheet.png`,
    filters: [{ name: 'PNG Image', extensions: ['png'] }]
  })

  if (result.canceled || !result.filePath) return

  copyFileSync(sheetPath, result.filePath)
}
