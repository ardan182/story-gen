import { randomUUID } from 'node:crypto'
import { app, dialog, nativeImage } from 'electron'
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { extname, join } from 'node:path'
import { VISUAL_STYLES } from '@shared/styles'
import type { CharacterAsset, CharacterAssetDraft } from '@shared/types'
import * as canvas from './canvas'
import { canvasStatus } from './canvas'
import { getDb } from './db'
import { buildPortraitPrompt, buildSheetPrompt } from './generation'
import { withQueueSlot } from './jobs'
import { characterLibraryRoot, characterLibraryUrl } from './paths'

/** Progress callback for the Character Sheet Maker draft flow. */
export type LibraryProgress = (progress: number, message: string) => void

interface Row {
  id: string
  name: string
  prompt: string
  style_id: string
  sheet_path: string
  portrait_path: string | null
  photos_json: string
  favorite: number
  created_at: number
  updated_at: number
}

const MAX_PHOTOS = 5
const MAX_REF_PX = 1024
const MAX_STORED_PX = 1600

function parsePhotos(raw: string): string[] {
  try {
    const list = JSON.parse(raw) as unknown
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

function assetDir(id: string): string {
  const dir = join(characterLibraryRoot(), id)
  mkdirSync(dir, { recursive: true })
  return dir
}

function toAsset(r: Row): CharacterAsset {
  return {
    id: r.id,
    name: r.name,
    prompt: r.prompt,
    styleId: r.style_id,
    sheetUrl: characterLibraryUrl(`${r.id}/${r.sheet_path}`),
    portraitUrl: r.portrait_path ? characterLibraryUrl(`${r.id}/${r.portrait_path}`) : null,
    photoUrls: parsePhotos(r.photos_json).map((p) => characterLibraryUrl(`${r.id}/${p}`)),
    favorite: Boolean(r.favorite),
    createdAt: r.created_at,
    updatedAt: r.updated_at
  }
}

function rowOf(id: string): Row {
  const row = getDb().prepare('SELECT * FROM character_assets WHERE id = ?').get(id) as Row | undefined
  if (!row) throw new Error('Asset karakter tidak ditemukan')
  return row
}

function cleanText(value: unknown, max: number): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
}

function validateStyle(styleId: string): void {
  if (!VISUAL_STYLES.some((s) => s.id === styleId)) throw new Error('Template gaya visual tidak dikenal')
}

function validatePhotos(photos: unknown): string[] {
  if (!Array.isArray(photos)) return []
  const list = photos.filter((p): p is string => typeof p === 'string' && p.length > 0)
  if (list.length > MAX_PHOTOS) throw new Error(`Maksimal ${MAX_PHOTOS} foto referensi`)
  for (const p of list) {
    if (!/^data:image\/(png|jpeg|jpg|webp);base64,/i.test(p)) {
      throw new Error('Format foto tidak didukung. Pakai JPG, PNG, atau WebP.')
    }
  }
  return list
}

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
      name: `Photo ${i + 1}${i === 0 ? ' (main identity)' : ''}`,
      dataUrl: `data:image/jpeg;base64,${buf.toString('base64')}`
    }
  })
}

function extFromMime(mimeType: string, fallback: string): string {
  if (/png/i.test(mimeType)) return '.png'
  if (/jpe?g/i.test(mimeType)) return '.jpg'
  if (/webp/i.test(mimeType)) return '.webp'
  return fallback
}

function draftRoot(): string {
  const dir = join(characterLibraryRoot(), 'drafts')
  mkdirSync(dir, { recursive: true })
  return dir
}

function cleanupOldDrafts(): void {
  const root = draftRoot()
  const cutoff = Date.now() - 24 * 60 * 60 * 1000
  for (const name of readdirSync(root)) {
    const dir = join(root, name)
    try {
      if (statSync(dir).mtimeMs < cutoff) rmSync(dir, { recursive: true, force: true })
    } catch {
      // ignore cleanup errors
    }
  }
}

function draftDir(draftId: string): string {
  if (!/^[a-z0-9-]{8,}$/i.test(draftId)) throw new Error('Draft tidak valid')
  return join(draftRoot(), draftId)
}

function findDraftImage(dir: string, base: 'sheet' | 'portrait'): string | null {
  if (!existsSync(dir)) return null
  const file = readdirSync(dir).find((f) => f.startsWith(`${base}.`))
  return file ? join(dir, file) : null
}

interface GenerateInput {
  name: string
  prompt: string
  styleId: string
  photos: string[]
}

async function runDraft(input: GenerateInput, onProgress?: LibraryProgress): Promise<CharacterAssetDraft> {
  const name = cleanText(input.name, 120) || 'Karakter'
  const prompt = cleanText(input.prompt, 4000)
  const photos = validatePhotos(input.photos)
  validateStyle(input.styleId)
  if (!prompt && photos.length === 0) throw new Error('Unggah minimal satu foto atau tulis prompt dulu.')

  const status = canvasStatus()
  if (!status.connected) throw new Error('Canvas belum tersambung. Buka tab Canvas Gemini dulu lewat ekstensi Chrome.')
  if (photos.length > 0 && status.refs === false) {
    throw new Error('Canvas yang terbuka belum mendukung foto referensi (butuh app Canvas v6+). Perbarui tab Canvas atau generate tanpa foto.')
  }

  const refs = photosToRefs(photos)
  const description = prompt || 'the person shown in the attached reference photo(s)'
  const sheetPrompt = buildSheetPrompt(input.styleId, name, description, refs.length)
  const portraitPrompt = buildPortraitPrompt(input.styleId, name, description, refs.length)

  return withQueueSlot('canvas', async (signal) => {
    onProgress?.(0.05, 'Menyiapkan prompt')
    onProgress?.(0.14, 'Menggambar lembar karakter di Canvas Gemini')
    const sheet = await canvas.canvasImage(sheetPrompt, '19:6', refs, signal)
    if (!sheet?.data) throw new Error('Canvas selesai tanpa file lembar karakter')

    const draftId = randomUUID()
    const dir = draftDir(draftId)
    mkdirSync(dir, { recursive: true })
    onProgress?.(0.7, 'Menyimpan lembar karakter')
    const sheetExt = extFromMime(sheet.mimeType, '.png')
    const sheetFile = `sheet${sheetExt}`
    writeFileSync(join(dir, sheetFile), Buffer.from(sheet.data, 'base64'))

    let portraitFile: string | null = null
    try {
      onProgress?.(0.8, 'Menggambar potret wajah')
      const portrait = await canvas.canvasImage(portraitPrompt, '1:1', refs, signal)
      if (portrait?.data) {
        const ext = extFromMime(portrait.mimeType, '.png')
        portraitFile = `portrait${ext}`
        writeFileSync(join(dir, portraitFile), Buffer.from(portrait.data, 'base64'))
      }
    } catch (e) {
      if (signal.aborted) {
        rmSync(dir, { recursive: true, force: true })
        throw e
      }
      onProgress?.(0.94, 'Potret wajah gagal dibuat, lembar karakter tetap dipakai')
    }

    onProgress?.(1, 'Selesai')
    return {
      draftId,
      sheetUrl: characterLibraryUrl(`drafts/${draftId}/${sheetFile}`),
      portraitUrl: portraitFile ? characterLibraryUrl(`drafts/${draftId}/${portraitFile}`) : null
    }
  })
}

export async function generateCharacterAssetDraft(input: GenerateInput, onProgress?: LibraryProgress): Promise<CharacterAssetDraft> {
  return runDraft(input, onProgress)
}

export async function generateCharacterAssetDraftFromSaved(
  assetId: string,
  onProgress?: LibraryProgress
): Promise<CharacterAssetDraft> {
  const row = rowOf(assetId)
  const photos = parsePhotos(row.photos_json).map((rel) => {
    const abs = join(characterLibraryRoot(), row.id, rel)
    const bytes = readFileSync(abs)
    const ext = extname(rel).toLowerCase()
    const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg'
    return `data:${mime};base64,${bytes.toString('base64')}`
  })
  return runDraft({ name: row.name, prompt: row.prompt, styleId: row.style_id, photos }, onProgress)
}

export function listCharacterAssets(): CharacterAsset[] {
  cleanupOldDrafts()
  const rows = getDb().prepare('SELECT * FROM character_assets ORDER BY favorite DESC, updated_at DESC').all() as Row[]
  return rows.map(toAsset)
}

function removeDraft(draftId: string): void {
  rmSync(draftDir(draftId), { recursive: true, force: true })
}

export function saveNewCharacterAsset(input: {
  draftId: string
  name: string
  prompt: string
  styleId: string
  photos: string[]
}): CharacterAsset {
  const name = cleanText(input.name, 120)
  if (!name) throw new Error('Isi nama karakter dulu.')
  validateStyle(input.styleId)
  const photos = validatePhotos(input.photos)
  const draft = draftDir(input.draftId)
  const sheetAbs = findDraftImage(draft, 'sheet')
  if (!sheetAbs) throw new Error('Hasil generate tidak ditemukan. Generate ulang dulu.')
  const portraitAbs = findDraftImage(draft, 'portrait')

  const id = randomUUID()
  const dir = assetDir(id)
  const sheetFile = `sheet${extname(sheetAbs).toLowerCase() || '.png'}`
  copyFileSync(sheetAbs, join(dir, sheetFile))
  let portraitFile: string | null = null
  if (portraitAbs) {
    portraitFile = `portrait${extname(portraitAbs).toLowerCase() || '.png'}`
    copyFileSync(portraitAbs, join(dir, portraitFile))
  }

  const photoRels: string[] = []
  if (photos.length > 0) {
    const photoDir = join(dir, 'photos')
    mkdirSync(photoDir, { recursive: true })
    photos.forEach((dataUrl, i) => {
      const rel = `photos/${i + 1}.jpg`
      writeFileSync(join(dir, rel), compressPhoto(dataUrl, MAX_STORED_PX, 82))
      photoRels.push(rel)
    })
  }

  const now = Date.now()
  const row: Row = {
    id,
    name,
    prompt: cleanText(input.prompt, 4000),
    style_id: input.styleId,
    sheet_path: sheetFile,
    portrait_path: portraitFile,
    photos_json: JSON.stringify(photoRels),
    favorite: 0,
    created_at: now,
    updated_at: now
  }
  getDb()
    .prepare(
      `INSERT INTO character_assets (id, name, prompt, style_id, sheet_path, portrait_path, photos_json, favorite, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(row.id, row.name, row.prompt, row.style_id, row.sheet_path, row.portrait_path, row.photos_json, row.favorite, row.created_at, row.updated_at)
  removeDraft(input.draftId)
  return toAsset(row)
}

export function replaceCharacterAssetSheet(input: { assetId: string; draftId: string }): CharacterAsset {
  const row = rowOf(input.assetId)
  const draft = draftDir(input.draftId)
  const sheetAbs = findDraftImage(draft, 'sheet')
  if (!sheetAbs) throw new Error('Hasil generate tidak ditemukan. Generate ulang dulu.')
  const portraitAbs = findDraftImage(draft, 'portrait')
  const dir = assetDir(input.assetId)

  const oldSheet = join(dir, row.sheet_path)
  if (existsSync(oldSheet)) rmSync(oldSheet, { force: true })
  const sheetFile = `sheet${extname(sheetAbs).toLowerCase() || '.png'}`
  copyFileSync(sheetAbs, join(dir, sheetFile))
  let portraitFile = row.portrait_path
  if (portraitAbs) {
    if (row.portrait_path) {
      const oldPortrait = join(dir, row.portrait_path)
      if (existsSync(oldPortrait)) rmSync(oldPortrait, { force: true })
    }
    portraitFile = `portrait${extname(portraitAbs).toLowerCase() || '.png'}`
    copyFileSync(portraitAbs, join(dir, portraitFile))
  }
  const now = Date.now()
  getDb()
    .prepare('UPDATE character_assets SET sheet_path = ?, portrait_path = ?, updated_at = ? WHERE id = ?')
    .run(sheetFile, portraitFile, now, input.assetId)
  removeDraft(input.draftId)
  return toAsset({ ...row, sheet_path: sheetFile, portrait_path: portraitFile, updated_at: now })
}

export function duplicateCharacterAsset(id: string): CharacterAsset {
  const row = rowOf(id)
  const newId = randomUUID()
  const src = join(characterLibraryRoot(), row.id)
  const dst = assetDir(newId)
  if (existsSync(src)) cpSync(src, dst, { recursive: true })
  const now = Date.now()
  const next: Row = {
    ...row,
    id: newId,
    name: `${row.name} (salinan)`.slice(0, 120),
    favorite: 0,
    created_at: now,
    updated_at: now
  }
  getDb()
    .prepare(
      `INSERT INTO character_assets (id, name, prompt, style_id, sheet_path, portrait_path, photos_json, favorite, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(next.id, next.name, next.prompt, next.style_id, next.sheet_path, next.portrait_path, next.photos_json, next.favorite, next.created_at, next.updated_at)
  return toAsset(next)
}

export function removeCharacterAsset(id: string): void {
  rowOf(id)
  getDb().prepare('DELETE FROM character_assets WHERE id = ?').run(id)
  rmSync(join(characterLibraryRoot(), id), { recursive: true, force: true })
}

export function setFavoriteCharacterAsset(id: string, favorite: boolean): CharacterAsset {
  const row = rowOf(id)
  const value = favorite ? 1 : 0
  getDb().prepare('UPDATE character_assets SET favorite = ? WHERE id = ?').run(value, id)
  return toAsset({ ...row, favorite: value })
}

export function renameCharacterAsset(id: string, name: string): CharacterAsset {
  const row = rowOf(id)
  const clean = cleanText(name, 120)
  if (!clean) throw new Error('Isi nama karakter dulu.')
  const now = Date.now()
  getDb().prepare('UPDATE character_assets SET name = ?, updated_at = ? WHERE id = ?').run(clean, now, id)
  return toAsset({ ...row, name: clean, updated_at: now })
}

function safeFileName(value: string): string {
  return (value || 'karakter').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'karakter'
}

export async function downloadCharacterAsset(id: string, kind: 'sheet' | 'portrait'): Promise<string | null> {
  const row = rowOf(id)
  const rel = kind === 'portrait' ? row.portrait_path : row.sheet_path
  if (!rel) throw new Error(kind === 'portrait' ? 'Asset ini tidak punya portrait.' : 'Asset ini tidak punya sheet.')
  const src = join(characterLibraryRoot(), id, rel)
  if (!existsSync(src)) throw new Error('File gambar tidak ditemukan di folder asset.')
  const ext = extname(rel).toLowerCase() || '.png'
  const defaultPath = join(app.getPath('downloads'), `${safeFileName(row.name)}-${kind}${ext}`)
  const result = await dialog.showSaveDialog({
    title: kind === 'portrait' ? 'Download portrait karakter' : 'Download sheet karakter',
    defaultPath,
    filters: [{ name: 'Gambar', extensions: [ext.replace('.', '') || 'png'] }]
  })
  if (result.canceled || !result.filePath) return null
  copyFileSync(src, result.filePath)
  return result.filePath
}

/** Absolute paths of an asset's master files for copying into a project. */
export function characterAssetFilePaths(id: string): { sheet: string; portrait: string | null; name: string } {
  const row = rowOf(id)
  const dir = join(characterLibraryRoot(), id)
  return {
    name: row.name,
    sheet: join(dir, row.sheet_path),
    portrait: row.portrait_path ? join(dir, row.portrait_path) : null
  }
}
