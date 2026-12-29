// Switching episode after a main-process write (series inherit/setFinal, the queue, a generation job)
// must not fail with "Proyek berubah sejak dibuka": main-owned activity does not invalidate an
// ordinary save; a real renderer-content conflict still reports and preserves the local edit.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')
const Database = require('better-sqlite3')
const root = path.join(__dirname, '..')
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8')
const compile = (source) => ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText

// Real schema and the real saveSnapshot body, so the conflict comes from the real guard, not a mock.
const dbSource = read('src/main/db/index.ts')
const migrations = [...dbSource.slice(dbSource.indexOf('const MIGRATIONS:'), dbSource.indexOf('export function getDb')).matchAll(/`([^`]*)`/gs)].map((m) => m[1])
const db = new Database(':memory:')
db.pragma('foreign_keys = ON')
for (const m of migrations) db.exec(m)
const guard = { exports: {} }
vm.runInNewContext(compile(read('src/main/snapshot-version.ts')), guard)
const repoSource = read('src/main/repo.ts')
const body = repoSource.slice(repoSource.indexOf('export function saveSnapshot('), repoSource.indexOf('export function removeProject(')).replace('export function', 'function')
const repo = { getDb: () => db, assertSnapshotCurrent: guard.exports.assertSnapshotCurrent, DEFAULT_THUMBNAIL: {} }
vm.runInNewContext(compile(body), repo)
const saveSnapshot = repo.saveSnapshot

// Store under test, wired to the real IPC surface (projects:get returns the DB copy, projects:save the real snapshot save).
const store = { exports: {} }
let state
const create = (init) => { const get = () => state; const set = (patch) => { state = { ...state, ...patch } }; state = init(set, get); return { getState: get } }
const api = {
  projects: {
    get: async (id) => {
      const r = db.prepare('SELECT * FROM projects WHERE id = ?').get(id)
      if (!r) throw new Error('Proyek tidak ditemukan')
      return { project: { id, updatedAt: r.updated_at, contentRevision: r.content_revision, editor: {} }, characters: [], clips: [], assets: [], jobs: [] }
    },
    save: async (snap) => ({ updatedAt: saveSnapshot(snap) })
  }
}
vm.runInNewContext(compile(read('src/renderer/src/store/project.ts')), {
  exports: store.exports, require: (id) => id === 'zustand' ? { create } : { errorText: (e) => e.message },
  crypto: require('node:crypto'), setTimeout, clearTimeout, window: { api }
})
const project = store.exports.useProject
const base = { synopsis: '', durationSec: 60, language: 'id', aspectRatio: '16:9', styleId: 'default', ttsProvider: 'gemini', ttsVoice: '', videoResolution: '1080p', status: 'draft', step: 1, editor: {}, thumbnail: {}, category: 'story' }
const open = (id) => {
  const r = db.prepare('SELECT * FROM projects WHERE id = ?').get(id)
  state.load({ project: { ...base, id, updatedAt: r.updated_at, contentRevision: r.content_revision }, characters: [], clips: [], assets: [], jobs: [] })
}
const MAIN_ACTIVITY = 'UPDATE projects SET updated_at = updated_at + 1 WHERE id = ?'
const MAIN_CONTENT = "UPDATE projects SET title = 'dari main' WHERE id = ?"

db.prepare("INSERT INTO projects (id, title, created_at, updated_at) VALUES ('a', 'A', 1, 1), ('b', 'B', 1, 1)").run()
;(async () => {
  // Case 1: clean state, main wrote after the episode was opened -> switching must work.
  open('a')
  db.prepare(MAIN_ACTIVITY).run('a')
  await project.getState().flush()
  assert.equal(project.getState().savedRevision, db.prepare("SELECT content_revision FROM projects WHERE id='a'").get().content_revision, 'clean state adopts the stored revision')
  assert.equal(project.getState().saveState, 'saved')

  // Case 2: local edit followed by a main-owned activity write -> both are saved, no conflict.
  open('b')
  project.getState().updateProject({ title: 'edit lokal' })
  db.prepare(MAIN_ACTIVITY).run('b')
  await project.getState().flush()
  assert.equal(project.getState().saveState, 'saved')
  assert.equal(db.prepare("SELECT title FROM projects WHERE id='b'").get().title, 'edit lokal')

  // Case 3: local edit while main changes renderer-owned content -> real conflict is rejected,
  // local edit stays in memory, stored content is not overwritten.
  project.getState().updateProject({ title: 'edit kedua' })
  db.prepare(MAIN_CONTENT).run('b')
  await assert.rejects(project.getState().flush(), /berubah/)
  assert.equal(project.getState().project.title, 'edit kedua', 'local edit preserved')
  assert.equal(project.getState().saveState, 'error')
  assert.equal(db.prepare("SELECT title FROM projects WHERE id='b'").get().title, 'dari main', 'nothing written over the newer data')

  // Case 4: reopening the episode and editing again saves normally.
  const fresh = await api.projects.get('b')
  state.load({ ...fresh, project: { ...base, ...fresh.project } })
  project.getState().updateProject({ title: 'edit lokal' })
  await project.getState().flush()
  assert.equal(db.prepare("SELECT title FROM projects WHERE id='b'").get().title, 'edit lokal')
  console.log('save revision adopt: ok')
  db.close()
})().catch((e) => { console.error(e); db.close(); process.exitCode = 1 })
