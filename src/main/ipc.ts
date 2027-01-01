import { randomUUID } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, extname, join } from 'node:path'
import { app, BrowserWindow, clipboard, dialog, ipcMain, nativeImage, shell } from 'electron'
import type {
  ApiProvider,
  AppSettings,
  ContentInput,
  ExportOptions,
  KeyTestResult,
  ModelSource,
  NewProjectInput,
  ProjectSnapshot,
  ThumbnailKind,
  TtsProvider,
  VoiceOption,
  WordTiming
} from '@shared/types'
import { startExport } from './exporter'
import {
  generateCharacterSheet,
  generateCharacterSheets,
  generateThumbnail,
  generateClipImage,
  generateClipTts,
  generateClipVideo,
  generateMissingImages,
  generateMissingVideos,
  generateMissingTts,
  setActiveAsset
} from './generation'
import { canvasFocusTab, canvasStatus } from './canvas'
import {
  cancelConnect,
  cancelQueued,
  clearYoutubeClient,
  connectYoutube,
  connections,
  createPost,
  disconnectAccount,
  exportFolderPath,
  library,
  listPosts,
  markVideo,
  openFolderOf,
  pickVideo,
  removePost,
  rescheduleTarget,
  retryTarget,
  saveYoutubeClient,
  startPublisher
} from './content'
import { cancelJob } from './jobs'
import {
  characterAssetFilePaths,
  downloadCharacterAsset,
  duplicateCharacterAsset,
  generateCharacterAssetDraft,
  generateCharacterAssetDraftFromSaved,
  listCharacterAssets,
  removeCharacterAsset,
  renameCharacterAsset,
  replaceCharacterAssetSheet,
  setFavoriteCharacterAsset,
  saveNewCharacterAsset
} from './character-library'
import {
  downloadProductSheet,
  duplicateProductAsset,
  generateProductSheet,
  generateProductSheetFromSaved,
  getProductAsset,
  listProductAssets,
  removeProductAsset,
  renameProductAsset,
  replaceProductSheet,
  saveProductAsset,
  toggleProductFavorite
} from './product-assets'
import {
  downloadPresenterPortrait,
  downloadPresenterSheet,
  duplicatePresenterAsset,
  generatePresenterSheet,
  generatePresenterSheetFromSaved,
  getPresenterAsset,
  listPresenterAssets,
  removePresenterAsset,
  renamePresenterAsset,
  replacePresenterSheet,
  savePresenterAsset,
  togglePresenterFavorite
} from './presenter-assets'
import {
  downloadBackgroundAsset,
  getBackgroundAsset,
  getBackgroundTemplates,
  listBackgroundAssets,
  removeBackgroundAsset,
  toggleBackgroundFavorite,
  uploadBackground
} from './background-assets'
import {
  addVideoProductPhotos,
  createVideoProduct,
  downloadVideoProductOutput,
  duplicateVideoProduct,
  generateVideoProductSceneImage,
  generateVideoProductScript,
  generateVideoProductStoryboard,
  getVideoProduct,
  listVideoProducts,
  promoteVideoProductPhoto,
  removeVideoProduct,
  removeVideoProductPhoto,
  renameVideoProduct,
  saveVideoProductScript,
  saveVideoProductStoryboard,
  setVideoProductPhotosFromAsset,
  updateVideoProduct
} from './video-product'
import { generateNarration, syncCaptions, translateCaptions } from './narration'
import { cancelDownload, downloadModel, openModelFolder, removeModel, whisperStatus } from './whisper'
import { assetAbsPath, projectsRoot } from './paths'
import { inheritPreviousSeriesReferences } from './series-inherit'
import { detachVoice, splitClip } from './editing'
import {
  getVideoProductEditorSettings,
  openVideoProductOutput,
  openVideoProductOutputFolder,
  pickVideoProductMusic,
  renderVideoProduct,
  saveVideoProductEditorSettings
} from './video-product-render'
import { emit } from './events'
import { EVENTS } from '@shared/api'
import {
  createFolder,
  createProject,
  duplicateProject,
  getAsset,
  getBundle,
  getCharacter,
  getClip,
  getProject,
  insertAsset,
  listFolders,
  listProjects,
  removeFolder,
  removeProject,
  removeSeries,
  renameFolder,
  renameSeries,
  saveSnapshot,
  seriesOverview,
  createNextEpisode,
  setSeriesFinal,
  setCharacterPortrait,
  setProjectFolder,
  setSeriesFolder,
  followSeriesSettings,
  touchProject,
  setCharacterSheet,
  updateAssetMeta
} from './repo'
import { clearSecret, keyStatuses, recordCheck, revealSecret, setSecret } from './secrets'
import { dropCache, getSettings, setSettings } from './settings'
import { probeDurationMs, probeSize } from './services/audio'
import * as eleven from './services/elevenlabs'
import * as gemini from './services/gemini'
import * as llm from './services/llm'
import { generateScript, generateVisuals, generateMusicPrompt, generateThumbnailIdea } from './story'
import { getDb } from './db'
import { runSeries } from './series-runner'

const seriesProgress = new Map<string, string>()

/** Batas ukuran gambar lembar karakter yang diunggah (dikirim ke Canvas sebagai data URL). */
const MAX_SHEET_BYTES = 6 * 1024 * 1024


type Handler = (...args: any[]) => unknown

function handle(channel: string, fn: Handler): void {
  ipcMain.handle(channel, async (_e, ...args) => {
    try {
      return await fn(...args)
    } catch (e) {
      // Only the message crosses the IPC boundary; keep it readable for the user.
      throw new Error((e as Error)?.message ?? String(e))
    }
  })
}

async function testProvider(provider: ApiProvider, key?: string): Promise<KeyTestResult> {
  if (provider === 'elevenlabs') return eleven.testKey(key)
  return llm.testLlm(provider, key)
}

function defaultExportFolder(): string {
  return getSettings().exportFolder ?? join(app.getPath('videos'), 'Pabrik Cerita')
}

export function registerIpc(): void {
  handle('projects:list', () => listProjects())
  handle('projects:create', (input: NewProjectInput) => getBundle(createProject(input).id))
  handle('projects:get', (id: string) => getBundle(id))
  handle('projects:save', (snap: ProjectSnapshot) => ({ updatedAt: saveSnapshot(snap) }))
  handle('projects:remove', (id: string) => removeProject(id))
  handle('projects:duplicate', (id: string) => duplicateProject(id))
  handle('series:run', async (seriesId: string) => {
    if (seriesProgress.has(seriesId)) throw new Error('Antrean series sedang berjalan.')
    seriesProgress.set(seriesId, 'Memulai…')
    try {
    await runSeries(seriesId, {
      db: getDb(),
      generateBlueprint: (prompt) => llm.generateJson({
        system: 'Plan a coherent episodic story. Return JSON only.', prompt, name: 'series_blueprint',
        schema: { type: 'object', additionalProperties: false, properties: { episodes: { type: 'array', items: { type: 'object', additionalProperties: false, properties: { number: { type: 'integer' }, outline: { type: 'string' } }, required: ['number', 'outline'] } } }, required: ['episodes'] }
      }),
      generateScript,
      syncReferences: (id) => inheritPreviousSeriesReferences(getDb(), projectsRoot(), id, getProject(id).updatedAt),
      progress: (text) => seriesProgress.set(seriesId, text)
    })
    return seriesOverview(seriesId)
    } finally { seriesProgress.delete(seriesId) }
  })
  handle('series:progress', (seriesId: string) => seriesProgress.get(seriesId) ?? null)
  handle('series:overview', (seriesId: string) => seriesOverview(seriesId))
  handle('series:rename', (seriesId: string, title: string) => renameSeries(seriesId, title))
  handle('series:remove', (seriesId: string) => removeSeries(seriesId))
  handle('series:setFolder', (seriesId: string, folderId: string | null) => setSeriesFolder(seriesId, folderId))
  handle('series:followSettings', (projectId: string) => followSeriesSettings(projectId))
  handle('series:inherit', (targetId: string, expectedUpdatedAt: number) => {
    inheritPreviousSeriesReferences(getDb(), projectsRoot(), targetId, expectedUpdatedAt)
    return getBundle(targetId)
  })
  handle('series:next', (seriesId: string) => createNextEpisode(seriesId))
  handle('series:setFinal', (projectId: string, final: boolean) => setSeriesFinal(projectId, !!final))

  handle('folders:list', () => listFolders())
  handle('folders:create', (name: string) => createFolder(name))
  handle('folders:rename', (id: string, name: string) => renameFolder(id, name))
  handle('folders:remove', (id: string) => removeFolder(id))
  handle('projects:setFolder', (id: string, folderId: string | null) => setProjectFolder(id, folderId))

  handle('story:script', (projectId: string) => generateScript(projectId))
  handle('story:musicPrompt', (projectId: string) => generateMusicPrompt(projectId))
  handle('story:thumbnailIdea', (projectId: string, kind: ThumbnailKind) => generateThumbnailIdea(projectId, kind))
  handle('story:visuals', (projectId: string, mode: 'missing' | 'all') => generateVisuals(projectId, mode === 'all' ? 'all' : 'missing'))

  handle('generate:clipImage', (clipId: string) => generateClipImage(clipId))
  handle('generate:clipVideo', (clipId: string) => generateClipVideo(clipId))
  handle('generate:clipTts', (clipId: string) => generateClipTts(clipId))
  handle('generate:characterSheet', (characterId: string) => generateCharacterSheet(characterId))
  handle('generate:characterSheets', (projectId: string, mode: 'missing' | 'all') => generateCharacterSheets(projectId, mode === 'all' ? 'all' : 'missing'))
  handle('generate:thumbnail', (projectId: string) => generateThumbnail(projectId))
  handle('generate:missingImages', (projectId: string) => generateMissingImages(projectId))
  handle('generate:missingVideos', (projectId: string) => generateMissingVideos(projectId))
  handle('generate:missingTts', (projectId: string) => generateMissingTts(projectId))
  handle('generate:narration', (projectId: string, mode: 'missing' | 'all') => generateNarration(projectId, mode === 'all' ? 'all' : 'missing'))
  handle('captions:translate', (projectId: string, language: string, mode: 'missing' | 'all') =>
    translateCaptions(projectId, String(language || ''), mode === 'all' ? 'all' : 'missing')
  )
  handle('generate:syncCaptions', (projectId: string, mode?: 'stale' | 'all') => syncCaptions(projectId, mode === 'all' ? 'all' : 'stale'))

  handle('whisper:status', () => whisperStatus())
  // The download runs in the background and reports through whisper events.
  handle('whisper:download', () => {
    void downloadModel().catch(() => {})
  })
  handle('whisper:cancel', () => cancelDownload())
  handle('whisper:remove', () => removeModel())
  handle('whisper:openFolder', () => openModelFolder())
  handle('generate:cancel', (jobId: string) => cancelJob(jobId))

  handle('assets:setActive', (clipId: string, assetId: string) => setActiveAsset(clipId, assetId))
  handle('clips:split', (clipId: string, atMs: number) => splitClip(clipId, Number(atMs)))
  handle('clips:detachVoice', (clipId: string) => detachVoice(clipId))
  // Caption text fixed by hand in the editor; the words keep their times.
  handle('assets:setWords', (assetId: string, words: WordTiming[]) => {
    const a = getAsset(assetId)
    if (!a || a.kind !== 'audio') throw new Error('Suara klip tidak ditemukan')
    const clean = (Array.isArray(words) ? words : [])
      .filter((w) => w && typeof w.text === 'string' && w.text.trim() && Number.isFinite(w.start) && Number.isFinite(w.end))
      .map((w) => ({ text: w.text.trim(), start: Math.max(0, w.start), end: Math.max(w.start, w.end) }))
    updateAssetMeta(a.id, { ...a.meta, words: clean, editedWords: true })
    const fresh = getAsset(a.id)!
    emit.asset(fresh)
    return fresh
  })
  handle('assets:pickMusic', async (projectId: string) => {
    const win = BrowserWindow.getFocusedWindow()
    const res = await dialog.showOpenDialog(win!, {
      title: 'Pilih musik latar',
      filters: [{ name: 'Audio', extensions: ['mp3', 'wav', 'm4a', 'ogg'] }],
      properties: ['openFile']
    })
    if (res.canceled || !res.filePaths[0]) return null
    getProject(projectId)
    const src = res.filePaths[0]
    const rel = `music/${randomUUID()}${extname(src).toLowerCase()}`
    const abs = assetAbsPath(projectId, rel)
    mkdirSync(dirname(abs), { recursive: true })
    copyFileSync(src, abs)
    const durationMs = await probeDurationMs(abs).catch(() => null)
    return insertAsset({
      projectId,
      kind: 'music',
      provider: 'local',
      prompt: src.split(/[\\/]/).pop() ?? 'musik',
      localPath: rel,
      durationMs
    })
  })

  handle('assets:pickImage', async (projectId: string) => {
    const win = BrowserWindow.getFocusedWindow()
    const res = await dialog.showOpenDialog(win!, {
      title: 'Pilih gambar logo atau watermark',
      filters: [{ name: 'Gambar', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
      properties: ['openFile']
    })
    if (res.canceled || !res.filePaths[0]) return null
    getProject(projectId)
    const src = res.filePaths[0]
    const rel = `overlays/${randomUUID()}${extname(src).toLowerCase()}`
    const abs = assetAbsPath(projectId, rel)
    mkdirSync(dirname(abs), { recursive: true })
    copyFileSync(src, abs)
    const size = await probeSize(abs).catch(() => null)
    if (!size) throw new Error('Gambar tidak bisa dibaca. Pakai file PNG, JPG, atau WebP.')
    return insertAsset({
      projectId,
      kind: 'overlay',
      provider: 'local',
      prompt: basename(src),
      localPath: rel,
      width: size.width,
      height: size.height
    })
  })

  // Lembar karakter dari file sendiri (PNG/JPG/WebP). Dipakai semua pemeran, bukan hanya yang pertama.
  handle('characters:setSheetFromFile', async (characterId: string) => {
    const c = getCharacter(characterId)
    const win = BrowserWindow.getFocusedWindow()
    const res = await dialog.showOpenDialog(win!, {
      title: `Pilih gambar lembar karakter untuk ${c.name}`,
      filters: [{ name: 'Gambar', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
      properties: ['openFile']
    })
    if (res.canceled || !res.filePaths[0]) return null
    const src = res.filePaths[0]
    const { size: bytes } = statSync(src)
    // Lembar karakter ikut dikirim ke Canvas sebagai data URL (base64 ~+33%), jadi batasi ukurannya.
    if (bytes > MAX_SHEET_BYTES) {
      throw new Error(
        `Gambar terlalu besar (${(bytes / 1024 / 1024).toFixed(1)} MB). Maksimal ${MAX_SHEET_BYTES / 1024 / 1024} MB — perkecil dulu, misal lewat Paint atau Photos.`
      )
    }
    const rel = `images/${randomUUID()}${extname(src).toLowerCase()}`
    const abs = assetAbsPath(c.projectId, rel)
    mkdirSync(dirname(abs), { recursive: true })
    copyFileSync(src, abs)
    const size = await probeSize(abs).catch(() => null)
    if (!size) throw new Error('Gambar tidak bisa dibaca. Pakai file PNG, JPG, atau WebP.')
    const asset = insertAsset({
      projectId: c.projectId,
      characterId: c.id,
      kind: 'image',
      provider: 'local',
      prompt: basename(src),
      localPath: rel,
      width: size.width,
      height: size.height,
      // Tandai unggahan sendiri: "Buat ulang semua" tidak boleh menimpa gambar milik user.
      meta: { imported: true }
    })
    setCharacterSheet(c.id, asset.id)
    emit.asset(asset)
    emit.character({ characterId: c.id, patch: { sheetAssetId: asset.id } })
    // A wide uploaded image is usually a 9-panel sheet: take the bottom-left front-face panel as the
    // close-up portrait so scene generation gets the same face lock as a generated sheet. Portrait/square
    // uploads are commonly a single face shot, so they stay as their own portrait.
    let portraitAssetId = asset.id
    if (size.width >= size.height * 1.45) {
      try {
        const img = nativeImage.createFromPath(abs)
        if (!img.isEmpty()) {
          const w = size.width
          const h = size.height
          const side = Math.round(Math.min(w * 0.19, h * 0.45))
          const crop = img.crop({
            x: Math.round(w * 0.005),
            y: h - side - Math.round(h * 0.04),
            width: side,
            height: side
          })
          if (!crop.isEmpty()) {
            const relP = `images/${randomUUID()}.png`
            const absP = assetAbsPath(c.projectId, relP)
            mkdirSync(dirname(absP), { recursive: true })
            writeFileSync(absP, crop.toPNG())
            const pAsset = insertAsset({
              projectId: c.projectId,
              characterId: c.id,
              kind: 'image',
              provider: 'local',
              prompt: `${basename(src)} (wajah)`,
              localPath: relP,
              width: crop.getSize().width,
              height: crop.getSize().height,
              meta: { imported: true, autoPortrait: true }
            })
            portraitAssetId = pAsset.id
            emit.asset(pAsset)
          }
        }
      } catch {
        // Fall back to using the uploaded sheet as the portrait reference.
      }
    }
    setCharacterPortrait(c.id, portraitAssetId)
    emit.character({ characterId: c.id, patch: { portraitAssetId } })
    return asset
  })

  // Ambil sheet + portrait dari Asset Karakter global (Character Sheet Maker), salin ke aset proyek.
  handle('characters:setSheetFromAsset', async (characterId: string, assetId: string) => {
    const c = getCharacter(characterId)
    const src = characterAssetFilePaths(assetId)
    if (!existsSync(src.sheet)) throw new Error('File sheet asset karakter tidak ditemukan.')
    const copyIntoProject = async (absPath: string, kind: 'sheet' | 'portrait') => {
      const rel = `images/${randomUUID()}${extname(absPath).toLowerCase()}`
      const abs = assetAbsPath(c.projectId, rel)
      mkdirSync(dirname(abs), { recursive: true })
      copyFileSync(absPath, abs)
      const size = await probeSize(abs).catch(() => null)
      if (!size) throw new Error('Gambar asset karakter tidak bisa dibaca.')
      const a = insertAsset({
        projectId: c.projectId,
        characterId: c.id,
        kind: 'image',
        provider: 'local',
        prompt: `Asset Karakter: ${src.name}${kind === 'portrait' ? ' (portrait)' : ''}`,
        localPath: rel,
        width: size.width,
        height: size.height,
        meta: { imported: true, fromCharacterAssetId: assetId, ...(kind === 'portrait' ? { portrait: true } : {}) }
      })
      emit.asset(a)
      return a
    }
    const sheetAsset = await copyIntoProject(src.sheet, 'sheet')
    let portraitAsset = sheetAsset
    if (src.portrait && existsSync(src.portrait)) {
      portraitAsset = await copyIntoProject(src.portrait, 'portrait')
    }
    setCharacterSheet(c.id, sheetAsset.id)
    setCharacterPortrait(c.id, portraitAsset.id)
    emit.character({ characterId: c.id, patch: { sheetAssetId: sheetAsset.id, portraitAssetId: portraitAsset.id } })
    return { sheetAssetId: sheetAsset.id, portraitAssetId: portraitAsset.id }
  })

  // Sampul (thumbnail) dari file sendiri.
  handle('thumbnails:setFromFile', async (projectId: string) => {
    const win = BrowserWindow.getFocusedWindow()
    const res = await dialog.showOpenDialog(win!, {
      title: 'Pilih gambar thumbnail',
      filters: [{ name: 'Gambar', extensions: ['png', 'jpg', 'jpeg', 'webp'] }],
      properties: ['openFile']
    })
    if (res.canceled || !res.filePaths[0]) return null
    getProject(projectId)
    const src = res.filePaths[0]
    const rel = `images/${randomUUID()}${extname(src).toLowerCase()}`
    const abs = assetAbsPath(projectId, rel)
    mkdirSync(dirname(abs), { recursive: true })
    copyFileSync(src, abs)
    const size = await probeSize(abs).catch(() => null)
    if (!size) throw new Error('Gambar tidak bisa dibaca. Pakai file PNG, JPG, atau WebP.')
    const asset = insertAsset({
      projectId,
      kind: 'image',
      provider: 'local',
      prompt: basename(src),
      localPath: rel,
      width: size.width,
      height: size.height
    })
    emit.asset(asset)
    touchProject(projectId, { thumbnailAssetId: asset.id })
    emit.project({ projectId, patch: { thumbnailAssetId: asset.id } })
    return asset
  })

  // Sampul diambil dari gambar klip yang sudah ada.
  handle('thumbnails:useClip', (projectId: string, clipId: string) => {
    const clip = getClip(clipId)
    if (!clip || clip.projectId !== projectId) throw new Error('Klip tidak ditemukan')
    if (!clip.imageAssetId) throw new Error('Klip ini belum punya gambar')
    touchProject(projectId, { thumbnailAssetId: clip.imageAssetId })
    emit.project({ projectId, patch: { thumbnailAssetId: clip.imageAssetId } })
  })

  handle('settings:get', () => getSettings())
  handle('settings:set', (patch: Partial<AppSettings>) => setSettings(patch))
  handle('settings:keys', () => keyStatuses())
  handle('settings:setKey', async (provider: ApiProvider, key: string) => {
    const clean = key.trim()
    if (!clean) throw new Error('Kunci masih kosong')
    setSecret(provider, clean)
    dropCache(`models:${provider}`)
    if (provider === 'gemini') dropCache('models:gemini-tts')
    const result = await testProvider(provider, clean)
    recordCheck(provider, result.ok, result.message)
    return result
  })
  handle('settings:setCustom', async (baseUrl: string, key: string) => {
    const url = baseUrl.trim().replace(/\/+$/, '')
    if (!/^https?:\/\/[^\s]+$/i.test(url)) throw new Error('Alamat endpoint harus diawali http:// atau https://')
    setSettings({ customBaseUrl: url })
    if (key.trim()) setSecret('custom', key.trim())
    dropCache('models:custom')
    const result = await llm.testLlm('custom', key.trim() || undefined, url)
    recordCheck('custom', result.ok, result.message)
    return result
  })
  handle('settings:clearKey', (provider: ApiProvider) => {
    clearSecret(provider)
    dropCache(`models:${provider}`)
    if (provider === 'custom') setSettings({ customBaseUrl: '' })
  })
  handle('models:list', (source: ModelSource, refresh?: boolean) => llm.listModels(source, !!refresh))
  handle('settings:testKey', async (provider: ApiProvider) => {
    const result = await testProvider(provider).catch((e): KeyTestResult => ({ ok: false, message: (e as Error).message }))
    recordCheck(provider, result.ok, result.message)
    return result
  })
  handle('settings:revealKey', (provider: ApiProvider) => revealSecret(provider))
  handle('settings:voices', async (provider: TtsProvider): Promise<VoiceOption[]> => {
    if (provider === 'gemini') return gemini.listVoices()
    return eleven.listVoices()
  })

  handle('export:start', (projectId: string, opts: ExportOptions) => startExport(projectId, opts))
  handle('export:defaultFolder', () => defaultExportFolder())
  handle('export:pickFolder', async () => {
    const win = BrowserWindow.getFocusedWindow()
    const res = await dialog.showOpenDialog(win!, {
      title: 'Pilih folder ekspor',
      defaultPath: defaultExportFolder(),
      properties: ['openDirectory', 'createDirectory']
    })
    if (res.canceled || !res.filePaths[0]) return null
    setSettings({ exportFolder: res.filePaths[0] })
    return res.filePaths[0]
  })
  handle('export:reveal', (path: string) => shell.showItemInFolder(path))

  handle('content:library', () => library())
  handle('content:mark', (path: string, uploaded: boolean | null) => markVideo(path, uploaded))
  handle('content:openFolder', () => openFolderOf(exportFolderPath()))
  handle('content:exportFolder', () => exportFolderPath())
  handle('content:list', () => listPosts())
  handle('content:connections', () => connections())
  handle('content:pickVideo', () => pickVideo())
  handle('content:create', (input: ContentInput) => createPost(input))
  handle('content:removePost', (id: string) => removePost(id))
  handle('content:retry', (targetId: string) => retryTarget(targetId))
  handle('content:cancel', (targetId: string) => cancelQueued(targetId))
  handle('content:reschedule', (targetId: string, at: number | null) => rescheduleTarget(targetId, at))
  handle('content:revealFile', (path: string) => openFolderOf(path))
  handle('content:saveYoutubeClient', (id: string, secret: string) => saveYoutubeClient(id, secret))
  handle('content:clearYoutubeClient', () => clearYoutubeClient())
  handle('content:connectYoutube', () => connectYoutube())
  handle('content:cancelConnect', () => cancelConnect())
  handle('content:disconnect', (accountId: string) => disconnectAccount(accountId))
  startPublisher()

  handle('characterAssets:list', () => listCharacterAssets())
  handle('characterAssets:saveNew', (input: { draftId: string; name: string; prompt: string; styleId: string; photos: string[] }) =>
    saveNewCharacterAsset(input)
  )
  handle('characterAssets:replaceSheet', (input: { assetId: string; draftId: string }) => replaceCharacterAssetSheet(input))
  handle('characterAssets:duplicate', (id: string) => duplicateCharacterAsset(id))
  handle('characterAssets:remove', (id: string) => removeCharacterAsset(id))
  handle('characterAssets:setFavorite', (id: string, favorite: boolean) => setFavoriteCharacterAsset(id, favorite))
  handle('characterAssets:rename', (id: string, name: string) => renameCharacterAsset(id, name))
  handle('characterAssets:download', (id: string, kind: 'sheet' | 'portrait') => downloadCharacterAsset(id, kind))
  const libraryProgress = (
    e: Electron.IpcMainInvokeEvent,
    requestId: string,
    progress: number,
    message: string
  ): void => {
    if (!e.sender.isDestroyed()) e.sender.send(EVENTS.characterAssets, { requestId, progress, message })
  }
  ipcMain.handle('characterAssets:generate', async (e, input: { requestId: string; name: string; prompt: string; styleId: string; photos: string[] }) => {
    try {
      return await generateCharacterAssetDraft(input, (progress, message) => libraryProgress(e, input.requestId, progress, message))
    } catch (err) {
      throw new Error((err as Error)?.message ?? String(err))
    }
  })
  ipcMain.handle('characterAssets:generateSaved', async (e, input: { requestId: string; assetId: string }) => {
    try {
      return await generateCharacterAssetDraftFromSaved(input.assetId, (progress, message) =>
        libraryProgress(e, input.requestId, progress, message)
      )
    } catch (err) {
      throw new Error((err as Error)?.message ?? String(err))
    }
  })

  // Product assets (Product Sheet Maker)
  handle('productAssets:list', () => listProductAssets())
  handle('productAssets:get', (id: string) => getProductAsset(id))
  handle('productAssets:duplicate', (id: string) => duplicateProductAsset(id))
  handle('productAssets:remove', (id: string) => removeProductAsset(id))
  handle('productAssets:toggleFavorite', (id: string) => toggleProductFavorite(id))
  handle('productAssets:rename', (id: string, name: string) => renameProductAsset(id, name))
  handle('productAssets:downloadSheet', (id: string) => downloadProductSheet(id))
  handle('productAssets:saveNew', (input: { draftId: string; name: string; category: string; description: string | null; styleId: string }) =>
    saveProductAsset(input.draftId, input.name, input.category as any, input.description, input.styleId as any)
  )
  handle('productAssets:replaceSheet', (input: { assetId: string; draftId: string }) =>
    replaceProductSheet(input.assetId, input.draftId)
  )
  const productProgress = (
    e: Electron.IpcMainInvokeEvent,
    requestId: string,
    progress: number,
    message: string
  ): void => {
    if (!e.sender.isDestroyed()) e.sender.send(EVENTS.productAssets, { requestId, progress, message })
  }
  ipcMain.handle('productAssets:regenerate', async (e, input: { requestId: string; assetId: string }) => {
    try {
      return await generateProductSheetFromSaved(input.assetId, (progress, message) =>
        productProgress(e, input.requestId, progress, message)
      )
    } catch (err) {
      throw new Error((err as Error)?.message ?? String(err))
    }
  })
  ipcMain.handle('productAssets:generate', async (e, input: { requestId: string; name: string; category: string; description: string | null; styleId: string; photos: string[] }) => {
    try {
      return await generateProductSheet(input.photos, input.name, input.category as any, input.description, input.styleId as any, (progress, message) =>
        productProgress(e, input.requestId, progress, message)
      )
    } catch (err) {
      throw new Error((err as Error)?.message ?? String(err))
    }
  })

  // Presenter assets (Asset Presenter)
  handle('presenterAssets:list', () => listPresenterAssets())
  handle('presenterAssets:get', (id: string) => getPresenterAsset(id))
  handle('presenterAssets:duplicate', (id: string) => duplicatePresenterAsset(id))
  handle('presenterAssets:remove', (id: string) => removePresenterAsset(id))
  handle('presenterAssets:toggleFavorite', (id: string) => togglePresenterFavorite(id))
  handle('presenterAssets:rename', (id: string, name: string) => renamePresenterAsset(id, name))
  handle('presenterAssets:downloadSheet', (id: string) => downloadPresenterSheet(id))
  handle('presenterAssets:downloadPortrait', (id: string) => downloadPresenterPortrait(id))
  handle('presenterAssets:saveNew', (input: { draftId: string; name: string; description: string | null; voiceNote: string | null }) =>
    savePresenterAsset(input.draftId, input.name, input.description, input.voiceNote as any)
  )
  handle('presenterAssets:replaceSheet', (input: { assetId: string; draftId: string }) =>
    replacePresenterSheet(input.assetId, input.draftId)
  )
  const presenterProgress = (
    e: Electron.IpcMainInvokeEvent,
    requestId: string,
    progress: number,
    message: string
  ): void => {
    if (!e.sender.isDestroyed()) e.sender.send(EVENTS.presenterAssets, { requestId, progress, message })
  }
  ipcMain.handle('presenterAssets:regenerate', async (e, input: { requestId: string; assetId: string }) => {
    try {
      return await generatePresenterSheetFromSaved(input.assetId, (progress, message) =>
        presenterProgress(e, input.requestId, progress, message)
      )
    } catch (err) {
      throw new Error((err as Error)?.message ?? String(err))
    }
  })
  ipcMain.handle('presenterAssets:generate', async (e, input: { requestId: string; name: string; description: string | null; voiceNote: string | null; photos: string[] }) => {
    try {
      return await generatePresenterSheet(input.photos, input.name, input.description, (progress, message) =>
        presenterProgress(e, input.requestId, progress, message)
      )
    } catch (err) {
      throw new Error((err as Error)?.message ?? String(err))
    }
  })

  // Background assets (Video Product)
  handle('backgroundAssets:list', () => listBackgroundAssets())
  handle('backgroundAssets:getTemplates', () => getBackgroundTemplates())
  handle('backgroundAssets:get', (id: string) => getBackgroundAsset(id))
  handle('backgroundAssets:upload', (input: { dataUrl: string; name: string; category: string }) =>
    uploadBackground(input.dataUrl, input.name, input.category)
  )
  handle('backgroundAssets:remove', (id: string) => removeBackgroundAsset(id))
  handle('backgroundAssets:toggleFavorite', (id: string) => toggleBackgroundFavorite(id))
  handle('backgroundAssets:download', (id: string) => downloadBackgroundAsset(id))

  // Video Product projects
  handle('videoProduct:list', () => listVideoProducts())
  handle('videoProduct:get', (id: string) => getVideoProduct(id))
  handle('videoProduct:create', () => createVideoProduct())
  handle('videoProduct:update', (id: string, patch: any) => updateVideoProduct(id, patch))
  handle('videoProduct:addPhotos', (id: string, dataUrls: string[]) => addVideoProductPhotos(id, dataUrls))
  handle('videoProduct:removePhoto', (id: string, fileName: string) => removeVideoProductPhoto(id, fileName))
  handle('videoProduct:promotePhoto', (id: string, fileName: string) => promoteVideoProductPhoto(id, fileName))
  handle('videoProduct:setPhotosFromAsset', (id: string, assetId: string) =>
    setVideoProductPhotosFromAsset(id, assetId)
  )
  handle('videoProduct:rename', (id: string, name: string) => renameVideoProduct(id, name))
  handle('videoProduct:duplicate', (id: string) => duplicateVideoProduct(id))
  handle('videoProduct:remove', (id: string) => removeVideoProduct(id))
  handle('videoProduct:generateScript', (id: string, options: any) => generateVideoProductScript(id, options ?? {}))
  handle('videoProduct:saveScript', (id: string, script: any) => saveVideoProductScript(id, script))
  handle('videoProduct:generateStoryboard', (id: string) => generateVideoProductStoryboard(id))
  handle('videoProduct:saveStoryboard', (id: string, storyboard: any) => saveVideoProductStoryboard(id, storyboard))
  handle('videoProduct:generateSceneImage', (id: string, sceneId: string) =>
    generateVideoProductSceneImage(id, sceneId)
  )
  handle('videoProduct:getEditor', (id: string) => getVideoProductEditorSettings(id))
  handle('videoProduct:saveEditor', (id: string, settings: any) => saveVideoProductEditorSettings(id, settings))
  handle('videoProduct:pickMusic', (id: string) => pickVideoProductMusic(id))
  handle('videoProduct:openOutput', (id: string) => openVideoProductOutput(id))
  handle('videoProduct:openOutputFolder', (id: string) => openVideoProductOutputFolder(id))
  handle('videoProduct:downloadOutput', (id: string) => downloadVideoProductOutput(id))
  ipcMain.handle(
    'videoProduct:render',
    async (e, input: { id: string; options: any; requestId: string }) => {
      try {
        return await renderVideoProduct(input.id, input.options, (progress, message, stage) => {
          if (!e.sender.isDestroyed()) {
            e.sender.send(EVENTS.videoProductRender, {
              requestId: input.requestId,
              progress,
              message,
              stage
            })
          }
        })
      } catch (err) {
        throw new Error((err as Error)?.message ?? String(err))
      }
    }
  )

  handle('canvas:status', () => canvasStatus())
  handle('canvas:focusTab', () => canvasFocusTab())

  handle('app:version', () => app.getVersion())
  handle('app:copyText', (text: string) => clipboard.writeText(String(text)))
  handle('app:openExternal', (url: string) => {
    if (/^https:\/\//i.test(url)) return shell.openExternal(url)
    return undefined
  })
}
