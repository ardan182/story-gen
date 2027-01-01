import { create } from 'zustand'
import type { ProjectFormat, Step, StoryMode } from '@shared/types'

export type Route =
  | { name: 'home' }
  | { name: 'projects' }
  | { name: 'content' }
  | { name: 'product' }
  | { name: 'videoproduct'; id: string }
  | { name: 'autoclip' }
  | { name: 'soundtotext' }
  | { name: 'gudangide' }
  | { name: 'charactersheet' }
  | { name: 'presenter' }
  | { name: 'productsheet' }
  | { name: 'settings'; back?: Route }
  | { name: 'project'; id: string }
  | { name: 'series'; id: string }

export interface Toast {
  id: number
  kind: 'error' | 'info' | 'success'
  text: string
  action?: { label: string; run: () => void }
}

interface AppState {
  route: Route
  /** Mode cerita yang sedang aktif di Dashboard (dipilih dari sidebar: Narasi / Dialog / Motion). */
  storyMode: StoryMode
  /** Format bayangan dari aksi Buat 1 Video / Buat Series di pustaka. */
  projectFormat: ProjectFormat
  toasts: Toast[]
  /** Project id whose series operation (run/setFinal) currently holds the UI. */
  seriesOperation: string | null
  /** Tahap kerja yang sedang dibuka per series; tetap sama saat ganti tab episode. */
  seriesSteps: Record<string, Step>
  setSeriesStep(seriesId: string, step: Step): void
  go(route: Route): void
  beginSeriesOperation(projectId: string): boolean
  endSeriesOperation(projectId: string): void
  setStoryMode(mode: StoryMode): void
  setProjectFormat(format: ProjectFormat): void
  startProject(format: ProjectFormat): void
  toast(kind: Toast['kind'], text: string, action?: Toast['action']): void
  dismiss(id: number): void
}

let nextId = 1

export const useApp = create<AppState>((set, get) => ({
  route: { name: 'home' },
  storyMode: 'narasi',
  projectFormat: 'video',
  toasts: [],
  seriesOperation: null,
  seriesSteps: {},
  setSeriesStep: (seriesId, step) => set({ seriesSteps: { ...get().seriesSteps, [seriesId]: step } }),
  go: (route) => {
    if (get().seriesOperation) return
    set({ route })
  },
  beginSeriesOperation: (projectId) => {
    if (get().seriesOperation) return false
    const route = get().route
    if (route.name !== 'project' || route.id !== projectId) return false
    set({ seriesOperation: projectId })
    return true
  },
  endSeriesOperation: (projectId) => {
    if (get().seriesOperation === projectId) set({ seriesOperation: null })
  },
  setStoryMode: (storyMode) => set({ storyMode }),
  setProjectFormat: (projectFormat) => set({ projectFormat }),
  startProject: (projectFormat) => {
    if (get().seriesOperation) return
    set({ storyMode: 'narasi', projectFormat, route: { name: 'home' } })
  },
  toast: (kind, text, action) => {
    const id = nextId++
    set({ toasts: [...get().toasts, { id, kind, text, action }].slice(-4) })
    setTimeout(() => get().dismiss(id), kind === 'error' ? 8000 : 4500)
  },
  dismiss: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) })
}))
