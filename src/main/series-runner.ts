import type Database from 'better-sqlite3'
import { runSeriesQueue } from './series-queue'

type Blueprint = { episodes: { number: number; outline: string }[] }
type Dependencies = {
  db: Database.Database
  generateBlueprint: (prompt: string) => Promise<Blueprint>
  generateScript: (id: string, outline: string) => Promise<unknown>
  syncReferences: (id: string) => void
  progress?: (text: string) => void
}

export async function runSeries(seriesId: string, deps: Dependencies): Promise<void> {
  const series = deps.db.prepare('SELECT title, premise FROM series WHERE id = ?').get(seriesId) as { title: string; premise: string } | undefined
  if (!series) throw new Error('Series tidak ditemukan.')
  await runSeriesQueue(deps.db, seriesId, {
    blueprint: (episodes) => deps.generateBlueprint(`Series: ${series.title}\nPremise: ${series.premise}\nWrite an ordered outline for each episode number: ${episodes.map((e) => e.episode_number).join(', ')}. Preserve continuity. The last episode resolves the main conflict.`),
    script: deps.generateScript,
    syncReferences: deps.syncReferences
  }, deps.progress)
}
