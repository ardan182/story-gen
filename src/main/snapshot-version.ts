import type Database from 'better-sqlite3'

/** Reject an outdated renderer snapshot before performing any writes. Main-owned activity only bumps updated_at, not the renderer content revision. */
export function assertSnapshotCurrent(db: Database.Database, projectId: string, expectedUpdatedAt: number): void {
  const row = db.prepare('SELECT content_revision FROM projects WHERE id = ?').get(projectId) as { content_revision: number } | undefined
  if (!row || row.content_revision !== expectedUpdatedAt) throw new Error('Proyek berubah sejak dibuka; penyimpanan dibatalkan.')
}
