import { randomUUID } from 'node:crypto'
import { dialog, nativeImage } from 'electron'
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
import type { PresenterAsset, VoiceCharacteristic } from '@shared/types'
import * as canvas from './canvas'
import { canvasStatus } from './canvas'
import { getDb } from './db'
import { withQueueSlot } from './jobs'
import { presenterLibraryRoot, presenterLibraryUrl } from './paths'

export type PresenterProgress = (progress: number, message: string) => void

interface Row {
  id: string
  name: string
  description: string | null
  voice_note: string | null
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

function parsePhotos(raw: string): string[] {
  try {
    const list = JSON.parse(raw) as unknown
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

function assetDir(id: string): string {
  const dir = join(presenterLibraryRoot(), id)
  mkdirSync(dir, { recursive: true })
  return dir
}

function draftDir(draftId: string): string {
  const dir = join(presenterLibraryRoot(), 'drafts', draftId)
  mkdirSync(dir, { recursive: true })
  return dir
}

function toAsset(r: Row): PresenterAsset {
  return {
    id: r.id,
    name: r.name,
    description: r.description,
    voice_note: (r.voice_note as VoiceCharacteristic | null) ?? null,
    sheet_path: r.sheet_path,
    portrait_path: r.portrait_path,
    photos_json: r.photos_json,
    created_at: r.created_at,
    updated_at: r.updated_at,
    favorite: r.favorite
  }
}

function rowOf(id: string): Row {
  const r = getDb().prepare('SELECT * FROM presenter_assets WHERE id = ?').get(id) as Row | undefined
  if (!r) throw new Error(`Presenter asset ${id} not found`)
  return r
}

export function presenterAssetFilePaths(id: string): {
  sheetPath: string
  portraitPath: string | null
  photosPaths: string[]
  name: string
} {
  const r = rowOf(id)
  const dir = assetDir(id)
  return {
    sheetPath: join(dir, r.sheet_path),
    portraitPath: r.portrait_path ? join(dir, r.portrait_path) : null,
    photosPaths: parsePhotos(r.photos_json).map((p) => join(dir, p)),
    name: r.name
  }
}

export function listPresenterAssets(): PresenterAsset[] {
  return (getDb().prepare('SELECT * FROM presenter_assets ORDER BY favorite DESC, updated_at DESC').all() as Row[]).map(toAsset)
}

export function getPresenterAsset(id: string): PresenterAsset {
  return toAsset(rowOf(id))
}

function buildPresenterSheetPrompt(name: string, description: string | null, photoCount: number): string {
  const desc = description?.trim() ? `\n\nPresenter description: ${description.trim()}` : ''
  const refNote =
    photoCount > 0
      ? `The ${photoCount} reference photo(s) show the EXACT identity of this person — same face, facial features, hair, skin tone, body build, and age. The photos are the source of truth; preserve the person exactly across every panel.`
      : 'Use the presenter description as the identity source and keep one consistent person across every panel.'

  return `Realistic presenter reference photo sheet of a real person named ${name}.${desc}

${refNote}

Create one panoramic reference sheet with TWO sections and NINE panels, no labels, captions, letters, or borders:
- Top section: four full-body views of the same person — front view, side profile facing the left edge of the image, side profile facing the right edge of the image, and back view.
- Bottom section: five head-and-shoulders views in a fan sweep — front, three-quarter left, left profile, right profile, three-quarter right.
Write directions from the viewer's side, not the person's side. Use natural studio lighting, a plain neutral warm-grey background, realistic photography, and a neutral relaxed expression. Same person in every panel.`
}

function buildPresenterPortraitPrompt(name: string, description: string | null, photoCount: number): string {
  const desc = description?.trim() ? ` ${description.trim()}` : ''
  const refNote =
    photoCount > 0
      ? 'The reference photo(s) are the source of truth for the face and likeness; preserve them exactly.'
      : 'Keep the same person as described.'
  return `Close-up head-and-shoulders realistic portrait of ${name}.${desc} ${refNote} Natural relaxed expression, soft studio lighting, plain neutral background, realistic photography, sharp focus on the face.`
}

export async function generatePresenterSheet(
  photos: string[],
  name: string,
  description: string | null,
  onProgress: PresenterProgress
): Promise<{ draftId: string; sheetUrl: string; portraitUrl: string | null }> {
  if (photos.length === 0) throw new Error('Minimal 1 foto presenter diperlukan')
  if (photos.length > MAX_PHOTOS) throw new Error(`Maksimal ${MAX_PHOTOS} foto`)
  if (!name.trim()) throw new Error('Nama presenter wajib diisi')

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

    for (let i = 0; i < photos.length; i++) {
      const storedBuf = compressPhoto(photos[i], MAX_STORED_PX, 90)
      writeFileSync(join(dir, `photo-${i + 1}.jpg`), storedBuf)
    }

    onProgress(0.14, 'Menggambar sheet presenter di Canvas Gemini…')
    const sheetPrompt = buildPresenterSheetPrompt(name.trim(), description, photos.length)
    const sheet = await canvas.canvasImage(sheetPrompt, '16:9', refs, signal)
    if (!sheet?.data) throw new Error('Canvas selesai tanpa file sheet presenter')
    onProgress(0.7, 'Menyimpan sheet presenter')
    writeFileSync(join(dir, 'sheet.png'), Buffer.from(sheet.data, 'base64'))

    let portraitUrl: string | null = null
    try {
      onProgress(0.78, 'Menggambar portrait presenter…')
      const portraitPrompt = buildPresenterPortraitPrompt(name.trim(), description, photos.length)
      const portrait = await canvas.canvasImage(portraitPrompt, '1:1', refs, signal)
      if (portrait?.data) {
        writeFileSync(join(dir, 'portrait.png'), Buffer.from(portrait.data, 'base64'))
        portraitUrl = presenterLibraryUrl(`drafts/${draftId}/portrait.png`)
      }
    } catch (e) {
      if (signal.aborted) throw e
      onProgress(0.94, 'Portrait gagal dibuat, sheet presenter tetap dipakai')
    }

    onProgress(1, 'Selesai')
    return {
      draftId,
      sheetUrl: presenterLibraryUrl(`drafts/${draftId}/sheet.png`),
      portraitUrl
    }
  })
}

export async function generatePresenterSheetFromSaved(
  id: string,
  onProgress: PresenterProgress
): Promise<{ draftId: string; sheetUrl: string; portraitUrl: string | null }> {
  const r = rowOf(id)
  const photos = parsePhotos(r.photos_json)
  if (photos.length === 0) throw new Error('Foto presenter tidak ditemukan untuk sheet ini')
  const dir = assetDir(id)
  const dataUrls = photos.map((photo) => {
    const abs = join(dir, photo)
    if (!existsSync(abs)) throw new Error(`Foto presenter tidak ditemukan: ${photo}`)
    return `data:image/jpeg;base64,${readFileSync(abs).toString('base64')}`
  })
  return generatePresenterSheet(dataUrls, r.name, r.description, onProgress)
}

export async function savePresenterAsset(
  draftId: string,
  name: string,
  description: string | null,
  voiceNote: VoiceCharacteristic | null
): Promise<PresenterAsset> {
  if (!name.trim()) throw new Error('Nama presenter wajib diisi')
  const draftPath = draftDir(draftId)
  if (!existsSync(join(draftPath, 'sheet.png'))) throw new Error('Draft sheet presenter tidak ditemukan')

  const id = randomUUID()
  const dir = assetDir(id)
  copyFileSync(join(draftPath, 'sheet.png'), join(dir, 'sheet.png'))
  const portraitExists = existsSync(join(draftPath, 'portrait.png'))
  if (portraitExists) copyFileSync(join(draftPath, 'portrait.png'), join(dir, 'portrait.png'))

  const photos = readdirSync(draftPath)
    .filter((f) => f.startsWith('photo-') && f.endsWith('.jpg'))
    .sort()
  for (const photo of photos) copyFileSync(join(draftPath, photo), join(dir, photo))

  const now = Date.now()
  getDb()
    .prepare(
      `INSERT INTO presenter_assets
       (id, name, description, voice_note, sheet_path, portrait_path, photos_json, created_at, updated_at, favorite)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
    )
    .run(
      id,
      name.trim(),
      description,
      voiceNote,
      'sheet.png',
      portraitExists ? 'portrait.png' : null,
      JSON.stringify(photos),
      now,
      now
    )

  rmSync(draftPath, { recursive: true, force: true })
  return toAsset(rowOf(id))
}

export async function replacePresenterSheet(id: string, draftId: string): Promise<PresenterAsset> {
  const draftPath = draftDir(draftId)
  if (!existsSync(join(draftPath, 'sheet.png'))) throw new Error('Draft sheet presenter tidak ditemukan')
  const r = rowOf(id)
  const dir = assetDir(id)
  copyFileSync(join(draftPath, 'sheet.png'), join(dir, r.sheet_path))
  if (existsSync(join(draftPath, 'portrait.png'))) {
    if (r.portrait_path) {
      copyFileSync(join(draftPath, 'portrait.png'), join(dir, r.portrait_path))
    } else {
      const nextPortrait = 'portrait.png'
      copyFileSync(join(draftPath, 'portrait.png'), join(dir, nextPortrait))
      getDb().prepare('UPDATE presenter_assets SET portrait_path = ? WHERE id = ?').run(nextPortrait, id)
    }
  }
  rmSync(draftPath, { recursive: true, force: true })
  getDb().prepare('UPDATE presenter_assets SET updated_at = ? WHERE id = ?').run(Date.now(), id)
  return toAsset(rowOf(id))
}

export function duplicatePresenterAsset(id: string): PresenterAsset {
  const r = rowOf(id)
  const newId = randomUUID()
  const srcDir = assetDir(id)
  const dstDir = assetDir(newId)
  copyFileSync(join(srcDir, r.sheet_path), join(dstDir, r.sheet_path))
  if (r.portrait_path) copyFileSync(join(srcDir, r.portrait_path), join(dstDir, r.portrait_path))
  for (const photo of parsePhotos(r.photos_json)) {
    copyFileSync(join(srcDir, photo), join(dstDir, photo))
  }
  const now = Date.now()
  getDb()
    .prepare(
      `INSERT INTO presenter_assets
       (id, name, description, voice_note, sheet_path, portrait_path, photos_json, created_at, updated_at, favorite)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
    )
    .run(newId, `${r.name} (copy)`, r.description, r.voice_note, r.sheet_path, r.portrait_path, r.photos_json, now, now)
  return toAsset(rowOf(newId))
}

export function removePresenterAsset(id: string): void {
  rmSync(assetDir(id), { recursive: true, force: true })
  getDb().prepare('DELETE FROM presenter_assets WHERE id = ?').run(id)
}

export function togglePresenterFavorite(id: string): PresenterAsset {
  getDb().prepare('UPDATE presenter_assets SET favorite = NOT favorite, updated_at = ? WHERE id = ?').run(Date.now(), id)
  return toAsset(rowOf(id))
}

export function renamePresenterAsset(id: string, name: string): PresenterAsset {
  if (!name.trim()) throw new Error('Nama presenter tidak boleh kosong')
  getDb().prepare('UPDATE presenter_assets SET name = ?, updated_at = ? WHERE id = ?').run(name.trim(), Date.now(), id)
  return toAsset(rowOf(id))
}

export async function downloadPresenterSheet(id: string): Promise<void> {
  const { sheetPath, name } = presenterAssetFilePaths(id)
  const result = await dialog.showSaveDialog({
    title: 'Unduh sheet presenter',
    defaultPath: `${name.replace(/[^a-z0-9]+/gi, '-')}-sheet.png`,
    filters: [{ name: 'PNG Image', extensions: ['png'] }]
  })
  if (result.canceled || !result.filePath) return
  copyFileSync(sheetPath, result.filePath)
}

export async function downloadPresenterPortrait(id: string): Promise<void> {
  const { portraitPath, name } = presenterAssetFilePaths(id)
  if (!portraitPath) throw new Error('Presenter ini tidak punya portrait')
  const result = await dialog.showSaveDialog({
    title: 'Unduh portrait presenter',
    defaultPath: `${name.replace(/[^a-z0-9]+/gi, '-')}-portrait.png`,
    filters: [{ name: 'PNG Image', extensions: ['png'] }]
  })
  if (result.canceled || !result.filePath) return
  copyFileSync(portraitPath, result.filePath)
}
