const assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm'), ts = require('typescript'), Database = require('better-sqlite3'), path = require('node:path')
const root = path.join(__dirname, '..')
const source = fs.readFileSync(path.join(root, 'src/main/series-runner.ts'), 'utf8')
const compiled = ts.transpileModule(source, {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022}}).outputText
const queueSrc = fs.readFileSync(path.join(root, 'src/main/series-queue.ts'), 'utf8')
const q = {exports:{}}; vm.runInNewContext(ts.transpileModule(queueSrc,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,q)
const db = new Database(':memory:')
db.exec("CREATE TABLE series(id TEXT PRIMARY KEY, title TEXT, premise TEXT, blueprint_json TEXT); INSERT INTO series VALUES('s','T','P',NULL); CREATE TABLE projects(id TEXT PRIMARY KEY,series_id TEXT,episode_number INTEGER,series_json TEXT,updated_at INTEGER DEFAULT 1); INSERT INTO projects(id,series_id,episode_number,series_json) VALUES('a','s',1,'{}'),('b','s',2,'{}'); CREATE TABLE clips(id TEXT,project_id TEXT);")
db.exec('ALTER TABLE projects ADD COLUMN script_completed INTEGER NOT NULL DEFAULT 0')
let calls=0, fail=true, prompts=[]
const ctx={exports:{},require: n => n === './series-queue' ? q.exports : (()=>{throw Error(n)})()}; vm.runInNewContext(compiled,ctx)
const deps={db, generateBlueprint: async req => { calls++; prompts.push(req); return {episodes:[{number:1,outline:'one'},{number:2,outline:'two'}]} }, generateScript: async (id,outline)=>{if(id==='b'&&fail) throw Error('provider error'); db.transaction(()=>{db.prepare('INSERT INTO clips VALUES (?,?)').run(id+outline,id);db.prepare('UPDATE projects SET script_completed=1 WHERE id=?').run(id)})()}}
;(async()=>{await assert.rejects(ctx.exports.runSeries('s',deps),/provider error/); fail=false; await ctx.exports.runSeries('s',deps); assert.equal(calls,1); assert.equal(db.prepare('SELECT count(*) n FROM clips').get().n,2); assert.ok(prompts[0].includes('P')); console.log('series runner integration: ok');db.close()})().catch(e=>{console.error(e);process.exitCode=1})
