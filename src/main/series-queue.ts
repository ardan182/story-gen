import type Database from 'better-sqlite3'

type Episode = { id: string; episode_number: number; series_json: string | null }
type Blueprint = { episodes: { number: number; outline: string }[] }
type Provider = { blueprint: (episodes: Episode[]) => Promise<Blueprint>; script: (id: string, outline: string) => Promise<unknown>; syncReferences?: (id: string) => void }
const active = new Set<string>()


export async function runSeriesQueue(db: Database.Database, seriesId: string, provider: Provider, onProgress: (text: string) => void = () => {}): Promise<void> {
  if (active.has(seriesId)) throw new Error('Antrean series sedang berjalan.')
  active.add(seriesId)
  try {
    const series = db.prepare('SELECT blueprint_json FROM series WHERE id = ?').get(seriesId) as { blueprint_json: string | null } | undefined
    if (!series) throw new Error('Series tidak ditemukan.')
    const episodes = db.prepare('SELECT id, episode_number, series_json FROM projects WHERE series_id = ? ORDER BY episode_number').all(seriesId) as Episode[]
    if (!episodes.length) throw new Error('Series belum memiliki episode.')
    let blueprint: Blueprint
    if (series.blueprint_json) blueprint = JSON.parse(series.blueprint_json) as Blueprint
    else {
      onProgress('Membuat blueprint series…')
      blueprint = await provider.blueprint(episodes)
      if (!Array.isArray(blueprint?.episodes) || blueprint.episodes.length !== episodes.length || episodes.some((e) => !blueprint.episodes.some((b) => b.number === e.episode_number && typeof b.outline === 'string' && b.outline.trim()))) throw new Error('Blueprint tidak lengkap.')
      db.prepare('UPDATE series SET blueprint_json = ? WHERE id = ? AND blueprint_json IS NULL').run(JSON.stringify(blueprint), seriesId)
      const stored = db.prepare('SELECT blueprint_json FROM series WHERE id = ?').get(seriesId) as { blueprint_json: string }
      blueprint = JSON.parse(stored.blueprint_json) as Blueprint
    }
    const setFinal = db.transaction((id: string, final: boolean) => {
      const current = db.prepare('SELECT series_json, updated_at FROM projects WHERE id = ? AND series_id = ?').get(id, seriesId) as { series_json: string | null; updated_at: number } | undefined
      if (!current) throw new Error('Episode tidak ditemukan.')
      const notes = JSON.parse(current.series_json || '{}') as Record<string, unknown>
      if (notes.final === final) return
      notes.final = final
      db.prepare('UPDATE projects SET series_json = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(notes), Math.max(Date.now(), current.updated_at + 1), id)
    })
    const hasClips = db.prepare('SELECT 1 FROM clips WHERE project_id = ? LIMIT 1')
    for (const [i, episode] of episodes.entries()) {
      const complete = db.prepare('SELECT script_completed FROM projects WHERE id = ?').get(episode.id) as { script_completed: number } | undefined
      if (!complete) throw new Error('Episode tidak ditemukan.')
      if (complete.script_completed) continue
      if (hasClips.get(episode.id)) throw new Error(`Episode ${episode.episode_number} memiliki naskah manual atau lama; tidak ditimpa.`)
      const outline = blueprint.episodes.find((b) => b.number === episode.episode_number)?.outline
      if (!outline) throw new Error(`Blueprint episode ${episode.episode_number} tidak ditemukan.`)
      if (i > 0) provider.syncReferences?.(episode.id)
      setFinal(episode.id, i === episodes.length - 1)
      onProgress(`Menulis episode ${i + 1} dari ${episodes.length}…`)
      await provider.script(episode.id, outline)
      const after = db.prepare('SELECT script_completed FROM projects WHERE id = ?').get(episode.id) as { script_completed: number } | undefined
      if (!after?.script_completed || !hasClips.get(episode.id)) throw new Error(`Naskah episode ${episode.episode_number} belum selesai.`)
    }
  } finally { active.delete(seriesId) }
}
