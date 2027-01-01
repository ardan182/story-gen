import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Film,
  Image as ImageIcon,
  ImagePlus,
  MoreHorizontal,
  Move,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Volume2
} from 'lucide-react'
import { CAMERA_PRESETS, MOTION_STRENGTHS, cameraAt, cameraCss } from '@shared/motion'
import { needsVisual } from '@shared/script'
import { geminiVoiceName, geminiVoiceTone } from '@shared/models'
import { isBakedTypographyStale, typographyOverlayText } from '@shared/typography'
import type { Asset, Clip, Thumbnail, ThumbnailKind } from '@shared/types'
import { AutoTextarea } from '../../components/AutoTextarea'
import { CharacterAvatar } from '../../components/CharacterAvatar'
import { ClipVisual } from '../../components/ClipVisual'
import { SceneHeadline } from '../../components/SceneHeadline'
import { Badge, Button, Chip, IconButton, Menu, Progress, Segmented, confirmDialog, cx, inputCls } from '../../components/ui'
import { clipNumber, errorText, mmss, secLabel } from '../../lib/format'
import { useNarration } from '../../lib/useNarration'
import { useApp } from '../../store/app'
import { isRunning, jobFor, useProject } from '../../store/project'
import { CharacterModal } from './CharacterModal'

function useAudio(): { play: (url: string) => void; stop: () => void; playing: string | null } {
  const ref = useRef<HTMLAudioElement | null>(null)
  const [playing, setPlaying] = useState<string | null>(null)
  useEffect(() => () => ref.current?.pause(), [])
  return {
    playing,
    play: (url) => {
      ref.current?.pause()
      const a = new Audio(url)
      a.onended = () => setPlaying(null)
      ref.current = a
      void a.play()
      setPlaying(url)
    },
    stop: () => {
      ref.current?.pause()
      setPlaying(null)
    }
  }
}

/** Loops the camera move over the clip image, so a picked move is visible right away without rendering. */
function MotionPreview({
  image,
  clip,
  controlsAtBottom,
  children
}: {
  image: Asset
  clip: Clip
  controlsAtBottom?: boolean
  children?: ReactNode
}) {
  const img = useRef<HTMLImageElement>(null)
  const [playing, setPlaying] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const mounted = useRef(false)

  // Picking another move or strength starts the preview again, even after a pause.
  useEffect(() => {
    if (mounted.current) setPlaying(true)
    mounted.current = true
  }, [clip.cameraPreset, clip.motionStrength])

  useEffect(() => {
    const el = img.current
    if (!el) return
    if (!playing) {
      el.style.transform = ''
      return
    }
    const dur = Math.max(1, clip.durationMs / 1000)
    const t0 = performance.now()
    let raf = 0
    const tick = (): void => {
      // One pass of the move, a short hold on its last frame, then again.
      const t = Math.min(((performance.now() - t0) / 1000) % (dur + 0.6), dur)
      el.style.transform = cameraCss(cameraAt(clip.cameraPreset, clip.motionStrength, t / dur, t))
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing, clip.cameraPreset, clip.motionStrength, clip.durationMs, image.id])

  return (
    <>
      <img ref={img} src={image.url} alt="" draggable={false} className="absolute inset-0 size-full object-cover will-change-transform" />
      {children}
      <button
        type="button"
        aria-pressed={playing}
        onClick={() => setPlaying(!playing)}
        className={cx(
          'absolute right-2.5 inline-flex h-8 items-center gap-1.5 rounded-full bg-ink/80 px-3 text-xs font-medium text-paper hover:bg-ink',
          // Keep the preview toggle away from the Tipografi banner at the top.
          controlsAtBottom ? 'bottom-2.5' : 'top-2.5'
        )}
      >
        {playing ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
        {playing ? 'Jeda pratinjau' : 'Putar pratinjau'}
      </button>
    </>
  )
}

const THUMB_KINDS: { id: ThumbnailKind; label: string }[] = [
  { id: 'adegan', label: 'Adegan dramatis' },
  { id: 'wajah', label: 'Wajah kaget' },
  { id: 'tokoh', label: 'Tanpa teks (satu tokoh)' },
  { id: 'banding', label: 'Dulu vs sekarang' },
  { id: 'misteri', label: 'Siluet misteri' },
  { id: 'lingkar', label: 'Lingkaran merah' },
  { id: 'angka', label: 'Angka besar' },
  { id: 'poster', label: 'Poster film' }
]

/** The cover (YouTube thumbnail): editable fields on the right, the picture is burned in by Canvas. */
function ThumbPanel() {
  const { project, clips, assets, jobs, updateProject, flush } = useProject()
  const { toast } = useApp()
  const [ideas, setIdeas] = useState<string[] | null>(null)
  const [ideaBusy, setIdeaBusy] = useState(false)
  if (!project) return null
  const t = project.thumbnail
  const image = project.thumbnailAssetId ? assets[project.thumbnailAssetId] : null
  const job = jobFor(jobs, 'thumbnail', {})
  const running = isRunning(job)
  const failed = job?.status === 'failed' && !image
  const status = image ? { label: 'Siap', tone: 'ok' as const } : running ? { label: 'Proses', tone: 'warn' as const } : failed ? { label: 'Gagal', tone: 'bad' as const } : { label: 'Draf', tone: 'draft' as const }
  const portrait = project.aspectRatio === '9:16'
  const aspect = portrait ? 'aspect-[9/16] h-[min(300px,40vh)] mx-auto' : 'aspect-video h-[min(282px,36vh)] max-w-full mx-auto'
  const set = (patch: Partial<Thumbnail>): void => updateProject({ thumbnail: { ...t, ...patch } })
  const needText = t.kind !== 'tokoh' && !t.text.trim()
  const clipPics = clips.filter((c) => c.imageAssetId)

  const aiIdea = async (): Promise<void> => {
    setIdeaBusy(true)
    try {
      await flush()
      const r = await window.api.story.thumbnailIdea(project.id, t.kind)
      setIdeas(r.options)
      if (r.subject.trim()) set({ subject: r.subject })
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setIdeaBusy(false)
    }
  }

  const run = async (fn: () => Promise<unknown>): Promise<void> => {
    try {
      await flush()
      await fn()
    } catch (e) {
      toast('error', errorText(e))
    }
  }

  return (
    <aside className="flex min-h-0 min-w-0 flex-col overflow-hidden border-l border-line bg-surface">
      <div className="flex h-16 shrink-0 items-center gap-2.5 border-b border-line pl-5 pr-4">
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="font-mono text-xs text-muted">Sampul · Cover {project.aspectRatio}</span>
          <span className="truncate font-display text-[19px] font-bold">Thumbnail</span>
        </div>
        <Badge tone={status.tone}>{status.label}</Badge>
      </div>

      <div className="shrink-0 border-b border-line px-5 pb-3.5 pt-4">
        <div className={cx('relative max-w-full overflow-hidden rounded-xl border-[1.5px] border-ink bg-paper', aspect)}>
          {image ? (
            <img src={image.url} alt="" className="size-full object-cover" draggable={false} />
          ) : (
            <div className="absolute inset-2 flex flex-col items-center justify-center gap-1.5 rounded-[10px] border-[1.5px] border-dashed border-line-3 text-muted">
              <ImageIcon className="size-7" strokeWidth={1.6} />
              <span className="text-sm">Belum ada gambar</span>
            </div>
          )}
          {running && (
            <div className={cx('absolute inset-0 flex flex-col items-center justify-center gap-2', image ? 'bg-paper/80 backdrop-blur-[3px]' : 'bg-paper')}>
              <span className="text-[13px] font-semibold text-sun-ink">
                {job!.status === 'queued' ? 'Menunggu antrean…' : `${job!.message ?? 'Memproses'}… ${Math.round(job!.progress * 100)}%`}
              </span>
              <Progress value={job!.progress} className="w-3/5" />
            </div>
          )}
        </div>
        {failed && job?.error && (
          <p className="mt-2 rounded-lg bg-bad-soft px-2.5 py-2 text-[12.5px] leading-snug text-bad-ink">{job.error}</p>
        )}
      </div>

      <div className="scroll-thin flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-4">
        <div className="flex flex-wrap gap-2">
          <Button
            variant="accent"
            size="sm"
            icon={<Sparkles className="size-4" />}
            loading={running}
            disabled={needText}
            title={needText ? 'Isi teks headline dulu di bawah.' : 'Gambar dibuat di Canvas Gemini; teks headline ikut dicetak di gambar.'}
            onClick={() => void run(() => window.api.generate.thumbnail(project.id))}
          >
            {image ? 'Buat ulang' : 'Buat thumbnail'}
          </Button>
          <Button size="sm" icon={<ImagePlus className="size-4" />} onClick={() => void run(() => window.api.thumbnails.setFromFile(project.id))}>
            Unggah gambar
          </Button>
          {clipPics.length > 0 && (
            <Menu
              trigger={(open) => (
                <Button size="sm" icon={<Film className="size-4" />} onClick={open}>
                  Pakai gambar klip
                </Button>
              )}
              items={clipPics.slice(0, 20).map((c, i) => ({
                label: `${clipNumber(clips.indexOf(c))} · ${c.title || `Adegan ${i + 1}`}`,
                run: () => void run(() => window.api.thumbnails.useClip(project.id, c.id))
              }))}
            />
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold">Jenis thumbnail</span>
          <select
            value={t.kind}
            onChange={(e) => set({ kind: e.target.value as ThumbnailKind })}
            className={cx(inputCls, 'h-10 text-sm')}
          >
            {THUMB_KINDS.map((k) => (
              <option key={k.id} value={k.id}>
                {k.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold">Teks headline</span>
            <div className="flex-1" />
            {t.kind !== 'tokoh' && (
              <Button size="sm" variant="secondary" icon={<Sparkles className="size-3.5" />} loading={ideaBusy} onClick={() => void aiIdea()}>
                Ide dari AI
              </Button>
            )}
          </div>
          {ideas && ideas.length > 0 && (
            <div className="flex flex-col gap-1 rounded-xl border border-line-2 bg-paper p-1.5">
              {ideas.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => {
                    set({ text: s })
                    setIdeas(null)
                  }}
                  className="rounded-lg px-2.5 py-1.5 text-left text-[12.5px] font-semibold uppercase leading-snug hover:bg-surface"
                >
                  {s.replace(/\n/g, ' / ')}
                </button>
              ))}
              <button type="button" onClick={() => setIdeas(null)} className="px-2.5 py-1 text-left text-[11.5px] text-muted hover:text-ink">
                Tutup
              </button>
            </div>
          )}
          <AutoTextarea
            minRows={2}
            value={t.text}
            disabled={t.kind === 'tokoh'}
            onChange={(e) => set({ text: e.target.value })}
            aria-label="Teks headline thumbnail"
            placeholder={t.kind === 'banding' ? 'SEBELUM | SESUDAH' : 'KALIMAT PENDEK\nBARIS KEDUA'}
            className={cx(inputCls, 'py-2.5 text-[13px] leading-relaxed uppercase')}
          />
          <span className="text-[12.5px] text-muted">
            {t.kind === 'tokoh'
              ? 'Jenis ini tanpa kata-kata di gambar.'
              : t.kind === 'banding'
                ? 'Tulis "kiri | kanan" dipisah garis tegak.'
                : 'Satu baris = satu baris huruf. Baris terakhir diberi warna kuning. Teks dicetak langsung di gambar; kalau meleset, klik Buat ulang.'}
          </span>
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold">Yang ditampilkan</span>
          <AutoTextarea
            minRows={2}
            value={t.subject}
            onChange={(e) => set({ subject: e.target.value })}
            aria-label="Isi gambar thumbnail"
            placeholder="Kosongkan untuk memakai sinopsis cerita."
            className={cx(inputCls, 'py-2.5 text-[13px] leading-relaxed')}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold">Posisi teks</span>
          <Segmented
            size="sm"
            value={t.side}
            options={[
              { id: 'left', label: portrait ? 'Atas' : 'Kiri' },
              { id: 'right', label: portrait ? 'Bawah' : 'Kanan' }
            ]}
            onChange={(v) => set({ side: v })}
          />
        </div>
      </div>
    </aside>
  )
}

function ClipPanel({ clip, index, total }: { clip: Clip; index: number; total: number }) {
  const { project, clips, characters, assets, jobs, updateClip, removeClip, moveClip, addClip, select, flush, load } = useProject()
  const { toast } = useApp()
  const audio = useAudio()
  const [editPrompt, setEditPrompt] = useState(false)
  const [planning, setPlanning] = useState(false)
  if (!project) return null

  const image = clip.imageAssetId ? assets[clip.imageAssetId] : null
  const video = clip.videoAssetId ? assets[clip.videoAssetId] : null
  const voice = clip.audioAssetId ? assets[clip.audioAssetId] : null
  const legacyTypographyText = typographyOverlayText(project.category, clip.displayText, image)
  const staleBakedImage = isBakedTypographyStale(image, clip.displayText)
  const bakedText = typeof image?.meta.bakedText === 'string' ? image.meta.bakedText : null
  const typographyWords = clip.displayText.trim() ? clip.displayText.trim().split(/\s+/).length : 0
  const imageJob = jobFor(jobs, 'image', { clipId: clip.id })
  const narration = useNarration()
  const videoJob = jobFor(jobs, 'video', { clipId: clip.id })
  const versions = Object.values(assets)
    .filter((a) => a.clipId === clip.id && a.kind === 'image')
    .sort((a, b) => a.createdAt - b.createdAt)
  const start = clips.slice(0, index).reduce((n, c) => n + c.durationMs, 0)
  const narrationChanged = !!voice && (voice.prompt ?? '').trim() !== clip.narration.trim()
  const voiceName =
    project.ttsProvider === 'gemini'
      ? `${geminiVoiceName(project.ttsVoice)} · ${geminiVoiceTone(project.ttsVoice) ?? 'Gemini'}`
      : 'ElevenLabs'

  const run = async (fn: () => Promise<unknown>): Promise<void> => {
    try {
      await flush()
      await fn()
    } catch (e) {
      toast('error', errorText(e))
    }
  }

  // A clip without a visual prompt cannot be drawn; plan the storyboard first.
  const planVisuals = async (): Promise<void> => {
    if (!project) return
    setPlanning(true)
    try {
      await flush()
      load(await window.api.story.visuals(project.id, 'missing'))
      toast('success', 'Visual adegan sudah disusun.')
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setPlanning(false)
    }
  }

  const remove = async (): Promise<void> => {
    const ok = await confirmDialog({
      title: `Hapus klip ${clipNumber(index)}?`,
      body: 'Klip beserta tautan gambar, video, dan suaranya akan dilepas dari storyboard.',
      confirm: 'Hapus klip',
      danger: true
    })
    if (ok) removeClip(clip.id)
  }

  // Capped by window height, so the settings under the fixed preview keep enough room.
  const aspect = project.aspectRatio === '9:16' ? 'aspect-[9/16] h-[min(300px,40vh)] mx-auto' : 'aspect-video h-[min(282px,36vh)] max-w-full mx-auto'

  return (
    <aside className="flex min-h-0 min-w-0 flex-col overflow-hidden border-l border-line bg-surface">
      <div className="flex h-16 shrink-0 items-center gap-2.5 border-b border-line pl-5 pr-4">
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="font-mono text-xs text-muted">
            Klip {clipNumber(index)} · {mmss(start)} – {mmss(start + clip.durationMs)}
          </span>
          <input
            value={clip.title}
            onChange={(e) => updateClip(clip.id, { title: e.target.value })}
            aria-label="Judul klip"
            className="-ml-1 rounded-md bg-transparent px-1 font-display text-[19px] font-bold outline-none hover:bg-sand focus:bg-sand"
          />
        </div>
        <IconButton label="Klip sebelumnya" size={38} disabled={index === 0} onClick={() => select(clips[index - 1].id)}>
          <ChevronLeft className="size-4" />
        </IconButton>
        <IconButton label="Klip berikutnya" size={38} disabled={index === total - 1} onClick={() => select(clips[index + 1].id)}>
          <ChevronRight className="size-4" />
        </IconButton>
        <Menu
          trigger={(open) => (
            <IconButton label="Opsi klip" size={38} onClick={open}>
              <MoreHorizontal className="size-4" />
            </IconButton>
          )}
          items={[
            { label: 'Geser ke kiri', icon: <ArrowLeft className="size-4" />, run: () => moveClip(clip.id, -1) },
            { label: 'Geser ke kanan', icon: <ArrowRight className="size-4" />, run: () => moveClip(clip.id, 1) },
            { label: 'Tambah klip setelah ini', icon: <Plus className="size-4" />, run: () => addClip(clip.id) },
            { label: 'Hapus klip', icon: <Trash2 className="size-4" />, danger: true, run: () => void remove() }
          ]}
        />
      </div>

      {/* The preview stays put while the settings below it scroll. */}
      <div className="shrink-0 border-b border-line px-5 pb-3.5 pt-4">
        <div className={cx('relative max-w-full overflow-hidden rounded-xl border-[1.5px] border-ink bg-paper', aspect)}>
          {image && !isRunning(imageJob) && clip.motionType === 'camera' ? (
            <MotionPreview image={image} clip={clip} controlsAtBottom={project.category === 'tipografi'}>
              <SceneHeadline text={legacyTypographyText} />
            </MotionPreview>
          ) : (
            <ClipVisual clip={clip} image={image} video={video} job={imageJob} large playVideo>
              <SceneHeadline text={legacyTypographyText} />
            </ClipVisual>
          )}
          {versions.length > 1 && (
            <div className="absolute bottom-2.5 left-2.5 flex items-center gap-1.5 rounded-[10px] border border-ink bg-surface/95 p-1.5">
              {versions.slice(-5).map((v, i, arr) => (
                <button
                  key={v.id}
                  type="button"
                  aria-label={`Pakai versi ${versions.length - arr.length + i + 1}`}
                  onClick={() => void window.api.assets.setActive(clip.id, v.id)}
                  className={cx(
                    'h-[26px] w-[44px] overflow-hidden rounded-[5px]',
                    v.id === clip.imageAssetId ? 'border-2 border-accent' : 'border border-line-2 opacity-80 hover:opacity-100'
                  )}
                >
                  <img src={v.url} alt="" className="size-full object-cover" />
                </button>
              ))}
              <span className="px-1 text-xs font-semibold">
                Versi {versions.findIndex((v) => v.id === clip.imageAssetId) + 1}
              </span>
            </div>
          )}
        </div>
      </div>

      <div className="scroll-thin flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-4">
        <div className="flex flex-wrap gap-2">
          {image ? (
            <Button
              size="sm"
              icon={<RefreshCw className="size-4" />}
              loading={isRunning(imageJob)}
              onClick={() => void run(() => window.api.generate.clipImage(clip.id))}
            >
              Generate ulang
            </Button>
          ) : clip.visualPrompt.trim() ? (
            <Button
              size="sm"
              variant="accent"
              icon={<Sparkles className="size-4" />}
              loading={isRunning(imageJob)}
              onClick={() => void run(() => window.api.generate.clipImage(clip.id))}
            >
              Generate gambar
            </Button>
          ) : (
            <Button
              size="sm"
              variant="accent"
              icon={<Sparkles className="size-4" />}
              title="Prompt visual klip ini belum ada. Susun dulu supaya gambar sesuai naskah."
              loading={planning}
              disabled={isRunning(imageJob)}
              onClick={() => void planVisuals()}
            >
              Buat visual dulu
            </Button>
          )}
          <Button size="sm" icon={<Pencil className="size-4" />} onClick={() => setEditPrompt(!editPrompt)}>
            {editPrompt ? 'Tutup prompt' : 'Edit prompt visual'}
          </Button>
        </div>

        {editPrompt && (
          <AutoTextarea
            minRows={5}
            autoFocus
            value={clip.visualPrompt}
            onChange={(e) => updateClip(clip.id, { visualPrompt: e.target.value })}
            aria-label="Prompt visual"
            placeholder={[
              'Setting: tempat, dunia/planet, era, detail latar',
              'Action: siapa melakukan apa',
              'Wardrobe: Leo - default outfit as on the reference sheet; the teenager - custom for this scene: grey tunic',
              'Framing: medium shot, eye level',
              'Avoid: Earth landscape, aliens'
            ].join('\n')}
            className={cx(inputCls, 'py-2.5 text-[13px] leading-relaxed')}
          />
        )}

        {characters.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold">Pemeran di klip ini</span>
            <div className="flex flex-wrap gap-1.5">
              {characters.map((c) => {
                const on = clip.characterIds.includes(c.id)
                const sheet = c.sheetAssetId ? assets[c.sheetAssetId] : null
                return (
                  <button
                    key={c.id}
                    type="button"
                    aria-pressed={on}
                    title={sheet ? undefined : 'Belum ada lembar karakter'}
                    onClick={() =>
                      updateClip(clip.id, {
                        characterIds: on ? clip.characterIds.filter((x) => x !== c.id) : [...clip.characterIds, c.id]
                      })
                    }
                    className={cx(
                      'inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-full border py-0 pl-1 pr-3 text-[13px] font-medium transition-colors',
                      on ? 'border-ink bg-ink text-paper' : 'border-line-2 bg-surface text-ink hover:border-ink-2'
                    )}
                  >
                    <CharacterAvatar name={c.name} sheetUrl={sheet?.url} size={28} className={on ? 'border-paper/70' : undefined} />
                    {c.name}
                  </button>
                )
              })}
            </div>
          </div>
        )}

        {project.category === 'tipografi' && (
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2">
              <label htmlFor="teks-layar" className="text-sm font-semibold">
                Teks di gambar
              </label>
              <span className="text-xs text-muted">{typographyWords}/6 kata</span>
            </div>
            <AutoTextarea
              id="teks-layar"
              minRows={2}
              value={clip.displayText}
              onChange={(e) => updateClip(clip.id, { displayText: e.target.value })}
              placeholder="1–6 kata persis dari narasi"
              className={cx(inputCls, 'py-2.5 text-sm leading-relaxed')}
            />
            <span className="text-xs text-muted">
              Frasa pendek ini diminta menjadi bagian ilustrasi. Kalau kosong atau tidak cocok dengan narasi, dipilih otomatis sampai 6 kata dari narasi.
            </span>
            {staleBakedImage && (
              <span className="text-xs text-accent-dark">
                Gambar masih memuat “{bakedText}”. Buat ulang gambar supaya teks di ilustrasi sesuai.
              </span>
            )}
            {typographyWords > 6 && (
              <span className="text-xs text-accent-dark">Teks lebih dari 6 kata; gambar akan memakai frasa otomatis maksimal 6 kata.</span>
            )}
          </div>
        )}

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-2">
            <label htmlFor="naskah" className="text-sm font-semibold">
              Naskah narasi
            </label>
            <span className="text-xs text-muted">untuk TTS</span>
            <span className="flex-1" />
            <span className="text-xs text-ink-2">{voiceName}</span>
            <span className="rounded-md bg-sand px-1.5 py-0.5 font-mono text-xs text-ink-2">
              {voice?.durationMs ? secLabel(voice.durationMs) : 'Belum ada suara'}
            </span>
          </div>
          <AutoTextarea
            id="naskah"
            minRows={3}
            value={clip.narration}
            onChange={(e) => updateClip(clip.id, { narration: e.target.value })}
            className={cx(inputCls, 'py-2.5 text-sm leading-relaxed')}
          />
          <div className="flex items-center gap-2">
            {voice && (
              <Button
                size="sm"
                icon={audio.playing === voice.url ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
                onClick={() => (audio.playing === voice.url ? audio.stop() : audio.play(voice.url))}
              >
                {audio.playing === voice.url ? 'Hentikan' : 'Putar suara'}
              </Button>
            )}
            {/* Voices come from one take of the whole script (toolbar button), never per scene. */}
            {narration.running ? (
              <span className="text-xs text-sun-ink">Suara narasi sedang dibuat…</span>
            ) : narrationChanged ? (
              <span className="text-xs text-accent-dark">
                Naskah berubah.{' '}
                <button type="button" onClick={() => void narration.start()} className="font-semibold underline">
                  Rekam ulang suara narasi
                </button>
              </span>
            ) : (
              !voice && <span className="text-xs text-muted">Suara semua adegan dibuat sekaligus lewat tombol Buat suara narasi di atas.</span>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-2 pb-2">
          <span className="text-sm font-semibold">Gerak</span>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { id: 'camera', title: 'Gerak kamera', sub: 'Gratis · dirender di komputer', icon: <Move className="size-[22px]" />, subCls: 'text-ok-ink' },
                { id: 'video', title: 'Video AI', sub: 'Belum tersedia', icon: <Film className="size-[22px]" />, subCls: 'text-ink-2' }
              ] as const
            ).map((o) => {
              const on = clip.motionType === o.id
              return (
                <button
                  key={o.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => updateClip(clip.id, { motionType: o.id })}
                  className={cx(
                    'flex items-center gap-2.5 rounded-xl px-3 py-2 text-left',
                    on ? 'border-2 border-accent bg-accent-soft' : 'border border-line-2 bg-surface hover:border-ink-2'
                  )}
                >
                  {o.icon}
                  <span className="flex flex-col">
                    <span className="text-sm font-semibold">{o.title}</span>
                    <span className={cx('text-xs', o.subCls)}>{o.sub}</span>
                  </span>
                </button>
              )
            })}
          </div>
          {clip.motionType === 'camera' ? (
            <>
              <div className="flex flex-wrap gap-1.5">
                {CAMERA_PRESETS.map((p) => (
                  <Chip key={p.id} on={clip.cameraPreset === p.id} className="h-8 px-3 text-[13px]" onClick={() => updateClip(clip.id, { cameraPreset: p.id })}>
                    {p.label}
                  </Chip>
                ))}
              </div>
              <Segmented
                size="sm"
                value={clip.motionStrength}
                onChange={(v) => updateClip(clip.id, { motionStrength: v })}
                options={MOTION_STRENGTHS.map((m) => ({ id: m.id, label: m.label }))}
                className="self-start"
              />
            </>
          ) : (
            <div className="flex flex-col gap-2">
              {!voice && (
                <p className="rounded-lg bg-sun-soft px-2.5 py-1.5 text-xs text-sun-ink">
                  Buat suara narasinya dulu. Panjang klip mengikuti suara, jadi durasi video AI ikut pas.
                </p>
              )}
              {video?.durationMs != null && video.durationMs + 300 < clip.durationMs && (
                <p className="rounded-lg bg-sun-soft px-2.5 py-1.5 text-xs text-sun-ink">
                  Video {secLabel(video.durationMs)}, klip {secLabel(clip.durationMs)}. Sisa {secLabel(clip.durationMs - video.durationMs)} memakai frame
                  terakhir yang diam. Buat ulang video supaya pas.
                </p>
              )}
              <p className="flex items-start gap-1.5 text-xs text-ink-2">
                <Film className="mt-px size-3.5 shrink-0" />
                Video AI belum tersedia — sumber video berikutnya (Nexa/Muse/Flow) belum disambungkan. Pakai gerak kamera untuk sementara.
              </p>
              <AutoTextarea
                minRows={2}
                value={clip.videoPrompt}
                onChange={(e) => updateClip(clip.id, { videoPrompt: e.target.value })}
                placeholder="Arahan gerak, misalnya: Gajah Mada mengangkat kepalan tangan, kamera mendekat pelan"
                aria-label="Arahan gerak video"
                className={cx(inputCls, 'py-2 text-[13px] leading-relaxed')}
              />
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant={video ? 'secondary' : 'accent'}
                  icon={<Clapperboard className="size-4" />}
                  loading={isRunning(videoJob)}
                  disabled={!image}
                  onClick={() => void run(() => window.api.generate.clipVideo(clip.id))}
                >
                  {video ? 'Buat ulang video' : 'Buat video'}
                </Button>
                {!image && <span className="text-xs text-muted">Buat gambar dulu, lalu jadikan video.</span>}
                {isRunning(videoJob) && (
                  <span className="text-xs text-sun-ink">
                    {videoJob!.message ?? 'Memproses'} {Math.round(videoJob!.progress * 100)}%
                  </span>
                )}
                {videoJob?.status === 'failed' && <span className="truncate text-xs text-bad-ink">{videoJob.error}</span>}
              </div>
            </div>
          )}
        </div>
      </div>
    </aside>
  )
}

/** The cover card that sits before clip 1 in the grid. */
function ThumbCard({ on, onSelect }: { on: boolean; onSelect: () => void }) {
  const { project, assets, jobs } = useProject()
  if (!project) return null
  const image = project.thumbnailAssetId ? assets[project.thumbnailAssetId] : null
  const job = jobFor(jobs, 'thumbnail', {})
  const running = isRunning(job)
  const failed = job?.status === 'failed' && !image
  const status = image
    ? { label: 'Siap', tone: 'ok' as const }
    : running
      ? { label: 'Proses', tone: 'warn' as const }
      : failed
        ? { label: 'Gagal', tone: 'bad' as const }
        : { label: 'Draf', tone: 'draft' as const }
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onSelect}
      className={cx(
        'flex min-w-0 flex-col overflow-hidden rounded-[14px] bg-surface text-left',
        on ? 'border-2 border-accent shadow-ink-md' : 'border border-line hover:border-line-3'
      )}
    >
      <div className={cx('relative w-full overflow-hidden bg-paper', project.aspectRatio === '9:16' ? 'aspect-[9/16]' : 'aspect-video')}>
        {image ? (
          <img src={image.url} alt="" className="size-full object-cover" draggable={false} />
        ) : running ? null : (
          <div className={cx('absolute inset-1.5 flex flex-col items-center justify-center gap-1 rounded-[10px] border-[1.5px] border-dashed text-muted', failed ? 'border-bad-ink/40 bg-bad-soft text-bad-ink' : 'border-line-3 bg-paper')}>
            <ImageIcon className="size-5" strokeWidth={1.6} />
            <span className="text-[12px]">Belum ada gambar</span>
          </div>
        )}
        {running && (
          <div className={cx('absolute inset-0 flex flex-col items-center justify-center gap-1.5', image ? 'bg-paper/80 backdrop-blur-[3px]' : 'bg-paper')}>
            <span className="text-[11.5px] font-semibold text-sun-ink">{Math.round(job!.progress * 100)}%</span>
            <Progress value={job!.progress} className="w-3/5" />
          </div>
        )}
        <span className="absolute left-1.5 top-1.5 rounded-md bg-ink px-1.5 py-0.5 font-mono text-[11px] text-paper">THUMB</span>
      </div>
      <div className="flex w-full flex-col gap-1.5 px-2 pb-2 pt-1.5">
        <span className="truncate text-[12.5px] font-semibold leading-tight">Thumbnail</span>
        <Badge tone={status.tone} className="px-1.5 py-0 text-[10.5px]">
          {status.label}
        </Badge>
      </div>
    </button>
  )
}

export function StoryboardStep() {
  const { project, clips, characters, assets, jobs, selectedClipId, select, addClip, updateProject, flush, load } = useProject()
  const { toast } = useApp()
  /** A character id, "new" for an unsaved one, or null. */
  const [openChar, setOpenChar] = useState<string | null>(null)
  /** Which card is open on the right: the cover, or the selected clip. */
  const [showThumb, setShowThumb] = useState(false)
  const [planning, setPlanning] = useState(false)
  const lastNarration = useRef<string | null>(null)

  // A failed narration take is reported once, when it happens.
  useEffect(() => {
    const j = jobFor(jobs, 'narration', {})
    const key = j ? `${j.id}:${j.status}` : null
    if (j?.status === 'failed' && lastNarration.current && lastNarration.current !== key) toast('error', j.error ?? 'Gagal membuat suara narasi')
    lastNarration.current = key
  }, [jobs])

  const stats = useMemo(() => {
    const imgs = clips.filter((c) => c.imageAssetId).length
    const voices = clips.filter((c) => c.audioAssetId).length
    const pending = clips.filter((c) => !c.imageAssetId && !isRunning(jobFor(jobs, 'image', { clipId: c.id })))
    // A clip without a visual prompt cannot be drawn yet: the picture would ignore the script.
    const unplanned = pending.filter((c) => !c.visualPrompt.trim()).length
    const needImg = pending.length - unplanned
    const videoRunning = clips.filter((c) => isRunning(jobFor(jobs, 'video', { clipId: c.id }))).length
    const needVideo = clips.filter((c) => !c.videoAssetId && !isRunning(jobFor(jobs, 'video', { clipId: c.id })))
    const sheetsRunning = characters.filter((c) => isRunning(jobFor(jobs, 'sheet', { characterId: c.id }))).length
    const withoutSheet = characters.filter((c) => !c.sheetAssetId).length
    return { imgs, voices, needImg, unplanned, videoRunning, needVideo, sheetsRunning, withoutSheet, total: clips.reduce((n, c) => n + c.durationMs, 0) }
  }, [clips, jobs, characters])

  if (!project) return null
  const selIndex = Math.max(0, clips.findIndex((c) => c.id === selectedClipId))
  const sel = clips[selIndex]

  const bulk = async (fn: () => Promise<unknown>): Promise<void> => {
    try {
      await flush()
      await fn()
    } catch (e) {
      toast('error', errorText(e))
    }
  }

  const narration = useNarration()
  // Videos are made last: every clip has its picture, and the voice is final so each video matches its clip length.
  const readyForVideo =
    clips.length > 0 &&
    clips.every((c) => c.imageAssetId) &&
    narration.voiced > 0 &&
    narration.stale === 0 &&
    !narration.running
  const makeVideos = async (): Promise<void> => {
    // The source is not connected yet, so surface its message right away instead of a pointless confirm.
    await bulk(() => window.api.generate.missingVideos(project!.id))
  }

  const generateSheets = async (mode: 'missing' | 'all' = 'missing'): Promise<void> => {
    await bulk(() => window.api.generate.characterSheets(project!.id, mode))
  }

  // Scenes added or rewritten in the script since the last visual plan.
  const stale = clips.filter(needsVisual).length
  const planVisuals = async (): Promise<void> => {
    setPlanning(true)
    try {
      await flush()
      load(await window.api.story.visuals(project.id, 'missing'))
      toast('success', 'Visual adegan sudah disusun.')
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setPlanning(false)
    }
  }

  if (!clips.length)
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 text-center">
        <h2 className="font-display text-3xl font-bold">Storyboard masih kosong</h2>
        <p className="max-w-md text-ink-2">Tulis naskahnya dulu di langkah Naskah, lalu buat visual tiap adegan. Kamu juga bisa menambah klip sendiri.</p>
        <div className="flex gap-2.5">
          <Button onClick={() => updateProject({ step: 2 })}>Ke Naskah</Button>
          <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => addClip(null)}>
            Tambah klip
          </Button>
        </div>
      </div>
    )

  return (
    <div className="grid h-full min-w-0 grid-cols-1 grid-rows-[64px_minmax(0,1fr)_80px] overflow-hidden">
      <div className="flex min-w-0 items-center gap-2 overflow-hidden border-b border-line bg-paper px-6">
        <span className="mr-1 text-[13px] font-semibold text-ink-2">Pemeran</span>
        {characters.length > 0 && (
          <>
            {stats.withoutSheet > 0 && (
              <Button
                variant="accent"
                size="sm"
                icon={<Sparkles className="size-[17px]" />}
                loading={stats.sheetsRunning > 0}
                disabled={stats.sheetsRunning > 0}
                title={stats.sheetsRunning > 0 ? `Membuat ${stats.sheetsRunning} lembar karakter…` : `Generate semua lembar karakter (${stats.withoutSheet} belum ada lembar)`}
                onClick={() => void generateSheets()}
              >
                Generate semua lembar ({stats.withoutSheet})
              </Button>
            )}
            {stats.withoutSheet === 0 && (
              <Button
                variant="secondary"
                size="sm"
                icon={<RefreshCw className="size-[17px]" />}
                loading={stats.sheetsRunning > 0}
                disabled={stats.sheetsRunning > 0}
                title="Buat ulang semua lembar karakter"
                onClick={async () => {
                  const ok = await confirmDialog({
                    title: 'Buat ulang semua lembar karakter?',
                    body: 'Semua lembar karakter akan digambar ulang di Canvas. Yang Anda unggah sendiri tidak akan diubah.',
                    confirm: 'Buat ulang semua'
                  })
                  if (!ok) return
                  await generateSheets('all')
                }}
              >
                Buat ulang semua
              </Button>
            )}
          </>
        )}
        <div className="scroll-thin flex min-w-0 flex-1 gap-2 overflow-x-auto py-1">
          {characters.map((c) => {
            const sheet = c.sheetAssetId ? assets[c.sheetAssetId] : null
            const running = isRunning(jobFor(jobs, 'sheet', { characterId: c.id }))
            const needsSheet = !!project.seriesId && !sheet && !running
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setOpenChar(c.id)}
                title={needsSheet ? 'Karakter episode ini belum punya lembar karakter — generate di episode ini' : undefined}
                className={cx('inline-flex h-10 shrink-0 items-center gap-2 rounded-full border py-0 pl-1 pr-3 text-[13px] font-medium hover:border-ink-2', needsSheet ? 'border-sun bg-sun-soft text-sun-ink' : 'border-line-2 bg-surface')}
              >
                <CharacterAvatar name={c.name} sheetUrl={sheet?.url} size={32} busy={running} />
                {c.name}
                {needsSheet && <span className="size-1.5 rounded-full bg-sun" title="Belum ada lembar karakter" />}
              </button>
            )
          })}
          <button
            type="button"
            onClick={() => setOpenChar('new')}
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border border-dashed border-line-3 px-3.5 text-[13px] font-medium text-ink-2 hover:border-ink-2"
          >
            <Plus className="size-[15px]" />
            Tambah pemeran
          </button>
        </div>
        <div className="flex shrink-0 items-center gap-2">
        <Button
          icon={<Volume2 className="size-[17px]" />}
          loading={narration.running}
          disabled={narration.running || !clips.some((c) => c.narration.trim())}
          title="Narasi semua adegan direkam dalam satu kali jalan lalu dipotong per adegan, supaya suara dan intonasinya konsisten."
          onClick={() => void narration.start()}
        >
          {narration.running
            ? `${narration.message ?? 'Membuat suara'} ${Math.round(narration.progress * 100)}%`
            : narration.voiced === 0
              ? 'Buat suara narasi'
              : narration.stale
                ? `Perbarui suara narasi (${narration.stale})`
                : 'Rekam ulang suara narasi'}
        </Button>
        {stats.unplanned > 0 ? (
          <Button
            className="border-[1.5px] border-ink font-semibold"
            icon={<Sparkles className="size-[17px]" />}
            loading={planning}
            title="Gambar dibuat dari prompt visual. Susun promptnya dulu supaya sesuai naskah, karakter dan tempat."
            onClick={() => void planVisuals()}
          >
            Buat visual dulu ({stats.unplanned})
          </Button>
        ) : (
          <Button
            className="border-[1.5px] border-ink font-semibold"
            icon={<ImageIcon className="size-[17px]" />}
            disabled={!stats.needImg}
            onClick={() => void bulk(() => window.api.generate.missingImages(project.id))}
          >
            Generate {stats.needImg} gambar
          </Button>
        )}
        {readyForVideo && (
          <Button
            variant="primary"
            icon={<Clapperboard className="size-[17px]" />}
            loading={stats.videoRunning > 0}
            disabled={stats.videoRunning > 0 || stats.needVideo.length === 0}
            title="Semua gambar dan suara narasi sudah siap. Setiap klip dijadikan video AI sepanjang suaranya."
            onClick={() => void makeVideos()}
          >
            {stats.videoRunning > 0
              ? `Membuat ${stats.videoRunning} video`
              : stats.needVideo.length === 0
                ? 'Semua klip sudah video'
                : `Jadikan ${stats.needVideo.length} video`}
          </Button>
        )}
        </div>
      </div>

      <div className="grid min-h-0 min-w-0 grid-cols-[minmax(0,1fr)_clamp(360px,36vw,540px)] overflow-hidden">
        <section className="scroll-thin flex min-h-0 min-w-0 flex-col gap-3.5 overflow-y-auto px-6 pb-6 pt-[18px]">
          <div className="flex items-center gap-3">
            <h1 className="font-display text-2xl font-bold">Storyboard</h1>
            <span className="text-sm text-muted">
              {clips.length} klip · {mmss(stats.total)}
            </span>
            <div className="flex-1" />
            <Button variant="ghost" icon={<Plus className="size-[17px]" />} onClick={() => addClip(sel?.id ?? null)}>
              Tambah klip
            </Button>
          </div>
          {stale > 0 && (
            <div className="flex items-center gap-3 rounded-2xl border border-sun bg-sun-soft px-4 py-3 text-sm text-sun-ink">
              <Sparkles className="size-[18px] shrink-0" />
              <span className="flex-1">
                {stale} adegan belum punya visual dari naskah terbaru. Buat visualnya dulu supaya gambar sesuai dengan alur cerita.
              </span>
              <Button size="sm" variant="secondary" loading={planning} onClick={() => void planVisuals()}>
                Buat visual
              </Button>
            </div>
          )}
          <div className={cx('grid min-w-0', project.aspectRatio === '9:16' ? 'grid-cols-4 gap-2.5 sm:grid-cols-5 md:grid-cols-6 xl:grid-cols-8' : 'grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4')}>
            <ThumbCard on={showThumb} onSelect={() => setShowThumb(true)} />
            {clips.map((c, i) => {
              const on = !showThumb && c.id === sel?.id
              const imageJob = jobFor(jobs, 'image', { clipId: c.id })
              const ttsRunning = isRunning(jobFor(jobs, 'tts', { clipId: c.id }))
              const typo = project.category === 'tipografi'
              const status = c.imageAssetId ? { label: 'Siap', tone: 'ok' as const } : isRunning(imageJob) ? { label: 'Proses', tone: 'warn' as const } : imageJob?.status === 'failed' ? { label: 'Gagal', tone: 'bad' as const } : { label: 'Draf', tone: 'draft' as const }
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    setShowThumb(false)
                    select(c.id)
                  }}
                  className={cx(
                    'flex flex-col overflow-hidden rounded-[14px] bg-surface text-left',
                    on ? 'border-2 border-accent shadow-ink-md' : 'border border-line hover:border-line-3'
                  )}
                >
                  <div className={cx('relative w-full overflow-hidden bg-paper', project.aspectRatio === '9:16' ? 'aspect-[9/16]' : 'aspect-video')}>
                    <ClipVisual
                      clip={c}
                      image={c.imageAssetId ? assets[c.imageAssetId] : null}
                      video={c.videoAssetId ? assets[c.videoAssetId] : null}
                      job={imageJob}
                    >
                      <SceneHeadline
                        text={typographyOverlayText(
                          project.category,
                          c.displayText,
                          c.imageAssetId ? assets[c.imageAssetId] : null
                        )}
                      />
                    </ClipVisual>
                    {/* Card badges move to the bottom for Tipografi so they never cover the image's lettering. */}
                    <span
                      className={cx(
                        'absolute rounded-md bg-ink px-1.5 py-0.5 font-mono text-[11px] text-paper',
                        typo ? 'bottom-1.5 left-1.5' : 'left-1.5 top-1.5'
                      )}
                    >
                      {clipNumber(i)}
                    </span>
                    {c.motionType === 'video' && (
                      <span
                        className={cx(
                          'absolute flex size-6 items-center justify-center rounded-md bg-ink text-paper',
                          typo ? 'bottom-7 right-1.5' : 'right-2 top-2'
                        )}
                        title="Video AI"
                      >
                        <Film className="size-3.5" />
                      </span>
                    )}
                    <span className="absolute bottom-1.5 right-1.5 rounded-md border border-ink bg-surface px-1.5 py-px font-mono text-[11px]">
                      {mmss(c.durationMs)}
                    </span>
                  </div>
                  <div className="flex w-full flex-col gap-1.5 px-2 pb-2 pt-1.5">
                    <span className="truncate text-[12.5px] font-semibold leading-tight">{c.title || 'Tanpa judul'}</span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={status.tone} className="px-1.5 py-0 text-[10.5px]">{status.label}</Badge>
                      <span className={cx('inline-flex items-center gap-1 text-[10.5px]', c.audioAssetId ? 'text-ok-ink' : 'text-muted')}>
                        <Volume2 className="size-3" />
                        {ttsRunning ? 'Membuat…' : c.audioAssetId ? 'Suara' : '—'}
                      </span>
                    </div>
                  </div>
                </button>
              )
            })}
          </div>
        </section>
        {showThumb ? <ThumbPanel /> : sel && <ClipPanel key={sel.id} clip={sel} index={selIndex} total={clips.length} />}
      </div>

      <footer className="flex min-w-0 items-center gap-4 overflow-hidden border-t border-line bg-surface px-6">
        <div className="flex w-[320px] flex-col gap-1.5">
          <div className="flex justify-between text-[13px]">
            <span className="font-semibold">
              {stats.imgs} dari {clips.length} gambar siap
            </span>
            <span className="text-muted">
              {stats.voices} dari {clips.length} suara siap
            </span>
          </div>
          <Progress value={clips.length ? (stats.imgs + stats.voices) / (clips.length * 2) : 0} />
        </div>
        <span className="min-w-0 truncate text-[13px] text-muted">Klip yang belum siap tetap bisa dibuka di editor.</span>
        <div className="flex-1" />
        <Button size="lg" onClick={() => updateProject({ step: 2 })}>
          Kembali ke naskah
        </Button>
        <Button
          variant="primary"
          size="lg"
          className="h-[50px]"
          onClick={() => updateProject({ step: 4, status: project.status === 'exported' ? 'exported' : 'editing' })}
        >
          Lanjut ke editor
          <ArrowRight className="size-[18px]" />
        </Button>
      </footer>
      <CharacterModal characterId={openChar} onClose={() => setOpenChar(null)} onCreated={(id) => setOpenChar(id)} />
    </div>
  )
}
