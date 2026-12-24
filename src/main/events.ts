import { BrowserWindow } from 'electron'
import { EVENTS } from '@shared/api'
import type { Asset, CharacterPatchEvent, ClipPatchEvent, ContentTarget, Job, ProjectPatchEvent, WhisperStatus } from '@shared/types'

function send(channel: string, payload: unknown): void {
  for (const w of BrowserWindow.getAllWindows()) {
    if (!w.isDestroyed()) w.webContents.send(channel, payload)
  }
}

export const emit = {
  job: (job: Job): void => send(EVENTS.job, job),
  clip: (e: ClipPatchEvent): void => send(EVENTS.clip, e),
  character: (e: CharacterPatchEvent): void => send(EVENTS.character, e),
  asset: (asset: Asset): void => send(EVENTS.asset, asset),
  project: (e: ProjectPatchEvent): void => send(EVENTS.project, e),
  whisper: (status: WhisperStatus): void => send(EVENTS.whisper, status),
  content: (target: ContentTarget): void => send(EVENTS.content, target)
}
