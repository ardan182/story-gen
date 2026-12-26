import assert from 'node:assert/strict'
import { buildClipPrompt } from '../src/main/clipPrompt'
import type { Character, Clip, Project } from '../src/shared/types'
import { isBakedTypographyStale, plannedDisplayText, typographyOverlayText } from '../src/shared/typography'

const NO_TEXT = 'No text, no letters, no captions, no watermark, no logo.'
const NO_OTHER_TEXT = 'No other readable text, no watermark, no logo.'
const LEGACY_MARKER = 'The app prints the scene sentence as a large banner across the top of this image.'

const narration = 'Tidak ada hujan yang turun di kota itu malam ini.'
const short = 'Tidak ada hujan'
const fallback = 'Tidak ada hujan yang turun di'

// Short TEKS: exact contiguous 1-6 words from cleaned narration, with deterministic fallback.
assert.equal(plannedDisplayText('tipografi', short, narration), short)
assert.equal(plannedDisplayText('tipografi', 'tidak ada hujan', narration), short)
assert.equal(plannedDisplayText('tipografi', '<whisper>Tidak ada hujan</whisper> yang turun di kota itu.', short), short)
assert.equal(plannedDisplayText('tipografi', '', narration), fallback)
assert.equal(plannedDisplayText('tipografi', 'Tidak ada hujan yang turun di kota', narration), fallback)
assert.equal(plannedDisplayText('tipografi', 'Hujan tidak turun', narration), fallback)
assert.equal(plannedDisplayText('tipografi', 'Tidak hujan', narration), fallback)
assert.equal(plannedDisplayText('tipografi', 'Nothing matches here', 'Hanya tiga kata saja'), 'Hanya tiga kata saja')
assert.equal(plannedDisplayText('story', short, narration), '')

const legacyAsset = {
  prompt: `A rainy street.\n\n${LEGACY_MARKER}\nLeave the top quarter calm.`,
  meta: {}
}
const bakedAsset = {
  prompt: 'A rainy street with legible integrated lettering.',
  meta: { bakedText: short }
}
const unrelatedAsset = { prompt: 'A rainy street at night, no lettering instructions.', meta: {} }

assert.equal(typographyOverlayText('tipografi', 'Tidak ada hujan', legacyAsset), short)
assert.equal(typographyOverlayText('tipografi', 'Tidak ada hujan', bakedAsset), null)
assert.equal(typographyOverlayText('tipografi', 'Tidak ada hujan', unrelatedAsset), null)
assert.equal(typographyOverlayText('story', 'Tidak ada hujan', legacyAsset), null)
assert.equal(isBakedTypographyStale(bakedAsset, short), false)
assert.equal(isBakedTypographyStale(bakedAsset, 'Hujan turun'), true)
assert.equal(isBakedTypographyStale(legacyAsset, short), false)

const project = {
  category: 'tipografi',
  styleId: 'stickman',
  aspectRatio: '16:9'
} as Project
const clip = {
  displayText: short,
  narration,
  visualPrompt: [
    'On-screen text (render exactly, large and bold): OLD LABEL',
    'Scene:',
    'Setting: A rainy street in Bandung at night, neon reflections on wet asphalt.',
    'Action: A tired commuter waits under a broken umbrella.',
    'Wardrobe: Rina - custom outfit for this scene only: yellow raincoat and black boots',
    'Framing: medium shot, eye level, subject slightly left of center.',
    'Avoid: text, letters, captions, extra fingers'
  ].join('\n')
} as Clip
const chars = [
  {
    id: 'c1',
    name: 'Rina',
    description: 'young commuter. Default outfit: blue jacket.'
  } as Character
]

const typographyPrompt = buildClipPrompt(project, clip, chars, [], 4000)
assert.ok(typographyPrompt.includes(`"${short}"`), 'quoted TEKS must appear in the prompt')
assert.ok(typographyPrompt.includes(NO_OTHER_TEXT), 'typography prompt must use the replacement text rule')
assert.ok(!typographyPrompt.includes(NO_TEXT), 'typography prompt must not keep the blanket NO_TEXT suffix')
assert.ok(!/text-free/i.test(typographyPrompt), 'typography prompt must not ask for a text-free image')
assert.ok(!/app (prints|draws)|banner|top quarter/i.test(typographyPrompt), 'typography prompt must not mention the old app banner')
assert.ok(!/\b(Scene|Setting|Action|Framing|Wardrobe|Avoid):/.test(typographyPrompt), 'prompt field labels must not leak')
assert.ok(!/On-screen text/i.test(typographyPrompt), 'legacy on-screen text line must be removed')
assert.ok(typographyPrompt.includes('STICKMAN figures'), 'selected Stickman style must be preserved')
assert.ok(typographyPrompt.includes('yellow raincoat'), 'wardrobe information must be preserved')
assert.ok(typographyPrompt.includes('extra fingers'), 'non-text avoid items must be preserved')
assert.ok(!/text, letters, captions/i.test(typographyPrompt), 'text avoid prohibitions must be removed for typography')
assert.ok(/do not reproduce these instructions/i.test(typographyPrompt), 'prompt must forbid reproducing instructions and labels')
assert.ok(/physical printed carrier/i.test(typographyPrompt), 'typography must request a physical printed carrier')
assert.ok(/torn paper strip|newspaper|map fragment|sticky note|stamp/i.test(typographyPrompt), 'typography must offer varied carrier options')
assert.ok(/one-third of the frame width/i.test(typographyPrompt), 'typography carrier must be about one-third of the frame width')
assert.ok(/pinned or taped/i.test(typographyPrompt), 'typography must attach the carrier to a real surface in the scene')
assert.ok(/perspective/i.test(typographyPrompt) && /cast shadow/i.test(typographyPrompt), 'typography must match scene perspective and shadow')
assert.ok(/only when this scene is about a place/i.test(typographyPrompt), 'typography must gate maps and globes to place scenes')
assert.ok(/never place a map or globe as a random prop/i.test(typographyPrompt), 'typography must forbid random map/globe props')
assert.ok(/Never block the middle/i.test(typographyPrompt), 'typography must forbid blocking the middle of the scene')
assert.ok(/small supporting/i.test(typographyPrompt), 'typography characters must be small supporting figures')
assert.ok(/never dominate the frame/i.test(typographyPrompt), 'typography characters must never dominate the frame')
assert.ok(/wall writing|graffiti|building sign/i.test(typographyPrompt), 'typography must forbid wall/graffiti/sign text')

const storyProject = { ...project, category: 'story' } as Project
const storyPrompt = buildClipPrompt(storyProject, clip, chars, [], 4000)
assert.ok(storyPrompt.includes(NO_TEXT), 'non-typography must retain the original NO_TEXT rule')
assert.ok(!storyPrompt.includes(NO_OTHER_TEXT), 'non-typography must not use the typography replacement rule')
assert.ok(!storyPrompt.includes(`"${short}"`), 'non-typography must not request the Tipografi TEKS')

const hugeClip = { ...clip, visualPrompt: `${clip.visualPrompt}\n${'extra setting detail '.repeat(400)}` } as Clip
const compact = buildClipPrompt(project, hugeClip, chars, [], 4000)
assert.ok(compact.length <= 4000, 'compact prompt should stay within the image prompt limit')
assert.ok(compact.includes(`"${short}"`), 'compact prompt must keep the quoted TEKS')
assert.ok(compact.includes(NO_OTHER_TEXT), 'compact prompt must keep the replacement rule')
assert.ok(!compact.includes(NO_TEXT), 'compact prompt must not restore NO_TEXT')
assert.ok(!/\b(Scene|Setting|Action|Framing|Wardrobe|Avoid):/.test(compact), 'compact prompt must not leak labels')

console.log('typography regression: ok')
