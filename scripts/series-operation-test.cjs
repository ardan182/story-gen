const assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm'), ts = require('typescript'), path = require('node:path'), Database = require('better-sqlite3')
const compile = s => ts.transpileModule(s,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
const appSource = fs.readFileSync(path.join(__dirname,'../src/renderer/src/store/app.ts'),'utf8')
function create(init) { let state; const set = patch => { state = {...state,...patch} }; const get = () => state; state = init(set,get); return Object.assign(() => state,{getState:get}) }
const app = {exports:{}, require: name => name === 'zustand' ? {create} : require(name), setTimeout}; vm.runInNewContext(compile(appSource),app)
const store=app.exports.useApp
store.getState().go({name:'project',id:'p'}); assert.equal(store.getState().beginSeriesOperation('p'),true); assert.equal(store.getState().beginSeriesOperation('p'),false)
store.getState().go({name:'home'}); assert.equal(store.getState().route.name,'project'); store.getState().endSeriesOperation('p'); store.getState().go({name:'home'}); assert.equal(store.getState().route.name,'home')
const src=fs.readFileSync(path.join(__dirname,'../src/main/repo.ts'),'utf8'); const start=src.indexOf('export function setSeriesFinal('), end=src.indexOf('\nexport function ',start+1); assert.ok(start>=0&&end>start)
const db=new Database(':memory:'); db.exec("CREATE TABLE projects(id TEXT PRIMARY KEY, series_json TEXT, updated_at INTEGER); INSERT INTO projects VALUES('p','{}',9999999999999)")
const ctx={exports:{},getDb:()=>db,getProject:()=>({seriesId:'s',seriesNotes:{}}),EMPTY_SERIES_NOTES:{},Date}; vm.runInNewContext(compile(src.slice(start,end)),ctx); ctx.exports.setSeriesFinal('p',true)
assert.equal(db.prepare('SELECT updated_at FROM projects').get().updated_at,10000000000000); db.close(); console.log('series operation navigation and revision: ok')
