const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')
const Database = require('better-sqlite3')
const path = require('node:path')
const root = path.join(__dirname, '..')
const dbSource = fs.readFileSync(path.join(root, 'src/main/db/index.ts'), 'utf8')
const repoSource = fs.readFileSync(path.join(root, 'src/main/repo.ts'), 'utf8')
const guardSource = fs.readFileSync(path.join(root, 'src/main/snapshot-version.ts'), 'utf8')
const migrations = [...dbSource.slice(dbSource.indexOf('const MIGRATIONS:'), dbSource.indexOf('export function getDb')).matchAll(/`([^`]*)`/gs)].map((m) => m[1])
const db = new Database(':memory:')
db.pragma('foreign_keys = ON')
for (const m of migrations) db.exec(m)
const guard = { exports: {} }
vm.runInNewContext(ts.transpileModule(guardSource, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, guard)
const body = repoSource.slice(repoSource.indexOf('export function saveSnapshot('), repoSource.indexOf('export function removeProject('))
  .replace('export function', 'function')
const compiled = ts.transpileModule(body, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
const ctx = {
  getDb: () => db,
  assertSnapshotCurrent: guard.exports.assertSnapshotCurrent,
  DEFAULT_THUMBNAIL: {},
  exports: {}
}
vm.runInNewContext(compiled, ctx)
const now = Date.now()
db.prepare("INSERT INTO projects (id, title, created_at, updated_at) VALUES ('p', 'Awal', ?, ?)").run(now, now)
const bundle = db.prepare("SELECT * FROM projects WHERE id = 'p'").get()
const snapshot = (title) => ({
  expectedUpdatedAt: bundle.content_revision,
  project: { id: 'p', title, synopsis: '', durationSec: 60, language: 'id', aspectRatio: '16:9', styleId: 'default', ttsProvider: 'gemini', ttsVoice: '', videoResolution: '1080p', status: 'draft', step: 1, editor: {}, thumbnail: {}, category: 'story' },
  characters: [],
  clips: []
})
const first = ctx.saveSnapshot(snapshot('Satu'))
assert.ok(first > bundle.content_revision, 'renderer content revision must increase on save')
assert.throws(() => ctx.saveSnapshot(snapshot('Stale')), /berubah/)
assert.equal(db.prepare("SELECT title FROM projects WHERE id = 'p'").get().title, 'Satu')
const current = db.prepare("SELECT * FROM projects WHERE id = 'p'").get()
ctx.saveSnapshot({ ...snapshot('Dua'), expectedUpdatedAt: current.content_revision })
assert.equal(db.prepare("SELECT title FROM projects WHERE id = 'p'").get().title, 'Dua')
// Main-owned activity (updated_at / asset links / audio duration) does not invalidate renderer saves.
const afterDua = db.prepare("SELECT content_revision FROM projects WHERE id = 'p'").get().content_revision
db.prepare("UPDATE projects SET updated_at = updated_at + 5 WHERE id = 'p'").run()
ctx.saveSnapshot({ ...snapshot('Tiga'), expectedUpdatedAt: afterDua })
assert.equal(db.prepare("SELECT title FROM projects WHERE id = 'p'").get().title, 'Tiga')
// Renderer-editable external change (character insert) still invalidates the stale snapshot.
const external = db.prepare("SELECT content_revision FROM projects WHERE id = 'p'").get().content_revision
db.prepare("INSERT INTO characters (id, project_id, name, description, sort) VALUES ('c','p','Karakter','',0)").run()
assert.throws(() => ctx.saveSnapshot({ ...snapshot('Stale karakter'), expectedUpdatedAt: external }), /berubah/)
assert.equal(db.prepare("SELECT count(*) AS n FROM characters WHERE id = 'c'").get().n, 1)
console.log('save snapshot concurrent: ok')
db.close()
