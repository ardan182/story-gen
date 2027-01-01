import { CAMERA_PRESETS, MOTION_STRENGTHS, TRANSITIONS } from '@shared/motion'
import { LANGUAGES, SCENE_MAX_MS, categoryOf, clipCountFor } from '@shared/models'
import { estimateNarrationMs, needsVisual } from '@shared/script'
import { getStyle } from '@shared/styles'
import { plannedDisplayText } from '@shared/typography'
import type { CameraPresetId, Clip, MotionStrength, MusicPrompt, Project, ProjectBundle, ThumbnailIdea, ThumbnailKind, TransitionId } from '@shared/types'
import {
  MAX_CHARACTERS,
  applyScriptCharacters,
  applyVisuals,
  charactersOf,
  clipsOf,
  getBundle,
  getProject,
  seriesOverview,
  replaceScript,
  type SceneVisual
} from './repo'
import { generateJson } from './services/llm'
import { getDb } from './db'
import { commitScriptIfUnchanged, scriptSnapshot } from './script-guard'

const CAMERA_IDS = CAMERA_PRESETS.map((c) => c.id)
const STRENGTH_IDS = MOTION_STRENGTHS.map((m) => m.id)
const TRANSITION_IDS = TRANSITIONS.map((t) => t.id)

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')

/** Aturan gambar khusus tiap tema Narasi (id sama dengan Planet Story). */
function categoryVisualSystem(category: Project['category']): string {
  switch (category) {
    case 'tipografi':
      return 'Theme visual: typography explainer. Every scene picture is built around the selected 1–6-word phrase from its narration: the printed words on one physical printed carrier per scene — torn paper strip, newspaper/magazine clipping, typed label strip, old map fragment, sticky note, or stamp — are integrated into the room/situation scene at the edge or beside the main subject, about half the frame width, printed large, prominent, legible, tilted slightly like a collage cutout in muted sepia/brown paper tones with a strong historical documentary feel. Never block the middle of the scene suddenly. Characters, including stickmen, appear only as small supporting figures beside the carrier; they never cover the lettering or dominate the frame. The art style stays whatever the user selected, applied to characters and background only, never replacing the typography composition.'
    case 'sejarah':
      return 'Theme visual: history documentary. Every scene shows the era and place with era-accurate clothing, architecture, vehicles, and objects. Add small visible year labels on an object like a chalkboard, scroll edge, or framed plaque (not readable paragraphs). People wear period clothing for the era.'
    case 'pov':
      return 'Theme visual: POV story. The main person is seen from the OUTSIDE (medium shot or wider) — never as a first-person camera. Show the person doing one concrete action per scene; the environment proves the era and place.'
    case 'ensiklopedia':
      return 'Theme visual: nature encyclopedia. One animal or insect per scene, macro/cinematic framing (close-up, shallow depth of field), natural light, one concrete behaviour visible per scene.'
    case 'bisnis':
      return 'Theme visual: business breakdown. One host character visible in every scene reacting to the data. Simple charts, numbers and icons appear as large shapes in the scene — never full-screen readable paragraphs. One thought per scene.'
    default:
      return 'Theme visual: narrated story. One concrete moment per scene; place and era visible in background details.'
  }
}

/** Aturan penulisan khusus tiap tema Narasi (id sama dengan Planet Story). */
function categorySystem(category: Project['category']): string {
  switch (category) {
    case 'pov':
      return 'Theme: POV story. The title starts with "POV: Kamu ...". The viewer lives one person\'s life in the past, from birth to their end, told in the second person ("kamu" / "you") with real historical facts of the era. The film shows that person from the outside like a movie; "kamu" is a visible character in the pictures, never a first-person camera. Keep the era, place and technology accurate. Scenes are short: one action per scene, about 3 to 4 seconds.'
    case 'sejarah':
      return 'Theme: history documentary. Tell it in order with years, numbers, names and surprising facts, and allow a touch of dry humour. Every claim must be historically accurate; when the date is debated, say so plainly.'
    case 'tipografi':
      return 'Theme: short typographic explainer. Every scene makes one point in a short line, roughly 5 to 9 spoken words, and a 1–6-word excerpt from that line will be rendered as large lettering inside the picture. Start with a question or a bold claim, then back it up with two or three concrete reasons and close with a punchline.'
    case 'ensiklopedia':
      return 'Theme: nature encyclopedia. Pick one animal or insect species and tell one behaviour per scene, with accurate, verified facts. Write like a calm nature documentary narrator; no fantasy and no invented numbers. Each scene is one concrete activity of the animal.'
    case 'bisnis':
      return 'Theme: business breakdown. Explain how an everyday business really makes money, layer by layer, with simple illustrative numbers that add up. The narrator is casual and the on-screen host reacts in the pictures, so the host must be the first character in the cast and keep the same name and look. Scenes are short: one thought per scene, about 3 to 4 seconds.'
    default:
      return 'Theme: narrated story. A clear character and plot: legend, mystery, folk tale or a wrapped everyday story. Strong hook first, rising tension, a satisfying ending.'
  }
}

function seriesContext(project: Project): string {
  if (!project.seriesId || !project.episodeNumber) return ''
  const overview = seriesOverview(project.seriesId)
  const previous = overview.episodes.find((e) => e.episodeNumber === project.episodeNumber! - 1)
  return [
    `This is Episode ${project.episodeNumber} of the series "${overview.series.title}".`,
    `Series premise: ${overview.series.premise}`,
    previous?.notes.bible ? `Continuity bible (facts, cast, relationships, places — preserve all): ${previous.notes.bible}` : '',
    previous?.notes.summary ? `Previous episode summary: ${previous.notes.summary}` : '',
    previous?.notes.cliffhanger ? `Continue this cliffhanger: ${previous.notes.cliffhanger}` : '',
    previous ? 'Continue naturally from the prior episode. Keep all character names, identities, outfits, relationships and facts unchanged.' : 'Episode 1: introduce the core conflict and leave a compelling cliffhanger unless this is final.',
    project.seriesNotes?.final ? 'This is the FINAL episode: resolve the central conflict with a satisfying ending. Do not end on a cliffhanger.' : 'This is NOT the final episode: end with a clear cliffhanger that makes viewers want the next episode.'
  ].filter(Boolean).join('\n')
}

function languageOf(code: string): string {
  return LANGUAGES.find((l) => l.code === code)?.english ?? 'Indonesian'
}

// ---------- step 1 → 2: the script ----------

/** JSON Schema written to satisfy OpenAI strict mode (every property required, no extra keys) and Gemini. */
const SCRIPT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    title: { type: 'string', description: 'Short catchy video title in the target language, max 60 characters.' },
    characters: {
      type: 'array',
      description: 'Every named person who appears in the story or narration, main character first — including someone named in only one scene, and including a named true identity, disguise, alter ego or reveal name (for example a hidden villain revealed as another name) as its own entry. Only unnamed background extras are excluded. Empty for a video with no named people.',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          name: { type: 'string', description: 'The name used in this script (a plain personal name, not a role). Must fit the story setting and be varied: never a stock placeholder like Budi, Siti, Andi or Joko unless the synopsis itself names them.' },
          identity: {
            type: 'string',
            description:
              'English, who they are and what they look like WITHOUT clothing: species (write "human" for people), gender, age, height and build, skin tone, face, hair, permanent body traits. No clothing, no art-style words.'
          },
          outfit: {
            type: 'string',
            description:
              'English, the default outfit this character wears in most scenes: concrete garment types with explicit colors (\"navy running singlet, black running shorts, grey running shoes, black smartwatch on left wrist\"). It must fit the main activity of the story (sportswear for a running story, office wear for an office story). No vague words like casual, nice clothes, shirt or shorts alone. One signature accessory at most.'
          }
        },
        required: ['name', 'identity', 'outfit']
      }
    },
    scenes: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          title: { type: 'string', description: 'Short scene title in the target language.' },
          story: {
            type: 'string',
            description: 'What happens in this scene, one or two sentences in the target language, so the writer can check the plot.'
          },
          narration: {
            type: 'string',
            description: 'Voice-over for this scene in the target language, 12 to 20 spoken words (about 5 to 8 seconds spoken aloud), natural spoken rhythm. Never more than 24 words, that is 10 seconds. May contain one or two English vocal tags in angle brackets.'
          }
        },
        required: ['title', 'story', 'narration']
      }
    }
  },
  required: ['title', 'scenes']
}

interface ScriptPlan {
  title?: string
  characters?: { name?: string; identity?: string; outfit?: string }[]
  scenes?: { title?: string; story?: string; narration?: string }[]
}

/** Writes the scene-by-scene script (story and voice-over) that the user reviews before any visuals exist. */
export async function generateScript(projectId: string, seriesOutline?: string): Promise<ProjectBundle> {
  const project = getProject(projectId)
  if (seriesOutline && clipsOf(projectId).length) throw new Error('Episode sudah memiliki naskah; tidak ditimpa.')
  const snapshot = scriptSnapshot(getDb(), projectId)
  if (!project.synopsis.trim()) throw new Error('Tulis ide cerita atau sinopsis dulu.')
  const lang = languageOf(project.language)
  const cat = categoryOf(project.category)
  const count = clipCountFor(project.durationSec, cat.sceneSec)

  const system = [
    'You are a scriptwriter for faceless YouTube storytelling and explainer videos.',
    'You turn an idea into a sequence of short scenes. Each scene has one line of voice-over.',
    'The first scene is a strong hook. The story has a clear beginning, rising tension and a satisfying ending. The last scene can invite viewers to subscribe.',
    cat.id === 'tipografi'
      ? 'Every scene narration is one compact sentence, 5 to 9 spoken words, because a short 1–6-word phrase from it is rendered as large lettering inside the corresponding picture. Never add a second thought to a scene.'
      : `Every scene is one short line, ${cat.sceneSec <= 4 ? '8 to 14' : '12 to 20'} spoken words (about ${cat.sceneSec} seconds of speech, never over 24 words = 10 seconds). Write more scenes instead of a longer line: one image is drawn for each scene, so a scene that runs long wastes a picture.`,
    categorySystem(cat.id),
    seriesContext(project),
    'Keep facts accurate for history and science topics, and always call each character by the same name.',
    'Choose character names that fit the story: match the setting, region and era, and vary them from story to story. Never fall back to stock placeholder names (Budi, Siti, Andi, Joko, Amin, Ujang, Asep) unless the synopsis already uses them. When the synopsis gives a name, keep it exactly; when it does not, invent a fresh, natural name that belongs to the story.',
    project.seriesId ? 'Include every named person who appears in the story or narration in "characters" (main character first), even if they only appear in one scene or one line. The cast count follows the story — there is no fixed cap. A named true identity, disguise, alter ego or reveal name is a separate named entry whenever this episode names it in story or narration (for example if a villain is revealed to be someone else, list the revealed name too with its own look); do not merge two differently named identities into one entry. Unnamed background people stay extras and must not be listed here.' : `The cast is small: at most ${MAX_CHARACTERS} named people carry the story. Every person you name in the narration or story must be listed in "characters" (main character first); if you need more than ${MAX_CHARACTERS}, keep extra people unnamed (descriptive roles only). A named true identity or reveal name that appears in the story is its own entry when a slot is available. Unnamed background people are extras and are never listed as characters.`,
    'Give every character an outfit that matches what they actually do in the story: sportswear with colours for a running story, office clothes for an office story. Always name garment types and colours, never bare words like casual, shirt or shorts.', 
    'The narration is voiced by an expressive text-to-speech model. Where it helps the delivery, add a few English vocal tags in angle brackets inside the narration, such as <short pause>, <long pause>, <chuckles>, <sigh>, <gasp> or <whispers>. Use them sparingly, at most one or two per scene, and never other markup.',
    `Write everything in ${lang}, except the vocal tags, which stay in English.`
  ].join(' ')
  const known = charactersOf(projectId)
  const castLimit = project.seriesId ? Infinity : MAX_CHARACTERS
  const room = Math.max(0, castLimit - known.length)
  const prompt = [
    `Idea / synopsis:\n${project.synopsis}`,
    seriesOutline ? `Episode outline: ${seriesOutline}` : '',
    `Theme: ${cat.name} — ${cat.note}`,
    `Target video length: about ${project.durationSec} seconds.`,
    `Write exactly ${count} scenes, about ${Math.round(project.durationSec / count)} seconds of speech each (${cat.sceneSec <= 4 ? '8 to 14 words' : '12 to 20 words'}).`,
    known.length
      ? `Characters that already exist in this project — keep them, same name and same identity:\n${known
          .map((c) => `- ${c.name}: ${c.description}`)
          .join('\n')}`
      : 'This project has no characters yet.',
    room > 0
      ? project.seriesId ? 'List every named person in "characters", main character first, including any new named person this story mentions even once. A true identity, disguise, alter ego or reveal name mentioned in the story must be its own entry with its own identity and outfit, not merged into the disguise name. No fixed cap. Never mention a named person in the scenes without listing them in "characters".' : `Name at most ${MAX_CHARACTERS} named people in "characters", main character first. You may add up to ${room} new one${room === 1 ? '' : 's'} on top of the existing ones; never mention a named person who is not in this list. If a named true identity or reveal name appears, give it its own entry when room exists.`
      : `All ${MAX_CHARACTERS} character slots are taken by the existing characters: do not add new ones, and write the story with them.`
  ].join('\n\n')

  const plan = await generateJson<ScriptPlan>({ system, prompt, schema: SCRIPT_SCHEMA, name: 'script' })
  const scenes = (plan.scenes ?? []).filter((c) => str(c.narration) || str(c.story))
  if (!scenes.length) throw new Error('Model tidak menghasilkan adegan. Coba lagi atau pilih model lain di Pengaturan.')

  // One scene is one image, so a scene that runs past SCENE_MAX_MS wastes a picture and makes the video
  // uneven. Shorten only the lines that overshoot, once, then keep whatever comes back.
  const long = scenes
    .map((c, i) => ({ i, ms: estimateNarrationMs(str(c.narration)) }))
    .filter((s) => s.ms > SCENE_MAX_MS)
  if (long.length) {
    const fix = [
      prompt,
      'CORRECTIONS. These scenes are too long to speak in 10 seconds. Rewrite ONLY these scenes with the same plot, each narration 12 to 20 spoken words (never over 24), then return the FULL script again (all scenes, same order, unchanged elsewhere):',
      ...long.map((s) => `- Scene ${s.i + 1} (about ${Math.round(s.ms / 1000)} s): ${str(scenes[s.i].narration).slice(0, 200)}`)
    ].join('\n\n')
    const second = await generateJson<ScriptPlan>({ system, prompt: fix, schema: SCRIPT_SCHEMA, name: 'script' }).catch(() => null)
    const fresh = (second?.scenes ?? []).filter((c) => str(c.narration) || str(c.story))
    if (fresh.length === scenes.length) {
      for (const s of long) {
        const next = fresh[s.i]
        if (!next) continue
        if (str(next.title)) scenes[s.i].title = next.title
        if (str(next.story)) scenes[s.i].story = next.story
        if (str(next.narration)) scenes[s.i].narration = next.narration
      }
    }
  }

  const cast = (plan.characters ?? [])
    .filter((c) => str(c.name))
    .map((c) => ({ name: str(c.name), description: characterLook(c) }))

  // Safety pass: the script model sometimes forgets a named person it mentioned in one scene (a
  // one-scene ally/enemy). Ask a small focused pass for named people missing from the cast so they get
  // a sheet and can be attached to their clips; only do it when the cast still has room.
  if (project.seriesId || cast.length < MAX_CHARACTERS) {
    const extra = await discoverMissingNamedCast(scenes, cast)
    for (const c of extra) {
      if (project.seriesId || cast.length < MAX_CHARACTERS) cast.push(c)
    }
  }

  commitScriptIfUnchanged(getDb(), projectId, snapshot, () => {
  replaceScript(
    projectId,
    str(plan.title) || project.title,
    scenes.map((c, i) => ({
      title: str(c.title) || `Adegan ${i + 1}`,
      story: str(c.story),
      narration: str(c.narration),
      durationMs: estimateNarrationMs(str(c.narration))
    })),
    cast.map((c) => c.name)
  )
  // The cast is born with the script, so the storyboard already knows who is in it.
  applyScriptCharacters(projectId, cast, project.seriesId ? cast.length : MAX_CHARACTERS)
  if (project.seriesId) {
    const summary = scenes.map((c) => `${str(c.title)}: ${str(c.story || c.narration)}`).join(' ').slice(0, 1400)
    const cliffhanger = project.seriesNotes?.final ? '' : str(scenes.at(-1)?.story || scenes.at(-1)?.narration).slice(0, 500)
    const bible = cast.map((c) => `${c.name}: ${c.description}`).join('\n').slice(0, 2400)
    const notes = { ...(project.seriesNotes ?? { final: false, summary: '', cliffhanger: '', bible: '' }), summary, cliffhanger, bible }
    getDb().prepare('UPDATE projects SET series_json = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(notes), Date.now(), projectId)
  }
  if (seriesOutline) getDb().prepare('UPDATE projects SET script_completed = 1 WHERE id = ?').run(projectId)
  })
  return getBundle(projectId)
}

interface ExtraCastPlan {
  characters?: { name?: string; identity?: string; outfit?: string }[]
}

/** Finds named people mentioned in scene text who were left out of the script's characters array. */
async function discoverMissingNamedCast(
  scenes: { title?: unknown; story?: unknown; narration?: unknown }[],
  cast: { name: string; description: string }[]
): Promise<{ name: string; description: string }[]> {
  const known = new Set(cast.map((c) => c.name.trim().toLowerCase()))
  const text = scenes
    .map((c, i) => `Scene ${i + 1} — ${str(c.title)}\nStory: ${str(c.story)}\nNarration: ${str(c.narration)}`)
    .join('\n\n')
  const candidates = [
    ...new Set(
      [...text.matchAll(/\b[A-ZÀ-Ý][a-zà-ÿ]{2,}\b/g)]
        .map((m) => m[0])
        .filter((name) => !known.has(name.toLowerCase()))
    )
  ].slice(0, 40)
  const candidateNote = candidates.length
    ? `Capitalised names in the scenes that are not in the cast yet (classify which are named people): ${candidates.join(', ')}`
    : ''
  const schema = {
    type: 'object',
    additionalProperties: false,
    properties: {
      characters: {
        ...SCRIPT_SCHEMA.properties.characters,
        description:
          'Only named people mentioned in the scene text who are NOT in the existing cast. Include a person even if only one scene names them. A named true identity, disguise, alter ego or reveal name is a missing person even if the cast already has the disguise name — return it as its own entry with its own identity and outfit. Never repeat an existing name. Ignore places, titles, groups, and unnamed roles.'
      }
    },
    required: ['characters']
  }
  try {
    const plan = await generateJson<ExtraCastPlan>({
      system:
        'You audit the cast list of a video script. Find every person explicitly named in any scene story or narration who is missing from the cast. A person named in only one scene still counts. A named true identity, disguise, alter ego or reveal name is a MISSING named character whenever it appears in the scene text, even when the story reveals they are the same person as an existing cast member: for example, if the cast has Halbrand and a scene names Sauron, return Sauron as its own character with a Sauron identity and outfit (mention the link to Halbrand in the identity). Never drop an identity because the model knows it is an alias. Ignore places, titles, groups, and unnamed roles such as "the stranger", "the king" or "the messenger". Return only missing named people; empty only when every named identity in the scenes is already in the cast.',
      prompt: [
        cast.length
          ? `Existing cast (never repeat these names):\n${cast.map((c) => `- ${c.name}: ${c.description}`).join('\n')}`
          : 'Existing cast: none.',
        `Script scenes:\n${text}`,
        candidateNote,
        `Existing character names (lowercase): ${[...known].join(', ') || 'none'}`
      ]
        .filter(Boolean)
        .join('\n\n'),
      schema,
      name: 'extra-cast'
    })
    return (plan.characters ?? [])
      .filter((c) => str(c.name) && !known.has(str(c.name).toLowerCase()))
      .map((c) => ({ name: str(c.name), description: characterLook(c) }))
  } catch {
    return []
  }
}

// ---------- step 2 → 3: visuals for the reviewed script ----------

const VISUAL_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    world: {
      type: 'string',
      description:
        'One English sentence that fixes the world of the whole video: the place (planet, country, city), the era or year, the technology level and who the people are (for example "humans living in a pressurized colony on Mars around 2150"). Every setting below must agree with it.'
    },
    characters: {
      type: 'array',
      description: 'Every recurring character in the requested scenes, including the existing ones unchanged. Empty if there are none.',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          name: { type: 'string' },
          identity: {
            type: 'string',
            description:
              'English, what the character is and looks like WITHOUT clothing: species (write "human" for people), gender, age, height and build, skin tone, face, hair, permanent body traits. No clothing, no art-style words.'
          },
          outfit: {
            type: 'string',
            description:
              'English, the default outfit the character wears in MOST of their scenes: concrete garment types with explicit colors, chosen for the main activity of the story (sportswear for a running story, office wear for an office story, everyday indoor clothes only when the story is domestic, a spacesuit or armor only when most scenes need it). No vague words like casual, nice clothes, shirt or shorts alone. One signature accessory at most.'
          }
        },
        required: ['name', 'identity', 'outfit']
      }
    },
    scenes: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          scene: { type: 'integer', description: 'The scene number from the script.' },
          text: { type: 'string', description: 'For the Tipografi theme only: one contiguous phrase of 1–6 exact words copied from this scene narration, in the narration language, with wording unchanged and no paraphrase. This is the only text rendered inside the generated image. Empty for every other theme. Never repeat it in other fields.' },
          setting: {
            type: 'string',
            description:
              'English, self-contained: where and when, always naming the world explicitly (planet or country, era) even if the story makes it obvious, indoor or outdoor, 3 to 5 concrete props or architecture details that prove the world (for example a window showing the red Martian desert), lighting, time of day, color mood.'
          },
          action: {
            type: 'string',
            description:
              'English: the ONE moment shown. Every visible person with role, age, pose and expression, what they are doing, and the concrete visual evidence of what the narration says. Recurring characters by name plus a short role ("Leo, the colony doctor").'
          },
          wardrobe: {
            type: 'array',
            description: 'Clothing of every person visible in the image, including extras.',
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                name: { type: 'string', description: 'Character name, or a short label for an extra ("the teenager").' },
                source: {
                  type: 'string',
                  enum: ['reference', 'custom'],
                  description:
                    'reference = the recurring character wears their default outfit as on the reference sheet; custom = a different outfit for this scene (always custom for extras).'
                },
                outfit: { type: 'string', description: 'English. For custom: the full outfit with colors. For reference: a few words naming it.' }
              },
              required: ['name', 'source', 'outfit']
            }
          },
          framing: {
            type: 'string',
            description:
              'English: shot size, camera angle and composition, e.g. "medium full shot, eye level, the height chart fully visible". When a recurring character is the subject of the scene, their body must fill at least a quarter of the frame height so the face stays recognisable; save wide or group framing for scenes where no single character is the point.'
          },
          avoid: {
            type: 'string',
            description:
              'English, comma-separated: 3 to 6 things an image model is likely to get wrong for THIS scene, e.g. "Earth landscape, aliens, green skin, spacesuits indoors, helmets".'
          },
          characters: { type: 'array', items: { type: 'string' }, description: 'Names of recurring characters visible in the image.' },
          camera: { type: 'string', enum: CAMERA_IDS, description: 'Camera move over the still image that fits the scene mood.' },
          strength: {
            type: 'string',
            enum: STRENGTH_IDS,
            description: 'How strong the camera move is: halus (subtle, calm or emotional), sedang (medium), kuat (strong, action or big reveals).'
          },
          motion: {
            type: 'string',
            description:
              'English direction for animating this still image into a short AI video: what each character does (gesture, expression, small action), what moves in the environment (wind, fire, water, crowd, dust) and one simple camera move. One or two sentences, no dialogue, no on-screen text, never mention music or sound.'
          },
          transition: {
            type: 'string',
            enum: TRANSITION_IDS,
            description: 'Transition into the next scene: fade for calm or time passing, cut for fast action, slideleft for a change of place, zoomin for a dramatic reveal.'
          }
        },
        required: ['scene', 'text', 'setting', 'action', 'wardrobe', 'framing', 'avoid', 'characters', 'camera', 'strength', 'motion', 'transition']
      }
    }
  },
  required: ['world', 'characters', 'scenes']
}

type VisualScene = {
  scene?: number
  text?: string
  setting?: string
  action?: string
  wardrobe?: { name?: string; source?: string; outfit?: string }[]
  framing?: string
  avoid?: string
  characters?: string[]
  camera?: string
  strength?: string
  motion?: string
  transition?: string
}

interface VisualPlan {
  world?: string
  characters?: { name?: string; identity?: string; outfit?: string }[]
  scenes?: VisualScene[]
}

/** A character description for image prompts: body and face first, then the outfit shown on the reference sheet. */
function characterLook(c: { identity?: string; outfit?: string }): string {
  const who = str(c.identity).replace(/\.$/, '')
  const outfit = str(c.outfit).replace(/\.$/, '')
  return [who && `${who}.`, outfit && `Default outfit: ${outfit}.`].filter(Boolean).join(' ')
}

/**
 * The scene's image prompt as labelled lines the user can read and edit in the storyboard. The image
 * generator reads the Wardrobe and Avoid lines (see clipPrompt in generation.ts).
 */
/** Pulls the "Default outfit: ..." sentence out of a stored character description. */
function cardOutfit(description: string): string {
  const m = /Default outfit:\s*([^]+?)(?:\.\s|$)/i.exec(description ?? '')
  return (m?.[1] ?? '').trim()
}

function visualText(a: VisualScene, cast: Map<string, string> = new Map()): string {
  const wardrobe = (a.wardrobe ?? [])
    .filter((w) => str(w.name))
    // The Wardrobe line is for the recurring cast only; an extra that slips in is described by the Action.
    .filter((w) => cast.size === 0 || cast.has(str(w.name).toLowerCase()))
    .map((w) => {
      const card = cast.get(str(w.name).toLowerCase())
      return w.source === 'reference'
        ? `${str(w.name)} - default outfit from their character card, unchanged${card ? `: ${card}` : str(w.outfit) ? `: ${str(w.outfit)}` : ''}`
        : `${str(w.name)} - custom outfit for this scene only: ${str(w.outfit)}`
    })
  return [
    str(a.setting) && `Setting: ${str(a.setting)}`,
    str(a.action) && `Action: ${str(a.action)}`,
    wardrobe.length > 0 && `Wardrobe: ${wardrobe.join('; ')}`,
    str(a.framing) && `Framing: ${str(a.framing)}`,
    str(a.avoid) && `Avoid: ${str(a.avoid)}`
  ]
    .filter(Boolean)
    .join('\n')
}

/** Indonesian place words in the script mapped to the English words the setting must contain. */
const PLACE_WORDS: { inScript: RegExp; inSetting: string[] }[] = [
  { inScript: /\bkantor\b|\bkantoran\b|\brekan kerja\b|\brapat\b/gi, inSetting: ['office', 'meeting room', 'cubicle', 'workplace'] },
  { inScript: /\bruang kelas\b|\bkelas\b|\bsekolah\b|\bguru\b|\bmurid\b|\bsiswa\b/gi, inSetting: ['classroom', 'school'] },
  { inScript: /\bdapur\b|\bmasak\b|\bkompor\b/gi, inSetting: ['kitchen'] },
  { inScript: /\bkamar tidur\b|\bkamar\b|\btidur\b/gi, inSetting: ['bedroom'] },
  { inScript: /\bruang tamu\b|\bsalon\b|\bsof[a]?\b/gi, inSetting: ['living room'] },
  { inScript: /\brumah sakit\b|\bdokter\b|\bperawat\b|\bpasien\b/gi, inSetting: ['hospital', 'clinic'] },
  { inScript: /\bpasar\b|\bwarung\b|\bpedagang\b/gi, inSetting: ['market', 'stall', 'shop'] },
  { inScript: /\bkafe\b|\bkopi\b|\bcoffee shop\b/gi, inSetting: ['cafe', 'coffee shop'] },
  { inScript: /\brestoran\b|\brumah makan\b|\bmakan malam\b/gi, inSetting: ['restaurant'] },
  { inScript: /\btoko\b|\btoserba\b|\bmall\b/gi, inSetting: ['shop', 'store', 'mall'] },
  { inScript: /\bmasjid\b|\bmusholla\b/gi, inSetting: ['mosque'] },
  { inScript: /\bgereja\b/gi, inSetting: ['church'] },
  { inScript: /\bgudang\b|\bpabrik\b/gi, inSetting: ['warehouse', 'factory'] },
  { inScript: /\bkereta\b|\bstasiun\b/gi, inSetting: ['train', 'station'] },
  { inScript: /\bpesawat\b|\bbandara\b/gi, inSetting: ['airplane', 'airport'] },
  { inScript: /\bmobil\b|\bangkot\b|\bbus\b/gi, inSetting: ['car', 'bus', 'vehicle'] },
  { inScript: /\bpantai\b|\blaut\b/gi, inSetting: ['beach', 'sea', 'ocean'] },
  { inScript: /\bhutan\b|\bgunung\b|\bsawah\b/gi, inSetting: ['forest', 'mountain', 'field', 'rice'] },
  { inScript: /\bperpustakaan\b|\bbibliotek\b|\barsip\b/gi, inSetting: ['library', 'bookshelves', 'archive', 'manuscript'] },
  { inScript: /\bwhatsapp\b|\bgrup chat\b|\bgroup chat\b|\bchat\b|\bdm\b|\bemail\b|\be-mail\b|\binstagram\b|\btiktok\b|\bmedia sosial\b|\bsocial media\b|\bkomentar\b/gi, inSetting: ['phone', 'screen', 'chat', 'chat bubble', 'laptop'] }
]

/** Places the script clearly states, which the English setting must actually mention. */
function missingPlaces(scriptText: string, setting: string): string[] {
  const low = setting.toLowerCase()
  const out: string[] = []
  for (const p of PLACE_WORDS) {
    p.inScript.lastIndex = 0
    if (!p.inScript.test(scriptText)) continue
    if (p.inSetting.some((w) => low.includes(w))) continue
    out.push(p.inSetting[0])
  }
  return out
}

const PRE_MODERN_RE =
  /\b(middle-earth|middle earth|second age|first age|third age|ancient|kuno|kerajaan|kingdom|empire|kekaisaran|dinasti|dynasty|pedang|sword|parchment|gulungan|scroll|naskah|kastil|castle|penyihir|sihir|sorcerer|magic|naga|dragon|elf|elves|dwarf|dwarves|orc|orcs|raja|ratu|king|queen|prince|princess|viking|romawi|roman|mesir|egypt|samurai|shogun|abad|zaman dahulu|era kuno|fantasi|fantasy|mitologi|mythology|tolkien|tanah tengah|perpustakaan|library)\b/i
const MODERN_TECH_RE =
  /\b(smartphone|smart phone|mobile phone|phone screen|laptop|computer|tablet|virtual keyboard|chat app|messaging app|app interface|digital document|document reader app|web browser|email app|social media app|notification screen)\b/gi
const EXPLICIT_DIGITAL_RE =
  /\b(whatsapp|telegram|instagram|tiktok|facebook|twitter|email|e-mail|dm|smartphone|ponsel|hp|handphone|laptop|komputer|computer|tablet|layar|screen|chat|grup chat|group chat|komentar|comment|media sosial|social media|aplikasi|app)\b/i

/** Modern technology that contradicts a historical/fantasy world and was not requested by the script. */
function wrongEraModernTech(scriptText: string, world: string, visualPrompt: string): string[] {
  const main = visualPrompt.split(/\bAvoid:/i)[0] ?? visualPrompt
  const hits = [...new Set((main.match(MODERN_TECH_RE) ?? []).map((m) => m.toLowerCase()))]
  if (!hits.length) return []
  const context = `${scriptText} ${world} ${main}`
  if (!PRE_MODERN_RE.test(context)) return []
  if (EXPLICIT_DIGITAL_RE.test(scriptText)) return []
  return hits
}

/**
 * Designs one image per scene (plus camera move, transition and AI-video direction) from the reviewed
 * script. "missing" only covers scenes without a plan or whose story changed since; "all" redoes every scene.
 */
export async function generateVisuals(projectId: string, mode: 'missing' | 'all', onlyClipId?: string): Promise<ProjectBundle> {
  const project = getProject(projectId)
  const clips = clipsOf(projectId)
  if (!clips.length) throw new Error('Naskah masih kosong. Tambahkan adegan dulu.')
  const empty = clips.findIndex((c) => !c.story.trim() && !c.narration.trim())
  if (empty >= 0) throw new Error(`Adegan ${empty + 1} masih kosong. Isi alur atau narasinya dulu.`)
  const targets = clips
    .map((c, i) => ({ clip: c, n: i + 1 }))
    .filter((t) => (onlyClipId ? t.clip.id === onlyClipId : mode === 'all' || needsVisual(t.clip)))
  if (!targets.length) return getBundle(projectId)

  const known = charactersOf(projectId)
  const system = [
    'You are the storyboard artist for a faceless YouTube video. The script is final; you design the pictures.',
    'For each requested scene you describe ONE still image, choose the camera move and its strength over that image, the transition into the next scene, and write how the image would move if it is animated as an AI video.',
    'Rules for the image descriptions, which go to a text-to-image model that never sees the script:',
    '1. Every scene is self-contained. Always name the world (planet or country, era, technology) in the setting, even when the story makes it obvious, and add background details that prove it. Without this the model falls back to present-day Earth.',
    '2. Turn narration into a literal, showable moment. When the narration is a general statement ("after generations, children grow taller"), invent one concrete situation that shows it with visible evidence (a height chart, a comparison with an adult, an old photo), never a symbol or a vague mood.',
    '2a. ONLY when the story is explicitly about digital communication — a phone, chat, WhatsApp, DM, email, social media or comments shown on a screen — show it on a SCREEN: a close shot of a phone or laptop held by someone or resting on a desk, with chat bubbles and a keyboard visible but all text blurred and unreadable. In a historical, fantasy or pre-modern world (scrolls, parchment, kingdoms, Middle-earth, ancient eras), a message or secret note is a physical letter, scroll, sealed envelope or a courier/messenger — NEVER a phone, screen, laptop or chat app. Never show a chat as a crowd or a group of people talking, and never use the word "group" for people ("group" here only means a chat group).',
    '2b. Keep the place the same as the script says. If the story happens in an office, the setting must name that office interior (desks, computers, partitions, fluorescent lights, office windows); do not replace an indoor place with a street, a landscape or an outdoor scene unless the script moves there.',
    '3. Describe people plainly as humans. Do not use words an image model may read literally or as fantasy, such as Martian, alien, native, creature, mutant, hybrid or "-born", unless they really are not human; describe the difference concretely instead ("a human teenager, about 2.1 m tall, very slender, long limbs, normal human face").',
    '4. Clothing must suit the place and action: no spacesuits or helmets inside a pressurized room, a spacesuit outside on an airless surface, period clothing for history. A recurring character keeps their default outfit (source "reference") unless the scene needs something else; then use "custom" and describe the new outfit in full. Describe the clothing of every extra too.',
    `5. Keep every named character visually consistent: reuse the existing characters exactly as given (same name, identity and outfit) and add any named person mentioned in the scene who is missing from the cast. If a scene explicitly names a true identity, disguise, alter ego or reveal name (for example a hidden villain named Sauron), attach that named character from the cast; never silently substitute another character's name for an explicitly named different identity. The video has ${project.seriesId ? 'no fixed cap on named characters; cast follows the story' : `at most ${MAX_CHARACTERS} named characters in total`}; only unnamed background people are extras (figuran): describe them inside the scene's action, never name them in "characters" and NEVER add them to "wardrobe" — the Wardrobe array is only for the named/recurring characters.`,
    '5a. Wear the default outfit from the character card ONLY in scenes where the character does the same main activity as the story (a trail runner on a run). When a scene puts the character in another activity or role (the same runner teaching a class, at a wedding, sleeping, in the office, in the rain), the wardrobe entry MUST be source "custom" with the outfit that fits that scene, written with colours (e.g. light blue long-sleeve button-up shirt, dark trousers, black leather shoes). For an unchanged scene use source "reference" and copy the card outfit word for word.',
    '5b. Never describe clothes in "action" or "story". Action says what the person does and where they look; the outfit belongs in "wardrobe" only, so there is exactly one place that decides clothing.',
    project.category === 'tipografi'
      ? '5c. Ignore close-up framing for this theme: characters are small supporting figures placed beside the text carrier (see rule 6), never the focus of the frame.'
      : '5c. Frame for the face: when one recurring character carries the scene, use a medium, medium-close or close shot so their body fills at least a quarter of the frame height — a wide group composition shrinks the face until it stops looking like anyone.',
    project.category === 'tipografi'
      ? '6. Typography theme exception: for every scene, copy ONE contiguous phrase of 1–6 exact words from that scene narration into the "text" field, preserving the words and their order without paraphrasing. The image model will print only that phrase on one physical printed carrier per scene — vary the carrier from scene to scene (torn paper strip, newspaper/magazine clipping, old map fragment, typed label strip, sticky note, stamp) and mention the chosen carrier in the scene description so consecutive scenes do not repeat the same look. When the scene is about a place, region, or territory (a city, island, country, border, route), include a map or globe as a prop in the scene and you may choose the old map fragment carrier; when it is not about a place (a phone shop, a kitchen, a lab), do not add any map or globe. The carrier is integrated into the room/situation scene at the edge or beside the main subject, about half the frame width, printed large, prominent, legible, tilted slightly like a collage cutout — pinned/tape on a wall or board, on a desk, clipped, or held in a hand with matching perspective and light. Never block the middle of the scene suddenly; keep the subject and action visible. Characters (including stickmen) appear only as small supporting figures beside the carrier; they never cover the lettering or dominate the frame. Never add that phrase or any instruction label to the other fields.'
      : '6. No READABLE text in the image: signs, posters, book covers, documents and screens may appear but their text is blurred, out of focus or cut off. Small UI shapes (chat bubbles, keyboard, app icons) are allowed as long as no letter is legible. Vary shot sizes, angles and camera moves across scenes so the video never feels repetitive. Set "text" to an empty string for every scene.',
    'Write "world", "identity", "outfit", "setting", "action", "wardrobe", "framing", "avoid" and "motion" in English.',
    categoryVisualSystem(project.category),
  ].join('\n')
  const script = clips
    .map((c, i) => `Scene ${i + 1}: ${c.title}\nStory: ${c.story || '(none)'}\nNarration (${languageOf(project.language)}): ${c.narration || '(none)'}`)
    .join('\n\n')
  const prompt = [
    `Visual style: ${getStyle(project.styleId).name} — ${categoryVisualSystem(project.category)}.`,
    `Frame format: ${project.aspectRatio === '9:16' ? 'vertical 9:16' : 'horizontal 16:9'}.`,
    `Idea of the video: ${project.synopsis}`,
    known.length ? `Existing characters (keep them exactly):\n${known.map((c) => `- ${c.name}: ${c.description}`).join('\n')}` : 'There are no existing characters yet.',
    project.seriesId ? `Existing recurring characters: ${known.length}. You may add new recurring characters if the story needs them — no fixed cap. Do not repeat the existing ones in "characters".` : `Character budget: ${known.length} of ${MAX_CHARACTERS} recurring characters are already taken, so you may add ${Math.max(0, MAX_CHARACTERS - known.length)} more. Do not repeat the existing ones in "characters".`,
    `Full script:\n${script}`,
    `Write visuals for these scenes only: ${targets.map((t) => t.n).join(', ')}.`,
    `Allowed camera values: ${CAMERA_IDS.join(', ')}. Allowed strength values: ${STRENGTH_IDS.join(', ')}. Allowed transition values: ${TRANSITION_IDS.join(', ')}.`
  ].join('\n\n')

  const plan = await generateJson<VisualPlan>({ system, prompt, schema: VISUAL_SCHEMA, name: 'visuals' })
  const answers = (plan.scenes ?? []).filter((s) => str(s.setting) || str(s.action))
  if (!answers.length) throw new Error('Model tidak menghasilkan visual. Coba lagi atau pilih model lain di Pengaturan.')

  // Match answers to scenes by number; anything unnumbered fills the remaining targets in order.
  const byNumber = new Map<number, (typeof answers)[number]>()
  const loose: typeof answers = []
  for (const a of answers) {
    const n = Number(a.scene)
    if (Number.isInteger(n) && targets.some((t) => t.n === n) && !byNumber.has(n)) byNumber.set(n, a)
    else loose.push(a)
  }
  // name → outfit text, so every scene repeats the same clothes as the character card.
  const castOutfit = new Map(known.map((c) => [c.name.trim().toLowerCase(), cardOutfit(c.description)]))
  const updates: SceneVisual[] = []
  for (const t of targets) {
    const a = byNumber.get(t.n) ?? loose.shift()
    if (!a) continue
    updates.push(toSceneVisual(project.category, t.clip, a, castOutfit))
  }

  // Scene/setting check: when the script names a place (office, kitchen, chat) the setting must mention it.
  // One corrective pass for the scenes that missed, then accept whatever we have.
  const bad = targets
    .map((tg) => {
      const u = updates.find((x) => x.clipId === tg.clip.id)
      if (!u) return null
      const scriptText = `${tg.clip.title} ${tg.clip.story} ${tg.clip.narration}`
      const need = missingPlaces(scriptText, u.visualPrompt)
      const modern = wrongEraModernTech(scriptText, str(plan.world), u.visualPrompt)
      return need.length || modern.length ? { n: tg.n, need, modern } : null
    })
    .filter((x): x is { n: number; need: string[]; modern: string[] } => x !== null)
  if (bad.length) {
    const fix = [
      prompt,
      'CORRECTIONS. These scenes missed the place or the era the script describes. Rewrite ONLY these scenes:',
      ...bad.map(
        (b) =>
          `- Scene ${b.n}: ${[
            b.need.length ? `the setting must clearly be ${b.need.join(' / ')} with 3 to 5 concrete props that prove it` : '',
            b.modern.length
              ? `remove modern technology (${b.modern.join(', ')}); this is a pre-modern/fantasy world, so a message, note or secret must be shown as a physical letter, scroll, sealed envelope or courier, never a phone, screen, laptop or chat app`
              : ''
          ]
            .filter(Boolean)
            .join('; ')}.`
      )
    ].join('\n\n')
    const second = await generateJson<VisualPlan>({ system, prompt: fix, schema: VISUAL_SCHEMA, name: 'visuals' }).catch(
      () => null
    )
    const retried = (second?.scenes ?? []).filter((s) => str(s.setting) || str(s.action))
    for (const a of retried) {
      const n = Number(a.scene)
      const tg = targets.find((x) => x.n === n)
      if (!tg) continue
      const u = toSceneVisual(project.category, tg.clip, a, castOutfit)
      const i = updates.findIndex((x) => x.clipId === tg.clip.id)
      if (i >= 0) updates[i] = u
      else updates.push(u)
    }
  }

  // Hard cap: keep the existing cast, then the new names that appear in the most scenes; the rest of
  // the proposed cast silently becomes extras (applyVisuals ignores names it does not know).
  const existingKeys = new Set(known.map((c) => c.name.trim().toLowerCase()))
  const seenIn = new Map<string, number>()
  for (const v of updates) {
    for (const name of v.characterNames) {
      const key = name.trim().toLowerCase()
      seenIn.set(key, (seenIn.get(key) ?? 0) + 1)
    }
  }
  const proposed = (plan.characters ?? []).filter((c) => str(c.name))
  const kept = proposed.filter((c) => existingKeys.has(str(c.name).trim().toLowerCase()))
  const fresh = proposed
    .filter((c) => !existingKeys.has(str(c.name).trim().toLowerCase()))
    .sort((a, b) => (seenIn.get(str(b.name).trim().toLowerCase()) ?? 0) - (seenIn.get(str(a.name).trim().toLowerCase()) ?? 0))
    .slice(0, project.seriesId ? undefined : Math.max(0, MAX_CHARACTERS - known.length))

  applyVisuals(
    projectId,
    [...kept, ...fresh].map((c) => ({ name: str(c.name), description: characterLook(c) })),
    updates
  )
  return getBundle(projectId)
}

function toSceneVisual(
  category: Project['category'],
  clip: Clip,
  a: NonNullable<VisualPlan['scenes']>[number],
  cast?: Map<string, string>
): SceneVisual {
  const camera = str(a.camera) as CameraPresetId
  const strength = str(a.strength) as MotionStrength
  const transition = str(a.transition) as TransitionId
  return {
    clipId: clip.id,
    visualPrompt: visualText(a, cast),
    displayText: plannedDisplayText(category, a.text, clip.narration),
    characterNames: Array.isArray(a.characters) ? a.characters.filter((n): n is string => typeof n === 'string') : [],
    cameraPreset: CAMERA_IDS.includes(camera) ? camera : clip.cameraPreset,
    motionStrength: STRENGTH_IDS.includes(strength) ? strength : clip.motionStrength,
    videoPrompt: str(a.motion),
    transition: TRANSITION_IDS.includes(transition) ? transition : clip.transition
  }
}

// ---------- background music ----------

const MUSIC_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    title: { type: 'string', description: 'Short English track title, max 40 characters.' },
    style: {
      type: 'string',
      description:
        'Suno "Style of Music" field: 6 to 12 comma-separated English tags covering genre, mood, main instruments, tempo in BPM and "instrumental". Max 180 characters.'
    },
    exclude: { type: 'string', description: 'Suno "Exclude styles" field: comma-separated English tags to avoid, such as vocals or anything that would fight the voice-over. Max 80 characters.' },
    description: {
      type: 'string',
      description:
        'One English paragraph (50 to 90 words) for any text-to-music AI: genre, mood, instruments, tempo, how the energy moves from the opening to the ending, instrumental with no vocals, sits under a narrator, and the target length.'
    },
    reason: { type: 'string', description: 'One sentence in Indonesian telling the creator why this music suits the video.' }
  },
  required: ['title', 'style', 'exclude', 'description', 'reason']
}

/** A prompt for background music that suits the story, to paste into Suno or another music AI. */
export async function generateMusicPrompt(projectId: string): Promise<MusicPrompt> {
  const b = getBundle(projectId)
  const p = b.project
  const clips = b.clips
  if (!clips.some((c) => c.narration.trim() || c.story.trim()) && !p.synopsis.trim()) throw new Error('Naskah masih kosong.')
  const durationSec = Math.max(10, Math.round(clips.reduce((n, c) => n + c.durationMs, 0) / 1000) || p.durationSec)
  const style = getStyle(p.styleId)
  const system = [
    'You are a music supervisor for faceless YouTube storytelling videos.',
    'You pick background music that supports a voice-over without competing with it: instrumental, no vocals or choirs with words, clear space in the mid range where the voice sits.',
    'Match the setting and era of the story (for example gamelan or kendang colours for an old Javanese kingdom, orchestral for epic history, lo-fi for a calm explainer) and follow its emotional arc from the hook to the ending.',
    'Write the music fields in English, because music AIs understand English best. Never name real artists or copyrighted songs.'
  ].join(' ')
  const scenes = clips
    .map((c, i) => `${i + 1}. ${c.title}: ${c.story || c.narration}`.slice(0, 260))
    .join('\n')
  const prompt = [
    `Video title: ${p.title || '(untitled)'}`,
    `Idea: ${p.synopsis}`,
    `Visual style: ${style.name}.`,
    `Video length: about ${durationSec} seconds.`,
    `Scenes:\n${scenes}`
  ].join('\n\n')
  const r = await generateJson<Partial<MusicPrompt>>({ system, prompt, schema: MUSIC_SCHEMA, name: 'music' })
  const out: MusicPrompt = {
    title: str(r.title),
    style: str(r.style),
    exclude: str(r.exclude),
    description: str(r.description),
    reason: str(r.reason),
    durationSec
  }
  if (!out.style && !out.description) throw new Error('Model tidak menghasilkan prompt musik. Coba lagi.')
  return out
}

/** The headline options for a cover, suggested from the video script. */
export async function generateThumbnailIdea(projectId: string, kind: ThumbnailKind): Promise<ThumbnailIdea> {
  const b = getBundle(projectId)
  const p = b.project
  const k = (kind && ['tokoh','adegan','wajah','banding','misteri','lingkar','angka','poster'].includes(kind) ? kind : p.thumbnail.kind) as ThumbnailKind
  const storyText = (p.synopsis.trim() || b.clips.map((c) => c.story || c.narration).join(' '))
  if (!storyText.trim()) throw new Error('Tulis ide cerita atau susun naskahnya dulu.')

  const sideRule = p.aspectRatio === '9:16' ? 'In 9:16, "side" "left" puts the words in the top part and "right" in the bottom part.' : ''
  const kindWord: Record<string, string> = {
    tokoh: 'a single character, large, on a plain white background',
    adegan: 'the most dramatic moment of the story as one full scene',
    wajah: 'an extreme close-up of a shocked or frightened face',
    banding: 'two panels (before / after, then / now) side by side',
    misteri: 'a dark, mysterious scene with a figure in silhouette',
    lingkar: 'one full scene with one detail circled by a thick red circle',
    angka: 'one huge number from the story, with the person or thing it is about',
    poster: 'a cinematic movie poster of the story'
  }
  const printed = p.thumbnail.text.split('\n').map((s) => s.trim()).filter(Boolean)
  const printedLine = printed.length ? 'The words in the image must be: ' + printed.map((w) => '"' + w.replace(/[\\u0000-\\u001F]/g, '') + '"').join(', ') : ''
  const system2 = [
    'You design YouTube cover pictures for faceless storytelling channels that make people curious.',
    `This cover is ${kindWord[k]}.${sideRule}`,
    `The video is a ${storyText.slice(0, 400)}`,
    'Write the suggested headlines in the target language, uppercase, 2 to 4 words each, one short line or two short lines with a line break. Write the subject in English, because it is used as a picture prompt.'
  ].join('\n')
  const prompt2 = [
    `Video title: ${p.title || '(untitled)'}`,
    `Idea: ${storyText.slice(0, 1200)}`,
    b.characters.length ? `Recurring characters: ${b.characters.map((c) => c.name).join(', ')}` : '',
    `Scenes:\n${b.clips.map((c, i) => `${i + 1}. ${(c.story || c.narration).replace(/\s+/g, ' ')}`.slice(0, 200)).join('\n').slice(0, 9000)}`,
    printedLine
  ].filter(Boolean).join('\n\n')
  const idea = await generateJson<{ texts: string[]; subject?: string; side?: string }>({ system: system2, prompt: prompt2, schema: { type: 'object', additionalProperties: false, properties: { texts: { type: 'array', items: { type: 'string' } }, subject: { type: 'string' }, side: { type: 'string', enum: ['left','right'] } }, required: ['texts','subject','side'] }, name: 'thumbnail' })
  if (!idea?.texts?.length) throw new Error('Model tidak menghasilkan ide thumbnail. Coba lagi.')
  return {
    options: [...new Set(idea.texts.map((x) => x.trim().toUpperCase()).filter(Boolean))].slice(0, 3),
    subject: (idea.subject || storyText.slice(0, 400)).trim(),
    side: idea.side === 'right' ? 'right' : 'left'
  }
}
