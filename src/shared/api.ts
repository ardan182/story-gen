import type {
  ApiProvider,
  AppSettings,
  Asset,
  CharacterAsset,
  CharacterAssetDraft,
  CharacterAssetProgress,
  ProductAsset,
  PresenterAsset,
  BackgroundAsset,
  VideoProduct,
  VideoProductInput,
  VideoProductScript,
  VideoProductScriptOptions,
  VideoProductStoryboard,
  VideoProductEditorSettings,
  VideoProductRenderOptions,
  VideoProductRenderProgress,
  CharacterPatchEvent,
  ClipPatchEvent,
  ProjectPatchEvent,
  ThumbnailIdea,
  ThumbnailKind,
  WhisperStatus,
  WordTiming,
  ContentAccount,
  ContentConnections,
  ContentInput,
  ContentPost,
  ContentTarget,
  ExportOptions,
  Folder,
  Job,
  KeyStatus,
  KeyTestResult,
  Library,
  ModelList,
  PickedVideo,
  ModelSource,
  MusicPrompt,
  NewProjectInput,
  ProjectBundle,
  ProjectSnapshot,
  ProjectSummary,
  SeriesOverview,
  TtsProvider,
  VoiceOption
} from './types'

/** The typed surface the preload script exposes as `window.api`. */
export interface StudioApi {
  projects: {
    list(): Promise<ProjectSummary[]>
    create(input: NewProjectInput): Promise<ProjectBundle>
    get(id: string): Promise<ProjectBundle>
    save(snapshot: ProjectSnapshot): Promise<{ updatedAt: number }>
    remove(id: string): Promise<void>
    duplicate(id: string): Promise<ProjectSummary>
    /** Moves a project into a folder, or out of every folder with `null`. */
    setFolder(id: string, folderId: string | null): Promise<void>
  }
  series: {
    run(seriesId: string): Promise<SeriesOverview>
    progress(seriesId: string): Promise<string | null>
    overview(seriesId: string): Promise<SeriesOverview>
    inherit(targetId: string, expectedUpdatedAt: number): Promise<ProjectBundle>
    next(seriesId: string): Promise<ProjectBundle>
    setFinal(projectId: string, final: boolean): Promise<void>
    rename(seriesId: string, title: string): Promise<void>
    remove(seriesId: string): Promise<void>
    setFolder(seriesId: string, folderId: string | null): Promise<void>
    followSettings(projectId: string): Promise<ProjectBundle>
  }
  characterAssets: {
    list(): Promise<CharacterAsset[]>
    generate(input: { requestId: string; name: string; prompt: string; styleId: string; photos: string[] }): Promise<CharacterAssetDraft>
    generateSaved(input: { requestId: string; assetId: string }): Promise<CharacterAssetDraft>
    saveNew(input: { draftId: string; name: string; prompt: string; styleId: string; photos: string[] }): Promise<CharacterAsset>
    replaceSheet(input: { assetId: string; draftId: string }): Promise<CharacterAsset>
    duplicate(id: string): Promise<CharacterAsset>
    remove(id: string): Promise<void>
    setFavorite(id: string, favorite: boolean): Promise<CharacterAsset>
    rename(id: string, name: string): Promise<CharacterAsset>
    download(id: string, kind: 'sheet' | 'portrait'): Promise<string | null>
  }
  productAssets: {
    list(): Promise<ProductAsset[]>
    generate(input: { requestId: string; name: string; category: string; description: string | null; styleId: string; photos: string[] }): Promise<{ draftId: string; sheetUrl: string }>
    saveNew(input: { draftId: string; name: string; category: string; description: string | null; styleId: string }): Promise<ProductAsset>
    regenerate(input: { requestId: string; assetId: string }): Promise<{ draftId: string; sheetUrl: string }>
    replaceSheet(input: { assetId: string; draftId: string }): Promise<ProductAsset>
    get(id: string): Promise<ProductAsset>
    duplicate(id: string): Promise<ProductAsset>
    remove(id: string): Promise<void>
    toggleFavorite(id: string): Promise<ProductAsset>
    rename(id: string, name: string): Promise<ProductAsset>
    downloadSheet(id: string): Promise<void>
  }
  presenterAssets: {
    list(): Promise<PresenterAsset[]>
    generate(input: { requestId: string; name: string; description: string | null; voiceNote: string | null; photos: string[] }): Promise<{ draftId: string; sheetUrl: string; portraitUrl: string | null }>
    saveNew(input: { draftId: string; name: string; description: string | null; voiceNote: string | null }): Promise<PresenterAsset>
    regenerate(input: { requestId: string; assetId: string }): Promise<{ draftId: string; sheetUrl: string; portraitUrl: string | null }>
    replaceSheet(input: { assetId: string; draftId: string }): Promise<PresenterAsset>
    get(id: string): Promise<PresenterAsset>
    duplicate(id: string): Promise<PresenterAsset>
    remove(id: string): Promise<void>
    toggleFavorite(id: string): Promise<PresenterAsset>
    rename(id: string, name: string): Promise<PresenterAsset>
    downloadSheet(id: string): Promise<void>
    downloadPortrait(id: string): Promise<void>
  }
  backgroundAssets: {
    list(): Promise<BackgroundAsset[]>
    getTemplates(): Promise<BackgroundAsset[]>
    get(id: string): Promise<BackgroundAsset>
    upload(input: { dataUrl: string; name: string; category: string }): Promise<BackgroundAsset>
    remove(id: string): Promise<void>
    toggleFavorite(id: string): Promise<BackgroundAsset>
    download(id: string): Promise<void>
  }
  videoProduct: {
    list(): Promise<VideoProduct[]>
    get(id: string): Promise<VideoProduct>
    create(): Promise<VideoProduct>
    update(id: string, patch: VideoProductInput): Promise<VideoProduct>
    addPhotos(id: string, dataUrls: string[]): Promise<VideoProduct>
    removePhoto(id: string, fileName: string): Promise<VideoProduct>
    promotePhoto(id: string, fileName: string): Promise<VideoProduct>
    setPhotosFromAsset(id: string, assetId: string): Promise<VideoProduct>
    rename(id: string, name: string): Promise<VideoProduct>
    duplicate(id: string): Promise<VideoProduct>
    remove(id: string): Promise<void>
    generateScript(id: string, options?: VideoProductScriptOptions): Promise<VideoProduct>
    saveScript(id: string, script: VideoProductScript): Promise<VideoProduct>
    generateStoryboard(id: string): Promise<VideoProduct>
    saveStoryboard(id: string, storyboard: VideoProductStoryboard): Promise<VideoProduct>
    generateSceneImage(id: string, sceneId: string): Promise<VideoProduct>
    getEditor(id: string): Promise<VideoProductEditorSettings>
    saveEditor(id: string, settings: VideoProductEditorSettings): Promise<VideoProductEditorSettings>
    pickMusic(id: string): Promise<VideoProductEditorSettings>
    render(id: string, options: VideoProductRenderOptions, requestId: string): Promise<VideoProduct>
    openOutput(id: string): Promise<void>
    openOutputFolder(id: string): Promise<void>
    downloadOutput(id: string): Promise<void>
  }
  folders: {
    list(): Promise<Folder[]>
    create(name: string): Promise<Folder>
    rename(id: string, name: string): Promise<void>
    /** Deletes the folder only; its projects move back to "Proyek di luar folder". */
    remove(id: string): Promise<void>
  }
  story: {
    /** Idea â†’ scene-by-scene script (story and voice-over). */
    script(projectId: string): Promise<ProjectBundle>
    /** Script â†’ one image plan per scene; "missing" skips scenes whose plan still matches their story. */
    visuals(projectId: string, mode: 'missing' | 'all'): Promise<ProjectBundle>
    /** A background-music prompt that fits the finished script, for use in Suno or another music AI. */
    musicPrompt(projectId: string): Promise<MusicPrompt>
    /** Headline options for the cover of this kind, suggested from the story. */
    thumbnailIdea(projectId: string, kind: ThumbnailKind): Promise<ThumbnailIdea>
  }
  generate: {
    clipImage(clipId: string): Promise<Job>
    /** The YouTube cover picture, drawn in Canvas with the headline burned into it. */
    thumbnail(projectId: string): Promise<Job>
    clipVideo(clipId: string): Promise<Job>
    clipTts(clipId: string): Promise<Job>
    characterSheet(characterId: string): Promise<Job>
    /** Sheets for every character: "missing" only the ones without one, "all" also redraws (uploaded sheets are kept). */
    characterSheets(projectId: string, mode: 'missing' | 'all'): Promise<Job[]>
    missingImages(projectId: string): Promise<Job[]>
    /** An AI video for every clip that has an image but no video yet. */
    missingVideos(projectId: string): Promise<Job[]>
    missingTts(projectId: string): Promise<Job[]>
    /** Voices scenes in one continuous take and cuts it per scene: those without a voice, or all of them. */
    narration(projectId: string, mode: 'missing' | 'all'): Promise<Job>
    /** Re-times caption words of voiced scenes against the audio with the local Whisper model. */
    syncCaptions(projectId: string, mode?: 'stale' | 'all'): Promise<Job>
    cancel(jobId: string): Promise<void>
  }
  clips: {
    /** Splits a clip at `atMs` into two clips (picture, voice and narration divided at the nearest pause). */
    split(clipId: string, atMs: number): Promise<ProjectBundle>
    /** Takes the voice off a clip. */
    detachVoice(clipId: string): Promise<void>
  }
  characters: {
    /** Lembar karakter milik pemeran ini dari file sendiri (PNG/JPG/WebP, maks 6 MB). */
    setSheetFromFile(characterId: string): Promise<Asset | null>
    /** Ambil sheet + portrait dari Asset Karakter global, salin ke aset proyek. */
    setSheetFromAsset(characterId: string, assetId: string): Promise<{ sheetAssetId: string; portraitAssetId: string }>
  }
  thumbnails: {
    /** A cover picture from a file on disk. */
    setFromFile(projectId: string): Promise<Asset | null>
    /** Reuses the picture already drawn for a clip as the cover. */
    useClip(projectId: string, clipId: string): Promise<void>
  }
  captions: {
    /** Translates every clip's caption into a language; "missing" skips clips already translated. */
    translate(projectId: string, language: string, mode: 'missing' | 'all'): Promise<Job>
  }
  assets: {
    setActive(clipId: string, assetId: string): Promise<void>
    /** Caption words of a voice clip, after the text was fixed by hand. */
    setWords(assetId: string, words: WordTiming[]): Promise<Asset>
    pickMusic(projectId: string): Promise<Asset | null>
    /** A logo or watermark image for an overlay. */
    pickImage(projectId: string): Promise<Asset | null>
  }
  settings: {
    get(): Promise<AppSettings>
    set(patch: Partial<AppSettings>): Promise<AppSettings>
    keys(): Promise<KeyStatus[]>
    setKey(provider: ApiProvider, key: string): Promise<KeyTestResult>
    /** Saves an OpenAI-compatible endpoint; the key is optional for local servers. */
    setCustom(baseUrl: string, key: string): Promise<KeyTestResult>
    clearKey(provider: ApiProvider): Promise<void>
    /** The full stored key, only for the "show key" button. */
    revealKey(provider: ApiProvider): Promise<string | null>
    testKey(provider: ApiProvider): Promise<KeyTestResult>
    voices(provider: TtsProvider): Promise<VoiceOption[]>
  }
  models: {
    /** Live model list from the provider. Served from cache unless `refresh` is set or the cache is stale. */
    list(source: ModelSource, refresh?: boolean): Promise<ModelList>
  }
  exporter: {
    start(projectId: string, options: ExportOptions): Promise<Job>
    defaultFolder(): Promise<string>
    pickFolder(): Promise<string | null>
    reveal(path: string): Promise<void>
  }
  app: {
    openExternal(url: string): Promise<void>
    copyText(text: string): Promise<void>
    version(): Promise<string>
  }
  whisper: {
    status(): Promise<WhisperStatus>
    download(): Promise<void>
    cancel(): Promise<void>
    remove(): Promise<void>
    openFolder(): Promise<void>
  }
  canvas: {
    /** Apakah ekstensi Chrome "Mesin Video Gen" sedang tersambung ke aplikasi ini. */
    status(): Promise<{ connected: boolean; extensionVersion: string | null; since: number | null; refs: boolean | null }>
    /** Meminta ekstensi memfokuskan (atau membuka) tab app Canvas Gemini. */
    focusTab(): Promise<{ ok: boolean }>
  }
  content: {
    /** Local exported videos on disk â€” works without any connected account. */
    library(): Promise<Library>
    mark(path: string, uploaded: boolean | null): Promise<void>
    openFolder(): Promise<void>
    /** The export folder the library reads; changing it reuses exporter.pickFolder. */
    exportFolder(): Promise<string>
    list(): Promise<ContentPost[]>
    connections(): Promise<ContentConnections>
    pickVideo(): Promise<PickedVideo | null>
    /** Validates the file and queues one target per chosen account. */
    create(input: ContentInput): Promise<ContentPost>
    removePost(id: string): Promise<void>
    retry(targetId: string): Promise<void>
    cancel(targetId: string): Promise<void>
    reschedule(targetId: string, at: number | null): Promise<void>
    revealFile(path: string): Promise<void>
    saveYoutubeClient(clientId: string, clientSecret: string): Promise<void>
    clearYoutubeClient(): Promise<void>
    connectYoutube(): Promise<ContentAccount>
    cancelConnect(): Promise<void>
    disconnect(accountId: string): Promise<void>
  }
  on: {
    content(cb: (target: ContentTarget) => void): () => void
    whisper(cb: (status: WhisperStatus) => void): () => void
    job(cb: (job: Job) => void): () => void
    clip(cb: (e: ClipPatchEvent) => void): () => void
    project(cb: (e: ProjectPatchEvent) => void): () => void
    character(cb: (e: CharacterPatchEvent) => void): () => void
    asset(cb: (asset: Asset) => void): () => void
    canvas(cb: (status: { connected: boolean; extensionVersion: string | null; since: number | null; refs: boolean | null }) => void): () => void
    characterAssets(cb: (e: CharacterAssetProgress) => void): () => void
    productAssets(cb: (e: CharacterAssetProgress) => void): () => void
    presenterAssets(cb: (e: CharacterAssetProgress) => void): () => void
    videoProductRender(cb: (e: VideoProductRenderProgress) => void): () => void
  }
}

export const EVENTS = {
  job: 'event:job',
  clip: 'event:clip',
  project: 'event:project',
  character: 'event:character',
  asset: 'event:asset',
  whisper: 'event:whisper',
  content: 'event:content',
  canvas: 'event:canvas',
  characterAssets: 'event:characterAssets',
  productAssets: 'event:productAssets',
  presenterAssets: 'event:presenterAssets',
  videoProductRender: 'event:videoProductRender'
} as const
