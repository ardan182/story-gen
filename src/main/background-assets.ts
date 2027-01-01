import { randomUUID } from 'node:crypto'
import { dialog, nativeImage } from 'electron'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { join } from 'node:path'
import { BACKGROUND_CATEGORIES, BACKGROUND_TEMPLATES } from '@shared/styles'
import type { BackgroundAsset, BackgroundCategory } from '@shared/types'
import { getDb } from './db'
import { backgroundLibraryRoot, backgroundTemplatesDir } from './paths'

interface Row {
  id: string
  name: string
  category: string
  is_template: number
  file_path: string
  created_at: number
  updated_at: number
  favorite: number
}

const TEMPLATE_ID_PREFIX = 'tpl-'
const templateOrder = new Map<string, number>(BACKGROUND_TEMPLATES.map((t, i) => [`${TEMPLATE_ID_PREFIX}${t.id}`, i]))

function toAsset(r: Row): BackgroundAsset {
  return {
    id: r.id,
    name: r.name,
    category: r.category as BackgroundCategory,
    is_template: r.is_template,
    file_path: r.file_path,
    created_at: r.created_at,
    updated_at: r.updated_at,
    favorite: r.favorite
  }
}

function rowOf(id: string): Row {
  const r = getDb().prepare('SELECT * FROM background_assets WHERE id = ?').get(id) as Row | undefined
  if (!r) throw new Error(`Background asset ${id} not found`)
  return r
}

/** Copies bundled template images into userData and seeds their DB rows once. */
export function ensureBackgroundTemplates(): void {
  const root = backgroundLibraryRoot()
  const destDir = join(root, 'templates')
  mkdirSync(destDir, { recursive: true })
  const db = getDb()
  const now = Date.now()
  const insert = db.prepare(
    `INSERT OR IGNORE INTO background_assets (id, name, category, is_template, file_path, created_at, updated_at, favorite)
     VALUES (?, ?, ?, 1, ?, ?, ?, 0)`
  )
  for (const tpl of BACKGROUND_TEMPLATES) {
    const src = join(backgroundTemplatesDir(), `${tpl.id}.jpg`)
    if (!existsSync(src)) continue
    const fileName = `${tpl.id}.jpg`
    const dest = join(destDir, fileName)
    if (!existsSync(dest)) copyFileSync(src, dest)
    insert.run(`${TEMPLATE_ID_PREFIX}${tpl.id}`, tpl.name, tpl.category, `templates/${fileName}`, now, now)
  }
}

export function listBackgroundAssets(): BackgroundAsset[] {
  ensureBackgroundTemplates()
  const rows = getDb().prepare('SELECT * FROM background_assets').all() as Row[]
  rows.sort((a, b) => {
    if (b.favorite !== a.favorite) return b.favorite - a.favorite
    if (a.is_template && b.is_template) {
      return (templateOrder.get(a.id) ?? 999) - (templateOrder.get(b.id) ?? 999)
    }
    if (a.is_template !== b.is_template) return b.is_template - a.is_template
    return b.updated_at - a.updated_at
  })
  return rows.map(toAsset)
}

export function getBackgroundTemplates(): BackgroundAsset[] {
  ensureBackgroundTemplates()
  return listBackgroundAssets().filter((a) => a.is_template === 1)
}

export function getBackgroundAsset(id: string): BackgroundAsset {
  ensureBackgroundTemplates()
  return toAsset(rowOf(id))
}

export function backgroundAssetAbsPath(id: string): string {
  const r = rowOf(id)
  return join(backgroundLibraryRoot(), r.file_path)
}

export function uploadBackground(
  dataUrl: string,
  name: string,
  category: BackgroundCategory | string
): BackgroundAsset {
  if (!name.trim()) throw new Error('Nama background wajib diisi')
  if (!BACKGROUND_CATEGORIES.some((c) => c.id === category)) {
    throw new Error('Kategori background tidak dikenal')
  }
  const img = nativeImage.createFromDataURL(dataUrl)
  if (img.isEmpty()) throw new Error('Foto background tidak bisa dibaca. Coba pilih gambar lain.')
  const size = img.getSize()
  const longest = Math.max(size.width, size.height)
  const maxPx = 1920
  const out =
    longest > maxPx
      ? img.resize({
          width: Math.round((size.width * maxPx) / longest),
          height: Math.round((size.height * maxPx) / longest),
          quality: 'good'
        })
      : img
  const buf = out.toJPEG(90)

  const id = randomUUID()
  const dir = join(backgroundLibraryRoot(), id)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'background.jpg'), buf)
  const filePath = `${id}/background.jpg`

  const now = Date.now()
  getDb()
    .prepare(
      `INSERT INTO background_assets (id, name, category, is_template, file_path, created_at, updated_at, favorite)
       VALUES (?, ?, ?, 0, ?, ?, ?, 0)`
    )
    .run(id, name.trim(), category, filePath, now, now)
  return toAsset(rowOf(id))
}

export function removeBackgroundAsset(id: string): void {
  const r = rowOf(id)
  if (r.is_template === 1) throw new Error('Template bawaan tidak bisa dihapus')
  rmSync(join(backgroundLibraryRoot(), id), { recursive: true, force: true })
  getDb().prepare('DELETE FROM background_assets WHERE id = ?').run(id)
}

export function toggleBackgroundFavorite(id: string): BackgroundAsset {
  getDb().prepare('UPDATE background_assets SET favorite = NOT favorite, updated_at = ? WHERE id = ?').run(Date.now(), id)
  return toAsset(rowOf(id))
}

export async function downloadBackgroundAsset(id: string): Promise<void> {
  const r = rowOf(id)
  const result = await dialog.showSaveDialog({
    title: 'Unduh background',
    defaultPath: `${r.name.replace(/[^a-z0-9]+/gi, '-')}-background.jpg`,
    filters: [{ name: 'JPEG Image', extensions: ['jpg'] }]
  })
  if (result.canceled || !result.filePath) return
  copyFileSync(join(backgroundLibraryRoot(), r.file_path), result.filePath)
}
