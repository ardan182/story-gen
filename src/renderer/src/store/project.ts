import { create } from 'zustand'
import type { Asset, Character, Clip, Job, Project, ProjectBundle, ProjectSnapshot } from '@shared/types'
import { errorText } from '../lib/format'

export type SaveState = 'saved' | 'dirty' | 'saving' | 'error'

type SnapshotContent = NonNullable<ProjectSnapshot['base']>

interface ProjectState {
  loaded: boolean
  project: Project | null
  characters: Character[]
  clips: Clip[]
  assets: Record<string, Asset>
  jobs: Record<string, Job>
  saveState: SaveState
  saveError: string | null
  savedAt: number | null
  savedRevision: number | null
  base: SnapshotContent | null
  selectedClipId: string | null

  load(bundle: ProjectBundle): void
  unload(expectedId?: string): void
  select(clipId: string | null): void
  updateProject(patch: Partial<Project>): void
  updateEditor(patch: Partial<Project['editor']>): void
  updateClip(id: string, patch: Partial<Clip>): void
  updateCharacter(id: string, patch: Partial<Character>): void
  addClip(afterId: string | null): string
  removeClip(id: string): void
  moveClip(id: string, dir: -1 | 1): void
  addCharacter(init?: { name: string; description: string }): string
  removeCharacter(id: string): void
  save(): Promise<void>
  flush(): Promise<void>

  applyProject(patch: Partial<Project>): void
  applyClip(clipId: string, patch: Partial<Clip>): void
  applyCharacter(characterId: string, patch: Partial<Character>): void
  addAsset(asset: Asset): void
  upsertJob(job: Job): void
}

interface DraftState {
  project: Project
  characters: Character[]
  clips: Clip[]
  assets: Record<string, Asset>
  jobs: Record<string, Job>
  selectedClipId: string | null
  saveState: SaveState
  saveError: string | null
  savedAt: number | null
  savedRevision: number | null
  base: SnapshotContent | null
}

const AUTOSAVE_MS = 1200
let timer: ReturnType<typeof setTimeout> | null = null
let inFlight: Promise<void> | null = null
let changedDuringSave = false
/** Unsaved local edits per project, kept in memory when navigation leaves a project that could not save. */
const drafts = new Map<string, DraftState>()

function contentOf(s: Pick<ProjectState, 'project' | 'characters' | 'clips'>): SnapshotContent {
  const { createdAt: _c, updatedAt: _u, contentRevision: _r, coverAssetId: _cv, thumbnailAssetId: _t, ...project } = s.project!
  return {
    project,
    characters: s.characters.map(({ sheetAssetId: _s, portraitAssetId: _p, ...c }) => c),
    clips: s.clips.map(({ imageAssetId: _i, videoAssetId: _v, audioAssetId: _a, ...c }) => c)
  }
}

function snapshot(s: ProjectState): ProjectSnapshot {
  const expected = typeof s.savedRevision === 'number' ? s.savedRevision : s.savedAt
  if (typeof expected !== 'number') throw new Error('Versi proyek tidak tersedia.')
  return {
    expectedUpdatedAt: expected,
    ...contentOf(s),
    ...(s.base ? { base: s.base } : {})
  }
}

const newId = (): string => crypto.randomUUID()

export const useProject = create<ProjectState>((set, get) => {
  const touch = (): void => {
    if (get().saveState === 'saving') changedDuringSave = true
    set({ saveState: get().saveState === 'saving' ? 'saving' : 'dirty' })
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => void get().save(), AUTOSAVE_MS)
  }
  const resort = (clips: Clip[]): Clip[] => clips.map((c, i) => ({ ...c, sort: i }))

  return {
    loaded: false,
    project: null,
    characters: [],
    clips: [],
    assets: {},
    jobs: {},
    saveState: 'saved',
    saveError: null,
    savedAt: null,
    savedRevision: null,
    base: null,
    selectedClipId: null,

    load: (b) => {
      const draft = drafts.get(b.project.id)
      if (draft) {
        drafts.delete(b.project.id)
        set({ loaded: true, ...draft })
        return
      }
      const next = {
        loaded: true,
        project: b.project,
        characters: b.characters,
        clips: b.clips,
        assets: Object.fromEntries(b.assets.map((a) => [a.id, a])),
        jobs: Object.fromEntries(b.jobs.map((j) => [j.id, j])),
        saveState: 'saved' as SaveState,
        saveError: null,
        savedAt: b.project.updatedAt,
        savedRevision: typeof b.project.contentRevision === 'number' ? b.project.contentRevision : b.project.updatedAt,
        selectedClipId: get().selectedClipId && b.clips.some((c) => c.id === get().selectedClipId) ? get().selectedClipId : (b.clips[0]?.id ?? null)
      }
      set({ ...next, base: contentOf(next) })
    },
    unload: (expectedId) => {
      const s = get()
      if (expectedId && s.project?.id !== expectedId) return
      if (s.project && s.saveState !== 'saved') {
        drafts.set(s.project.id, {
          project: s.project,
          characters: s.characters,
          clips: s.clips,
          assets: s.assets,
          jobs: s.jobs,
          selectedClipId: s.selectedClipId,
          saveState: s.saveState,
          saveError: s.saveError,
          savedAt: s.savedAt,
          savedRevision: s.savedRevision,
          base: s.base
        })
      } else if (s.project) {
        drafts.delete(s.project.id)
      }
      if (timer) clearTimeout(timer)
      set({
        loaded: false,
        project: null,
        characters: [],
        clips: [],
        assets: {},
        jobs: {},
        selectedClipId: null,
        saveState: 'saved',
        saveError: null,
        savedAt: null,
        savedRevision: null,
        base: null
      })
    },
    select: (clipId) => set({ selectedClipId: clipId }),

    updateProject: (patch) => {
      set({ project: { ...get().project!, ...patch } })
      touch()
    },
    updateEditor: (patch) => {
      const p = get().project!
      set({ project: { ...p, editor: { ...p.editor, ...patch } } })
      touch()
    },
    updateClip: (id, patch) => {
      set({ clips: get().clips.map((c) => (c.id === id ? { ...c, ...patch } : c)) })
      touch()
    },
    updateCharacter: (id, patch) => {
      set({ characters: get().characters.map((c) => (c.id === id ? { ...c, ...patch } : c)) })
      touch()
    },
    addClip: (afterId) => {
      const p = get().project!
      const clips = [...get().clips]
      const at = afterId ? clips.findIndex((c) => c.id === afterId) + 1 : clips.length
      const clip: Clip = {
        id: newId(),
        projectId: p.id,
        sort: at,
        title: 'Adegan baru',
        story: '',
        visualPrompt: '',
        visualSource: null,
        displayText: '',
        narration: '',
        durationMs: 5000,
        characterIds: [],
        motionType: 'camera',
        cameraPreset: 'zoomin',
        motionStrength: 'halus',
        videoPrompt: '',
        transition: 'fade',
        videoCamera: 'static',
        videoStrength: 'halus',
        transitionMs: null,
        voiceGainDb: 0,
        mediaInMs: 0,
        voiceInMs: 0,
        voiceOutMs: null,
        voiceStartMs: 0,
        imageAssetId: null,
        videoAssetId: null,
        audioAssetId: null
      }
      clips.splice(at, 0, clip)
      set({ clips: resort(clips), selectedClipId: clip.id })
      touch()
      return clip.id
    },
    removeClip: (id) => {
      const clips = get().clips
      const i = clips.findIndex((c) => c.id === id)
      const rest = resort(clips.filter((c) => c.id !== id))
      set({ clips: rest, selectedClipId: rest[Math.min(i, rest.length - 1)]?.id ?? null })
      touch()
    },
    moveClip: (id, dir) => {
      const clips = [...get().clips]
      const i = clips.findIndex((c) => c.id === id)
      const j = i + dir
      if (i < 0 || j < 0 || j >= clips.length) return
      ;[clips[i], clips[j]] = [clips[j], clips[i]]
      set({ clips: resort(clips) })
      touch()
    },
    addCharacter: (init) => {
      const p = get().project!
      const c: Character = {
        id: newId(),
        projectId: p.id,
        name: init?.name.trim() || 'Pemeran baru',
        description: init?.description.trim() ?? '',
        sheetAssetId: null,
        portraitAssetId: null,
        sort: get().characters.length
      }
      set({ characters: [...get().characters, c] })
      touch()
      return c.id
    },
    removeCharacter: (id) => {
      set({
        characters: get().characters.filter((c) => c.id !== id),
        clips: get().clips.map((c) => ({ ...c, characterIds: c.characterIds.filter((x) => x !== id) }))
      })
      touch()
    },

    save: async () => {
      if (timer) {
        clearTimeout(timer)
        timer = null
      }
      if (!get().project) return
      if (inFlight) {
        changedDuringSave = true
        return inFlight
      }
      if (get().saveState === 'saved') return
      changedDuringSave = false
      set({ saveState: 'saving', saveError: null })
      inFlight = (async () => {
        try {
          const sent = snapshot(get())
          const { updatedAt } = await window.api.projects.save(sent)
          drafts.delete(sent.project.id)
          set({
            savedAt: Date.now(),
            savedRevision: updatedAt,
            saveState: changedDuringSave ? 'dirty' : 'saved',
            base: { project: sent.project, characters: sent.characters, clips: sent.clips }
          })
        } catch (e) {
          set({ saveState: 'error', saveError: errorText(e) })
        } finally {
          inFlight = null
        }
        if (changedDuringSave) {
          changedDuringSave = false
          timer = setTimeout(() => void get().save(), 300)
        }
      })()
      return inFlight
    },
    flush: async () => {
      const id = get().project?.id
      if (!id) return
      if (get().saveState === 'error') await get().save()
      if (get().saveState === 'saved') {
        // Main-owned writes bump updated_at and may rewrite main-only fields without invalidating the
        // renderer revision. Refresh the stored revision/time so the next edit starts from current data.
        const { project } = await window.api.projects.get(id)
        const revision = typeof project.contentRevision === 'number' ? project.contentRevision : project.updatedAt
        if (get().project?.id === id && get().saveState === 'saved' && (project.updatedAt !== get().savedAt || revision !== get().savedRevision)) {
          set({ savedAt: project.updatedAt, savedRevision: revision })
        }
        return
      }
      for (;;) {
        if (inFlight) await inFlight
        if (get().project?.id !== id) throw new Error('Proyek berubah sebelum penyimpanan selesai.')
        if (get().saveState === 'saved') return
        if (get().saveState === 'error') throw new Error(get().saveError || 'Penyimpanan gagal.')
        await get().save()
      }
    },

    applyProject: (patch) => {
      if (!get().project) return
      const base = get().base
      const { createdAt: _c, updatedAt: _u, contentRevision: _r, coverAssetId: _cv, thumbnailAssetId: _t, ...editable } = patch as Partial<Project>
      set({
        project: { ...get().project!, ...patch },
        base: base ? { ...base, project: { ...base.project, ...editable } } : base
      })
    },
    applyClip: (clipId, patch) => {
      const base = get().base
      const { imageAssetId: _i, videoAssetId: _v, audioAssetId: _a, ...editable } = patch
      set({
        clips: get().clips.map((c) => (c.id === clipId ? { ...c, ...patch } : c)),
        base: base ? { ...base, clips: base.clips.map((c) => (c.id === clipId ? { ...c, ...editable } : c)) } : base
      })
    },
    applyCharacter: (characterId, patch) => {
      const base = get().base
      const { sheetAssetId: _s, portraitAssetId: _p, ...editable } = patch
      set({
        characters: get().characters.map((c) => (c.id === characterId ? { ...c, ...patch } : c)),
        base: base ? { ...base, characters: base.characters.map((c) => (c.id === characterId ? { ...c, ...editable } : c)) } : base
      })
    },
    addAsset: (asset) => {
      if (asset.projectId !== get().project?.id) return
      set({ assets: { ...get().assets, [asset.id]: asset } })
    },
    upsertJob: (job) => {
      if (job.projectId !== get().project?.id) return
      set({ jobs: { ...get().jobs, [job.id]: job } })
    }
  }
})

/** Latest active or recent job of a kind for a clip or character. */
export function jobFor(jobs: Record<string, Job>, kind: Job['kind'], target: { clipId?: string; characterId?: string }): Job | null {
  let best: Job | null = null
  for (const j of Object.values(jobs)) {
    if (j.kind !== kind) continue
    if (target.clipId && j.clipId !== target.clipId) continue
    if (target.characterId && j.characterId !== target.characterId) continue
    if (!best || j.createdAt > best.createdAt) best = j
  }
  return best
}

export const isRunning = (j: Job | null | undefined): boolean => !!j && (j.status === 'queued' || j.status === 'running')
