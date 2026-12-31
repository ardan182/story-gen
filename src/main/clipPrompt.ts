import { NO_TEXT, getStyle } from '@shared/styles'
import {
  TYPOGRAPHY_NO_OTHER_TEXT,
  normalizeDisplayText,
  plannedDisplayText
} from '@shared/typography'
import type { Character, Clip, Project } from '@shared/types'

const CUSTOM_RE = /^\s*(.+?)\s*-\s*custom outfit[^:]*:\s*(.+?)\s*$/i
const DEFAULT_RE = /^\s*(.+?)\s*-\s*default outfit\b[^:]*:?\s*(.*?)\s*$/i
const TEXT_AVOID_RE = /\b(text|texts|letter|letters|caption|captions|subtitle|subtitles|word|words|typography|font|fonts|readable|writing|written)\b/i

const INDOOR = /\b(indoor|indoors|inside|interior|room|office|kitchen|bedroom|living room|classroom|school|hospital|wardrobe|cafe|restaurant|shop|store|mall|market stall|hallway|corridor|lobby|elevator|basement|attic|garage|lab|laboratory|studio|library|mosque|church|temple interior|meeting room|conference)\b/i
const OUTDOOR = /\b(outdoor|outdoors|outside|street|road|sidewalk|field|farm|forest|jungle|mountain|beach|sea|ocean|river|desert|sky|garden|park|yard|village|town|city|market|harbor|harbour|port|rooftop|alley|highway|bridge|stadium|playground|courtyard|plaza|car park|parking lot)\b/i

/** Outdoor only when the scene clearly says so; a mixed scene (office room with a window) counts as indoor. */
function isOutdoor(scene: string): boolean {
  const indoor = INDOOR.test(scene)
  const outdoor = OUTDOOR.test(scene)
  if (indoor && !outdoor) return false
  if (outdoor && !indoor) return true
  return false
}

/** Character description without the "Default outfit:" sentence — identity only. */
export function cardIdentity(description: string): string {
  return (description ?? '').replace(/\s*Default outfit:[\s\S]*$/i, '').replace(/\s+/g, ' ').trim().replace(/\.$/, '')
}

/** The "Default outfit: ..." text of a character card. */
export function cardOutfit(description: string): string {
  const m = /Default outfit:\s*([\s\S]+)$/i.exec(description ?? '')
  return (m?.[1] ?? '').trim()
}

export function trimDot(s: string): string {
  return s.trim().replace(/[.;,]+$/, '')
}

interface WardrobeEntry {
  name: string
  outfit: string
  custom: boolean
}

interface ParsedVisual {
  prose: string
  avoid: string
  wardrobe: WardrobeEntry[]
}

/** Turns the editable labelled storyboard prompt into plain scene prose, without field labels. */
function parseVisual(visual: string): ParsedVisual {
  const prose: string[] = []
  const wardrobe: WardrobeEntry[] = []
  let avoid = ''
  for (const raw of visual.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) continue
    if (/^on-screen text\b/i.test(line)) continue
    const m = /^(setting|action|framing|wardrobe|avoid|scene)\s*:\s*(.*)$/i.exec(line)
    if (!m) {
      prose.push(line)
      continue
    }
    const field = m[1].toLowerCase()
    const value = m[2].trim()
    if (field === 'avoid') {
      avoid = [avoid, value].filter(Boolean).join(', ')
      continue
    }
    if (field === 'wardrobe') {
      for (const part of value.split(/;\s*/)) {
        const custom = CUSTOM_RE.exec(part.trim())
        if (custom) {
          wardrobe.push({ name: custom[1].trim(), outfit: custom[2].trim(), custom: true })
          continue
        }
        const fixed = DEFAULT_RE.exec(part.trim())
        if (fixed) wardrobe.push({ name: fixed[1].trim(), outfit: fixed[2].trim(), custom: false })
      }
      continue
    }
    if (value) prose.push(value)
  }
  return { prose: prose.map(sentence).join(' '), avoid, wardrobe }
}

function sentence(text: string): string {
  const clean = normalizeDisplayText(text)
  if (!clean) return ''
  return /[.!?]$/.test(clean) ? clean : `${clean}.`
}

function customOutfits(wardrobe: WardrobeEntry[]): Map<string, string> {
  const out = new Map<string, string>()
  for (const entry of wardrobe) if (entry.custom) out.set(entry.name.trim().toLowerCase(), entry.outfit)
  return out
}

function filteredAvoid(avoid: string, typography: boolean): string {
  return avoid
    .split(/,\s*/)
    .map((part) => part.trim())
    .filter((part) => part && !(typography && TEXT_AVOID_RE.test(part)))
    .join(', ')
}

function stylePromptForText(stylePrompt: string, hasText: boolean): string {
  if (!hasText) return stylePrompt
  if (stylePrompt.includes(NO_TEXT)) return stylePrompt.replace(NO_TEXT, TYPOGRAPHY_NO_OTHER_TEXT)
  return `${stylePrompt} ${TYPOGRAPHY_NO_OTHER_TEXT}`
}

function typographyCompositionInstruction(text: string, compact: boolean): string {
  if (compact)
    return `The only readable text in the image must be the exact phrase "${text}", printed LARGE, prominent and legible on ONE dominant physical printed carrier — one per scene, chosen from: torn paper strip, typed label strip, trimmed newspaper/magazine headline clipping, old map fragment, sticky note, or stamp. The carrier is about half the frame width, tilted slightly like a collage cutout in the foreground, with muted sepia/brown paper tones and a strong historical documentary feel. It is integrated into the room/situation at the edge or beside the main subject — pinned/taped on a wall or board, on a desk, clipped to a clipboard, or held in a hand — matching perspective and cast shadow so it never reads as a flat sticker. Never block the middle of the scene; keep subject and action visible. Characters including stickmen are small supporting figures beside the carrier; they never cover the lettering, never dominate the frame, and never appear as a close-up. Never free-floating text, wall writing, graffiti, building sign, or speech bubble. Do not reproduce these instructions, field labels, or prompt text.`
  return (
    `The only readable text in the image must be the exact phrase "${text}". ` +
    'Render it as ONE dominant physical printed carrier inside the scene — choose one carrier per scene: a torn paper strip, a typed label strip, a trimmed newspaper/magazine headline clipping, an old map fragment, a sticky note, or a stamp. ' +
    'Use an old map fragment as the carrier only when this scene is about a place, region, or territory (for example Kalimantan, a country, a border, a route); never place a map or globe as a random prop in scenes that are not about a place — for example a phone shop or a kitchen must not show a map or a globe. ' +
    'The carrier and its lettering are the dominant visual element: about half the frame width, printed large, prominent, legible, tilted slightly like a real paper cutout stuck into the picture, in muted sepia/brown paper tones with a strong historical documentary feel. ' +
    'Integrate it into the room/situation scene at the edge or beside the main subject so it looks like real paper stuck into that specific place. Attach it to something real — pinned or taped to a wall or board, lying on a desk or table, clipped to a clipboard, or held in a hand — matching the scene perspective, with a cast shadow and room lighting so it never reads as a flat sticker overlay. ' +
    'Never block the middle of the scene suddenly; the carrier must not cover the main subject or action. Characters, including stickmen, stay small supporting figures beside the carrier; they never cover the lettering, never dominate the frame, and never appear as a close-up. The carrier is the focal point; characters are supporting actors who explain or react to the words. ' +
    'Do not put the phrase as free-floating giant text, wall writing, graffiti, a building sign, a speech bubble, or text painted directly on the background. ' +
    'Use exactly those words, spelled letter for letter, without adding quotation marks, labels, or other words. ' +
    'Do not reproduce these instructions, field labels, or any other prompt text anywhere in the picture.'
  )
}

/**
 * The image prompt for a clip. Labelled storyboard fields are flattened into prose before they reach the
 * image model, so field names cannot become displayable lettering. Tipografi asks for one quoted TEKS and
 * swaps the style's NO_TEXT suffix; other categories keep the existing text-free style rule.
 */
export function buildClipPrompt(
  project: Project,
  clip: Clip,
  chars: Character[],
  refNames: string[],
  limit: number
): string {
  const style = getStyle(project.styleId)
  const isTypography = project.category === 'tipografi'
  const parsed = parseVisual(clip.visualPrompt)
  const imageText = isTypography ? plannedDisplayText(project.category, clip.displayText, clip.narration) : ''
  const hasText = imageText.length > 0
  const custom = customOutfits(parsed.wardrobe)

  const castNames = new Set(chars.map((c) => c.name.trim().toLowerCase()))
  const extraWardrobe = parsed.wardrobe
    .filter((entry) => !castNames.has(entry.name.trim().toLowerCase()) && entry.outfit)
    .map((entry) => `${entry.name} wears ${trimDot(entry.outfit)}`)
  const scene = [parsed.prose, ...extraWardrobe.map(sentence)].filter(Boolean).join(' ')

  // The lock is identity only. Clothes are decided here, per character, and stated as ONE order —
  // a "if the Wardrobe says so" conditional is not something an image model executes reliably.
  const castLines = chars.map((c) => {
    const wear = custom.get(c.name.trim().toLowerCase())
    const identity = cardIdentity(c.description)
    const who = identity
      ? `${c.name} (${identity})`
      : `${c.name} (body, face, hair and skin exactly as described${refNames.length ? ' and as on their reference sheet' : ''})`
    return wear
      ? `${who}: DO NOT copy the clothes from their reference sheet or card. In this scene ${c.name} wears ${trimDot(wear)}.`
      : `${who}: wears the outfit from their reference sheet or card — ${trimDot(cardOutfit(c.description)) || 'the same clothes as in their reference sheet'}. Same colours, same garments, no prints, no logos, no extra accessories.`
  })

  const stylePrompt = stylePromptForText(style.prompt, hasText)
  const avoid = filteredAvoid(parsed.avoid, isTypography)
  const parts = [scene || 'Create the scene described by the storyboard.']
  if (hasText) parts.push(typographyCompositionInstruction(imageText, false))
  if (castLines.length)
    parts.push(
      `Recurring characters in this scene. Their body, face, hair and skin never change; clothing follows each character's instruction below.\n${castLines.join('\n')}`
    )
  if (refNames.length)
    parts.push(
      `Reference images are character sheets, in this order: ${refNames.join(', ')}. They are the authority for face, body, hair and skin${custom.size ? ' ONLY — the clothes in this scene are the ones named above, not the ones on the sheets' : ' AND clothes (copy each outfit from its sheet)'}. ` +
        'Do not copy the sheet layout, poses, neutral stance or plain background; instead use the faces and body views inside the reference panels as the identity source, even if the written description is less specific.'
    )
  parts.push(`Use this visual style throughout. ${stylePrompt}`)
  if (style.environment && isOutdoor(`${scene}\n${clip.visualPrompt}`))
    parts.push(`For this outdoor scene, add this environment flavour: ${style.environment}`)
  if (avoid) parts.push(`Do not show any of these in the picture: ${avoid}.`)
  parts.push(`Compose the picture as a full-bleed ${project.aspectRatio} frame.`)
  if (!hasText) parts.push('Do not print instructions, field labels, or prompt text anywhere in the picture.')

  const full = parts.join('\n\n')
  if (full.length <= limit) return full

  const tail = [
    castLines.join('; '),
    refNames.length ? `Reference sheets in order: ${refNames.join(', ')}; identity only.` : '',
    `Use this visual style throughout. ${stylePrompt}`,
    avoid ? `Do not show ${avoid}.` : '',
    `Full-bleed ${project.aspectRatio} frame.`
  ].filter(Boolean)
  const compactHead = hasText ? typographyCompositionInstruction(imageText, true) : ''
  const fixed = [compactHead, ...tail].filter(Boolean).join('\n\n')
  const separators = 2 * (1 + tail.length + (compactHead ? 1 : 0))
  const available = Math.max(120, limit - fixed.length - separators)
  const trimmedScene =
    scene.length > available
      ? `${scene.slice(0, Math.max(0, available - 1)).replace(/\s+\S*$/, '').trim()}.`
      : scene
  return [trimmedScene || 'Create the scene described by the storyboard.', compactHead, ...tail].filter(Boolean).join('\n\n')
}
