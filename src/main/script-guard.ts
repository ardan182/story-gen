import type Database from 'better-sqlite3'

export function scriptSnapshot(db: Database.Database, projectId: string): string {
  const project = db.prepare('SELECT * FROM projects WHERE id = ?').get(projectId)
  if (!project) throw new Error('Proyek tidak ditemukan.')
  const clips = db.prepare('SELECT * FROM clips WHERE project_id = ? ORDER BY id').all(projectId)
  const characters = db.prepare('SELECT * FROM characters WHERE project_id = ? ORDER BY id').all(projectId)
  return JSON.stringify({ project, clips, characters })
}

export function commitScriptIfUnchanged(db: Database.Database, projectId: string, snapshot: string, write: () => void): void {
  db.transaction(() => {
    if (scriptSnapshot(db, projectId) !== snapshot) throw new Error('Proyek berubah selama naskah dibuat; hasil tidak disimpan.')
    write()
  })()
}
