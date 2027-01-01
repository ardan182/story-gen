import { app } from 'electron'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

export function dataDir(): string {
  return app.getPath('userData')
}

export function dbPath(): string {
  return join(dataDir(), 'studio.db')
}

export function projectsRoot(): string {
  const dir = join(dataDir(), 'projects')
  mkdirSync(dir, { recursive: true })
  return dir
}

/** Global character assets from the Character Sheet Maker menu. */
export function characterLibraryRoot(): string {
  const dir = join(dataDir(), 'character-assets')
  mkdirSync(dir, { recursive: true })
  return dir
}

/** URL for a file stored relative to characterLibraryRoot(), served by studio://charlib/... */
export function characterLibraryUrl(relPath: string): string {
  const rel = relPath.split(/[\\/]/).map(encodeURIComponent).join('/')
  return `studio://charlib/${rel}`
}

/** Global product assets from the Product Sheet Maker menu. */
export function productLibraryRoot(): string {
  const dir = join(dataDir(), 'product-assets')
  mkdirSync(dir, { recursive: true })
  return dir
}

/** URL for a file stored relative to productLibraryRoot(), served by studio://prodlib/... */
export function productLibraryUrl(relPath: string): string {
  const rel = relPath.split(/[\\/]/).map(encodeURIComponent).join('/')
  return `studio://prodlib/${rel}`
}

/** Global presenter assets from the Asset Presenter menu. */
export function presenterLibraryRoot(): string {
  const dir = join(dataDir(), 'presenter-assets')
  mkdirSync(dir, { recursive: true })
  return dir
}

/** URL for a file stored relative to presenterLibraryRoot(), served by studio://presenterlib/... */
export function presenterLibraryUrl(relPath: string): string {
  const rel = relPath.split(/[\\/]/).map(encodeURIComponent).join('/')
  return `studio://presenterlib/${rel}`
}

/** Global background assets for Video Product. */
export function backgroundLibraryRoot(): string {
  const dir = join(dataDir(), 'background-assets')
  mkdirSync(dir, { recursive: true })
  return dir
}

/** URL for a file stored relative to backgroundLibraryRoot(), served by studio://bglib/... */
export function backgroundLibraryUrl(relPath: string): string {
  const rel = relPath.split(/[\\/]/).map(encodeURIComponent).join('/')
  return `studio://bglib/${rel}`
}

/** Built-in background templates shipped with the app. */
export function backgroundTemplatesDir(): string {
  return app.isPackaged
    ? join(process.resourcesPath, 'backgrounds')
    : join(app.getAppPath(), 'resources', 'backgrounds')
}

/** Project folders for Video Product projects (photos, scenes, audio, output.mp4). */
export function videoProductsRoot(): string {
  const dir = join(dataDir(), 'video-products')
  mkdirSync(dir, { recursive: true })
  return dir
}

/** URL for a file stored relative to videoProductsRoot(), served by studio://vprod/... */
export function videoProductsUrl(relPath: string): string {
  const rel = relPath.split(/[\\/]/).map(encodeURIComponent).join('/')
  return `studio://vprod/${rel}`
}

export function projectDir(projectId: string): string {
  const dir = join(projectsRoot(), projectId)
  mkdirSync(dir, { recursive: true })
  return dir
}

/** Absolute path of an asset stored relative to its project folder. */
export function assetAbsPath(projectId: string, localPath: string): string {
  return join(projectsRoot(), projectId, localPath)
}

export function fontsDir(): string {
  return app.isPackaged ? join(process.resourcesPath, 'fonts') : join(app.getAppPath(), 'resources', 'fonts')
}

/** URL the renderer uses for a stored asset (served by the studio:// protocol). */
export function assetUrl(projectId: string, localPath: string): string {
  const rel = `${projectId}/${localPath}`.split(/[\\/]/).map(encodeURIComponent).join('/')
  return `studio://asset/${rel}`
}

/** ffmpeg-static / ffprobe-static paths, fixed up for the unpacked asar folder in the installed app. */
export function binPath(p: string): string {
  return p.replace('app.asar', 'app.asar.unpacked')
}
