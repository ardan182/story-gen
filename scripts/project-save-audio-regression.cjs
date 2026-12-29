// Regression: a TTS/audio job (and series/main-owned writes) bump activity while the renderer has
// unsaved edits. Those main-owned writes must not reject an ordinary renderer save, local edits must
// survive, and real content conflicts must still be rejected.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')
const Database = require('better-sqlite3')
const root = path.join(__dirname, '..')
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8')
const compile = (source) =>
  ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText

const dbSource = read('src/main/db/index.ts')
const migrations = [...dbSource.slice(dbSource.indexOf('const MIGRATIONS:'), dbSource.indexOf('export function getDb')).matchAll(/`([^`]*)`/gs)].map((m) => m[1])
const db = new Database(':memory:')
db.pragma('foreign_keys = ON')
for (const m of migrations) db.exec(m)
const guard = { exports: {} }
vm.runInNewContext(compile(read('src/main/snapshot-version.ts')), guard)
const repoSource = read('src/main/repo.ts')
const body = repoSource
  .slice(repoSource.indexOf('export function saveSnapshot('), repoSource.indexOf('export function removeProject('))
  .replace('export function', 'function')
const repo = { getDb: () => db, assertSnapshotCurrent: guard.exports.assertSnapshotCurrent, DEFAULT_THUMBNAIL: {} }
vm.runInNewContext(compile(body), repo)
const saveSnapshot = repo.saveSnapshot

const store = { exports: {} }
let state
const create = (init) => {
  const get = () => state
  const set = (patch) => {
    state = { ...state, ...patch }
  }
  state = init(set, get)
  return { getState: get }
}
const projectFields = (r) => ({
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
  coverAssetId: r.cover_asset_id ?? null,
  thumbnail: JSON.parse(r.thumbnail_json || '{}'),
  thumbnailAssetId: r.thumbnail_asset_id ?? null,
  editor: JSON.parse(r.editor_json || '{}'),
  storyMode: r.story_mode ?? 'narasi',
  category: r.category ?? 'story',
  seriesId: r.series_id ?? null,
  episodeNumber: r.episode_number ?? null,
  seriesNotes: r.series_json ? JSON.parse(r.series_json) : null,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  contentRevision: r.content_revision ?? r.updated_at
})
const clipFields = (r) => ({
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
  imageAssetId: r.image_asset_id ?? null,
  videoAssetId: r.video_asset_id ?? null,
  audioAssetId: r.audio_asset_id ?? null
})
const bundleOf = (id) => {
  const p = db.prepare('SELECT * FROM projects WHERE id = ?').get(id)
  return {
    project: projectFields(p),
    characters: [],
    clips: db.prepare('SELECT * FROM clips WHERE project_id = ? ORDER BY sort').all(id).map(clipFields),
    assets: [],
    jobs: []
  }
}
const api = {
  projects: {
    get: async (id) => bundleOf(id),
    save: async (snap) => ({ updatedAt: saveSnapshot(snap) })
  }
}
vm.runInNewContext(compile(read('src/renderer/src/store/project.ts')), {
  exports: store.exports,
  require: (id) => (id === 'zustand' ? { create } : { errorText: (e) => e.message }),
  crypto: require('node:crypto'),
  setTimeout,
  clearTimeout,
  window: { api }
})
const project = store.exports.useProject

const now = Date.now()
db.prepare("INSERT INTO series (id, title, premise, episode_count, created_at, updated_at) VALUES ('s', 'Series', '', 3, ?, ?)").run(now, now)
db.prepare(
  `INSERT INTO projects (id, title, synopsis, duration_sec, language, aspect_ratio, style_id, tts_provider, tts_voice,
    status, step, editor_json, thumbnail_json, category, story_mode, series_id, episode_number, series_json, created_at, updated_at)
   VALUES ('p', 'Awal', '', 30, 'id', '16:9', 'stickman', 'gemini', 'Charon', 'storyboard', 3, '{}', '{}', 'story', 'narasi', 's', 2, '{}', ?, ?)`
).run(now, now)
db.prepare(
  `INSERT INTO clips (id, project_id, sort, title, story, visual_prompt, visual_source, display_text, narration, duration_ms, character_ids,
     motion_type, camera_preset, motion_strength, video_prompt, transition)
   VALUES ('c', 'p', 0, 'Adegan 1', 'cerita', 'prompt', '', '', 'narasi awal', 5000, '[]', 'camera', 'zoomin', 'halus', '', 'fade')`
).run()

;(async () => {
  // Dirty edit in the renderer, then a TTS job updates the clip's audio link/duration and the
  // project's activity timestamp (main-owned fields).
  state.load(bundleOf('p'))
  project.getState().updateProject({ title: 'Judul lokal' })
  project.getState().updateClip('c', { narration: 'narasi lokal' })
  assert.equal(project.getState().saveState, 'dirty')
  db.prepare("UPDATE clips SET audio_asset_id = 'audio-main', duration_ms = 9000, voice_in_ms = 0, voice_out_ms = NULL, voice_start_ms = 0 WHERE id = 'c'").run()
  db.prepare("UPDATE projects SET updated_at = MAX(updated_at + 1, ?) WHERE id = 'p'").run(Date.now())

  await project.getState().flush()
  assert.equal(project.getState().saveState, 'saved', 'main-owned audio write must not wedge saving')
  const saved = db.prepare("SELECT title, updated_at, content_revision FROM projects WHERE id = 'p'").get()
  assert.equal(saved.title, 'Judul lokal', 'local project edit saved')
  const clip = db.prepare("SELECT narration, duration_ms, audio_asset_id FROM clips WHERE id = 'c'").get()
  assert.equal(clip.narration, 'narasi lokal', 'local clip edit saved')
  assert.equal(clip.audio_asset_id, 'audio-main', 'main-owned audio link preserved')
  assert.equal(clip.duration_ms, 9000, 'main-owned audio duration preserved when local did not edit it')
  assert.equal(project.getState().savedRevision, saved.content_revision)

  // Clean state + main series/activity write: flush adopts the stored revision.
  db.prepare("UPDATE projects SET series_json = '{\"final\":true}', updated_at = updated_at + 1 WHERE id = 'p'").run()
  await project.getState().flush()
  assert.equal(project.getState().saveState, 'saved')

  // Real conflict: main changes renderer-owned content while the user has a local edit. Reject the
  // save, keep the local edit in memory, and do not overwrite the newer stored content.
  project.getState().updateProject({ title: 'konflik lokal' })
  db.prepare("UPDATE clips SET narration = 'narasi main lain' WHERE id = 'c'").run()
  await assert.rejects(project.getState().flush(), /berubah/)
  assert.equal(project.getState().project.title, 'konflik lokal', 'local edit kept on real conflict')
  assert.equal(project.getState().saveState, 'error')
  assert.notEqual(db.prepare("SELECT title FROM projects WHERE id = 'p'").get().title, 'konflik lokal')
  assert.equal(db.prepare("SELECT narration FROM clips WHERE id = 'c'").get().narration, 'narasi main lain')

  console.log('project save audio regression: ok')
  db.close()
})().catch((e) => {
  console.error(e)
  db.close()
  process.exitCode = 1
})
