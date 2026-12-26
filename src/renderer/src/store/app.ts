import { create } from 'zustand'
import type { StoryMode } from '@shared/types'

export type Route =
  | { name: 'home' }
  | { name: 'projects' }
  | { name: 'content' }
  | { name: 'product' }
  | { name: 'autoclip' }
  | { name: 'soundtotext' }
  | { name: 'gudangide' }
  | { name: 'charactersheet' }
  | { name: 'settings'; back?: Route }
  | { name: 'project'; id: string }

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
  toasts: Toast[]
  go(route: Route): void
  setStoryMode(mode: StoryMode): void
  toast(kind: Toast['kind'], text: string, action?: Toast['action']): void
  dismiss(id: number): void
}

let nextId = 1

export const useApp = create<AppState>((set, get) => ({
  route: { name: 'home' },
  storyMode: 'narasi',
  toasts: [],
  go: (route) => set({ route }),
  setStoryMode: (storyMode) => set({ storyMode }),
  toast: (kind, text, action) => {
    const id = nextId++
    set({ toasts: [...get().toasts, { id, kind, text, action }].slice(-4) })
    setTimeout(() => get().dismiss(id), kind === 'error' ? 8000 : 4500)
  },
  dismiss: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) })
}))
