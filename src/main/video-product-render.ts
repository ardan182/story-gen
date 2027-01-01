import { spawn } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { basename, extname, join } from 'node:path'
import ffmpegStatic from 'ffmpeg-static'
import { dialog, shell } from 'electron'
import type {
  VideoProduct,
  VideoProductEditorSettings,
  VideoProductRenderOptions,
  VideoProductRenderProgress,
  VideoProductScene,
  VideoProductStoryboard
} from '@shared/types'
import { getDb } from './db'
import { binPath, videoProductsRoot } from './paths'
import { getVideoProduct } from './video-product'
import * as gemini from './services/gemini'

interface Row {
  id: string
  name: string
  category: string
  price: string | null
  cta: string
  format: string
  duration_sec: number
  language: string
  narrator_voice: string
  narration_format: string
  visual_style: string
  background_id: string | null
  presenter_id: string | null
  product_photos_json: string
  scenes_json: string | null
  output_path: string | null
}

export type RenderProgress = (progress: number, message: string, stage: VideoProductRenderProgress['stage']) => void

function rowOf(id: string): Row {
  const r = getDb().prepare('SELECT * FROM video_products WHERE id = ?').get(id) as Row | undefined
  if (!r) throw new Error(`Video Product ${id} not found`)
  return r
}

function projectDir(id: string): string {
  const dir = join(videoProductsRoot(), id)
  mkdirSync(dir, { recursive: true })
  return dir
}

function editorPath(id: string): string {
  return join(projectDir(id), 'editor.json')
}

function defaultEditorSettings(row: Row): VideoProductEditorSettings {
  return {
    narrator_enabled: true,
    narrator_volume: 1,
    music_file: null,
    music_volume: 0.2,
    music_fade: true,
    caption: {
      enabled: true,
      style: 'bold',
      size: 'sedang',
      color: '#FFFFFF',
      highlight_color: '#FFE14D',
      position: 'bawah',
      highlight_words: true
    },
    overlay: {
      headline: row.name === 'Video produk baru' ? '' : row.name,
      price: row.price ?? '',
      promo_badge: ''
    },
    cta: {
      text: row.cta || 'Cek keranjang kuning',
      position: 'bawah',
      duration_sec: 3,
      style: 'pill'
    }
  }
}

function clamp01(v: unknown, fallback: number): number {
  const n = Number(v)
  if (!Number.isFinite(n)) return fallback
  return Math.max(0, Math.min(1, n))
}

function hexColor(v: unknown, fallback: string): string {
  return typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : fallback
}

function normalizeEditor(raw: unknown, row: Row): VideoProductEditorSettings {
  const d = defaultEditorSettings(row)
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, any>
  const c = (r.caption && typeof r.caption === 'object' ? r.caption : {}) as Record<string, any>
  const o = (r.overlay && typeof r.overlay === 'object' ? r.overlay : {}) as Record<string, any>
  const a = (r.cta && typeof r.cta === 'object' ? r.cta : {}) as Record<string, any>
  const captionStyle = ['basic', 'bold', 'boxed'].includes(c.style) ? c.style : d.caption.style
  const captionSize = ['kecil', 'sedang', 'besar'].includes(c.size) ? c.size : d.caption.size
  const captionPos = ['atas', 'tengah', 'bawah'].includes(c.position) ? c.position : d.caption.position
  const ctaPos = ['atas', 'tengah', 'bawah'].includes(a.position) ? a.position : d.cta.position
  const ctaStyle = ['pill', 'banner', 'bold'].includes(a.style) ? a.style : d.cta.style
  return {
    narrator_enabled: typeof r.narrator_enabled === 'boolean' ? r.narrator_enabled : d.narrator_enabled,
    narrator_volume: clamp01(r.narrator_volume, d.narrator_volume),
    music_file: typeof r.music_file === 'string' && r.music_file ? r.music_file : null,
    music_volume: clamp01(r.music_volume, d.music_volume),
    music_fade: typeof r.music_fade === 'boolean' ? r.music_fade : d.music_fade,
    caption: {
      enabled: typeof c.enabled === 'boolean' ? c.enabled : d.caption.enabled,
      style: captionStyle,
      size: captionSize,
      color: hexColor(c.color, d.caption.color),
      highlight_color: hexColor(c.highlight_color, d.caption.highlight_color),
      position: captionPos,
      highlight_words: typeof c.highlight_words === 'boolean' ? c.highlight_words : d.caption.highlight_words
    },
    overlay: {
      headline: typeof o.headline === 'string' ? o.headline.slice(0, 90) : d.overlay.headline,
      price: typeof o.price === 'string' ? o.price.slice(0, 40) : d.overlay.price,
      promo_badge: typeof o.promo_badge === 'string' ? o.promo_badge.slice(0, 40) : d.overlay.promo_badge
    },
    cta: {
      text: typeof a.text === 'string' ? a.text.slice(0, 80) : d.cta.text,
      position: ctaPos,
      duration_sec: Math.max(1, Math.min(10, Number(a.duration_sec) || d.cta.duration_sec)),
      style: ctaStyle
    }
  }
}

export function getVideoProductEditorSettings(projectId: string): VideoProductEditorSettings {
  const row = rowOf(projectId)
  if (!existsSync(editorPath(projectId))) return defaultEditorSettings(row)
  try {
    return normalizeEditor(JSON.parse(readFileSync(editorPath(projectId), 'utf8')), row)
  } catch {
    return defaultEditorSettings(row)
  }
}

export function saveVideoProductEditorSettings(projectId: string, raw: unknown): VideoProductEditorSettings {
  const row = rowOf(projectId)
  const clean = normalizeEditor(raw, row)
  try {
    const p = clean.music_file
    if (p && !existsSync(join(projectDir(projectId), p))) clean.music_file = null
  } catch {
    clean.music_file = null
  }
  writeFileSync(editorPath(projectId), JSON.stringify(clean, null, 2))
  return clean
}

export async function pickVideoProductMusic(projectId: string): Promise<VideoProductEditorSettings> {
  rowOf(projectId)
  const result = await dialog.showOpenDialog({
    title: 'Pilih musik background',
    properties: ['openFile'],
    filters: [{ name: 'Audio', extensions: ['mp3', 'wav', 'm4a', 'ogg'] }]
  })
  if (result.canceled || !result.filePaths[0]) return getVideoProductEditorSettings(projectId)
  const src = result.filePaths[0]
  const ext = (extname(src) || '.mp3').toLowerCase()
  const dir = join(projectDir(projectId), 'audio')
  mkdirSync(dir, { recursive: true })
  const rel = `audio/music${ext}`
  copyFileSync(src, join(projectDir(projectId), rel))
  const current = getVideoProductEditorSettings(projectId)
  return saveVideoProductEditorSettings(projectId, { ...current, music_file: rel })
}

export function openVideoProductOutput(projectId: string): void {
  const row = rowOf(projectId)
  if (!row.output_path) throw new Error('Video ini belum dirender.')
  const abs = join(projectDir(projectId), row.output_path)
  if (!existsSync(abs)) throw new Error('File output tidak ditemukan. Render ulang video ini.')
  void shell.openPath(abs)
}

export function openVideoProductOutputFolder(projectId: string): void {
  rowOf(projectId)
  void shell.openPath(projectDir(projectId))
}

function runFfmpeg(args: string[], cwd: string): Promise<void> {
  if (!ffmpegStatic) return Promise.reject(new Error('FFmpeg tidak ditemukan di aplikasi'))
  const executable = binPath(ffmpegStatic)
  return new Promise((resolve, reject) => {
    const p = spawn(executable, ['-hide_banner', ...args], { cwd, windowsHide: true })
    let tail = ''
    p.stderr.on('data', (d: Buffer) => {
      tail = (tail + d.toString()).slice(-5000)
    })
    p.on('error', reject)
    p.on('close', (code) => {
      if (code === 0) resolve()
      else reject(new Error(`FFmpeg gagal (${code}): ${tail.split('\n').slice(-4).join(' ').trim()}`))
    })
  })
}

function parsePhotos(raw: string): string[] {
  try {
    const list = JSON.parse(raw) as unknown
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

function parseStoryboard(raw: string | null): VideoProductStoryboard | null {
  if (!raw) return null
  try {
    const obj = JSON.parse(raw) as Partial<VideoProductStoryboard>
    return Array.isArray(obj.scenes) ? { scenes: obj.scenes, total_sec: Number(obj.total_sec) || 0 } : null
  } catch {
    return null
  }
}

function ttsLanguage(language: string): string {
  const s = (language || '').toLowerCase()
  if (s.startsWith('id') || s.includes('indonesia')) return 'id-ID'
  if (s.startsWith('en') || s.includes('english')) return 'en-US'
  return language.includes('-') ? language : 'id-ID'
}

function outputSize(format: string, resolution: 720 | 1080): { w: number; h: number } {
  const long = resolution === 720 ? 1280 : 1920
  const short = resolution
  if (format === '16:9') return { w: long, h: short }
  if (format === '1:1') return { w: short, h: short }
  return { w: short, h: long }
}

function sanitizeOutputName(name: string | undefined, projectName: string): string {
  let n = (name || '').trim() || `${projectName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'video'}-angle-01.mp4`
  n = basename(n).replace(/[\\/:*?"<>|]/g, '-')
  if (!/\.mp4$/i.test(n)) n += '.mp4'
  if (n.startsWith('.')) n = `video${n}`
  return n
}

function assColor(hex: string, alpha = '00'): string {
  const n = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex.slice(1) : 'FFFFFF'
  const rr = n.slice(0, 2)
  const gg = n.slice(2, 4)
  const bb = n.slice(4, 6)
  return `&H${alpha}${bb}${gg}${rr}`.toUpperCase()
}

function assTime(sec: number): string {
  const s = Math.max(0, sec)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const rest = s % 60
  return `${h}:${String(m).padStart(2, '0')}:${rest.toFixed(2).padStart(5, '0')}`
}

function escapeAss(text: string): string {
  return text
    .replace(/\r/g, '')
    .replace(/\n/g, '\\N')
    .replace(/\{/g, '(')
    .replace(/\}/g, ')')
    .trim()
}

function captionChunks(text: string, maxChars = 58): string[] {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (!clean) return []
  const sentences = clean.split(/(?<=[.!?…])\s+/).filter(Boolean)
  const chunks: string[] = []
  for (const sentence of sentences) {
    if (sentence.length <= maxChars) {
      chunks.push(sentence)
      continue
    }
    const words = sentence.split(' ')
    let cur = ''
    for (const w of words) {
      if (cur && (cur + ' ' + w).length > maxChars) {
        chunks.push(cur)
        cur = w
      } else {
        cur = cur ? `${cur} ${w}` : w
      }
    }
    if (cur) chunks.push(cur)
  }
  return chunks
}

function buildAss(
  scenes: VideoProductScene[],
  settings: VideoProductEditorSettings,
  w: number,
  h: number
): { ass: string; events: number } {
  const short = Math.min(w, h)
  const sizeMul = settings.caption.size === 'kecil' ? 0.84 : settings.caption.size === 'besar' ? 1.2 : 1
  const capSize = Math.round(short * 0.062 * sizeMul)
  const capAlign = settings.caption.position === 'atas' ? 8 : settings.caption.position === 'tengah' ? 5 : 2
  const capMarginV = settings.caption.position === 'tengah' ? 0 : Math.round(h * 0.12)
  const capColor = assColor(settings.caption.highlight_words ? settings.caption.highlight_color : settings.caption.color)
  const capOutline = assColor('#111111')
  const capBack = assColor('#000000', '80')
  const capBold = settings.caption.style === 'bold' || settings.caption.style === 'boxed' ? -1 : 0
  const capBorder = settings.caption.style === 'boxed' ? 3 : 1
  const capOutlinePx = settings.caption.style === 'basic' ? 3 : settings.caption.style === 'bold' ? 5 : 10
  const capShadow = settings.caption.style === 'bold' ? 1 : 0

  const headlineSize = Math.round(short * 0.045)
  const priceSize = Math.round(short * 0.052)
  const badgeSize = Math.round(short * 0.036)
  const ctaSize = Math.round(short * 0.052)
  const ctaAlign = settings.cta.position === 'atas' ? 8 : settings.cta.position === 'tengah' ? 5 : 2
  const ctaMarginV =
    settings.cta.position === 'atas'
      ? Math.round(h * 0.12)
      : settings.cta.position === 'tengah'
        ? 0
        : Math.round(h * 0.27)
  const ctaBorder = settings.cta.style === 'pill' ? 3 : 1
  const ctaOutline = settings.cta.style === 'pill' ? 12 : settings.cta.style === 'bold' ? 7 : 5
  const ctaBold = settings.cta.style === 'bold' || settings.cta.style === 'pill' ? -1 : 0

  const styles = [
    `Style: Caption,Arial,${capSize},${capColor},${capColor},${capOutline},${capBack},${capBold},0,0,0,100,100,0,0,${capBorder},${capOutlinePx},${capShadow},${capAlign},60,60,${capMarginV},1`,
    `Style: Headline,Arial,${headlineSize},&H00FFFFFF,&H00FFFFFF,&H00111111,&H80000000,-1,0,0,0,100,100,0,0,1,4,1,7,60,60,70,1`,
    `Style: Price,Arial,${priceSize},${assColor('#FFE14D')},${assColor('#FFE14D')},&H00111111,&H80000000,-1,0,0,0,100,100,0,0,1,4,0,1,60,60,90,1`,
    `Style: Badge,Arial,${badgeSize},&H00111111,&H00111111,${assColor('#FFD84D')},&H80000000,-1,0,0,0,100,100,0,0,1,5,0,9,60,60,70,1`,
    `Style: Cta,Arial,${ctaSize},&H00FFFFFF,&H00FFFFFF,${assColor('#FF5722')},&H80000000,${ctaBold},0,0,0,100,100,0,0,${ctaBorder},${ctaOutline},0,${ctaAlign},60,60,${ctaMarginV},1`
  ]

  const events: string[] = []
  let cursor = 0
  const total = scenes.reduce((sum, s) => sum + (Number(s.duration_sec) || 0), 0)

  if (settings.caption.enabled) {
    for (const scene of scenes) {
      const dur = Math.max(0.5, Number(scene.duration_sec) || 0.5)
      const chunks = captionChunks(scene.narration)
      if (chunks.length) {
        const weights = chunks.map((c) => Math.max(1, c.length))
        const sumW = weights.reduce((a, b) => a + b, 0)
        let at = cursor
        chunks.forEach((chunk, i) => {
          const d = (dur * weights[i]) / sumW
          const end = i === chunks.length - 1 ? cursor + dur : Math.min(cursor + dur, at + d)
          events.push(`Dialogue: 0,${assTime(at)},${assTime(end)},Caption,,0,0,0,,${escapeAss(chunk)}`)
          at = end
        })
      }
      cursor += dur
    }
  }

  if (settings.overlay.headline.trim()) {
    events.push(`Dialogue: 0,0:00:00.00,${assTime(total)},Headline,,0,0,0,,${escapeAss(settings.overlay.headline)}`)
  }
  if (settings.overlay.price.trim()) {
    events.push(`Dialogue: 0,0:00:00.00,${assTime(total)},Price,,0,0,0,,${escapeAss(settings.overlay.price)}`)
  }
  if (settings.overlay.promo_badge.trim()) {
    events.push(`Dialogue: 0,0:00:00.00,${assTime(total)},Badge,,0,0,0,,${escapeAss(settings.overlay.promo_badge)}`)
  }
  if (settings.cta.text.trim()) {
    const startCta = Math.max(0, total - Math.max(1, settings.cta.duration_sec))
    events.push(`Dialogue: 0,${assTime(startCta)},${assTime(total)},Cta,,0,0,0,,${escapeAss(settings.cta.text)}`)
  }

  const ass = [
    '[Script Info]',
    'ScriptType: v4.00+',
    `PlayResX: ${w}`,
    `PlayResY: ${h}`,
    'WrapStyle: 0',
    'ScaledBorderAndShadow: yes',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    ...styles,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    ...events
  ].join('\n')
  return { ass, events: events.length }
}

export async function renderVideoProduct(
  projectId: string,
  options: VideoProductRenderOptions,
  onProgress: RenderProgress
): Promise<VideoProduct> {
  const row = rowOf(projectId)
  const storyboard = parseStoryboard(row.scenes_json)
  if (!storyboard || storyboard.scenes.length === 0) throw new Error('Buat storyboard dulu sebelum render video.')
  const scenes = storyboard.scenes
  const photos = parsePhotos(row.product_photos_json)
  const settings = getVideoProductEditorSettings(projectId)
  const dir = projectDir(projectId)
  const tmp = join(dir, `.render-tmp-${randomUUID()}`)
  mkdirSync(tmp, { recursive: true })
  mkdirSync(join(dir, 'audio'), { recursive: true })

  const resolution: 720 | 1080 = options.resolution === 720 ? 720 : 1080
  const fps: 24 | 30 = options.fps === 24 ? 24 : 30
  const { w, h } = outputSize(row.format, resolution)
  const total = scenes.reduce((sum, s) => sum + Math.max(0.5, Number(s.duration_sec) || 0.5), 0)
  const langCode = ttsLanguage(row.language)
  const narratorVoice = row.narrator_voice || 'Kore'

  try {
    onProgress(0.02, 'Menyiapkan scene dan pengaturan editor…', 'preparing')

    const sceneFiles: string[] = []
    const sceneImages: string[] = []
    const audioFiles: (string | null)[] = []

    // 1) Narration per scene (Gemini TTS) or silent track
    for (let i = 0; i < scenes.length; i++) {
      const scene = scenes[i]
      const progress = 0.05 + (0.25 * i) / Math.max(1, scenes.length)
      if (settings.narrator_enabled && scene.narration.trim()) {
        onProgress(progress, `Membuat narasi scene ${i + 1}/${scenes.length}…`, 'audio')
        const hash = createHash('sha1').update(`${scene.narration}|${narratorVoice}|${langCode}`).digest('hex').slice(0, 10)
        const abs = join(dir, 'audio', `scene-${String(scene.index || i + 1).padStart(2, '0')}-${hash}.wav`)
        if (!existsSync(abs)) {
          const wav = await gemini.speak(scene.narration.trim(), narratorVoice, langCode)
          writeFileSync(abs, wav)
        }
        audioFiles.push(abs)
      } else {
        audioFiles.push(null)
      }

      if (scene.image_path) {
        const img = join(dir, 'scenes', scene.image_path)
        if (!existsSync(img)) throw new Error(`Gambar scene ${i + 1} tidak ditemukan.`)
        sceneImages.push(img)
      } else {
        const file = scene.product_photo && photos.includes(scene.product_photo) ? scene.product_photo : photos[0]
        if (!file) throw new Error(`Scene ${i + 1} belum punya foto produk.`)
        const img = join(dir, 'product-photos', file)
        if (!existsSync(img)) throw new Error(`Foto produk scene ${i + 1} tidak ditemukan.`)
        sceneImages.push(img)
      }
    }

    // 2) Encode each scene (image + narration -> mp4)
    for (let i = 0; i < scenes.length; i++) {
      const scene = scenes[i]
      const dur = Math.max(0.5, Number(scene.duration_sec) || 0.5)
      onProgress(0.3 + (0.3 * i) / Math.max(1, scenes.length), `Menyiapkan visual scene ${i + 1}/${scenes.length}…`, 'scene')
      const outName = `scene-${String(i + 1).padStart(2, '0')}.mp4`
      const args: string[] = ['-y', '-loop', '1', '-framerate', String(fps), '-t', dur.toFixed(3), '-i', sceneImages[i]]
      let audioFilter: string
      if (audioFiles[i]) {
        args.push('-i', audioFiles[i] as string)
        audioFilter = `[1:a]apad,atrim=0:${dur.toFixed(3)},asetpts=PTS-STARTPTS,aformat=sample_rates=48000:channel_layouts=stereo,volume=${settings.narrator_enabled ? settings.narrator_volume : 0}[a]`
      } else {
        args.push('-f', 'lavfi', '-t', dur.toFixed(3), '-i', 'anullsrc=r=48000:cl=stereo')
        audioFilter = `[1:a]atrim=0:${dur.toFixed(3)},asetpts=PTS-STARTPTS,aformat=sample_rates=48000:channel_layouts=stereo[a]`
      }
      const filter =
        `[0:v]scale=${w}:${h}:force_original_aspect_ratio=decrease,` +
        `pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:color=0x141414,setsar=1,fps=${fps},format=yuv420p[v];${audioFilter}`
      args.push(
        '-filter_complex', filter,
        '-map', '[v]', '-map', '[a]',
        '-t', dur.toFixed(3),
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-b:a', '128k', '-ar', '48000', '-ac', '2',
        '-movflags', '+faststart', join(tmp, outName)
      )
      await runFfmpeg(args, tmp)
      sceneFiles.push(outName)
    }

    // 3) Concatenate
    onProgress(0.62, 'Menyusun urutan scene…', 'scene')
    writeFileSync(join(tmp, 'scenes.txt'), sceneFiles.map((f) => `file '${f}'`).join('\n'))
    await runFfmpeg(['-y', '-f', 'concat', '-safe', '0', '-i', 'scenes.txt', '-c', 'copy', 'scenes.mp4'], tmp)

    // 4) Build ASS overlays
    onProgress(0.68, 'Menyiapkan caption, overlay, dan CTA…', 'captions')
    const { ass, events } = buildAss(scenes, settings, w, h)
    writeFileSync(join(tmp, 'overlays.ass'), ass)

    // 5) Final mux: burn ASS, optional music mix
    const outputName = sanitizeOutputName(options.fileName, row.name)
    const outAbs = join(dir, outputName)
    const musicAbs = settings.music_file ? join(dir, settings.music_file) : null
    const hasMusic = !!musicAbs && existsSync(musicAbs) && settings.music_volume > 0
    onProgress(0.78, 'Menggabungkan MP4 akhir…', 'encode')

    if (hasMusic) {
      const fadeOutStart = Math.max(0, total - 1.5)
      const af = settings.music_fade
        ? `[1:a]volume=${settings.music_volume},atrim=0:${total.toFixed(3)},afade=t=in:st=0:d=1,afade=t=out:st=${fadeOutStart.toFixed(3)}:d=1.5[m]`
        : `[1:a]volume=${settings.music_volume},atrim=0:${total.toFixed(3)}[m]`
      const filterComplex =
        `[0:v]${events > 0 ? 'ass=overlays.ass,' : ''}format=yuv420p[v];` +
        `${af};[0:a][m]amix=inputs=2:duration=first:dropout_transition=0:normalize=0[a]`
      await runFfmpeg(
        [
          '-y', '-i', 'scenes.mp4', '-stream_loop', '-1', '-i', musicAbs as string,
          '-filter_complex', filterComplex,
          '-map', '[v]', '-map', '[a]', '-t', total.toFixed(3),
          '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p',
          '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-ac', '2',
          '-movflags', '+faststart', outAbs
        ],
        tmp
      )
    } else if (events > 0) {
      await runFfmpeg(
        [
          '-y', '-i', 'scenes.mp4', '-vf', 'ass=overlays.ass',
          '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p',
          '-c:a', 'copy', '-movflags', '+faststart', outAbs
        ],
        tmp
      )
    } else {
      copyFileSync(join(tmp, 'scenes.mp4'), outAbs)
    }

    getDb()
      .prepare('UPDATE video_products SET output_path = ?, status = ?, updated_at = ? WHERE id = ?')
      .run(outputName, 'rendered', Date.now(), projectId)
    onProgress(1, 'Render MP4 selesai.', 'done')
    return getVideoProduct(projectId)
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}
