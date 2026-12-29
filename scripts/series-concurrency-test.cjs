const assert = require('node:assert/strict')
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), ts = require('typescript'), Database = require('better-sqlite3')
const src = fs.readFileSync(path.join(__dirname, '../src/main/series-queue.ts'), 'utf8')
const code = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
const env = { exports: {} }; vm.runInNewContext(code, env)
const db = new Database(':memory:')
db.exec("CREATE TABLE series(id TEXT PRIMARY KEY, blueprint_json TEXT); INSERT INTO series VALUES('s',NULL); CREATE TABLE projects(id TEXT PRIMARY KEY, series_id TEXT, episode_number INTEGER, series_json TEXT, updated_at INTEGER DEFAULT 1); INSERT INTO projects(id,series_id,episode_number,series_json) VALUES('p1','s',1,'{}'),('p2','s',2,'{}'),('p3','s',3,'{}'); CREATE TABLE clips(id TEXT, project_id TEXT);")
db.exec('ALTER TABLE projects ADD COLUMN script_completed INTEGER NOT NULL DEFAULT 0')
let blueprintCalls = 0, fail = true, calls = []
const provider = { blueprint: async () => { blueprintCalls++; return { episodes: [{number:1,outline:'a'},{number:2,outline:'b'},{number:3,outline:'c'}] } }, script: async id => { calls.push(id); if (id === 'p2' && fail) throw Error('mock failure'); db.transaction(() => { db.prepare('INSERT INTO clips VALUES (?,?)').run(id,id); db.prepare('UPDATE projects SET script_completed = 1 WHERE id = ?').run(id) })() } }
;(async () => {
  await assert.rejects(env.exports.runSeriesQueue(db, 's', provider), /mock failure/)
  assert.deepEqual(calls, ['p1','p2']); assert.equal(blueprintCalls, 1)
  fail = false; await env.exports.runSeriesQueue(db, 's', provider)
  assert.deepEqual(calls, ['p1','p2','p2','p3']); assert.equal(blueprintCalls, 1)
  assert.equal(db.prepare('SELECT count(*) n FROM clips').get().n,3)
  assert.equal(JSON.parse(db.prepare("SELECT series_json FROM projects WHERE id='p3'").get().series_json).final,true)
  db.exec("UPDATE series SET blueprint_json = NULL; UPDATE projects SET script_completed=0, series_json='{}', updated_at=1; DELETE FROM clips")
  const concurrent = { blueprint: async () => { db.prepare("UPDATE projects SET series_json = ?, updated_at = 2 WHERE id='p1'").run(JSON.stringify({ summary:'edit baru', final:true })); return {episodes:[{number:1,outline:'a'},{number:2,outline:'b'},{number:3,outline:'c'}]} }, script: provider.script }
  await env.exports.runSeriesQueue(db, 's', concurrent)
  const changed = db.prepare("SELECT series_json, updated_at FROM projects WHERE id='p1'").get()
  assert.equal(JSON.parse(changed.series_json).summary, 'edit baru')
  assert.ok(changed.updated_at > 2)
  console.log('series queue mock: ok'); db.close()
})().catch(e => { console.error(e); process.exitCode = 1 })
