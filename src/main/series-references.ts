import type Database from 'better-sqlite3'
import { randomUUID } from 'node:crypto'
import { constants, copyFileSync, mkdirSync, rmSync } from 'node:fs'
import { isAbsolute, join, relative, resolve } from 'node:path'

type Row = Record<string, any>

/** Add missing cast and references only; caller must flush the target and pass its saved revision. */
export function inheritSeriesReferences(db: Database.Database, root: string, sourceId: string, targetId: string, expectedUpdatedAt: number): void {
  const copied: string[] = []
  let changed = false
  try {
    db.transaction(() => {
      const source = db.prepare('SELECT * FROM projects WHERE id = ?').get(sourceId) as Row | undefined
      const target = db.prepare('SELECT * FROM projects WHERE id = ?').get(targetId) as Row | undefined
      if (!source || !target || !source.series_id || source.series_id !== target.series_id || source.episode_number >= target.episode_number) throw new Error('Episode sumber atau target tidak valid.')
      if (target.updated_at !== expectedUpdatedAt) throw new Error('Episode target berubah; simpan dan muat ulang terlebih dahulu.')
      const characters = db.prepare('SELECT * FROM characters WHERE project_id = ? ORDER BY sort').all(sourceId) as Row[]
      const targetCharacters = db.prepare('SELECT * FROM characters WHERE project_id = ?').all(targetId) as Row[]
      const key = (name: unknown): string => String(name ?? '').trim().normalize('NFKC').toLowerCase()
      for (const cast of [characters, targetCharacters]) {
        const names = cast.map((c) => key(c.name))
        if (names.some((name) => !name) || new Set(names).size !== names.length) throw new Error('Nama karakter ambigu; perbaiki nama sebelum mewariskan referensi.')
      }
      const sourceDir = resolve(root, sourceId)
      const destination = resolve(root, targetId, 'series-references')
      for (const c of characters) {
        const existing = targetCharacters.find((x) => key(x.name) === key(c.name))
        if (existing && (!c.sheet_asset_id || existing.sheet_asset_id) && (!c.portrait_asset_id || existing.portrait_asset_id)) continue
        const id = existing?.id ?? randomUUID()
        const insertAsset = (assetId: string | null): string | null => {
          if (!assetId) return null
          const asset = db.prepare('SELECT * FROM assets WHERE id = ? AND project_id = ? AND character_id = ?').get(assetId, sourceId, c.id) as Row | undefined
          if (!asset?.local_path) throw new Error('File referensi sumber tidak tersedia.')
          const src = resolve(sourceDir, asset.local_path)
          const rel = relative(sourceDir, src)
          if (!rel || rel.startsWith('..') || isAbsolute(rel)) throw new Error('Lokasi referensi tidak valid.')
          const newId = randomUUID(), localPath = `series-references/${newId}${asset.local_path.match(/\.[a-zA-Z0-9]{1,10}$/)?.[0] ?? ''}`
          const dst = join(root, targetId, localPath)
          mkdirSync(destination, { recursive: true })
          copyFileSync(src, dst, constants.COPYFILE_EXCL)
          copied.push(dst)
          db.prepare('INSERT INTO assets (id, project_id, clip_id, character_id, kind, provider, model, prompt, remote_id, remote_url, local_path, duration_ms, width, height, meta_json, created_at) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
            .run(newId, targetId, id, asset.kind, asset.provider, asset.model, asset.prompt, asset.remote_id, asset.remote_url, localPath, asset.duration_ms, asset.width, asset.height, asset.meta_json, asset.created_at)
          return newId
        }
        const sheet = existing?.sheet_asset_id ?? insertAsset(c.sheet_asset_id)
        const portrait = existing?.portrait_asset_id ?? insertAsset(c.portrait_asset_id)
        if (existing) db.prepare('UPDATE characters SET sheet_asset_id = ?, portrait_asset_id = ? WHERE id = ?').run(sheet, portrait, id)
        else db.prepare('INSERT INTO characters (id, project_id, name, description, sort, sheet_asset_id, portrait_asset_id) VALUES (?, ?, ?, ?, ?, ?, ?)').run(id, targetId, c.name, c.description, c.sort, sheet, portrait)
        changed = true
      }
      if (changed) db.prepare('UPDATE projects SET updated_at = updated_at + 1 WHERE id = ?').run(targetId)
    })()
  } catch (e) {
    for (const file of copied) rmSync(file, { force: true })
    throw e
  }
}
