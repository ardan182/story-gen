import type { ProjectStatus, ProjectSummary } from '@shared/types'

export const STATUS_META: Record<ProjectStatus, { label: string; tone: 'draft' | 'info' | 'warn' | 'ok' }> = {
  draft: { label: 'Draf', tone: 'draft' },
  script: { label: 'Naskah', tone: 'info' },
  storyboard: { label: 'Storyboard', tone: 'info' },
  editing: { label: 'Editing', tone: 'warn' },
  exported: { label: 'Diekspor', tone: 'ok' }
}

export const LIBRARY_FILTERS: {
  id: 'all' | 'draft' | 'progress' | 'exported'
  label: string
  match: (s: ProjectStatus) => boolean
}[] = [
  { id: 'all', label: 'Semua', match: () => true },
  { id: 'draft', label: 'Draf', match: (s) => s === 'draft' },
  { id: 'progress', label: 'Dalam proses', match: (s) => s === 'script' || s === 'storyboard' || s === 'editing' },
  { id: 'exported', label: 'Diekspor', match: (s) => s === 'exported' }
]

export interface LibraryUnit {
  kind: 'series' | 'video'
  id: string
  title: string
  styleId: string
  coverUrl: string | null
  status: ProjectStatus
  updatedAt: number
  totalMs: number
  folderId: string | null
  episodeCount: number | null
  exportedCount: number | null
  episodes: ProjectSummary[]
  missingSheets: number
}

function seriesStatus(episodes: ProjectSummary[]): ProjectStatus {
  if (episodes.length > 0 && episodes.every((e) => e.status === 'exported')) return 'exported'
  if (episodes.some((e) => e.status === 'editing')) return 'editing'
  if (episodes.some((e) => e.status === 'storyboard')) return 'storyboard'
  if (episodes.some((e) => e.status === 'script')) return 'script'
  return 'draft'
}

/**
 * Turns the flat project list into library units: one card per series and one card per
 * single video. Episodes of a series never appear as separate cards.
 */
export function buildUnits(projects: ProjectSummary[]): LibraryUnit[] {
  const groups = new Map<string, ProjectSummary[]>()
  const singles: ProjectSummary[] = []
  for (const p of projects) {
    if (p.seriesId) {
      const list = groups.get(p.seriesId) ?? []
      list.push(p)
      groups.set(p.seriesId, list)
    } else {
      singles.push(p)
    }
  }

  const units: LibraryUnit[] = []
  for (const [seriesId, raw] of groups) {
    const episodes = [...raw].sort((a, b) => (a.episodeNumber ?? 0) - (b.episodeNumber ?? 0))
    const first = episodes[0]
    const count = Math.max(Number(first.seriesEpisodeCount ?? 0), episodes.length)
    units.push({
      kind: 'series',
      id: seriesId,
      title: first.seriesTitle || 'Series tanpa judul',
      styleId: first.styleId,
      coverUrl: episodes.find((e) => e.episodeNumber === 1 && e.coverUrl)?.coverUrl ?? episodes.find((e) => e.coverUrl)?.coverUrl ?? null,
      status: seriesStatus(episodes),
      updatedAt: Math.max(...episodes.map((e) => e.updatedAt)),
      totalMs: episodes.reduce((sum, e) => sum + (e.totalMs ?? 0), 0),
      folderId: episodes.find((e) => e.episodeNumber === 1)?.folderId ?? episodes.find((e) => e.folderId)?.folderId ?? null,
      episodeCount: count,
      exportedCount: episodes.filter((e) => e.status === 'exported').length,
      episodes,
      missingSheets: episodes.reduce((sum, e) => sum + (e.missingSheets ?? 0), 0)
    })
  }
  for (const p of singles) {
    units.push({
      kind: 'video',
      id: p.id,
      title: p.title,
      styleId: p.styleId,
      coverUrl: p.coverUrl,
      status: p.status,
      updatedAt: p.updatedAt,
      totalMs: p.totalMs,
      folderId: p.folderId,
      episodeCount: null,
      exportedCount: null,
      episodes: [p],
      missingSheets: p.missingSheets ?? 0
    })
  }
  return units.sort((a, b) => b.updatedAt - a.updatedAt)
}
