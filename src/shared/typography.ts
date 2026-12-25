import { stripVoiceTags } from './speech'

/**
 * Shared rules for the Tipografi theme. New images carry a short 1-6-word TEKS baked into the artwork;
 * the app-drawn banner survives only for interim images whose saved prompt asked the app to draw it.
 * Preview measures with canvas, export measures the TTF; both call `typographyLayout` so line breaks,
 * font size and the plate geometry match.
 */

export const TYPOGRAPHY_NO_OTHER_TEXT = 'No other readable text, no watermark, no logo.'

/** Exact markers from the interim app-banner prompt; they identify old images that still need the overlay. */
export const LEGACY_TYPOGRAPHY_BANNER_MARKERS = [
  'The app prints the scene sentence as a large banner across the top of this image.',
  'for a banner the app draws over it'
] as const

export interface TypographyImageAsset {
  prompt?: string | null
  meta?: { [key: string]: unknown; bakedText?: unknown } | null
}

export const TYPOGRAPHY_FONT = {
  family: 'Poppins',
  weight: 800,
  /** Family name libass finds the ExtraBold file under (same as caption weight 800). */
  assName: 'Poppins ExtraBold',
  file: 'Poppins-ExtraBold.ttf',
  /** Windows ascent + descent in ems: libass sizes by this cell while CSS sizes by the em. */
  cell: 1.762
} as const

export const TYPOGRAPHY_PLATE = '#14110E'
export const TYPOGRAPHY_TEXT = '#FFFFFF'

/** Geometry in frame-height units, so the layout scales identically for any preview size and resolution. */
const TYPOGRAPHY_RULES = {
  sideMargin: 0.05,
  topMargin: 0.042,
  baseSize: 0.075,
  widthSize: 0.12,
  minSize: 0.05,
  padX: 0.55,
  padY: 0.3,
  radius: 0.22
} as const

/** Collapses line breaks and repeated spaces without changing words or capitalization. */
export function normalizeDisplayText(text: string | null | undefined): string {
  return String(text ?? '').replace(/\s+/g, ' ').trim()
}

const WORD_RE = /[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu

interface WordToken {
  key: string
  start: number
  end: number
}

function wordsOf(text: string): WordToken[] {
  return Array.from(text.matchAll(WORD_RE), (m) => ({
    key: m[0].toLowerCase(),
    start: m.index ?? 0,
    end: (m.index ?? 0) + m[0].length
  }))
}

function cleanNarration(text: string | null | undefined): string {
  return normalizeDisplayText(stripVoiceTags(String(text ?? '')))
}

/** A candidate phrase only counts when it is 1-6 words copied contiguously from the narration. */
function exactNarrationPhrase(
  narration: string,
  candidate: string | null | undefined
): string | null {
  const seen = wordsOf(cleanNarration(candidate))
  if (!seen.length || seen.length > 6) return null
  const source = wordsOf(narration)
  for (let i = 0; i + seen.length <= source.length; i++) {
    if (!seen.every((word, k) => source[i + k].key === word.key)) continue
    return narration.slice(source[i].start, source[i + seen.length - 1].end)
  }
  return null
}

/** Deterministic exact fallback: the first six narration words, never the whole long narration. */
function narrationFallback(narration: string): string {
  const source = wordsOf(narration)
  if (!source.length) return ''
  const take = source.slice(0, 6)
  return narration.slice(take[0].start, take[take.length - 1].end)
}

/**
 * The TEKS a Tipografi clip stores: the planner's exact 1-6-word phrase when it is a contiguous
 * excerpt of the cleaned narration, otherwise a deterministic exact fallback from that narration.
 * Voice tags are ignored; other categories never get Tipografi text.
 */
export function plannedDisplayText(
  category: string | null | undefined,
  plannerText: string | null | undefined,
  narration: string | null | undefined
): string {
  if (category !== 'tipografi') return ''
  const cleaned = cleanNarration(narration)
  return exactNarrationPhrase(cleaned, plannerText) ?? narrationFallback(cleaned)
}

/**
 * The app banner is legacy compatibility only: it appears solely on interim images whose stored prompt
 * contains the old app-banner marker. Baked images and pre-feature images must never be overlaid.
 */
export function typographyOverlayText(
  category: string | null | undefined,
  displayText: string | null | undefined,
  asset: TypographyImageAsset | null | undefined
): string | null {
  if (category !== 'tipografi' || !asset) return null
  if (typeof asset.meta?.bakedText === 'string') return null
  const prompt = asset.prompt ?? ''
  if (!LEGACY_TYPOGRAPHY_BANNER_MARKERS.some((marker) => prompt.includes(marker))) return null
  return normalizeDisplayText(displayText) || null
}

/** True when a baked image carries different words than the clip's current Teks field. */
export function isBakedTypographyStale(
  asset: TypographyImageAsset | null | undefined,
  displayText: string | null | undefined
): boolean {
  const baked = asset?.meta?.bakedText
  if (typeof baked !== 'string') return false
  return normalizeDisplayText(baked) !== normalizeDisplayText(displayText)
}

export interface TypographyLayout {
  text: string
  lines: string[]
  /** Font size in frame pixels. */
  fontSize: number
  /** Line advance in frame pixels (libass's line advance for this font/em). */
  lineHeight: number
  padX: number
  padY: number
  radius: number
  plate: { x: number; y: number; width: number; height: number }
  centerX: number
  /** Top of the text block; each line is `lineHeight` tall. */
  textTop: number
  textWidth: number
}

function wrapWords(
  words: string[],
  maxWidth: number,
  fontSize: number,
  measureEm: (text: string) => number
): string[] {
  const width = (text: string): number => measureEm(text) * fontSize
  const lines: string[] = []
  let line = ''
  const flush = (): void => {
    if (line) {
      lines.push(line)
      line = ''
    }
  }
  for (const word of words) {
    if (width(word) <= maxWidth) {
      if (!line) line = word
      else {
        const next = `${line} ${word}`
        if (width(next) <= maxWidth) line = next
        else {
          flush()
          line = word
        }
      }
      continue
    }
    // One word wider than the whole line: break it by characters instead of losing or ellipsizing it.
    flush()
    const chars = Array.from(word)
    while (chars.length) {
      let n = 1
      while (n < chars.length && width(chars.slice(0, n + 1).join('')) <= maxWidth) n++
      const chunk = chars.splice(0, n).join('')
      if (chars.length) lines.push(chunk)
      else line = chunk
    }
  }
  flush()
  return lines
}

/** Keeps the same number of lines but narrows the longest one, so a two-line banner is balanced. */
function balanceLines(
  words: string[],
  maxWidth: number,
  fontSize: number,
  measureEm: (text: string) => number,
  lineCount: number
): string[] {
  const minWordWidth = Math.max(...words.map((w) => measureEm(w) * fontSize))
  if (!(minWordWidth > 0) || minWordWidth >= maxWidth) return wrapWords(words, maxWidth, fontSize, measureEm)
  let lo = minWordWidth
  let hi = maxWidth
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2
    if (wrapWords(words, mid, fontSize, measureEm).length <= lineCount) hi = mid
    else lo = mid
  }
  const balanced = wrapWords(words, hi, fontSize, measureEm)
  if (balanced.length !== lineCount) return wrapWords(words, maxWidth, fontSize, measureEm)
  return balanced
}

/**
 * Lays out the banner for a frame of `width` × `height` pixels. `measureEm` returns a string's width
 * in ems at font weight 800; the preview uses canvas and the export uses the TTF tables. Returns null
 * when there is no text to draw.
 */
export function typographyLayout(
  text: string,
  width: number,
  height: number,
  measureEm: (text: string) => number
): TypographyLayout | null {
  const normalized = normalizeDisplayText(text)
  if (!normalized || width <= 0 || height <= 0) return null
  const aspect = width / height
  const baseSize = Math.min(TYPOGRAPHY_RULES.baseSize, TYPOGRAPHY_RULES.widthSize * aspect)
  const minSize = Math.min(TYPOGRAPHY_RULES.minSize, baseSize)
  const maxLines = aspect >= 1 ? 2 : 3
  const maxPlateWidth = aspect * (1 - TYPOGRAPHY_RULES.sideMargin * 2)
  const words = normalized.split(' ')

  const fitAt = (size: number): { lines: string[]; maxText: number } | null => {
    const maxText = maxPlateWidth - size * TYPOGRAPHY_RULES.padX * 2
    if (!(maxText > 0)) return null
    const lines = wrapWords(words, maxText, size, measureEm)
    const widest = Math.max(...lines.map((line) => measureEm(line) * size))
    if (widest > maxText + 1e-9) return null
    return { lines, maxText }
  }

  let chosenSize = minSize
  let chosenLines: string[] | null = null
  let chosenMaxText = 0
  const steps = Math.max(1, Math.round((baseSize - minSize) / 0.001))
  for (let i = 0; i <= steps; i++) {
    const size = baseSize - ((baseSize - minSize) * i) / steps
    const fit = fitAt(size)
    if (!fit || fit.lines.length > maxLines) continue
    chosenSize = size
    chosenLines = fit.lines
    chosenMaxText = fit.maxText
    break
  }
  if (!chosenLines) {
    chosenSize = minSize
    const fit = fitAt(minSize)
    if (!fit) return null
    chosenLines = fit.lines
    chosenMaxText = fit.maxText
  }

  // A long sentence at the legibility floor could otherwise push the plate off the bottom of the frame.
  // Below the floor we keep shrinking only for that overflow, so no words are ever clipped or ellipsized.
  const plateHeightAt = (size: number, lineCount: number): number =>
    lineCount * size * TYPOGRAPHY_FONT.cell + 2 * size * TYPOGRAPHY_RULES.padY
  const maxPlateHeight = 1 - TYPOGRAPHY_RULES.topMargin * 2
  if (plateHeightAt(chosenSize, chosenLines.length) > maxPlateHeight) {
    const floor = 0.0005
    for (let size = Math.max(floor, chosenSize - 0.0005); size >= floor; size = Math.max(floor, size - 0.0005)) {
      const fit = fitAt(size)
      if (fit && plateHeightAt(size, fit.lines.length) <= maxPlateHeight) {
        chosenSize = size
        chosenLines = fit.lines
        chosenMaxText = fit.maxText
        break
      }
      if (size === floor) break
    }
  }

  const lines =
    chosenLines.length > 1
      ? balanceLines(words, chosenMaxText, chosenSize, measureEm, chosenLines.length)
      : chosenLines
  const textWidth = Math.max(...lines.map((line) => measureEm(line) * chosenSize))
  const padX = chosenSize * TYPOGRAPHY_RULES.padX
  const padY = chosenSize * TYPOGRAPHY_RULES.padY
  const lineHeight = chosenSize * TYPOGRAPHY_FONT.cell
  const plateWidth = Math.min(maxPlateWidth, textWidth + padX * 2)
  const plateHeight = lines.length * lineHeight + padY * 2
  const plateX = (aspect - plateWidth) / 2
  const plateY = TYPOGRAPHY_RULES.topMargin
  const radius = Math.min(chosenSize * TYPOGRAPHY_RULES.radius, plateHeight / 2)
  return {
    text: normalized,
    lines,
    fontSize: chosenSize * height,
    lineHeight: lineHeight * height,
    padX: padX * height,
    padY: padY * height,
    radius: radius * height,
    plate: {
      x: plateX * height,
      y: plateY * height,
      width: plateWidth * height,
      height: plateHeight * height
    },
    centerX: width / 2,
    textTop: (plateY + padY) * height,
    textWidth: textWidth * height
  }
}
