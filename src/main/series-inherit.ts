import type Database from 'better-sqlite3'
import { inheritSeriesReferences } from './series-references'

/** Inherit from the immediately preceding episode, never overwrite target references. */
export function inheritPreviousSeriesReferences(db: Database.Database, root: string, targetId: string, expectedUpdatedAt: number): void {
  const target = db.prepare('SELECT series_id, episode_number, updated_at FROM projects WHERE id = ?').get(targetId) as { series_id: string | null; episode_number: number | null; updated_at: number } | undefined
  if (!target) throw new Error('Episode target tidak ditemukan.')
  if (target.updated_at !== expectedUpdatedAt) throw new Error('Episode target berubah; simpan dan muat ulang terlebih dahulu.')
  if (!target.series_id || !target.episode_number || target.episode_number <= 1) return
  const source = db.prepare('SELECT id FROM projects WHERE series_id = ? AND episode_number = ?').all(target.series_id, target.episode_number - 1) as { id: string }[]
  if (source.length !== 1) throw new Error('Episode sumber tidak ditemukan atau ambigu.')
  inheritSeriesReferences(db, root, source[0].id, targetId, expectedUpdatedAt)
}
