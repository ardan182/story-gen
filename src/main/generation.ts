import { randomUUID } from 'node:crypto'
import { nativeImage } from 'electron'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, extname } from 'node:path'
import { estimateWordTimings } from '@shared/captions'
import { stripVoiceTags } from '@shared/speech'
import { NO_TEXT, getStyle } from '@shared/styles'
import { plannedDisplayText } from '@shared/typography'
import type { Asset, AssetMeta, Character, Clip, Job, Project, Thumbnail, ThumbnailKind, WordTiming } from '@shared/types'
import * as canvas from './canvas'
import { buildClipPrompt, cardIdentity, cardOutfit, trimDot } from './clipPrompt'
import { emit } from './events'
import { runJob } from './jobs'
import { assetAbsPath } from './paths'
import {
  activeJobFor,
  activeProjectJob,
  charactersOf,
  clipsOf,
  getAsset,
  getCharacter,
  getClip,
  getProject,
  insertAsset,
  insertJob,
  patchClip,
  setCharacterPortrait,
  setCharacterSheet,
  touchProject,
  unfinishedJobs,
  updateJob
} from './repo'
import { getSettings } from './settings'
import { probeDurationMs, probeSize } from './services/audio'
import * as eleven from './services/elevenlabs'
import * as gemini from './services/gemini'
import { sleep } from './services/http'
import { generateVisuals } from './story'

const VIDEO_UNAVAILABLE = 'Video AI belum tersedia. Sumber video berikutnya (Nexa/Muse/Flow) belum disambungkan.'

/** Longest side of a reference sent to Canvas; keeps ten references well inside the bridge limit. */
const REF_MAX_PX = 1024

/** Shown when an image is requested before the visual plan exists; the prompt would be empty. */
function NO_VISUAL_PLAN(count?: number): string {
  const who = count && count > 1 ? `${count} adegan` : 'Adegan ini'
  return `${who} belum punya prompt visual. Klik "Buat visual" dulu supaya gambar sesuai naskah, karakter dan tempatnya.`
}

function extFromMime(mimeType: string, fallback: string): string {
  if (/png/i.test(mimeType)) return '.png'
  if (/jpe?g/i.test(mimeType)) return '.jpg'
  if (/webp/i.test(mimeType)) return '.webp'
  return fallback
}

function mimeFromPath(path: string): string {
  const ext = extname(path).toLowerCase()
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg'
  if (ext === '.webp') return 'image/webp'
  return 'image/png'
}

function saveFile(projectId: string, folder: string, ext: string, bytes: Buffer): string {
  const rel = `${folder}/${randomUUID()}${ext}`
  const abs = assetAbsPath(projectId, rel)
  mkdirSync(dirname(abs), { recursive: true })
  writeFileSync(abs, bytes)
  return rel
}

// ---------- prompts ----------

const SHEET_LAYOUT = 'Create a clean panoramic character reference sheet in a 19:6 landscape composition with exactly TWO horizontal sections and NINE panels total. TOP SECTION — FULL BODY TURNAROUND: four evenly spaced full-body views of the SAME character, ordered left to right as: front view (facing the viewer), one profile facing the LEFT edge of the image, one profile facing the RIGHT edge of the image (the two profiles face opposite sides), back view (facing away). BOTTOM SECTION — FACE ANGLE TURNAROUND: five evenly spaced close-up head-and-shoulders views of the SAME character. The head turns in one continuous sweep across the row, left to right: panel 1 front face (facing the viewer); panel 2 three-quarter face turned toward the LEFT side of the image; panel 3 full LEFT profile with the nose pointing to the LEFT edge of the image; panel 4 full RIGHT profile with the nose pointing to the RIGHT edge of the image; panel 5 three-quarter face turned toward the RIGHT side of the image. Panels 3 and 4 are the two full profiles and must face OPPOSITE directions: one looks to the left edge, the other looks to the right edge. Panels 2 and 5 are the two three-quarter views and must also face OPPOSITE directions: panel 2 turns left, panel 5 turns right. Never draw two views facing the same way. Every face panel must show a DIFFERENT rotation; never repeat the same angle twice. Keep the two rows clearly separated, aligned, and evenly spaced. Neutral standing pose for full-body views, arms relaxed, identical proportions, face, hairstyle, costume and colours in every panel. Use a plain light neutral background. Do not include any labels, captions, letters, numbers, text, borders, facial-feature breakdown panels, extra views, duplicate panels, or other characters. This is a technical identity reference sheet, not a poster. The same single person must be recognizable across all nine views.'

const PHOTO_IDENTITY_NOTE =
  'IDENTITY SOURCE: The attached reference photo(s) show the real person whose likeness must be turned into this character. Keep the same recognizable face shape, eyes, nose, mouth, eyebrows, hairline, skin tone, age and body build, and preserve any clothing or accessories that fit the character description. Transform the person completely into the selected visual style above; do not copy the photographic lighting, camera noise or background. Use the plain light neutral sheet background. The same single person must be recognizable across all panels and match the reference photo(s). Do not add other people.'

export function buildSheetPrompt(styleId: string, name: string, description: string, photoCount = 0): string {
  const style = getStyle(styleId)
  const parts = [
    style.referencePrompt ?? style.prompt,
    `Character reference sheet for "${name}": ${description}. The character is ${style.characterHint}.`,
    SHEET_LAYOUT
  ]
  if (photoCount > 0) parts.push(PHOTO_IDENTITY_NOTE)
  return parts.join('\n\n')
}

export function buildPortraitPrompt(styleId: string, name: string, description: string, photoCount = 0): string {
  const style = getStyle(styleId)
  const parts = [
    style.referencePrompt ?? style.prompt,
    `Head-and-shoulders portrait of ${name}: ${description}. The character is ${style.characterHint}.`,
    style.portraitFocus ??
      'Close-up of the face filling most of the frame, looking at the camera, neutral pleasant expression, plain light neutral background, even lighting (this overrides any background instruction above). The face must be sharp and clearly identifiable: every feature — face shape, eyes, nose, mouth, eyebrows, hairline, skin tone — readable.'
  ]
  if (photoCount > 0) {
    parts.push(
      'IDENTITY SOURCE: Use the attached reference photo(s) of the real person as the identity source. Keep the same face shape, eyes, nose, mouth, eyebrows, hairline, skin tone and age while rendering the portrait fully in the selected visual style above. Do not copy the photo background or photographic artifacts; use a plain light neutral background.'
    )
  }
  return parts.join('\n\n')
}

function sheetPrompt(project: Project, c: Character): string {
  return buildSheetPrompt(project.styleId, c.name, c.description)
}

/**
 * A separate head-and-shoulders portrait. On a full-body sheet the face is only ~60 px wide, far too
 * little for the image model to lock a likeness, so this gives it a face at ~10x that size.
 */
function portraitPrompt(project: Project, c: Character): string {
  return buildPortraitPrompt(project.styleId, c.name, c.description)
}

// ---------- thumbnail (YouTube cover) ----------

/** The words printed in the picture, one per line, uppercase; banding splits its first line on "|". */
function thumbnailLines(t: Thumbnail): { lines: string[]; labels: [string, string] } {
  const clean = (s: string): string => s.replace(/\s+/g, ' ').trim().toUpperCase()
  if (t.kind === 'banding') {
    const [a, b] = t.text.split('|')
    return { lines: [], labels: [clean(a ?? ''), clean(b ?? '')] }
  }
  if (t.kind === 'tokoh') return { lines: [], labels: ['', ''] }
  return { lines: t.text.split('\n').map(clean).filter(Boolean), labels: ['', ''] }
}

/** The "Printed words in the image: ..." sentence the lettering rule needs. */
function printedWords(t: Thumbnail): string {
  const { lines, labels } = thumbnailLines(t)
  const q = (s: string): string => `"${s}"`
  if (t.kind === 'banding') {
    const parts = [labels[0] && `left label ${q(labels[0])}`, labels[1] && `right label ${q(labels[1])}`].filter(Boolean)
    return parts.length ? `Printed words in the image: ${parts.join(', ')}.` : ''
  }
  return lines.length ? `Printed words in the image: ${lines.map(q).join(' / ')}.` : ''
}

/** Characters on the cover: the ones named in the subject, else the first character with a sheet. */
function thumbnailCast(project: Project, t: Thumbnail): Character[] {
  const subject = `${t.subject}\n${t.text}`.toLowerCase()
  const named = charactersOf(project.id).filter((c) => c.name.trim() && subject.includes(c.name.trim().toLowerCase()))
  if (named.length) return named.slice(0, 3)
  const main = charactersOf(project.id).find((c) => c.sheetAssetId || c.portraitAssetId)
  return main ? [main] : []
}

/**
 * Cover picture prompt. The headline is burned into the image (the style's "no text" rule is swapped
 * for "no other text"), and the words are spelled out letter by letter so the model does not invent them.
 */
export function thumbnailPrompt(project: Project, t: Thumbnail, chars: Character[], refNames: string[]): string {
  const style = getStyle(project.styleId)
  const printed = printedWords(t)
  const stylePrompt = printed ? style.prompt.replace(NO_TEXT, 'No other readable text, no watermark, no logo.') : style.prompt
  const portrait = project.aspectRatio === '9:16'
  const words2 = portrait ? `${t.side === 'left' ? 'top' : 'bottom'} third` : `${t.side === 'left' ? 'left' : 'right'} half`
  const rest = portrait ? `${t.side === 'left' ? 'lower' : 'upper'} two thirds` : `${t.side === 'left' ? 'right' : 'left'} half`
  const subject = t.subject.trim() || `The most telling moment of this story: ${project.synopsis.trim().slice(0, 500)}`
  const frame = portrait
    ? 'Vertical 9:16 cover picture for YouTube Shorts, Instagram Reels and TikTok'
    : 'YouTube thumbnail picture, 16:9'
  const heads: Record<ThumbnailKind, string> = {
    tokoh: '',
    adegan: `${frame}, made to make people curious.\n\nScene:\n${subject}`,
    wajah: `${frame}, made to make people curious.\n\nFace:\n${subject}`,
    banding: `${frame}: a comparison made to make people curious.\n\nPanels:\n${subject}`,
    lingkar: `${frame}, made to make people curious, in the "look at this" style.\n\nScene:\n${subject}`,
    misteri: `${frame}, dark and mysterious, made to make people curious.\n\nScene:\n${subject}`,
    angka: `${frame}, built around one huge number.\n\nSubject:\n${subject}`,
    poster: `${frame} in the style of a cinematic movie poster.\n\nPoster:\n${subject}`
  }
  const comps: Record<ThumbnailKind, string> = {
    tokoh: `Composition: the character fills the ${portrait ? (t.side === 'left' ? 'lower' : 'upper') : t.side === 'left' ? 'right' : 'left'} ${portrait ? 'two thirds' : 'half'} of the frame, seen from about the waist up, turned slightly toward the ${t.side}. The ${words2} stays completely empty for big words that are added later.`,
    adegan: `Composition: the scene fills the whole frame with dramatic light and strong contrast, the key figure large and sharp. The ${words2} is calmer (sky, shadow or a wall) for the words.`,
    wajah: `Composition: an extreme close-up of the face filling the ${rest} of the frame, forehead to chin, eyes wide and the expression readable at a glance; behind it a dark, blurred hint of what the face reacts to. The ${words2} is darker and simple for the words.`,
    banding: portrait
      ? 'Composition: two equal panels one above the other, split by a straight white horizontal line in the middle; each panel is its own picture and fills its half. The panel described as "Left" is the upper one and the one described as "Right" the lower one.'
      : 'Composition: two equal panels side by side, split by a straight white vertical line in the middle; each panel is its own picture and fills its half.',
    lingkar: `Composition: the scene fills the whole frame. The one detail named after "Circled:" is ringed by a thick, bright red hand-drawn circle, and a thick red hand-drawn arrow points at it from the ${words2}. The ${words2} is calmer for the words.`,
    misteri: `Composition: a dark, moody scene with fog and strong backlight; the figure is a black silhouette with its face hidden, large in the ${rest}, and a huge glowing question mark stands behind or beside it. The ${words2} is the darkest part, simple, for the words.`,
    angka: `Composition: the ${words2} holds the huge number and the words under it on a simple, dark or plain background; the subject fills the ${rest}, large and sharp.`,
    poster: `Composition: a movie poster: the main character large in the middle, the others smaller beside or behind, a dramatic sky or setting, strong color grading and light. The bottom ${portrait ? 'fifth' : 'quarter'} is darker for the title.`
  }
  const placed = portrait ? `Placed in the ${words2}` : `Placed on the ${t.side} side`
  const plain = `${printed} ${placed} in huge bold block capital letters, white with a thick black outline and a soft shadow, the last line bright yellow, sharp and readable even at a small size. Exactly these words and no others, spelled exactly letter for letter, each quoted part on its own line. No other text, logos or watermarks.`
  const lettering: Record<ThumbnailKind, string> = {
    tokoh: 'No text, letters, numbers, arrows, logos or watermarks anywhere in the picture.',
    adegan: plain,
    wajah: plain,
    misteri: plain,
    lingkar: plain,
    banding: `${printed} ${portrait ? 'The left label big at the top of the upper panel and the right label big at the top of the lower panel' : 'The left label big at the top of the left panel and the right label big at the top of the right panel'}, in huge bold capital letters, white with a thick black outline; the headline across the bottom of the whole frame in bold yellow capital letters with a thick black outline. Exactly these words and no others, spelled exactly letter for letter. No other text, logos or watermarks.`,
    angka: `${printed} The first quoted part is the number: giant, bold, glossy yellow numerals with a thick black outline, filling most of the ${words2}; the other parts smaller under it in bold white capital letters with a thick black outline. Exactly these words and no others, spelled exactly letter for letter. No other text, logos or watermarks.`,
    poster: `${printed} The first quoted part is the title, across the bottom of the frame in large bold cinematic capital letters, white or gold with a subtle glow; any further part is a small tagline under it in thin capital letters. Exactly these words and no others, spelled exactly letter for letter. No other text, credits, logos or watermarks.`
  }
  const parts = [
    heads[t.kind],
    chars.length
      ? `Characters. Keep each one's body, face, hair and skin exactly as described${refNames.length ? ' and as on their reference sheet' : ''}:\n${chars
          .map((c) => {
            const identity = cardIdentity(c.description)
            const outfit = trimDot(cardOutfit(c.description))
            return identity
              ? `${c.name} (${identity})${outfit ? `, wearing ${outfit}` : ''}`
              : `${c.name} (body, face, hair and skin exactly as described${refNames.length ? ' and as on their reference sheet' : ''})${outfit ? `, wearing ${outfit}` : ''}`
          })
          .join('\n')}`
      : '',
    refNames.length
      ? `Reference images are character sheets, in this order: ${refNames.join(', ')}. Use them for identity, proportions and colors; do not copy the sheet layout or poses.`
      : '',
    `Art style: ${stylePrompt} The character is ${style.characterHint}, drawn large and detailed, with a strong facial expression that reads at a glance.`,
    comps[t.kind],
    lettering[t.kind],
    `Frame format ${project.aspectRatio}, full-bleed composition.`
  ]
  return parts.filter(Boolean).join('\n\n')
}

// ---------- waiting for character sheets ----------

async function waitForSheets(characterIds: string[], signal: AbortSignal): Promise<void> {
  const started = Date.now()
  while (Date.now() - started < 15 * 60 * 1000) {
    const pending = characterIds.some((id) => activeJobFor({ characterId: id }, 'sheet'))
    if (!pending) return
    await sleep(2000, signal)
  }
}

/**
 * Keeps every reference small enough that five characters (portrait + sheet each = ten images) still
 * fit one bridge message, and so the model is not fed ten full-resolution pictures. A sheet is read by
 * the model, not printed: 1024 px on the long side is plenty. Anything already small passes through.
 */
function shrinkRef(dataUrl: string, asset: Asset): string {
  const ok = (w?: number | null, h?: number | null): boolean => !w || !h || Math.max(w, h) <= REF_MAX_PX
  if (ok(asset.width, asset.height)) return dataUrl
  const img = nativeImage.createFromDataURL(dataUrl)
  if (img.isEmpty()) return dataUrl
  const { width, height } = img.getSize()
  const scale = REF_MAX_PX / Math.max(width, height)
  return img.resize({ width: Math.round(width * scale), height: Math.round(height * scale), quality: 'good' }).toDataURL()
}

/** Bottom-left front-face panel of a wide 9-panel sheet, used as a face close-up reference. */
function cropSheetFace(dataUrl: string): string | null {
  try {
    const img = nativeImage.createFromDataURL(dataUrl)
    if (img.isEmpty()) return null
    const { width, height } = img.getSize()
    if (width < height * 1.2) return null
    const side = Math.round(Math.min(width * 0.19, height * 0.45))
    const crop = img.crop({
      x: Math.round(width * 0.005),
      y: height - side - Math.round(height * 0.04),
      width: side,
      height: side
    })
    return crop.isEmpty() ? null : crop.toDataURL()
  } catch {
    return null
  }
}

/** Reads the saved character sheets as data URLs, which the extension hands to Canvas Gemini. */
async function referenceSheets(chars: Character[], signal: AbortSignal): Promise<canvas.CanvasRef[]> {
  await waitForSheets(
    chars.map((c) => c.id),
    signal
  )
  const refs: canvas.CanvasRef[] = []
  for (const c of chars) {
    const fresh = getCharacter(c.id)
    const portraitAsset = getAsset(fresh.portraitAssetId)
    const sheetAsset = getAsset(fresh.sheetAssetId)
    const dataOf = (asset: Asset): string => {
      const bytes = readFileSync(assetAbsPath(asset.projectId, asset.localPath))
      return `data:${mimeFromPath(asset.localPath)};base64,${bytes.toString('base64')}`
    }
    // The portrait goes first: it is the tight face reference and the model weights earlier images more.
    if (portraitAsset && fresh.portraitAssetId !== fresh.sheetAssetId) {
      refs.push({
        name: `${fresh.name} (face close-up)`,
        dataUrl: shrinkRef(dataOf(portraitAsset), portraitAsset)
      })
    }
    if (sheetAsset) {
      const raw = dataOf(sheetAsset)
      const sameAsPortrait = !portraitAsset || fresh.portraitAssetId === fresh.sheetAssetId
      const isWideSheet =
        (sheetAsset.width ?? 0) > 0 && (sheetAsset.height ?? 0) > 0 && sheetAsset.width! >= sheetAsset.height! * 1.45
      let hasFaceCrop = false
      if (sameAsPortrait && isWideSheet) {
        const crop = cropSheetFace(raw)
        if (crop) {
          refs.push({ name: `${fresh.name} (face close-up from sheet)`, dataUrl: crop })
          hasFaceCrop = true
        }
      }
      refs.push({
        name: hasFaceCrop || !sameAsPortrait ? `${fresh.name} (full body and outfit)` : `${fresh.name} (character reference sheet, 9 panels)`,
        dataUrl: shrinkRef(raw, sheetAsset)
      })
    }
  }
  return refs
}

async function saveCanvasImage(
  projectId: string,
  result: canvas.CanvasImageResult,
  prompt: string,
  link: { clipId?: string | null; characterId?: string | null; meta?: AssetMeta }
): Promise<Asset> {
  if (!result?.data) throw new Error('Canvas selesai tanpa file gambar')
  const bytes = Buffer.from(result.data, 'base64')
  const rel = saveFile(projectId, 'images', extFromMime(result.mimeType, '.png'), bytes)
  const abs = assetAbsPath(projectId, rel)
  const size = await probeSize(abs).catch(() => null)
  const asset = insertAsset({
    projectId,
    clipId: link.clipId ?? null,
    characterId: link.characterId ?? null,
    kind: 'image',
    provider: 'gemini',
    model: result.model || null,
    prompt,
    localPath: rel,
    width: size?.width ?? null,
    height: size?.height ?? null,
    meta: link.meta
  })
  emit.asset(asset)
  return asset
}

// ---------- public entry points ----------

export function generateClipImage(clipId: string): Job {
  const existing = activeJobFor({ clipId }, 'image')
  if (existing) return existing
  const clip = getClip(clipId)
  // Regenerating an existing image must not blindly reuse a stale/contradictory visual prompt: rebuild
  // the single clip's visual from the current story + narration first, then draw. Initial generation and
  // batch fill keep the planned visual that "Buat visual" already produced.
  const shouldRefreshVisual = !!clip.imageAssetId
  const job = insertJob({ projectId: clip.projectId, clipId, kind: 'image', provider: 'gemini' })
  emit.job(job)
  return runJob(job, 'canvas', async (ctx) => {
    ctx.progress(0.04, 'Menyiapkan prompt')
    if (shouldRefreshVisual) {
      ctx.progress(0.06, 'Memperbarui visual dari cerita')
      await generateVisuals(clip.projectId, 'all', clipId)
      const refreshed = getClip(clipId)
      emit.clip({
        clipId,
        patch: {
          visualPrompt: refreshed.visualPrompt,
          characterIds: refreshed.characterIds,
          cameraPreset: refreshed.cameraPreset,
          motionStrength: refreshed.motionStrength,
          videoPrompt: refreshed.videoPrompt,
          transition: refreshed.transition
        }
      })
    }
    const fresh = getClip(clipId)
    // A picture drawn from an empty prompt is a random picture: the prompt comes from the visual plan.
    if (!fresh.visualPrompt.trim()) throw new Error(NO_VISUAL_PLAN())
    const project = getProject(fresh.projectId)
    const chars = charactersOf(project.id).filter((c) => fresh.characterIds.includes(c.id))
    const refs = await referenceSheets(chars, ctx.signal)
    const imageText = plannedDisplayText(project.category, fresh.displayText, fresh.narration)
    const prompt = buildClipPrompt(project, fresh, chars, refs.map((r) => r.name), 4000)
    ctx.progress(0.12, 'Menggambar di Canvas Gemini')
    const result = await canvas.canvasImage(prompt, project.aspectRatio, refs, ctx.signal)
    ctx.progress(0.9, 'Menyimpan gambar')
    const asset = await saveCanvasImage(project.id, result, prompt, {
      clipId,
      meta: imageText ? { bakedText: imageText } : undefined
    })
    const patch: Partial<Clip> = {
      imageAssetId: asset.id,
      ...(project.category === 'tipografi' ? { displayText: imageText } : {})
    }
    patchClip(clipId, patch)
    emit.clip({ clipId, patch })
    const latest = getProject(project.id)
    const first = clipsOf(project.id)[0]
    if (!latest.coverAssetId || first?.id === clipId) touchProject(project.id, { coverAssetId: asset.id })
    touchProject(project.id)
    return asset.id
  })
}

export function generateThumbnail(projectId: string): Job {
  const existing = activeProjectJob(projectId, 'thumbnail')
  if (existing) return existing
  const job = insertJob({ projectId, kind: 'thumbnail', provider: 'gemini' })
  emit.job(job)
  return runJob(job, 'canvas', async (ctx) => {
    ctx.progress(0.04, 'Menyiapkan prompt thumbnail')
    const fresh = getProject(projectId)
    const t = fresh.thumbnail
    if (t.text.trim() === '' && t.kind !== 'tokoh') throw new Error('Isi teks headline dulu (atau pilih jenis Tanpa teks).')
    const chars = thumbnailCast(fresh, t)
    const refs = await referenceSheets(chars, ctx.signal)
    const prompt = thumbnailPrompt(fresh, t, chars, refs.map((r) => r.name))
    ctx.progress(0.12, 'Menggambar thumbnail di Canvas Gemini')
    const result = await canvas.canvasImage(prompt, fresh.aspectRatio, refs, ctx.signal)
    ctx.progress(0.9, 'Menyimpan thumbnail')
    const asset = await saveCanvasImage(projectId, result, prompt, {})
    touchProject(projectId, { thumbnailAssetId: asset.id })
    emit.project({ projectId, patch: { thumbnailAssetId: asset.id } })
    return asset.id
  })
}

export function generateCharacterSheet(characterId: string): Job {
  const existing = activeJobFor({ characterId }, 'sheet')
  if (existing) return existing
  const c = getCharacter(characterId)
  const job = insertJob({ projectId: c.projectId, characterId, kind: 'sheet', provider: 'gemini' })
  emit.job(job)
  return runJob(job, 'canvas', async (ctx) => {
    ctx.progress(0.04, 'Menyiapkan prompt')
    const project = getProject(c.projectId)
    const prompt = sheetPrompt(project, getCharacter(characterId))
    ctx.progress(0.12, 'Menggambar lembar karakter')
    const result = await canvas.canvasImage(prompt, '19:6', [], ctx.signal)
    ctx.progress(0.75, 'Menyimpan lembar karakter')
    const asset = await saveCanvasImage(project.id, result, prompt, { characterId })
    setCharacterSheet(characterId, asset.id)
    emit.character({ characterId, patch: { sheetAssetId: asset.id } })

    // The portrait is what actually locks the face in scenes; the sheet alone is too small. A failure
    // here must not lose the sheet that already succeeded.
    ctx.progress(0.85, 'Menggambar potret wajah')
    try {
      const pPrompt = portraitPrompt(project, getCharacter(characterId))
      const pResult = await canvas.canvasImage(pPrompt, '1:1', [], ctx.signal)
      const portrait = await saveCanvasImage(project.id, pResult, pPrompt, { characterId })
      setCharacterPortrait(characterId, portrait.id)
      emit.character({ characterId, patch: { portraitAssetId: portrait.id } })
    } catch (e) {
      if (ctx.signal.aborted) throw e
      ctx.progress(0.95, 'Potret wajah gagal dibuat, lembar karakter tetap dipakai')
    }
    touchProject(project.id)
    return asset.id
  })
}

/**
 * Every character's sheet in one go. "missing" only draws the ones without a sheet; "all" redraws
 * everything except sheets the user uploaded themselves (meta.imported), so a redrawn sheet never
 * replaces a picture they brought.
 */
export function generateCharacterSheets(projectId: string, mode: 'missing' | 'all'): Job[] {
  const jobs: Job[] = []
  for (const c of charactersOf(projectId)) {
    if (mode === 'missing') {
      if (!c.sheetAssetId) jobs.push(generateCharacterSheet(c.id))
      continue
    }
    const sheet = getAsset(c.sheetAssetId)
    if (sheet?.meta.imported === true) continue
    jobs.push(generateCharacterSheet(c.id))
  }
  return jobs
}

export function generateClipVideo(_clipId: string): Job {
  throw new Error(VIDEO_UNAVAILABLE)
}

export function generateClipTts(clipId: string): Job {
  const existing = activeJobFor({ clipId }, 'tts')
  if (existing) return existing
  const clip = getClip(clipId)
  const project = getProject(clip.projectId)
  const job = insertJob({ projectId: clip.projectId, clipId, kind: 'tts', provider: project.ttsProvider })
  emit.job(job)
  return runJob(job, 'tts', async (ctx) => {
    const fresh = getClip(clipId)
    const p = getProject(fresh.projectId)
    const text = fresh.narration.trim()
    if (!text) throw new Error('Naskah klip ini masih kosong')
    ctx.progress(0.2, 'Membuat suara')
    let rel: string
    let words: WordTiming[] | undefined
    let estimated = false
    const voice = p.ttsVoice || (p.ttsProvider === 'gemini' ? 'Charon' : '')
    if (p.ttsProvider === 'elevenlabs') {
      if (!voice) throw new Error('Pilih suara ElevenLabs dulu di langkah Ide cerita.')
      const out = await eleven.speak(text, voice, p.language, ctx.signal)
      rel = saveFile(p.id, 'audio', '.mp3', out.audio)
      words = out.words
    } else {
      const wav = await gemini.speak(text, voice, p.language, ctx.signal)
      rel = saveFile(p.id, 'audio', '.wav', wav)
    }
    ctx.progress(0.85, 'Mengukur durasi')
    const audioMs = await probeDurationMs(assetAbsPath(p.id, rel))
    if (!words?.length) {
      words = estimateWordTimings(stripVoiceTags(text), audioMs / 1000)
      estimated = true
    }
    const asset = insertAsset({
      projectId: p.id,
      clipId,
      kind: 'audio',
      provider: p.ttsProvider,
      model: p.ttsProvider === 'gemini' ? getSettings().geminiTtsModel : getSettings().elevenModel,
      prompt: text,
      localPath: rel,
      durationMs: audioMs,
      meta: { words, estimatedTimings: estimated, voice }
    })
    emit.asset(asset)
    const durationMs = Math.max(1500, audioMs + 400)
    const patch = { audioAssetId: asset.id, durationMs, voiceInMs: 0, voiceOutMs: null, voiceStartMs: 0 }
    patchClip(clipId, patch)
    emit.clip({ clipId, patch })
    touchProject(p.id)
    return asset.id
  })
}

export function generateMissingImages(projectId: string): Job[] {
  const jobs: Job[] = []
  const clips = clipsOf(projectId)
  // Refuse the whole batch instead of drawing placeholder pictures: without a visual plan the prompt is
  // empty and the image would ignore the story, the cast and the place.
  const unplanned = clips.filter((c) => !c.visualPrompt.trim()).length
  if (unplanned) throw new Error(NO_VISUAL_PLAN(unplanned))
  const needed = new Set(clips.filter((c) => !c.imageAssetId).flatMap((c) => c.characterIds))
  for (const c of charactersOf(projectId)) {
    if (needed.has(c.id) && !c.sheetAssetId) jobs.push(generateCharacterSheet(c.id))
  }
  for (const clip of clips) {
    if (!clip.imageAssetId) jobs.push(generateClipImage(clip.id))
  }
  return jobs
}

/** AI video sources are not connected yet; the button stays in the UI for the next source. */
export function generateMissingVideos(_projectId: string): Job[] {
  throw new Error(VIDEO_UNAVAILABLE)
}

export function generateMissingTts(projectId: string): Job[] {
  return clipsOf(projectId)
    .filter((c) => !c.audioAssetId && c.narration.trim())
    .map((c) => generateClipTts(c.id))
}

/** After a restart, unfinished jobs cannot continue; fail them so the user can retry. */
export function resumeJobs(): void {
  for (const row of unfinishedJobs()) {
    emit.job(updateJob(row.id, { status: 'failed', error: 'Terhenti karena aplikasi ditutup. Coba lagi.', message: null }))
  }
}

export async function setActiveAsset(clipId: string, assetId: string): Promise<void> {
  const asset = getAsset(assetId)
  if (!asset || asset.clipId !== clipId) throw new Error('Aset tidak cocok dengan klip ini')
  const patch: Partial<Clip> =
    asset.kind === 'image'
      ? { imageAssetId: asset.id }
      : asset.kind === 'video'
        ? { videoAssetId: asset.id, mediaInMs: 0 }
        : asset.kind === 'audio'
          ? { audioAssetId: asset.id, durationMs: Math.max(1500, (asset.durationMs ?? 0) + 400), voiceInMs: 0, voiceOutMs: null, voiceStartMs: 0 }
          : {}
  patchClip(clipId, patch)
  emit.clip({ clipId, patch })
}
