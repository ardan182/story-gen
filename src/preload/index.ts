import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { EVENTS, type StudioApi } from '../shared/api'
import type { VideoProduct, VideoProductRenderOptions } from '../shared/types'

const call =
  <T>(channel: string) =>
  (...args: unknown[]): Promise<T> =>
    ipcRenderer.invoke(channel, ...args)

const listen =
  <T>(channel: string) =>
  (cb: (payload: T) => void): (() => void) => {
    const handler = (_e: IpcRendererEvent, payload: T): void => cb(payload)
    ipcRenderer.on(channel, handler)
    return () => ipcRenderer.removeListener(channel, handler)
  }

const api: StudioApi = {
  projects: {
    list: call('projects:list'),
    create: call('projects:create'),
    get: call('projects:get'),
    save: call('projects:save'),
    remove: call('projects:remove'),
    duplicate: call('projects:duplicate'),
    setFolder: call('projects:setFolder')
  },
  series: {
    run: call('series:run'),
    progress: call('series:progress'),
    overview: call('series:overview'),
    inherit: call('series:inherit'),
    next: call('series:next'),
    setFinal: call('series:setFinal'),
    rename: call('series:rename'),
    remove: call('series:remove'),
    setFolder: call('series:setFolder'),
    followSettings: call('series:followSettings')
  },
  characterAssets: {
    list: call('characterAssets:list'),
    generate: call('characterAssets:generate'),
    generateSaved: call('characterAssets:generateSaved'),
    saveNew: call('characterAssets:saveNew'),
    replaceSheet: call('characterAssets:replaceSheet'),
    duplicate: call('characterAssets:duplicate'),
    remove: call('characterAssets:remove'),
    setFavorite: call('characterAssets:setFavorite'),
    rename: call('characterAssets:rename'),
    download: call('characterAssets:download')
  },
  productAssets: {
    list: call('productAssets:list'),
    generate: call('productAssets:generate'),
    saveNew: call('productAssets:saveNew'),
    regenerate: call('productAssets:regenerate'),
    replaceSheet: call('productAssets:replaceSheet'),
    get: call('productAssets:get'),
    duplicate: call('productAssets:duplicate'),
    remove: call('productAssets:remove'),
    toggleFavorite: call('productAssets:toggleFavorite'),
    rename: call('productAssets:rename'),
    downloadSheet: call('productAssets:downloadSheet')
  },
  presenterAssets: {
    list: call('presenterAssets:list'),
    generate: call('presenterAssets:generate'),
    saveNew: call('presenterAssets:saveNew'),
    regenerate: call('presenterAssets:regenerate'),
    replaceSheet: call('presenterAssets:replaceSheet'),
    get: call('presenterAssets:get'),
    duplicate: call('presenterAssets:duplicate'),
    remove: call('presenterAssets:remove'),
    toggleFavorite: call('presenterAssets:toggleFavorite'),
    rename: call('presenterAssets:rename'),
    downloadSheet: call('presenterAssets:downloadSheet'),
    downloadPortrait: call('presenterAssets:downloadPortrait')
  },
  backgroundAssets: {
    list: call('backgroundAssets:list'),
    getTemplates: call('backgroundAssets:getTemplates'),
    get: call('backgroundAssets:get'),
    upload: call('backgroundAssets:upload'),
    remove: call('backgroundAssets:remove'),
    toggleFavorite: call('backgroundAssets:toggleFavorite'),
    download: call('backgroundAssets:download')
  },
  videoProduct: {
    list: call('videoProduct:list'),
    get: call('videoProduct:get'),
    create: call('videoProduct:create'),
    update: call('videoProduct:update'),
    addPhotos: call('videoProduct:addPhotos'),
    removePhoto: call('videoProduct:removePhoto'),
    promotePhoto: call('videoProduct:promotePhoto'),
    setPhotosFromAsset: call('videoProduct:setPhotosFromAsset'),
    rename: call('videoProduct:rename'),
    duplicate: call('videoProduct:duplicate'),
    remove: call('videoProduct:remove'),
    generateScript: call('videoProduct:generateScript'),
    saveScript: call('videoProduct:saveScript'),
    generateStoryboard: call('videoProduct:generateStoryboard'),
    saveStoryboard: call('videoProduct:saveStoryboard'),
    generateSceneImage: call('videoProduct:generateSceneImage'),
    getEditor: call('videoProduct:getEditor'),
    saveEditor: call('videoProduct:saveEditor'),
    pickMusic: call('videoProduct:pickMusic'),
    render: (id: string, options: VideoProductRenderOptions, requestId: string): Promise<VideoProduct> =>
      call<VideoProduct>('videoProduct:render')({ id, options, requestId }),
    openOutput: call('videoProduct:openOutput'),
    openOutputFolder: call('videoProduct:openOutputFolder'),
    downloadOutput: call('videoProduct:downloadOutput')
  },
  folders: {
    list: call('folders:list'),
    create: call('folders:create'),
    rename: call('folders:rename'),
    remove: call('folders:remove')
  },
  story: {
    script: call('story:script'),
    visuals: call('story:visuals'),
    musicPrompt: call('story:musicPrompt'),
    thumbnailIdea: call('story:thumbnailIdea')
  },
  generate: {
    clipImage: call('generate:clipImage'),
    clipVideo: call('generate:clipVideo'),
    thumbnail: call('generate:thumbnail'),
    clipTts: call('generate:clipTts'),
    characterSheet: call('generate:characterSheet'),
    characterSheets: call('generate:characterSheets'),
    missingImages: call('generate:missingImages'),
    missingVideos: call('generate:missingVideos'),
    missingTts: call('generate:missingTts'),
    narration: call('generate:narration'),
    syncCaptions: call('generate:syncCaptions'),
    cancel: call('generate:cancel')
  },
  clips: {
    split: call('clips:split'),
    detachVoice: call('clips:detachVoice')
  },
  characters: {
    setSheetFromFile: call('characters:setSheetFromFile'),
    setSheetFromAsset: call('characters:setSheetFromAsset')
  },
  thumbnails: {
    setFromFile: call('thumbnails:setFromFile'),
    useClip: call('thumbnails:useClip')
  },
  captions: {
    translate: call('captions:translate')
  },
  assets: {
    setActive: call('assets:setActive'),
    setWords: call('assets:setWords'),
    pickMusic: call('assets:pickMusic'),
    pickImage: call('assets:pickImage')
  },
  settings: {
    get: call('settings:get'),
    set: call('settings:set'),
    keys: call('settings:keys'),
    setKey: call('settings:setKey'),
    setCustom: call('settings:setCustom'),
    clearKey: call('settings:clearKey'),
    revealKey: call('settings:revealKey'),
    testKey: call('settings:testKey'),
    voices: call('settings:voices')
  },
  models: {
    list: call('models:list')
  },
  exporter: {
    start: call('export:start'),
    defaultFolder: call('export:defaultFolder'),
    pickFolder: call('export:pickFolder'),
    reveal: call('export:reveal')
  },
  app: {
    openExternal: call('app:openExternal'),
    copyText: call('app:copyText'),
    version: call('app:version')
  },
  whisper: {
    status: call('whisper:status'),
    download: call('whisper:download'),
    cancel: call('whisper:cancel'),
    remove: call('whisper:remove'),
    openFolder: call('whisper:openFolder')
  },
  canvas: {
    status: call('canvas:status'),
    focusTab: call('canvas:focusTab')
  },
  content: {
    library: call('content:library'),
    mark: call('content:mark'),
    openFolder: call('content:openFolder'),
    exportFolder: call('content:exportFolder'),
    list: call('content:list'),
    connections: call('content:connections'),
    pickVideo: call('content:pickVideo'),
    create: call('content:create'),
    removePost: call('content:removePost'),
    retry: call('content:retry'),
    cancel: call('content:cancel'),
    reschedule: call('content:reschedule'),
    revealFile: call('content:revealFile'),
    saveYoutubeClient: call('content:saveYoutubeClient'),
    clearYoutubeClient: call('content:clearYoutubeClient'),
    connectYoutube: call('content:connectYoutube'),
    cancelConnect: call('content:cancelConnect'),
    disconnect: call('content:disconnect')
  },
  on: {
    content: listen(EVENTS.content),
    whisper: listen(EVENTS.whisper),
    job: listen(EVENTS.job),
    clip: listen(EVENTS.clip),
    project: listen(EVENTS.project),
    character: listen(EVENTS.character),
    asset: listen(EVENTS.asset),
    canvas: listen(EVENTS.canvas),
    characterAssets: listen(EVENTS.characterAssets),
    productAssets: listen(EVENTS.productAssets),
    presenterAssets: listen(EVENTS.presenterAssets),
    videoProductRender: listen(EVENTS.videoProductRender)
  }
}

contextBridge.exposeInMainWorld('api', api)
