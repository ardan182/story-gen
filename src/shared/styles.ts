export type StyleCategory = '2d' | '3d' | 'realistis'

export interface VisualStyle {
  id: string
  name: string
  category: StyleCategory
  niche: string
  /** Tile colors used for the picker until a real sample image exists. */
  swatch: string
  ink: string
  /** Appended to every image prompt in the project. Render medium only — never a location. */
  prompt: string
  /**
   * Optional outdoor flavour (light, sky, street furniture). Appended ONLY when the scene is outdoors,
   * so an office scene never turns into a street. Keep `prompt` free of places.
   */
  environment?: string
  /**
   * How characters look, shape only: species/build/face/limbs and the rendering of the figure.
   * NEVER mention clothing, poses or gaze here — clothes and poses come from the character card and the
   * scene, otherwise the style fights the reference sheet (a running story in jeans).
   * De-grade TEXTURE and lighting, never the likeness: when a reference sheet is supplied the face must
   * still be recognisable (same eyes, nose, mouth, hairline), only rendered in the style's resolution.
   */
  characterHint: string
  /**
   * Optional: rendering text used instead of `prompt` for the character reference sheet and the head
   * portrait. Needed when the scene rendering (a photo-real environment) would fight the plain light
   * neutral studio background those two need.
   */
  referencePrompt?: string
  /** Optional: the close-up sentence of the head portrait, when a realistic-face description does not apply. */
  portraitFocus?: string
}

export const STYLE_CATEGORIES: { id: StyleCategory | 'all'; label: string }[] = [
  { id: 'all', label: 'Semua' },
  { id: '2d', label: '2D' },
  { id: '3d', label: '3D' },
  { id: 'realistis', label: 'Realistis' }
]

export const NO_TEXT = 'No text, no letters, no captions, no watermark, no logo.'

export const VISUAL_STYLES: VisualStyle[] = [
  {
    id: 'stickman',
    name: 'Stickman berwarna',
    category: '2d',
    niche: 'Sejarah, kisah nyata',
    swatch: '#F2B266',
    ink: '#1F1D1A',
    prompt:
      '2D flat vector illustration frame for a YouTube storytelling video. Colorful, detailed flat background (never plain white). ALL characters are simple STICKMAN figures: thin black line bodies, arms and legs, plain round white heads with minimal cartoon faces (dot eyes, small eyebrows, simple mouth), no realistic anatomy. Each stickman wears only small costume pieces that match their role (hat, crown, sash, headcloth, props) while the stick body stays visible. Clean bold outlines, flat colors with light soft shading, every character in the same consistent stickman style, cinematic composition with depth. ' +
      NO_TEXT,
    characterHint: 'a stickman figure with a round white head and thin black line limbs, plain body shape only'
  },
  {
    id: 'flat',
    name: 'Kartun flat',
    category: '2d',
    niche: 'Sains, fakta, edukasi',
    swatch: '#8CCBE3',
    ink: '#1F1D1A',
    prompt:
      'Flat vector explainer illustration, bold geometric shapes, a limited harmonious color palette, clean lines, friendly cartoon characters with simple features, soft subtle grain texture, clear readable composition. ' +
      NO_TEXT,
    characterHint: 'a friendly flat vector cartoon figure with simple geometric features'
  },
  {
    id: 'whiteboard',
    name: 'Whiteboard doodle',
    category: '2d',
    niche: 'Tutorial, bisnis',
    swatch: '#FFFFFF',
    ink: '#1F1D1A',
    prompt:
      'Hand-drawn whiteboard doodle, black marker line art on a clean white board, one accent color used sparingly (red or blue), simple sketchy characters, arrows and small icons, like a whiteboard animation explainer. ' +
      NO_TEXT,
    characterHint: 'a simple hand-drawn marker doodle character'
  },
  {
    id: 'collage',
    name: 'Kolase kertas',
    category: '2d',
    niche: 'Dokumenter, jurnalisme',
    swatch: '#E9D8BA',
    ink: '#1F1D1A',
    prompt:
      'Paper cut-out collage, layered textured paper, vintage photo cutouts, halftone print textures, torn edges, soft shadows between paper layers, editorial documentary style. ' +
      NO_TEXT,
    characterHint: 'a paper cut-out collage figure built from textured paper layers'
  },
  {
    id: 'watercolor',
    name: 'Buku cerita cat air',
    category: '2d',
    niche: 'Dongeng anak, religi',
    swatch: '#CFE3B5',
    ink: '#1F1D1A',
    prompt:
      "Children's storybook watercolor illustration, soft washes on textured paper, warm pastel palette, cute expressive characters, whimsical and cozy mood. " +
      NO_TEXT,
    characterHint: 'a cute storybook watercolor character'
  },
  {
    id: 'anime',
    name: 'Anime',
    category: '2d',
    niche: 'Drama, motivasi, fiksi',
    swatch: '#F5C3CD',
    ink: '#1F1D1A',
    prompt:
      'High-quality anime film still, clean cel shading, expressive characters, detailed painted background, cinematic lighting and color. ' +
      NO_TEXT,
    characterHint: 'an anime figure with clean cel shading'
  },
  {
    id: 'noir',
    name: 'Komik noir',
    category: '2d',
    niche: 'Horor, true crime',
    swatch: '#2F3240',
    ink: '#FAF7F2',
    prompt:
      'Dark graphic-novel comic panel, heavy black ink shadows, high contrast, muted palette with a single accent color, dramatic angles, halftone texture, suspenseful mood. ' +
      NO_TEXT,
    characterHint: 'a graphic-novel figure drawn with heavy ink shadows'
  },
  {
    id: 'pixel',
    name: 'Pixel art',
    category: '2d',
    niche: 'Gaming, nostalgia',
    swatch: '#8FD694',
    ink: '#1F1D1A',
    prompt: 'Detailed 16-bit pixel art scene, crisp pixels, limited retro palette, video game aesthetic, no blur. ' + NO_TEXT,
    characterHint: 'a 16-bit pixel art character sprite'
  },
  {
    id: 'animation3d',
    name: 'Animasi 3D',
    category: '3d',
    niche: 'Fabel, keluarga, anak',
    swatch: '#FFD66B',
    ink: '#1F1D1A',
    prompt:
      '3D animated feature film render, stylized characters with big expressive faces, soft global illumination, subsurface scattering, vibrant colors, cinematic depth of field. ' +
      NO_TEXT,
    characterHint: 'a stylized 3D animated-film figure with an expressive face'
  },
  {
    id: 'clay',
    name: 'Claymation',
    category: '3d',
    niche: 'Komedi, cerita anak',
    swatch: '#F4A988',
    ink: '#1F1D1A',
    prompt:
      'Claymation stop-motion scene, handcrafted plasticine characters and miniature sets, visible fingerprints and clay texture, soft studio lighting. ' +
      NO_TEXT,
    characterHint: 'a handcrafted plasticine clay figure'
  },
  {
    id: 'lowpoly',
    name: 'Low-poly 3D',
    category: '3d',
    niche: 'Teknologi, sains',
    swatch: '#A7C7E7',
    ink: '#1F1D1A',
    prompt:
      'Low-poly 3D render, faceted geometric shapes, flat-shaded polygons, clean pastel colors, soft ambient lighting. ' + NO_TEXT,
    characterHint: 'a low-poly 3D figure with faceted shapes'
  },
  {
    id: 'npcgame',
    name: 'NPC Game',
    category: '3d',
    niche: 'Gaming, nostalgia, komedi',
    swatch: '#7C8F5A',
    ink: '#1F1D1A',
    prompt:
      'Screenshot from Grand Theft Auto: San Andreas on PlayStation 2 (Rockstar, 2004): PS2-era 3D graphics, 640x480 internal resolution upscaled, low-resolution hand-painted textures stretched over very few polygons, no anti-aliasing, hard polygon edges and jagged silhouettes, dithered colour banding, slight JPEG compression artifacts, flat vertex lighting with NO dynamic shadows (only a dark blob shadow under the feet), slightly smoggy warm haze, third-person game camera slightly above eye level. Rebuild the place named in the scene in that same PS2 game-engine look (walls, furniture, doors and props stay exactly as the scene describes, only their rendering style changes). Characters are Indonesian / Southeast Asian NPCs with boxy torsos, chunky fused-finger hands, in whatever pose and action the scene describes. IMPORTANT: the style lowers texture resolution and lighting realism, never the identity. When a reference image of the character is given, the face must stay the same person — same face shape, eyes, nose, mouth, eyebrows, hairline and skin tone as the reference, only drawn with PS2-era texture resolution. A blurry unrecognisable face is a failure. Must look exactly like an old PS2 game screenshot, not a clean modern render: no smooth shading, no depth of field, no cinematic lighting. ' +
      NO_TEXT,
    environment:
      'Outdoor flavour for open-air scenes only: smoggy orange-brown Los Santos haze, pale yellow sky, palm trees, low stucco houses, concrete sidewalks, wooden utility poles, chain-link fences, boxy 1990s parked cars.',
    characterHint:
      'an Indonesian NPC rendered like Grand Theft Auto: San Andreas on PS2: boxy low-poly body, painted-on face from a smeared 64px texture, blocky painted hair, chunky fused-finger hands, flat vertex lighting, PS2-era 640x480 game-asset look. Body and rendering only: the clothes come from the character card, the pose from the scene.'
  },
  {
    id: 'diorama',
    name: 'Diorama miniatur',
    category: '3d',
    niche: 'Sejarah, kota, perang',
    swatch: '#C9D9A6',
    ink: '#1F1D1A',
    prompt:
      'Tilt-shift miniature diorama, tiny detailed 3D figures and buildings, shallow depth of field, soft daylight, toy-like scale. ' +
      NO_TEXT,
    characterHint: 'a tiny detailed miniature figurine, figure only'
  },
  {
    id: 'stickmanreal',
    name: 'Stickman × Realistis',
    category: 'realistis',
    niche: 'Komedi',
    swatch: '#8B8F8A',
    ink: '#FAF7F2',
    prompt:
      'Real-world photograph as the setting: the location, background, props and lighting are photorealistic like a real camera photo (natural light, real textures, true perspective, subtle depth of field), while ALL characters are flat 2D hand-drawn STICKMAN figures composited into the photo: thin black line bodies, arms and legs, plain round white heads with minimal cartoon faces (dot eyes, small eyebrows, simple mouth), no realistic anatomy, flat 2D drawings with no 3D shading — never photorealistic humans. Each stickman wears only small costume pieces that match their role (hat, crown, sash, headcloth, props) while the stick body stays visible, and casts a soft subtle contact shadow on the ground so it sits in the scene. Clean bold outlines, every character in the same consistent stickman style, cinematic composition with depth. ' +
      NO_TEXT,
    characterHint: 'a flat 2D hand-drawn stickman figure with a round white head and thin black line limbs, composited into a real photograph',
    referencePrompt:
      'Flat 2D hand-drawn stickman character reference on a plain light neutral studio background (no room, no scenery, no photo backdrop): thin black line body, plain round white head, minimal cartoon face (dot eyes, small eyebrows, simple mouth), small costume pieces, clean bold outlines, flat colours, even neutral lighting. ' +
      NO_TEXT,
    portraitFocus:
      'Close-up of the stickman head filling most of the frame, round white head with a minimal cartoon face (dot eyes, small eyebrows, simple mouth), plus any costume hat or headcloth described above, plain light neutral background, even lighting. Keep it a flat 2D stickman drawing — never a realistic human face.'
  },
  {
    id: 'cinematic',
    name: 'Sinematik realistis',
    category: 'realistis',
    niche: 'Misteri, sejarah, drama',
    swatch: '#56607A',
    ink: '#FAF7F2',
    prompt:
      'Photorealistic cinematic film still, dramatic natural lighting, shallow depth of field, anamorphic lens look, rich color grading, subtle 35mm film grain. ' +
      NO_TEXT,
    characterHint: 'a photorealistic person, cinematic lighting'
  },
  {
    id: 'documentary',
    name: 'Foto dokumenter',
    category: 'realistis',
    niche: 'Fakta, berita, alam',
    swatch: '#8A9A7B',
    ink: '#FAF7F2',
    prompt:
      'Realistic documentary photograph, natural light, authentic details, candid composition, high detail, true-to-life colors. ' +
      NO_TEXT,
    characterHint: 'a realistic documentary portrait of a person'
  },
  {
    id: 'archival',
    name: 'Arsip sejarah',
    category: 'realistis',
    niche: 'Sejarah, perang, tokoh',
    swatch: '#B9A488',
    ink: '#1F1D1A',
    prompt:
      'Vintage archival photograph, faded sepia or black and white, film grain, light scratches and dust, historical documentary look. ' +
      NO_TEXT,
    characterHint: 'a person in a vintage archival sepia photograph'
  },
  {
    id: 'epic',
    name: 'Fantasi epik',
    category: 'realistis',
    niche: 'Mitologi, legenda',
    swatch: '#6C5B8E',
    ink: '#FAF7F2',
    prompt:
      'Epic realistic fantasy concept art, highly detailed, volumetric light, grand scale, painterly realism, cinematic composition. ' +
      NO_TEXT,
    characterHint: 'an epic realistic fantasy figure, concept-art rendering'
  }
]

export function getStyle(id: string): VisualStyle {
  return VISUAL_STYLES.find((s) => s.id === id) ?? VISUAL_STYLES[0]
}

// ============================================================================
// VIDEO PRODUCT CONSTANTS (added 1 Jan 2027)
// ============================================================================

export const PRODUCT_CATEGORIES = [
  { id: 'skincare', name: 'Skincare' },
  { id: 'makeup', name: 'Makeup' },
  { id: 'fashion', name: 'Fashion & Accessories' },
  { id: 'food', name: 'Food & Beverage' },
  { id: 'electronics', name: 'Electronics & Gadgets' },
  { id: 'home', name: 'Home & Living' },
  { id: 'health', name: 'Health & Fitness' },
  { id: 'books', name: 'Books & Stationery' },
  { id: 'toys', name: 'Toys & Hobbies' },
  { id: 'services', name: 'Services' },
  { id: 'other', name: 'Other' }
] as const

export const PRODUCT_SHOWCASE_STYLES = [
  {
    id: 'clean-white',
    name: 'Clean White Studio',
    prompt: 'White seamless background, soft shadow, professional studio lighting, product centered'
  },
  {
    id: 'lifestyle-natural',
    name: 'Lifestyle Natural',
    prompt: 'Natural setting with wooden table, greenery, soft natural light, lifestyle composition'
  },
  {
    id: 'flat-lay',
    name: 'Flat Lay Aesthetic',
    prompt: 'Bird\'s eye view, organized layout, aesthetic arrangement, flat lay photography'
  },
  {
    id: 'minimalist',
    name: 'Minimalist Modern',
    prompt: 'Clean composition, negative space, modern aesthetic, minimal elements'
  },
  {
    id: 'premium-luxury',
    name: 'Premium Luxury',
    prompt: 'Dark background, dramatic lighting, high-end luxury feel, sophisticated'
  },
  {
    id: 'ecommerce',
    name: 'E-commerce Standard',
    prompt: 'Pure white background, center product, online shop style, clean product photography'
  },
  {
    id: 'outdoor-bright',
    name: 'Outdoor Bright',
    prompt: 'Natural outdoor light, bright fresh vibe, outdoor setting, vibrant colors'
  },
  {
    id: 'warm-cozy',
    name: 'Warm Cozy',
    prompt: 'Warm tone, cozy setting with wood and soft textiles, comfortable atmosphere'
  },
  {
    id: 'tech-futuristic',
    name: 'Tech Futuristic',
    prompt: 'Gradient background, tech vibe, futuristic elements, modern technology aesthetic'
  },
  {
    id: 'pastel-soft',
    name: 'Pastel Soft',
    prompt: 'Pastel color palette, soft lighting, feminine gentle aesthetic'
  },
  {
    id: 'bold-vibrant',
    name: 'Bold Vibrant',
    prompt: 'Vibrant colors, energetic composition, bold eye-catching style'
  },
  {
    id: 'hands-in-use',
    name: 'Hands In Use',
    prompt: 'Product being used, hands demonstration, context of use, lifestyle demo'
  }
] as const

export const NARRATION_FORMATS = [
  { id: 'vo', name: 'Voice Over', description: 'Narasi tanpa orang, fokus produk' },
  { id: 'presenter', name: 'Presenter', description: 'Orang bicara ke kamera' },
  { id: 'dialog', name: 'Dialog', description: '2 orang ngobrol tentang produk' },
  { id: 'asmr', name: 'ASMR', description: 'Suara lembut, detail, minim musik' },
  { id: 'tutorial', name: 'Tutorial', description: 'Step-by-step demo cara pakai' },
  { id: 'review', name: 'Review Jujur', description: 'Testimonial personal' }
] as const

export const VIDEO_VISUAL_STYLES = [
  { id: 'selfie-mirror', name: 'Selfie Mirror', description: 'Rekam depan cermin, casual' },
  { id: 'unboxing', name: 'Unboxing', description: 'Tangan buka paket, reaction' },
  { id: 'ugc', name: 'UGC Style', description: 'Autentik, tidak terlalu rapi' },
  { id: 'product-hero', name: 'Product Hero', description: 'Produk fokus utama, clean' },
  { id: 'lifestyle', name: 'Lifestyle', description: 'Produk di setting sehari-hari' },
  { id: 'hands-demo', name: 'Hands Demo', description: 'Tangan demo cara pakai' },
  { id: 'close-up', name: 'Close-up Detail', description: 'Zoom tekstur/fitur' },
  { id: 'pov', name: 'POV', description: 'First person user' },
  { id: 'flat-lay', name: 'Flat Lay', description: 'Produk dari atas, aesthetic' },
  { id: 'split-screen', name: 'Split Screen', description: 'Before/after atau compare' },
  { id: 'faceless-unboxing', name: 'Faceless Unboxing', description: 'Tangan buka produk, aesthetic playful' }
] as const

export const BACKGROUND_CATEGORIES = [
  { id: 'indoor', name: 'Indoor' },
  { id: 'outdoor', name: 'Outdoor' },
  { id: 'studio', name: 'Studio' },
  { id: 'abstract', name: 'Abstract' },
  { id: 'custom', name: 'Custom' }
] as const

export const VOICE_CHARACTERISTICS = [
  { id: 'casual', name: 'Casual' },
  { id: 'profesional', name: 'Profesional' },
  { id: 'energik', name: 'Energik' },
  { id: 'tenang', name: 'Tenang' },
  { id: 'hangat', name: 'Hangat' },
  { id: 'authoritative', name: 'Authoritative' }
] as const

export const BACKGROUND_TEMPLATES = [
  { id: 'kamar-aesthetic', name: 'Kamar Aesthetic', category: 'indoor' as const },
  { id: 'meja-minimalis', name: 'Meja Minimalis Putih', category: 'indoor' as const },
  { id: 'studio-putih', name: 'Studio Putih Polos', category: 'studio' as const },
  { id: 'outdoor-taman', name: 'Outdoor/Taman', category: 'outdoor' as const },
  { id: 'cafe-resto', name: 'Cafe/Resto', category: 'indoor' as const },
  { id: 'kamar-mandi', name: 'Kamar Mandi Modern', category: 'indoor' as const },
  { id: 'kitchen-dapur', name: 'Kitchen/Dapur', category: 'indoor' as const },
  { id: 'bookshelf', name: 'Bookshelf Background', category: 'indoor' as const },
  { id: 'gradient', name: 'Gradient Solid Color', category: 'abstract' as const },
  { id: 'bedroom-cozy', name: 'Bedroom Cozy', category: 'indoor' as const }
] as const
