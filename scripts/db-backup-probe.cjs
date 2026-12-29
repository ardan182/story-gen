const Database = require('better-sqlite3')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')
const source = path.join(process.env.APPDATA, 'Pabrik Cerita', 'studio.db')
const copy = path.join(os.tmpdir(), `pabrik-backup-${process.pid}.db`)
;(async () => {
  const original = new Database(source, { readonly: true, fileMustExist: true })
  try { await original.backup(copy) } finally { original.close() }
  const db = new Database(copy)
  try {
    console.log('backup integrity:', db.pragma('integrity_check', { simple: true }))
    console.log('backup user_version:', db.pragma('user_version', { simple: true }))
    console.log('backup project count:', db.prepare('SELECT count(*) AS n FROM projects').get().n)
    const sourceText = fs.readFileSync(path.join(__dirname, '../src/main/db/index.ts'), 'utf8')
    const migrations = [...sourceText.slice(sourceText.indexOf('const MIGRATIONS:'), sourceText.indexOf('export function getDb')).matchAll(/`([^`]*)`/gs)].map(x => x[1])
    let version = db.pragma('user_version', { simple: true })
    for (; version < migrations.length; version++) db.transaction(() => { db.exec(migrations[version]); db.pragma(`user_version = ${version + 1}`) })()
    console.log('migrated copy version:', version)
    console.log('post-migration integrity:', db.pragma('integrity_check', { simple: true }))
    const guardSrc = fs.readFileSync(path.join(__dirname, '../src/main/snapshot-version.ts'), 'utf8')
    const guard = { exports: {} }
    vm.runInNewContext(ts.transpileModule(guardSrc, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, guard)
    const repoSrc = fs.readFileSync(path.join(__dirname, '../src/main/repo.ts'), 'utf8')
    const body = repoSrc.slice(repoSrc.indexOf('export function saveSnapshot('), repoSrc.indexOf('export function removeProject(')).replace('export function', 'function')
    const context = { getDb: () => db, assertSnapshotCurrent: guard.exports.assertSnapshotCurrent, DEFAULT_THUMBNAIL: {} }
    vm.runInNewContext(ts.transpileModule(body, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, context)
    db.prepare("INSERT INTO projects (id, title, created_at, updated_at) VALUES ('test-isolated-series', 'Test', 1, 1)").run()
    const snap = { expectedUpdatedAt: 0, project: { id: 'test-isolated-series', title: 'Test', synopsis: '', durationSec: 60, language: 'id', aspectRatio: '16:9', styleId: 'default', ttsProvider: 'gemini', ttsVoice: '', videoResolution: '1080p', status: 'draft', step: 1, editor: {}, thumbnail: {}, category: 'story' }, characters: [], clips: [] }
    db.prepare("INSERT INTO characters (id, project_id, name, description, sort) VALUES ('test-isolated-character','test-isolated-series','Test','',0)").run()
    let rejected = false
    try { context.saveSnapshot(snap) } catch (e) { if (!String(e).includes('berubah')) throw e; rejected = true }
    if (!rejected || !db.prepare("SELECT id FROM characters WHERE id = 'test-isolated-character'").get()) throw Error('stale snapshot was not rejected')
    console.log('real saveSnapshot rejects stale character update: ok')
  } finally { db.close(); fs.rmSync(copy, { force: true }); fs.rmSync(copy + '-wal', { force: true }); fs.rmSync(copy + '-shm', { force: true }) }
})().catch(e => { console.error(e); process.exitCode = 1 })
