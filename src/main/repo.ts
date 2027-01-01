import { randomUUID } from 'node:crypto'
import { cpSync, existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import type Database from 'better-sqlite3'
import type {
  AspectRatio,
  Asset,
  AssetKind,
  AssetMeta,
  Character,
  Clip,
  EditorSettings,
  Folder,
  Job,
  JobKind,
  JobStatus,
  NewProjectInput,
  Project,
  ProjectBundle,
  ProjectSnapshot,
  ProjectSummary,
  Series,
  SeriesEpisode,
  SeriesNotes,
  SeriesOverview,
  SeriesSettings,
  StoryCategory,
  TtsProvider
} from '@shared/types'
import { MAX_CHARACTERS } from '@shared/models'
import { DEFAULT_THUMBNAIL } from '@shared/types'
import { visualSourceOf } from '@shared/script'
import { getDb } from './db'
import { assetUrl, projectDir, projectsRoot } from './paths'
import { getSettings } from './settings'
import { assertSnapshotCurrent } from './snapshot-version'

export const DEFAULT_EDITOR: EditorSettings = {
  captionStyle: 'karaoke',
  captionPosition: 'bawah',
  captionSize: 'sedang',
  musicAssetId: null,
  musicVolumeDb: -18,
  duckMusic: true,
  overlays: []
}

type Row = Record<string, any>

const toProject = (r: Row): Project => ({
  id: r.id,
  title: r.title,
  synopsis: r.synopsis,
  durationSec: r.duration_sec,
  language: r.language,
  aspectRatio: r.aspect_ratio,
  styleId: r.style_id,
  ttsProvider: r.tts_provider,
  ttsVoice: r.tts_voice,
  videoResolution: r.video_resolution ?? null,
  status: r.status,
  step: r.step,
  coverAssetId: r.cover_asset_id,
  thumbnail: { ...DEFAULT_THUMBNAIL, ...JSON.parse(r.thumbnail_json || '{}') },
  thumbnailAssetId: r.thumbnail_asset_id ?? null,
  editor: { ...DEFAULT_EDITOR, ...JSON.parse(r.editor_json || '{}') },
  storyMode: (r.story_mode as Project['storyMode']) ?? 'narasi',
  category: (r.category as Project['category']) ?? 'story',
  seriesId: r.series_id ?? null,
  episodeNumber: r.episode_number ?? null,
  seriesNotes: r.series_json ? { final: false, summary: '', cliffhanger: '', bible: '', ...JSON.parse(r.series_json) } : null,
  settingsCustom: Boolean(r.settings_custom),
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  contentRevision: r.content_revision ?? 0
})

const toCharacter = (r: Row): Character => ({
  id: r.id,
  projectId: r.project_id,
  name: r.name,
  description: r.description,
  sheetAssetId: r.sheet_asset_id,
  portraitAssetId: r.portrait_asset_id ?? null,
  sort: r.sort
})

const toClip = (r: Row): Clip => ({
  id: r.id,
  projectId: r.project_id,
  sort: r.sort,
  title: r.title,
  story: r.story ?? '',
  visualPrompt: r.visual_prompt,
  visualSource: r.visual_source ?? null,
  displayText: r.display_text ?? '',
  narration: r.narration,
  durationMs: r.duration_ms,
  characterIds: JSON.parse(r.character_ids || '[]'),
  motionType: r.motion_type,
  cameraPreset: r.camera_preset,
  motionStrength: r.motion_strength,
  videoPrompt: r.video_prompt,
  transition: r.transition,
  videoCamera: r.video_camera ?? 'static',
  videoStrength: r.video_strength ?? 'halus',
  transitionMs: r.transition_ms ?? null,
  voiceGainDb: r.voice_gain_db ?? 0,
  mediaInMs: r.media_in_ms ?? 0,
  voiceInMs: r.voice_in_ms ?? 0,
  voiceOutMs: r.voice_out_ms ?? null,
  voiceStartMs: r.voice_start_ms ?? 0,
  imageAssetId: r.image_asset_id,
  videoAssetId: r.video_asset_id,
  audioAssetId: r.audio_asset_id
})

export const toAsset = (r: Row): Asset => ({
  id: r.id,
  projectId: r.project_id,
  clipId: r.clip_id,
  characterId: r.character_id,
  kind: r.kind,
  provider: r.provider,
  model: r.model,
  prompt: r.prompt,
  remoteId: r.remote_id,
  remoteUrl: r.remote_url,
  localPath: r.local_path,
  url: assetUrl(r.project_id, r.local_path),
  durationMs: r.duration_ms,
  width: r.width,
  height: r.height,
  meta: JSON.parse(r.meta_json || '{}'),
  createdAt: r.created_at
})

export const toJob = (r: Row): Job => ({
  id: r.id,
  projectId: r.project_id,
  clipId: r.clip_id,
  characterId: r.character_id,
  kind: r.kind,
  provider: r.provider,
  status: r.status,
  progress: r.progress,
  message: r.message,
  error: r.error,
  resultAssetId: r.result_asset_id,
  createdAt: r.created_at,
  updatedAt: r.updated_at
})

// ---------- projects ----------

const EMPTY_SERIES_NOTES: SeriesNotes = { final: false, summary: '', cliffhanger: '', bible: '' }

const SERIES_SETTING_FIELDS: [keyof SeriesSettings, string][] = [
  ['category', 'category'],
  ['durationSec', 'duration_sec'],
  ['language', 'language'],
  ['aspectRatio', 'aspect_ratio'],
  ['styleId', 'style_id'],
  ['ttsProvider', 'tts_provider'],
  ['ttsVoice', 'tts_voice'],
  ['videoResolution', 'video_resolution']
]

function parseSeriesSettings(json: string | null | undefined): SeriesSettings | null {
  if (!json) return null
  try {
    const o = JSON.parse(json) as Record<string, unknown>
    if (!o || typeof o !== 'object') return null
    return {
      category: (o.category as StoryCategory) ?? 'story',
      durationSec: Number(o.durationSec ?? 60),
      language: String(o.language ?? 'id'),
      aspectRatio: (o.aspectRatio as AspectRatio) ?? '16:9',
      styleId: String(o.styleId ?? 'stickman'),
      ttsProvider: (o.ttsProvider as TtsProvider) ?? 'gemini',
      ttsVoice: String(o.ttsVoice ?? ''),
      videoResolution: o.videoResolution == null ? null : String(o.videoResolution)
    }
  } catch {
    return null
  }
}

function seriesSettingsFromRow(r: Row): SeriesSettings {
  return {
    category: (r.category as StoryCategory) ?? 'story',
    durationSec: Number(r.duration_sec ?? 60),
    language: String(r.language ?? 'id'),
    aspectRatio: (r.aspect_ratio as AspectRatio) ?? '16:9',
    styleId: String(r.style_id ?? 'stickman'),
    ttsProvider: (r.tts_provider as TtsProvider) ?? 'gemini',
    ttsVoice: String(r.tts_voice ?? ''),
    videoResolution: r.video_resolution == null ? null : String(r.video_resolution)
  }
}

type SeriesSettingSource = Pick<
  Project,
  'category' | 'durationSec' | 'language' | 'aspectRatio' | 'styleId' | 'ttsProvider' | 'ttsVoice' | 'videoResolution'
>

function seriesSettingsFromProject(p: SeriesSettingSource): SeriesSettings {
  return {
    category: p.category,
    durationSec: p.durationSec,
    language: p.language,
    aspectRatio: p.aspectRatio,
    styleId: p.styleId,
    ttsProvider: p.ttsProvider,
    ttsVoice: p.ttsVoice,
    videoResolution: p.videoResolution ?? null
  }
}

function settingsEqual(a: SeriesSettings, b: SeriesSettings): boolean {
  return SERIES_SETTING_FIELDS.every(([key]) => String(a[key] ?? '') === String(b[key] ?? ''))
}

/** Reads series defaults, lazily initialising them from Episode 1 for older series. */
function ensureSeriesSettings(db: Database.Database, seriesId: string): SeriesSettings | null {
  const row = db.prepare('SELECT settings_json FROM series WHERE id = ?').get(seriesId) as { settings_json?: string | null } | undefined
  if (!row) return null
  const saved = parseSeriesSettings(row.settings_json ?? null)
  if (saved) return saved
  const first = db
    .prepare('SELECT * FROM projects WHERE series_id = ? ORDER BY CASE WHEN episode_number = 1 THEN 0 ELSE 1 END, episode_number LIMIT 1')
    .get(seriesId) as Row | undefined
  if (!first) return null
  const settings = seriesSettingsFromRow(first)
  db.prepare('UPDATE series SET settings_json = ? WHERE id = ?').run(JSON.stringify(settings), seriesId)
  return settings
}

/** Settings for an untouched draft episode follow the series until the episode is customised. */
function syncUntouchedEpisodeSettings(db: Database.Database, projectId: string): void {
  const row = db.prepare('SELECT * FROM projects WHERE id = ?').get(projectId) as Row | undefined
  if (!row?.series_id || row.settings_custom || (row.episode_number ?? 1) === 1) return
  const settings = ensureSeriesSettings(db, row.series_id)
  if (!settings) return
  const same = settingsEqual(seriesSettingsFromRow(row), settings)
  const hasWork =
    Boolean(row.script_completed) || Boolean(db.prepare('SELECT 1 FROM clips WHERE project_id = ? LIMIT 1').get(projectId))
  if (hasWork) {
    // Older episodes created before series defaults existed: keep their existing work untouched but mark
    // them as a deliberate override so a later Episode 1 change does not silently rewrite them.
    if (!same) db.prepare('UPDATE projects SET settings_custom = 1 WHERE id = ?').run(projectId)
    return
  }
  if (same) return
  db.prepare(
    `UPDATE projects SET category = @category, duration_sec = @durationSec, language = @language,
       aspect_ratio = @aspectRatio, style_id = @styleId, tts_provider = @ttsProvider, tts_voice = @ttsVoice,
       video_resolution = @videoResolution
     WHERE id = @id`
  ).run({ ...settings, id: projectId })
}

function propagateSeriesSettings(db: Database.Database, seriesId: string, sourceId: string, settings: SeriesSettings): void {
  db.prepare(
    `UPDATE projects SET category = @category, duration_sec = @durationSec, language = @language,
       aspect_ratio = @aspectRatio, style_id = @styleId, tts_provider = @ttsProvider, tts_voice = @ttsVoice,
       video_resolution = @videoResolution
     WHERE series_id = @seriesId AND id <> @sourceId AND settings_custom = 0`
  ).run({ ...settings, seriesId, sourceId })
}

const toSeries = (r: Row): Series => ({
  id: r.id,
  title: r.title,
  premise: r.premise,
  episodeCount: r.episode_count,
  settings: parseSeriesSettings(r.settings_json ?? null),
  createdAt: r.created_at,
  updatedAt: r.updated_at
})

function notesOf(r: Row): SeriesNotes {
  return { ...EMPTY_SERIES_NOTES, ...(r.series_json ? JSON.parse(r.series_json) : {}) }
}

export function seriesOverview(seriesId: string): SeriesOverview {
  const db = getDb()
  const row = db.prepare('SELECT * FROM series WHERE id = ?').get(seriesId) as Row | undefined
  if (!row) throw new Error('Series tidak ditemukan')
  const ensured = ensureSeriesSettings(db, seriesId)
  if (ensured) row.settings_json = JSON.stringify(ensured)
  const episodes = db.prepare(
    `SELECT p.*,
      (SELECT COUNT(*) FROM characters c WHERE c.project_id = p.id AND c.sheet_asset_id IS NULL) AS missing_sheets,
      (SELECT COUNT(*) FROM clips c WHERE c.project_id = p.id) AS clip_count,
      (SELECT COALESCE(SUM(duration_ms), 0) FROM clips c WHERE c.project_id = p.id) AS total_ms,
      (SELECT a.local_path FROM assets a WHERE a.id = p.cover_asset_id) AS cover_path
     FROM projects p WHERE p.series_id = ? ORDER BY p.episode_number, p.created_at`
  ).all(seriesId) as Row[]
  return {
    series: toSeries(row),
    episodes: episodes.map((r): SeriesEpisode => ({
      id: r.id, title: r.title, status: r.status, step: r.step, updatedAt: r.updated_at,
      episodeNumber: r.episode_number, notes: notesOf(r), missingSheets: Number(r.missing_sheets ?? 0),
      styleId: r.style_id, coverUrl: r.cover_path ? assetUrl(r.id, r.cover_path) : null,
      clipCount: Number(r.clip_count ?? 0), totalMs: Number(r.total_ms ?? 0)
    }))
  }
}

export function renameSeries(seriesId: string, title: string): void {
  const name = String(title ?? '').replace(/\s+/g, ' ').trim().slice(0, 120)
  if (!name) throw new Error('Isi judul seriesnya dulu.')
  const db = getDb()
  const exists = db.prepare('SELECT 1 FROM series WHERE id = ?').get(seriesId)
  if (!exists) throw new Error('Series tidak ditemukan')
  db.transaction(() => {
    db.prepare('UPDATE series SET title = ?, updated_at = ? WHERE id = ?').run(name, Date.now(), seriesId)
  })()
}

export function setSeriesFolder(seriesId: string, folderId: string | null): void {
  const db = getDb()
  if (folderId && !db.prepare('SELECT 1 FROM folders WHERE id = ?').get(folderId)) {
    throw new Error('Folder tidak ditemukan')
  }
  const exists = db.prepare('SELECT 1 FROM series WHERE id = ?').get(seriesId)
  if (!exists) throw new Error('Series tidak ditemukan')
  db.prepare('UPDATE projects SET folder_id = ? WHERE series_id = ?').run(folderId, seriesId)
}

export function removeSeries(seriesId: string): void {
  const db = getDb()
  const rows = db.prepare('SELECT id FROM projects WHERE series_id = ?').all(seriesId) as Row[]
  if (!rows.length && !db.prepare('SELECT 1 FROM series WHERE id = ?').get(seriesId)) {
    throw new Error('Series tidak ditemukan')
  }
  db.transaction(() => {
    db.prepare('DELETE FROM projects WHERE series_id = ?').run(seriesId)
    db.prepare('DELETE FROM series WHERE id = ?').run(seriesId)
  })()
  for (const r of rows) {
    const dir = join(projectsRoot(), r.id)
    if (existsSync(dir)) rmSync(dir, { recursive: true, force: true })
  }
}

export function createNextEpisode(seriesId: string): ProjectBundle {
  const db = getDb()
  const plan = db.prepare('SELECT episode_count FROM series WHERE id = ?').get(seriesId) as Row | undefined
  if (!plan) throw new Error('Series tidak ditemukan.')
  const count = db.prepare('SELECT COUNT(*) AS n FROM projects WHERE series_id = ?').get(seriesId) as Row
  if (count.n >= plan.episode_count) throw new Error('Jumlah episode series sudah sesuai rencana; episode tambahan tidak tersedia.')
  throw new Error('Episode yang belum ada tidak dapat ditambahkan melalui alur lama.')
}

export function setSeriesFinal(projectId: string, final: boolean): void {
  const p = getProject(projectId)
  if (!p.seriesId) throw new Error('Proyek ini bukan bagian dari series.')
  const notes = { ...EMPTY_SERIES_NOTES, ...(p.seriesNotes ?? {}), final: !!final }
  getDb().prepare('UPDATE projects SET series_json = ?, updated_at = MAX(updated_at + 1, ?) WHERE id = ?').run(JSON.stringify(notes), Date.now(), projectId)
}


export function listProjects(): ProjectSummary[] {
  const rows = getDb()
    .prepare(
      `SELECT p.*,
        (SELECT COUNT(*) FROM clips c WHERE c.project_id = p.id) AS clip_count,
        (SELECT COALESCE(SUM(duration_ms), 0) FROM clips c WHERE c.project_id = p.id) AS total_ms,
        (SELECT a.local_path FROM assets a WHERE a.id = p.cover_asset_id) AS cover_path,
        (SELECT COUNT(*) FROM characters ch WHERE ch.project_id = p.id AND ch.sheet_asset_id IS NULL) AS missing_sheets,
        s.title AS series_title, s.episode_count AS series_episode_count
       FROM projects p LEFT JOIN series s ON s.id = p.series_id ORDER BY p.updated_at DESC`
    )
    .all() as Row[]
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    styleId: r.style_id,
    status: r.status,
    step: r.step,
    clipCount: r.clip_count,
    totalMs: r.total_ms,
    coverUrl: r.cover_path ? assetUrl(r.id, r.cover_path) : null,
    updatedAt: r.updated_at,
    folderId: r.folder_id ?? null,
    seriesId: r.series_id ?? null,
    seriesTitle: r.series_title ?? null,
    episodeNumber: r.episode_number ?? null,
    seriesEpisodeCount: r.series_episode_count ?? null,
    missingSheets: Number(r.missing_sheets ?? 0)
  }))
}

export function listFolders(): Folder[] {
  const rows = getDb()
    .prepare(
      `SELECT f.id, f.name, f.created_at,
        (SELECT COUNT(*) FROM projects p WHERE p.folder_id = f.id AND (p.series_id IS NULL OR p.episode_number = 1)) AS project_count
       FROM folders f ORDER BY f.name COLLATE NOCASE`
    )
    .all() as Row[]
  return rows.map((r) => ({ id: r.id, name: r.name, createdAt: r.created_at, projectCount: r.project_count }))
}

/** Trimmed folder name, at most 60 characters; an empty one is rejected before it reaches the DB. */
function folderName(name: string): string {
  const n = String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, 60)
  if (!n) throw new Error('Isi nama foldernya dulu.')
  return n
}

export function createFolder(name: string): Folder {
  const row = { id: randomUUID(), name: folderName(name), createdAt: Date.now() }
  getDb().prepare('INSERT INTO folders (id, name, created_at) VALUES (?, ?, ?)').run(row.id, row.name, row.createdAt)
  return { ...row, projectCount: 0 }
}

export function renameFolder(id: string, name: string): void {
  getDb().prepare('UPDATE folders SET name = ? WHERE id = ?').run(folderName(name), id)
}

/** Removes the folder only: its projects stay and land back in "Proyek di luar folder". */
export function removeFolder(id: string): void {
  const db = getDb()
  db.transaction(() => {
    db.prepare('UPDATE projects SET folder_id = NULL WHERE folder_id = ?').run(id)
    db.prepare('DELETE FROM folders WHERE id = ?').run(id)
  })()
}

export function setProjectFolder(projectId: string, folderId: string | null): void {
  const db = getDb()
  if (folderId && !db.prepare('SELECT 1 FROM folders WHERE id = ?').get(folderId)) {
    throw new Error('Folder tidak ditemukan')
  }
  db.prepare('UPDATE projects SET folder_id = ? WHERE id = ?').run(folderId, projectId)
}

export function createProject(input: NewProjectInput): Project {
  const episodeCount = input.seriesEpisodeCount ?? 3
  if (input.format === 'series' && (!Number.isInteger(episodeCount) || episodeCount < 1 || episodeCount > 18)) throw new Error('Jumlah episode harus antara 1 dan 18.')
  if (input.format === 'series' && (input.storyMode ?? 'narasi') !== 'narasi') throw new Error('Series saat ini hanya tersedia untuk Narasi.')
  const s = getSettings()
  const now = Date.now()
  const id = randomUUID()
  const tts = input.ttsProvider ?? s.defaultTtsProvider
  const db = getDb()
  const seriesId = input.format === 'series' ? randomUUID() : null
  const premise = String((input.format === 'series' ? input.seriesPremise ?? input.synopsis : input.synopsis) ?? '').trim()
  if (!premise) throw new Error('Tulis ide cerita dulu sebelum mulai.')
  const initialSettings: SeriesSettings = {
    category: input.category ?? 'story',
    durationSec: input.durationSec ?? 60,
    language: input.language ?? s.defaultLanguage,
    aspectRatio: input.aspectRatio ?? '16:9',
    styleId: input.styleId ?? 'stickman',
    ttsProvider: tts,
    ttsVoice: tts === 'gemini' ? 'Charon' : '',
    videoResolution: null
  }
  db.transaction(() => {
    if (seriesId) db.prepare('INSERT INTO series (id, title, premise, episode_count, settings_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(seriesId, String(input.seriesTitle ?? '').trim() || 'Series tanpa judul', premise, episodeCount, JSON.stringify(initialSettings), now, now)
    const insert = db
    .prepare(
      `INSERT INTO projects (id, title, synopsis, duration_sec, language, aspect_ratio, style_id, tts_provider, tts_voice,
        status, step, editor_json, story_mode, category, series_id, episode_number, series_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', 1, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    for (let episode = 1; episode <= (seriesId ? episodeCount : 1); episode++) insert.run(
      episode === 1 ? id : randomUUID(),
      seriesId ? `Episode ${episode}` : 'Proyek tanpa judul',
      seriesId ? premise : (input.synopsis ?? ''),
      input.durationSec ?? 60,
      input.language ?? s.defaultLanguage,
      input.aspectRatio ?? '16:9',
      input.styleId ?? 'stickman',
      tts,
      tts === 'gemini' ? 'Charon' : '',
      JSON.stringify({ ...DEFAULT_EDITOR, captionScale: (input.aspectRatio ?? '16:9') === '9:16' ? 0.55 : 1 }),
      input.storyMode ?? 'narasi',
      input.category ?? 'story',
      seriesId,
      seriesId ? episode : null,
      seriesId ? JSON.stringify({ ...EMPTY_SERIES_NOTES, final: episode === episodeCount }) : null,
      now,
      now
    )
  })()
  return getProject(id)
}

export function getProject(id: string): Project {
  const r = getDb().prepare('SELECT * FROM projects WHERE id = ?').get(id) as Row | undefined
  if (!r) throw new Error('Proyek tidak ditemukan')
  return toProject(r)
}

export function getBundle(id: string): ProjectBundle {
  const db = getDb()
  syncUntouchedEpisodeSettings(db, id)
  return {
    project: getProject(id),
    characters: (db.prepare('SELECT * FROM characters WHERE project_id = ? ORDER BY sort').all(id) as Row[]).map(toCharacter),
    clips: (db.prepare('SELECT * FROM clips WHERE project_id = ? ORDER BY sort').all(id) as Row[]).map(toClip),
    assets: (db.prepare('SELECT * FROM assets WHERE project_id = ? ORDER BY created_at').all(id) as Row[]).map(toAsset),
    jobs: (
      db
        .prepare("SELECT * FROM jobs WHERE project_id = ? AND (status IN ('queued','running') OR updated_at > ?) ORDER BY created_at")
        .all(id, Date.now() - 10 * 60 * 1000) as Row[]
    ).map(toJob)
  }
}

export function touchProject(id: string, patch: Partial<Pick<Project, 'status' | 'step' | 'coverAssetId' | 'title' | 'thumbnailAssetId'>> = {}): void {
  const sets: string[] = ['updated_at = @now']
  if (patch.thumbnailAssetId !== undefined) sets.push('thumbnail_asset_id = @thumbnailAssetId')
  if (patch.status) sets.push('status = @status')
  if (patch.step) sets.push('step = @step')
  if (patch.coverAssetId !== undefined) sets.push('cover_asset_id = @coverAssetId')
  if (patch.title) sets.push('title = @title')
  getDb()
    .prepare(`UPDATE projects SET ${sets.join(', ')} WHERE id = @id`)
    .run({ ...patch, id, now: Date.now() })
}

/** Saves the editable parts of a project. Asset links stay owned by the main process. */
export function saveSnapshot(snap: ProjectSnapshot): number {
  const db = getDb()
  const revision = Math.max(Date.now(), snap.expectedUpdatedAt + 1)
  const p = snap.project
  // Main jobs update shared audio-derived clip fields (duration, trims, Tipografi text) without
  // bumping the renderer content revision. Merge them against the renderer baseline so a local edit
  // to another field is kept while an untouched local field adopts the fresher main value.
  const mergeFields: [keyof Clip, string, unknown][] = [
    ['durationMs', 'duration_ms', undefined],
    ['voiceInMs', 'voice_in_ms', 0],
    ['voiceOutMs', 'voice_out_ms', null],
    ['voiceStartMs', 'voice_start_ms', 0],
    ['displayText', 'display_text', '']
  ]
  const readClip = db.prepare('SELECT * FROM clips WHERE id = ? AND project_id = ?')
  const mergedClips = snap.clips.map((c) => {
    const row = readClip.get(c.id, p.id) as Row | undefined
    if (!row) return c
    const baseClip = snap.base?.clips.find((b) => b.id === c.id)
    const out: Record<string, unknown> = { ...c }
    for (const [key, column, fallback] of mergeFields) {
      const local = (c as unknown as Row)[key] ?? fallback
      const stored = row[column] ?? fallback
      let chosen = stored
      if (snap.base && baseClip) {
        const base = (baseClip as unknown as Row)[key] ?? fallback
        if (local === base) chosen = stored
        else if (stored === base) chosen = local
        else if (local === stored) chosen = local
        else throw new Error('Proyek berubah sejak dibuka; penyimpanan dibatalkan.')
      }
      out[key] = chosen
    }
    return out as unknown as (typeof snap.clips)[number]
  })
  db.transaction(() => {
    assertSnapshotCurrent(db, p.id, snap.expectedUpdatedAt)
    const before = db.prepare('SELECT * FROM projects WHERE id = ?').get(p.id) as Row
    db.prepare(
      `UPDATE projects SET title = @title, synopsis = @synopsis, duration_sec = @durationSec, language = @language,
        aspect_ratio = @aspectRatio, style_id = @styleId, tts_provider = @ttsProvider, tts_voice = @ttsVoice,
        video_resolution = @videoResolution, status = @status, step = @step, editor_json = @editor,
        thumbnail_json = @thumbnail, category = @category, content_revision = @revision, updated_at = @now
       WHERE id = @id`
    ).run({ ...p, editor: JSON.stringify(p.editor), thumbnail: JSON.stringify(p.thumbnail ?? DEFAULT_THUMBNAIL), now: revision, revision })

    if (p.seriesId) {
      const nextSettings = seriesSettingsFromProject(p)
      const settingsChanged = !settingsEqual(seriesSettingsFromRow(before), nextSettings)
      if (settingsChanged && (p.episodeNumber ?? 1) === 1) {
        db.prepare('UPDATE series SET settings_json = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(nextSettings), revision, p.seriesId)
        propagateSeriesSettings(db, p.seriesId, p.id, nextSettings)
      } else if (settingsChanged && (p.episodeNumber ?? 1) > 1) {
        db.prepare('UPDATE projects SET settings_custom = 1 WHERE id = ?').run(p.id)
      }
    }

    const charIds = snap.characters.map((c) => c.id)
    db.prepare(
      `DELETE FROM characters WHERE project_id = ? AND id NOT IN (${charIds.map(() => '?').join(',') || "''"})`
    ).run(p.id, ...charIds)
    const upChar = db.prepare(
      `INSERT INTO characters (id, project_id, name, description, sort) VALUES (@id, @projectId, @name, @description, @sort)
       ON CONFLICT(id) DO UPDATE SET name = excluded.name, description = excluded.description, sort = excluded.sort`
    )
    for (const c of snap.characters) upChar.run({ ...c, projectId: p.id })

    const clipIds = mergedClips.map((c) => c.id)
    db.prepare(`DELETE FROM clips WHERE project_id = ? AND id NOT IN (${clipIds.map(() => '?').join(',') || "''"})`).run(
      p.id,
      ...clipIds
    )
    const upClip = db.prepare(
      `INSERT INTO clips (id, project_id, sort, title, story, visual_prompt, narration, duration_ms, character_ids, motion_type,
         camera_preset, motion_strength, video_prompt, transition, video_camera, video_strength, transition_ms, voice_gain_db,
         media_in_ms, voice_in_ms, voice_out_ms, voice_start_ms, display_text)
       VALUES (@id, @projectId, @sort, @title, @story, @visualPrompt, @narration, @durationMs, @characterIds, @motionType,
         @cameraPreset, @motionStrength, @videoPrompt, @transition, @videoCamera, @videoStrength, @transitionMs, @voiceGainDb,
         @mediaInMs, @voiceInMs, @voiceOutMs, @voiceStartMs, @displayText)
       ON CONFLICT(id) DO UPDATE SET sort = excluded.sort, title = excluded.title, story = excluded.story, visual_prompt = excluded.visual_prompt,
         narration = excluded.narration, duration_ms = excluded.duration_ms, character_ids = excluded.character_ids,
         motion_type = excluded.motion_type, camera_preset = excluded.camera_preset, motion_strength = excluded.motion_strength,
         video_prompt = excluded.video_prompt, transition = excluded.transition, video_camera = excluded.video_camera,
         video_strength = excluded.video_strength, transition_ms = excluded.transition_ms, voice_gain_db = excluded.voice_gain_db,
         media_in_ms = excluded.media_in_ms, voice_in_ms = excluded.voice_in_ms, voice_out_ms = excluded.voice_out_ms,
         voice_start_ms = excluded.voice_start_ms, display_text = excluded.display_text`
    )
    for (const c of mergedClips)
      upClip.run({
        ...c,
        displayText: c.displayText ?? '',
        projectId: p.id,
        characterIds: JSON.stringify(c.characterIds),
        videoCamera: c.videoCamera ?? 'static',
        videoStrength: c.videoStrength ?? 'halus',
        transitionMs: c.transitionMs ?? null,
        voiceGainDb: c.voiceGainDb ?? 0,
        mediaInMs: Math.round(c.mediaInMs ?? 0),
        voiceInMs: Math.round(c.voiceInMs ?? 0),
        voiceOutMs: c.voiceOutMs == null ? null : Math.round(c.voiceOutMs),
        voiceStartMs: Math.round(c.voiceStartMs ?? 0)
      })
  })()
  return (db.prepare('SELECT content_revision FROM projects WHERE id = ?').get(p.id) as Row).content_revision
}

export function removeProject(id: string): void {
  getDb().prepare('DELETE FROM projects WHERE id = ?').run(id)
  const dir = join(projectsRoot(), id)
  if (existsSync(dir)) rmSync(dir, { recursive: true, force: true })
}

export function duplicateProject(id: string): ProjectSummary {
  const db = getDb()
  const src = getBundle(id)
  const newId = randomUUID()
  const now = Date.now()
  const idMap = new Map<string, string>()
  const mapId = (old: string | null): string | null => {
    if (!old) return null
    if (!idMap.has(old)) idMap.set(old, randomUUID())
    return idMap.get(old)!
  }
  db.transaction(() => {
    const p = db.prepare('SELECT * FROM projects WHERE id = ?').get(id) as Row
    db.prepare(
      `INSERT INTO projects (id, title, synopsis, duration_sec, language, aspect_ratio, style_id, tts_provider, tts_voice,
         video_resolution, status, step, cover_asset_id, editor_json, thumbnail_json, thumbnail_asset_id, story_mode, category, created_at, updated_at)
       SELECT @newId, @title, synopsis, duration_sec, language, aspect_ratio, style_id, tts_provider, tts_voice,
         video_resolution, status, step, @cover, editor_json, thumbnail_json, @thumb, story_mode, category, @now, @now FROM projects WHERE id = @id`
    ).run({ newId, id, title: `${p.title} (salinan)`, cover: mapId(p.cover_asset_id), thumb: mapId(p.thumbnail_asset_id), now })
    for (const a of src.assets) {
      db.prepare(
        `INSERT INTO assets (id, project_id, clip_id, character_id, kind, provider, model, prompt, remote_id, remote_url, local_path,
           duration_ms, width, height, meta_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        mapId(a.id),
        newId,
        mapId(a.clipId),
        mapId(a.characterId),
        a.kind,
        a.provider,
        a.model,
        a.prompt,
        a.remoteId,
        a.remoteUrl,
        a.localPath,
        a.durationMs,
        a.width,
        a.height,
        JSON.stringify(a.meta),
        a.createdAt
      )
    }
    for (const c of src.characters) {
      db.prepare(
        'INSERT INTO characters (id, project_id, name, description, sheet_asset_id, portrait_asset_id, sort) VALUES (?, ?, ?, ?, ?, ?, ?)'
      ).run(mapId(c.id), newId, c.name, c.description, mapId(c.sheetAssetId), mapId(c.portraitAssetId), c.sort)
    }
    for (const c of src.clips) {
      db.prepare(
        `INSERT INTO clips (id, project_id, sort, title, story, visual_prompt, visual_source, display_text, narration, duration_ms, character_ids,
           motion_type, camera_preset, motion_strength, video_prompt, transition, image_asset_id, video_asset_id, audio_asset_id,
           video_camera, video_strength, transition_ms, voice_gain_db, media_in_ms, voice_in_ms, voice_out_ms, voice_start_ms)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        mapId(c.id),
        newId,
        c.sort,
        c.title,
        c.story,
        c.visualPrompt,
        c.visualSource,
        c.displayText,
        c.narration,
        c.durationMs,
        JSON.stringify(c.characterIds.map((x) => mapId(x))),
        c.motionType,
        c.cameraPreset,
        c.motionStrength,
        c.videoPrompt,
        c.transition,
        mapId(c.imageAssetId),
        mapId(c.videoAssetId),
        mapId(c.audioAssetId),
        c.videoCamera,
        c.videoStrength,
        c.transitionMs,
        c.voiceGainDb,
        c.mediaInMs,
        c.voiceInMs,
        c.voiceOutMs,
        c.voiceStartMs
      )
    }
  })()
  const srcDir = join(projectsRoot(), id)
  if (existsSync(srcDir)) cpSync(srcDir, projectDir(newId), { recursive: true })
  return listProjects().find((p) => p.id === newId)!
}

// ---------- story ----------

export type StoryClip = Omit<
  Clip,
  | 'id'
  | 'projectId'
  | 'sort'
  | 'imageAssetId'
  | 'videoAssetId'
  | 'audioAssetId'
  | 'characterIds'
  | 'visualSource'
  | 'displayText'
  | 'videoCamera'
  | 'videoStrength'
  | 'transitionMs'
  | 'voiceGainDb'
  | 'mediaInMs'
  | 'voiceInMs'
  | 'voiceOutMs'
  | 'voiceStartMs'
> & {
  characterNames: string[]
  /** Optional Tipografi sentence; omitted scenes store an empty string. */
  displayText?: string
}

/** A complete storyboard in one go (script and visuals); used by the development harness. */
export function replaceStory(
  projectId: string,
  title: string,
  characters: { name: string; description: string }[],
  clips: StoryClip[]
): void {
  const db = getDb()
  db.transaction(() => {
    db.prepare('DELETE FROM clips WHERE project_id = ?').run(projectId)
    db.prepare('DELETE FROM characters WHERE project_id = ?').run(projectId)
    const byName = new Map<string, string>()
    characters.forEach((c, i) => {
      const id = randomUUID()
      byName.set(c.name.trim().toLowerCase(), id)
      db.prepare('INSERT INTO characters (id, project_id, name, description, sort) VALUES (?, ?, ?, ?, ?)').run(
        id,
        projectId,
        c.name,
        c.description,
        i
      )
    })
    clips.forEach((c, i) => {
      const ids = c.characterNames.map((n) => byName.get(n.trim().toLowerCase())).filter((x): x is string => !!x)
      db.prepare(
        `INSERT INTO clips (id, project_id, sort, title, story, visual_prompt, visual_source, display_text, narration, duration_ms, character_ids,
           motion_type, camera_preset, motion_strength, video_prompt, transition)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        randomUUID(),
        projectId,
        i,
        c.title,
        c.story,
        c.visualPrompt,
        visualSourceOf(c),
        c.displayText ?? '',
        c.narration,
        c.durationMs,
        JSON.stringify(ids),
        c.motionType,
        c.cameraPreset,
        c.motionStrength,
        c.videoPrompt,
        c.transition
      )
    })
    db.prepare("UPDATE projects SET title = ?, status = 'storyboard', step = 3, updated_at = ? WHERE id = ?").run(
      title,
      Date.now(),
      projectId
    )
  })()
}

export interface ScriptScene {
  title: string
  story: string
  narration: string
  durationMs: number
}

/**
 * Replaces all scenes with a freshly written script. Characters stay: the visual step reuses the ones
 * whose names come back, so their character sheets survive a rewrite.
 */
export function replaceScript(
  projectId: string,
  title: string,
  scenes: ScriptScene[],
  keepCharacterNames: string[] = []
): void {
  const db = getDb()
  db.transaction(() => {
    db.prepare('DELETE FROM clips WHERE project_id = ?').run(projectId)
    // A new script replaces the old cast: drop characters the new script never names. Ones with a
    // character sheet are kept (the user may have generated or uploaded them) and shown again
    // without a link, so re-running the visual plan can reuse them by name.
    const keep = new Set(keepCharacterNames.map((n) => n.trim().toLowerCase()).filter(Boolean))
    const orphans = db
      .prepare(
        `SELECT id, name FROM characters WHERE project_id = ? AND sheet_asset_id IS NULL
           AND id NOT IN (SELECT character_id FROM assets WHERE character_id IS NOT NULL)`
      )
      .all(projectId) as Row[]
    const drop = db.prepare('DELETE FROM characters WHERE id = ?')
    for (const c of orphans) if (!keep.has(String(c.name).trim().toLowerCase())) drop.run(c.id)
    const insert = db.prepare(
      `INSERT INTO clips (id, project_id, sort, title, story, narration, duration_ms, character_ids)
       VALUES (?, ?, ?, ?, ?, ?, ?, '[]')`
    )
    scenes.forEach((c, i) => insert.run(randomUUID(), projectId, i, c.title, c.story, c.narration, c.durationMs))
    db.prepare("UPDATE projects SET title = ?, status = 'script', step = 2, updated_at = ? WHERE id = ?").run(title, Date.now(), projectId)
  })()
}

export interface SceneVisual {
  clipId: string
  visualPrompt: string
  /** The Tipografi banner sentence written by the plan; empty for styles that draw no display text. */
  displayText?: string
  characterNames: string[]
  cameraPreset: Clip['cameraPreset']
  motionStrength: Clip['motionStrength']
  videoPrompt: string
  transition: Clip['transition']
}

/**
 * Stores a visual plan for some scenes. Characters are matched by name: known ones keep their look and
 * sheet, new ones are added. Each updated scene remembers the story it was planned from.
 */
/** How many recurring characters a video may have; everyone else is an extra (set in shared/models). */
export { MAX_CHARACTERS }

/**
 * Stores the cast the script names, before any visual plan exists. Names already in the project are
 * left untouched (so a generated or uploaded sheet survives), and the cast never exceeds `max`.
 * Returns how many characters were added.
 */
export function applyScriptCharacters(
  projectId: string,
  characters: { name: string; description: string }[],
  max: number = MAX_CHARACTERS
): number {
  const db = getDb()
  let added = 0
  db.transaction(() => {
    const existing = db.prepare('SELECT id, name FROM characters WHERE project_id = ? ORDER BY sort').all(projectId) as Row[]
    const byName = new Set(existing.map((c) => String(c.name).trim().toLowerCase()))
    let total = existing.length
    let sort = existing.length
    for (const c of characters) {
      const name = c.name.trim()
      const key = name.toLowerCase()
      if (!key || byName.has(key) || total >= max) continue
      db.prepare('INSERT INTO characters (id, project_id, name, description, sort) VALUES (?, ?, ?, ?, ?)').run(
        randomUUID(),
        projectId,
        name,
        c.description,
        sort++
      )
      byName.add(key)
      total += 1
      added += 1
    }
  })()
  return added
}

export function applyVisuals(projectId: string, characters: { name: string; description: string }[], scenes: SceneVisual[]): void {
  const db = getDb()
  db.transaction(() => {
    const existing = db.prepare('SELECT id, name FROM characters WHERE project_id = ? ORDER BY sort').all(projectId) as Row[]
    const byName = new Map<string, string>(existing.map((c) => [String(c.name).trim().toLowerCase(), c.id as string]))
    let sort = existing.length
    for (const c of characters) {
      const key = c.name.trim().toLowerCase()
      if (!key || byName.has(key)) continue
      const id = randomUUID()
      db.prepare('INSERT INTO characters (id, project_id, name, description, sort) VALUES (?, ?, ?, ?, ?)').run(
        id,
        projectId,
        c.name.trim(),
        c.description,
        sort++
      )
      byName.set(key, id)
    }
    const update = db.prepare(
      `UPDATE clips SET visual_prompt = @visualPrompt, visual_source = @visualSource, character_ids = @characterIds,
         camera_preset = @cameraPreset, motion_strength = @motionStrength, video_prompt = @videoPrompt, transition = @transition,
         display_text = COALESCE(@displayText, display_text)
       WHERE id = @clipId AND project_id = @projectId`
    )
    for (const v of scenes) {
      const clip = getClip(v.clipId)
      const ids = new Set(v.characterNames.map((n) => byName.get(n.trim().toLowerCase())).filter((x): x is string => !!x))
      // Fallback: if the story/narration names a known character but the visual plan forgot the cast
      // entry (for example a screen-only or prop-heavy prompt), still attach the character reference.
      const scriptText = `${clip.title} ${clip.story} ${clip.narration}`
      for (const [name, id] of byName) {
        const clean = name.trim().toLowerCase()
        if (clean.length < 2) continue
        const re = new RegExp(`(^|[^a-z0-9])${clean}($|[^a-z0-9])`, 'i')
        if (re.test(scriptText)) ids.add(id)
      }
      update.run({
        ...v,
        displayText: v.displayText ?? null,
        projectId,
        visualSource: visualSourceOf(clip),
        characterIds: JSON.stringify([...ids])
      })
    }
    db.prepare(
      "UPDATE projects SET status = CASE WHEN status IN ('draft', 'script') THEN 'storyboard' ELSE status END, step = 3, updated_at = ? WHERE id = ?"
    ).run(Date.now(), projectId)
  })()
}

// ---------- clips, characters, assets ----------

export function getClip(id: string): Clip {
  const r = getDb().prepare('SELECT * FROM clips WHERE id = ?').get(id) as Row | undefined
  if (!r) throw new Error('Klip tidak ditemukan')
  return toClip(r)
}

export function getCharacter(id: string): Character {
  const r = getDb().prepare('SELECT * FROM characters WHERE id = ?').get(id) as Row | undefined
  if (!r) throw new Error('Pemeran tidak ditemukan')
  return toCharacter(r)
}

export function charactersOf(projectId: string): Character[] {
  return (getDb().prepare('SELECT * FROM characters WHERE project_id = ? ORDER BY sort').all(projectId) as Row[]).map(toCharacter)
}

export function clipsOf(projectId: string): Clip[] {
  return (getDb().prepare('SELECT * FROM clips WHERE project_id = ? ORDER BY sort').all(projectId) as Row[]).map(toClip)
}

const CLIP_COLS: Partial<Record<keyof Clip, string>> = {
  imageAssetId: 'image_asset_id',
  videoAssetId: 'video_asset_id',
  audioAssetId: 'audio_asset_id',
  durationMs: 'duration_ms',
  motionType: 'motion_type',
  videoCamera: 'video_camera',
  videoStrength: 'video_strength',
  mediaInMs: 'media_in_ms',
  voiceInMs: 'voice_in_ms',
  voiceOutMs: 'voice_out_ms',
  voiceStartMs: 'voice_start_ms',
  displayText: 'display_text'
}

export function patchClip(id: string, patch: Partial<Clip>): void {
  const entries = Object.entries(patch).filter(([k]) => k in CLIP_COLS)
  if (!entries.length) return
  const sets = entries.map(([k]) => `${CLIP_COLS[k as keyof Clip]} = ?`).join(', ')
  getDb()
    .prepare(`UPDATE clips SET ${sets} WHERE id = ?`)
    .run(...entries.map(([, v]) => v), id)
}

/** Puts a new clip right after another one (used when the editor splits a clip). */
export function insertClipAfter(afterId: string, c: Clip): void {
  const db = getDb()
  db.transaction(() => {
    const after = getClip(afterId)
    db.prepare('UPDATE clips SET sort = sort + 1 WHERE project_id = ? AND sort > ?').run(after.projectId, after.sort)
    db.prepare(
      `INSERT INTO clips (id, project_id, sort, title, story, visual_prompt, visual_source, display_text, narration, duration_ms, character_ids,
         motion_type, camera_preset, motion_strength, video_prompt, transition, image_asset_id, video_asset_id, audio_asset_id,
         video_camera, video_strength, transition_ms, voice_gain_db, media_in_ms, voice_in_ms, voice_out_ms, voice_start_ms)
       VALUES (@id, @projectId, @sort, @title, @story, @visualPrompt, @visualSource, @displayText, @narration, @durationMs, @characterIds,
         @motionType, @cameraPreset, @motionStrength, @videoPrompt, @transition, @imageAssetId, @videoAssetId, @audioAssetId,
         @videoCamera, @videoStrength, @transitionMs, @voiceGainDb, @mediaInMs, @voiceInMs, @voiceOutMs, @voiceStartMs)`
    ).run({ ...c, projectId: after.projectId, sort: after.sort + 1, characterIds: JSON.stringify(c.characterIds) })
  })()
}

/** Text fields of a clip changed outside the editor's own saves (a split moves narration between clips). */
export function patchClipText(id: string, patch: Partial<Pick<Clip, 'title' | 'story' | 'narration' | 'visualSource' | 'transition' | 'displayText'>>): void {
  const cols: Record<string, string> = { title: 'title', story: 'story', narration: 'narration', visualSource: 'visual_source', transition: 'transition', displayText: 'display_text' }
  const entries = Object.entries(patch).filter(([k]) => k in cols)
  if (!entries.length) return
  getDb()
    .prepare(`UPDATE clips SET ${entries.map(([k]) => `${cols[k]} = ?`).join(', ')} WHERE id = ?`)
    .run(...entries.map(([, v]) => v), id)
}

export function setCharacterSheet(id: string, assetId: string): void {
  getDb().prepare('UPDATE characters SET sheet_asset_id = ? WHERE id = ?').run(assetId, id)
}

/** Stores the head-and-shoulders portrait used to lock the face in every scene. */
export function setCharacterPortrait(id: string, assetId: string | null): void {
  getDb().prepare('UPDATE characters SET portrait_asset_id = ? WHERE id = ?').run(assetId, id)
}

export function getAsset(id: string | null): Asset | null {
  if (!id) return null
  const r = getDb().prepare('SELECT * FROM assets WHERE id = ?').get(id) as Row | undefined
  return r ? toAsset(r) : null
}

export function insertAsset(a: {
  id?: string
  projectId: string
  clipId?: string | null
  characterId?: string | null
  kind: AssetKind
  provider?: string | null
  model?: string | null
  prompt?: string | null
  remoteId?: string | null
  remoteUrl?: string | null
  localPath: string
  durationMs?: number | null
  width?: number | null
  height?: number | null
  meta?: AssetMeta
}): Asset {
  const id = a.id ?? randomUUID()
  getDb()
    .prepare(
      `INSERT INTO assets (id, project_id, clip_id, character_id, kind, provider, model, prompt, remote_id, remote_url, local_path,
        duration_ms, width, height, meta_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      id,
      a.projectId,
      a.clipId ?? null,
      a.characterId ?? null,
      a.kind,
      a.provider ?? null,
      a.model ?? null,
      a.prompt ?? null,
      a.remoteId ?? null,
      a.remoteUrl ?? null,
      a.localPath,
      a.durationMs ?? null,
      a.width ?? null,
      a.height ?? null,
      JSON.stringify(a.meta ?? {}),
      Date.now()
    )
  return getAsset(id)!
}

export function updateAssetMeta(id: string, meta: AssetMeta): void {
  getDb().prepare('UPDATE assets SET meta_json = ? WHERE id = ?').run(JSON.stringify(meta), id)
}

// ---------- jobs ----------

export function insertJob(j: {
  projectId: string
  clipId?: string | null
  characterId?: string | null
  kind: JobKind
  provider: string
  payload?: Record<string, unknown>
}): Job {
  const id = randomUUID()
  const now = Date.now()
  getDb()
    .prepare(
      `INSERT INTO jobs (id, project_id, clip_id, character_id, kind, provider, status, progress, payload_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'queued', 0, ?, ?, ?)`
    )
    .run(id, j.projectId, j.clipId ?? null, j.characterId ?? null, j.kind, j.provider, JSON.stringify(j.payload ?? {}), now, now)
  return getJob(id)!
}

export function getJob(id: string): Job | null {
  const r = getDb().prepare('SELECT * FROM jobs WHERE id = ?').get(id) as Row | undefined
  return r ? toJob(r) : null
}

export function getJobRaw(id: string): Row | undefined {
  return getDb().prepare('SELECT * FROM jobs WHERE id = ?').get(id) as Row | undefined
}

export function updateJob(
  id: string,
  patch: Partial<{ status: JobStatus; progress: number; message: string | null; error: string | null; remoteId: string; resultAssetId: string }>
): Job {
  const cols: Record<string, string> = {
    status: 'status',
    progress: 'progress',
    message: 'message',
    error: 'error',
    remoteId: 'remote_id',
    resultAssetId: 'result_asset_id'
  }
  const entries = Object.entries(patch).filter(([k]) => k in cols)
  const sets = [...entries.map(([k]) => `${cols[k]} = ?`), 'updated_at = ?'].join(', ')
  getDb()
    .prepare(`UPDATE jobs SET ${sets} WHERE id = ?`)
    .run(...entries.map(([, v]) => v), Date.now(), id)
  return getJob(id)!
}

export function unfinishedJobs(): Row[] {
  return getDb().prepare("SELECT * FROM jobs WHERE status IN ('queued','running')").all() as Row[]
}

/** A queued or running project-wide job of this kind, such as a narration take. */
export function activeProjectJob(projectId: string, kind: JobKind): Job | null {
  const r = getDb()
    .prepare("SELECT * FROM jobs WHERE project_id = ? AND kind = ? AND status IN ('queued','running') LIMIT 1")
    .get(projectId, kind) as Row | undefined
  return r ? toJob(r) : null
}

export function activeJobFor(target: { clipId?: string; characterId?: string }, kind: JobKind): Job | null {
  const r = getDb()
    .prepare(
      `SELECT * FROM jobs WHERE kind = ? AND status IN ('queued','running') AND ${target.clipId ? 'clip_id' : 'character_id'} = ? LIMIT 1`
    )
    .get(kind, target.clipId ?? target.characterId) as Row | undefined
  return r ? toJob(r) : null
}

/** Copies the series defaults onto one episode and makes it follow the series again. */
export function followSeriesSettings(projectId: string): ProjectBundle {
  const db = getDb()
  const p = getProject(projectId)
  if (!p.seriesId) throw new Error('Proyek ini bukan bagian dari series.')
  const settings = ensureSeriesSettings(db, p.seriesId)
  if (!settings) throw new Error('Pengaturan series belum tersedia.')
  const now = Math.max(Date.now(), p.updatedAt + 1)
  db.prepare(
    `UPDATE projects SET category = @category, duration_sec = @durationSec, language = @language,
       aspect_ratio = @aspectRatio, style_id = @styleId, tts_provider = @ttsProvider, tts_voice = @ttsVoice,
       video_resolution = @videoResolution, settings_custom = 0, updated_at = @now
     WHERE id = @id`
  ).run({ ...settings, id: projectId, now })
  return getBundle(projectId)
}
