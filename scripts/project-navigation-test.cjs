const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')
const source = fs.readFileSync(require('node:path').join(__dirname, '../src/renderer/src/store/project.ts'), 'utf8')
const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
let state, fail = false, pending
const create = init => { const get = () => state; const set = patch => { state = { ...state, ...patch } }; state = init(set, get); return { getState: get } }
const context = { exports: {}, require: id => id === 'zustand' ? { create } : { errorText: e => e.message }, crypto: require('node:crypto'), setTimeout, clearTimeout, window: { api: { projects: { get: async id => ({ project: { id, updatedAt: 42 } }), save: async () => { if (pending) await pending; if (fail) throw Error('disk'); return { updatedAt: 42 } } } } } }
vm.runInNewContext(output, context)
const store = context.exports.useProject
const bundle = id => ({ project: { id, updatedAt: 1, editor: {} }, characters: [], clips: [], assets: [], jobs: [] })
;(async () => {
  state.load(bundle('a')); state.updateProject({ title: 'edit' }); fail = true
  await assert.rejects(state.flush(), /disk/)
  assert.equal(state.project.id, 'a')
  fail = false; await state.flush(); assert.equal(state.saveState, 'saved')
  state.load(bundle('b')); state.unload('a'); assert.equal(state.project.id, 'b')
  let release; pending = new Promise(r => { release = r })
  state.updateProject({ title: 'one' }); const flushing = state.flush()
  state.updateProject({ title: 'two' }); release(); pending = null
  await flushing; assert.equal(state.saveState, 'saved')
  state.unload('b'); console.log('project save navigation: ok')
})().catch(e => { console.error(e); process.exitCode = 1 })
