import { useEffect, useMemo, useState } from 'react'
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Image as ImageIcon,
  RefreshCw,
  Save,
  Sparkles
} from 'lucide-react'
import type { VideoProduct, VideoProductScene, VideoProductSceneType, VideoProductStoryboard } from '@shared/types'
import { Badge, Button, Spinner, confirmDialog, cx, inputCls } from '../../components/ui'
import { Select } from '../../components/Select'
import { errorText } from '../../lib/format'
import { useCanvasStatus } from '../../lib/useCanvas'
import { useApp } from '../../store/app'

const SCENE_TYPE_OPTIONS: { value: VideoProductSceneType; label: string }[] = [
  { value: 'product-hero', label: 'Product Hero' },
  { value: 'close-up', label: 'Close-up Detail' },
  { value: 'cara-pakai', label: 'Cara Pakai' },
  { value: 'before-after', label: 'Before / After' },
  { value: 'masalah', label: 'Masalah' },
  { value: 'benefit', label: 'Benefit' },
  { value: 'lifestyle', label: 'Lifestyle' },
  { value: 'cta', label: 'CTA' }
]

function emptyStoryboard(): VideoProductStoryboard {
  return { scenes: [], total_sec: 0, style_reference: '' }
}

function parseStoryboard(raw: string | null): VideoProductStoryboard {
  if (!raw) return emptyStoryboard()
  try {
    const obj = JSON.parse(raw) as Partial<VideoProductStoryboard>
    return {
      scenes: Array.isArray(obj.scenes) ? obj.scenes : [],
      total_sec: typeof obj.total_sec === 'number' ? obj.total_sec : 0,
      style_reference: typeof obj.style_reference === 'string' ? obj.style_reference : '',
      generated_at: typeof obj.generated_at === 'number' ? obj.generated_at : undefined
    }
  } catch {
    return emptyStoryboard()
  }
}

function parsePhotos(raw: string): string[] {
  try {
    const list = JSON.parse(raw) as unknown
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

function hasScript(raw: string | null): boolean {
  if (!raw) return false
  try {
    const s = JSON.parse(raw) as Record<string, unknown>
    return ['hook', 'problem', 'solution', 'proof', 'cta'].some((k) => typeof s[k] === 'string' && (s[k] as string).trim())
  } catch {
    return false
  }
}

function fmtSec(seconds: number): string {
  const r = Math.round(seconds * 10) / 10
  return `${Number.isInteger(r) ? r : r.toFixed(1)} dtk`
}

function sceneTypeLabel(type: string): string {
  return SCENE_TYPE_OPTIONS.find((s) => s.value === type)?.label ?? type
}

export function StoryboardStep({
  project,
  onUpdated,
  onNext
}: {
  project: VideoProduct
  onUpdated: (project: VideoProduct) => void
  onNext?: () => void
}) {
  const toast = useApp((s) => s.toast)
  const canvas = useCanvasStatus()
  const initial = useMemo(() => parseStoryboard(project.scenes_json), [project.id])
  const [storyboard, setStoryboard] = useState<VideoProductStoryboard>(initial)
  const [selectedId, setSelectedId] = useState<string | null>(initial.scenes[0]?.id ?? null)
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [generatingImageId, setGeneratingImageId] = useState<string | null>(null)
  const [connecting, setConnecting] = useState(false)

  const photos = useMemo(() => parsePhotos(project.product_photos_json), [project.product_photos_json])
  const scenes = storyboard.scenes
  const selected = scenes.find((s) => s.id === selectedId) ?? scenes[0] ?? null
  const selectedIndex = selected ? scenes.findIndex((s) => s.id === selected.id) : -1
  const totalSec = Math.round(scenes.reduce((sum, s) => sum + (Number(s.duration_sec) || 0), 0) * 10) / 10
  const durationMismatch = scenes.length > 0 && Math.abs(totalSec - project.duration_sec) > 0.05
  const scriptReady = useMemo(() => hasScript(project.script_json), [project.script_json])
  const busy = saving || generating || generatingImageId !== null

  useEffect(() => {
    const next = parseStoryboard(project.scenes_json)
    setStoryboard(next)
    setSelectedId(next.scenes[0]?.id ?? null)
    setDirty(false)
  }, [project.id])

  const applyProject = (updated: VideoProduct): void => {
    const next = parseStoryboard(updated.scenes_json)
    setStoryboard(next)
    setSelectedId((prev) => (prev && next.scenes.some((s) => s.id === prev) ? prev : next.scenes[0]?.id ?? null))
    setDirty(false)
    onUpdated(updated)
  }

  const updateSelected = (patch: Partial<VideoProductScene>): void => {
    if (!selected) return
    setStoryboard((prev) => ({
      ...prev,
      scenes: prev.scenes.map((s) => (s.id === selected.id ? { ...s, ...patch } : s))
    }))
    setDirty(true)
  }

  const saveInternal = async (silent = false): Promise<VideoProduct | null> => {
    if (!scenes.length) return null
    setSaving(true)
    try {
      const updated = await window.api.videoProduct.saveStoryboard(project.id, storyboard)
      applyProject(updated)
      if (!silent) toast('success', 'Storyboard disimpan.')
      return updated
    } catch (e) {
      if (!silent) toast('error', errorText(e))
      return null
    } finally {
      setSaving(false)
    }
  }

  const generateStoryboard = async (): Promise<void> => {
    if (!scriptReady) {
      toast('error', 'Buat naskah dulu di tab Naskah.')
      return
    }
    if (scenes.length > 0) {
      const ok = await confirmDialog({
        title: 'Buat ulang storyboard?',
        body: 'Semua scene dan gambar yang sudah dibuat akan diganti dengan hasil generate baru dari naskah.',
        confirm: 'Buat ulang',
        danger: true
      })
      if (!ok) return
    }
    setGenerating(true)
    try {
      const updated = await window.api.videoProduct.generateStoryboard(project.id)
      applyProject(updated)
      toast('success', `Storyboard siap (${parseStoryboard(updated.scenes_json).scenes.length} scene).`)
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setGenerating(false)
    }
  }

  const generateImage = async (): Promise<void> => {
    if (!selected) return
    if (!canvas.connected) {
      toast('error', 'Canvas belum tersambung. Buka tab Canvas Gemini dulu.')
      return
    }
    if (dirty) {
      const saved = await saveInternal(true)
      if (!saved) return
    }
    setGeneratingImageId(selected.id)
    try {
      const updated = await window.api.videoProduct.generateSceneImage(project.id, selected.id)
      applyProject(updated)
      toast('success', 'Gambar scene dibuat.')
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setGeneratingImageId(null)
    }
  }

  const dropImage = (): void => {
    if (!selected) return
    updateSelected({ image_path: null, image_status: 'none' })
    toast('info', 'Gambar AI dilepas. Scene kembali memakai foto produk; simpan storyboard untuk menerapkan.')
  }

  const nextStep = async (): Promise<void> => {
    if (!scenes.length) {
      toast('error', 'Buat storyboard dulu.')
      return
    }
    if (dirty) {
      const saved = await saveInternal(true)
      if (!saved) return
    }
    onNext?.()
  }

  const openCanvas = async (): Promise<void> => {
    if (canvas.connected || connecting) return
    setConnecting(true)
    try {
      await window.api.canvas.focusTab()
      toast('success', 'Membuka tab Canvas Gemini di Chrome.')
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setConnecting(false)
    }
  }

  const imageSrc = (scene: VideoProductScene): string | null => {
    if (scene.image_path) {
      return `studio://vprod/${project.id}/scenes/${encodeURIComponent(scene.image_path)}?v=${project.updated_at}`
    }
    if (scene.product_photo) {
      return `studio://vprod/${project.id}/product-photos/${encodeURIComponent(scene.product_photo)}?v=${project.updated_at}`
    }
    return photos[0]
      ? `studio://vprod/${project.id}/product-photos/${encodeURIComponent(photos[0])}?v=${project.updated_at}`
      : null
  }

  if (!scenes.length) {
    return (
      <div className="flex h-full min-h-0 flex-col">
        <div className="flex min-h-0 flex-1 items-center justify-center px-6 py-10">
          {generating ? (
            <div className="flex flex-col items-center gap-3 text-center">
              <Spinner className="size-6" />
              <div>
                <p className="text-[15px] font-semibold">Menyusun storyboard…</p>
                <p className="mt-1 text-[12px] text-muted">Model sedang memecah naskah menjadi scene sesuai durasi video.</p>
              </div>
            </div>
          ) : (
            <div className="flex max-w-[520px] flex-col items-center gap-4 text-center">
              <span className="flex size-12 items-center justify-center rounded-2xl border border-line bg-surface text-ink-2">
                <Clapperboard className="size-6" />
              </span>
              <div>
                <h2 className="font-display text-2xl font-bold">Storyboard masih kosong</h2>
                <p className="mt-1.5 text-[13px] leading-relaxed text-ink-2">
                  {scriptReady
                    ? 'Buat rencana scene dari naskah yang sudah tersimpan, lalu edit tiap scene dan generate gambar bila perlu.'
                    : 'Buat naskah dulu di tab Naskah, lalu kembali ke sini untuk menyusun storyboard.'}
                </p>
              </div>
              <Button
                variant="primary"
                icon={<Sparkles className="size-4" />}
                loading={generating}
                disabled={!scriptReady}
                onClick={() => void generateStoryboard()}
              >
                Buat storyboard
              </Button>
            </div>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="grid min-h-0 min-w-0 flex-1 grid-cols-1 overflow-hidden lg:grid-cols-[minmax(0,1fr)_clamp(340px,34vw,460px)]">
        <section className="scroll-thin flex min-h-0 min-w-0 flex-col gap-4 overflow-y-auto px-6 pb-6 pt-5">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-2xl font-bold">Storyboard</h1>
            <span className="text-sm text-muted">
              {scenes.length} scene · {fmtSec(totalSec)}
            </span>
            {storyboard.style_reference && (
              <span className="hidden rounded-full border border-line-2 bg-sand px-2.5 py-[3px] text-[11px] font-semibold text-ink-2 md:inline-flex">
                {storyboard.style_reference}
              </span>
            )}
            <div className="flex-1" />
            <Button
              variant="ghost"
              icon={<RefreshCw className="size-[16px]" />}
              loading={generating}
              disabled={busy}
              onClick={() => void generateStoryboard()}
            >
              Buat ulang storyboard
            </Button>
          </div>

          <div
            className={cx(
              'grid min-w-0 gap-3',
              project.format === '9:16'
                ? 'grid-cols-3 sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-8'
                : 'grid-cols-2 md:grid-cols-3 xl:grid-cols-4'
            )}
          >
            {scenes.map((scene, i) => {
              const on = scene.id === selected?.id
              const src = imageSrc(scene)
              const isImgBusy = generatingImageId === scene.id
              return (
                <button
                  key={scene.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setSelectedId(scene.id)}
                  className={cx(
                    'flex flex-col overflow-hidden rounded-[14px] bg-surface text-left transition-shadow',
                    on ? 'border-2 border-accent shadow-ink-md' : 'border border-line hover:border-line-3'
                  )}
                >
                  <div
                    className={cx(
                      'relative w-full overflow-hidden bg-paper',
                      project.format === '9:16'
                        ? 'aspect-[9/16]'
                        : project.format === '1:1'
                          ? 'aspect-square'
                          : 'aspect-video'
                    )}
                  >
                    {src ? (
                      <img
                        src={src}
                        alt={scene.title || `Scene ${scene.index}`}
                        className={cx(
                          'size-full object-cover',
                          isImgBusy && 'opacity-40 blur-[1px]'
                        )}
                      />
                    ) : (
                      <div className="flex size-full items-center justify-center text-ink-2">
                        <Clapperboard className="size-8 opacity-40" />
                      </div>
                    )}
                    <span className="absolute left-1.5 top-1.5 rounded-md bg-ink px-1.5 py-0.5 font-mono text-[11px] text-paper">
                      {String(i + 1).padStart(2, '0')}
                    </span>
                    {isImgBusy && (
                      <span className="absolute inset-0 flex items-center justify-center">
                        <Spinner className="size-5 text-paper" />
                      </span>
                    )}
                    <span className="absolute bottom-1.5 right-1.5 rounded-md border border-ink bg-surface px-1.5 py-px font-mono text-[10.5px]">
                      {fmtSec(scene.duration_sec)}
                    </span>
                    {scene.overlay_text && (
                      <span className="absolute bottom-1.5 left-1.5 max-w-[70%] truncate rounded-md bg-ink/80 px-1.5 py-0.5 text-[10px] font-semibold text-paper">
                        {scene.overlay_text}
                      </span>
                    )}
                  </div>
                  <div className="flex w-full flex-col gap-1 px-2.5 pb-2.5 pt-2">
                    <span className="truncate text-[12.5px] font-semibold leading-tight">
                      {scene.title || `Scene ${i + 1}`}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={scene.image_path ? 'ok' : 'draft'} className="px-1.5 py-0 text-[10px]">
                        {scene.image_path ? 'Gambar AI' : 'Foto produk'}
                      </Badge>
                      <span className="truncate text-[10.5px] text-muted">{sceneTypeLabel(scene.scene_type)}</span>
                    </div>
                  </div>
                </button>
              )
            })}
          </div>
        </section>

        {selected && (
          <aside className="flex min-h-0 min-w-0 flex-col overflow-hidden border-l border-line bg-surface">
            <div className="flex h-14 shrink-0 items-center gap-2 border-b border-line px-4">
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Scene {selectedIndex + 1}</p>
                <p className="truncate text-[14px] font-semibold">{selected.title || 'Tanpa judul'}</p>
              </div>
              <button
                type="button"
                aria-label="Scene sebelumnya"
                disabled={selectedIndex <= 0}
                onClick={() => setSelectedId(scenes[selectedIndex - 1]?.id ?? selected.id)}
                className="flex size-8 items-center justify-center rounded-full border border-line bg-paper text-ink-2 hover:border-ink-2 disabled:opacity-40"
              >
                <ChevronLeft className="size-4" />
              </button>
              <button
                type="button"
                aria-label="Scene berikutnya"
                disabled={selectedIndex >= scenes.length - 1}
                onClick={() => setSelectedId(scenes[selectedIndex + 1]?.id ?? selected.id)}
                className="flex size-8 items-center justify-center rounded-full border border-line bg-paper text-ink-2 hover:border-ink-2 disabled:opacity-40"
              >
                <ChevronRight className="size-4" />
              </button>
            </div>

            <div className="scroll-thin flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
              <div className="flex justify-center rounded-xl border border-line bg-paper p-2">
                <div
                  className={cx(
                    'relative overflow-hidden rounded-lg bg-sand',
                    project.format === '9:16'
                      ? 'aspect-[9/16] w-[180px] max-w-full'
                      : project.format === '1:1'
                        ? 'aspect-square w-[260px] max-w-full'
                        : 'aspect-video w-full max-w-[380px]'
                  )}
                >
                  {imageSrc(selected) ? (
                    <img
                      src={imageSrc(selected) ?? ''}
                      alt={selected.title}
                      className={cx('size-full object-cover', generatingImageId === selected.id && 'opacity-40')}
                    />
                  ) : (
                    <div className="flex size-full items-center justify-center text-ink-2">
                      <ImageIcon className="size-8 opacity-40" />
                    </div>
                  )}
                  {generatingImageId === selected.id && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-paper/60">
                      <Spinner className="size-5" />
                      <span className="text-[11px] font-semibold">Membuat gambar…</span>
                    </div>
                  )}
                  {selected.overlay_text && (
                    <span className="absolute bottom-2 left-1/2 max-w-[90%] -translate-x-1/2 truncate rounded-md bg-ink/85 px-2 py-1 text-center text-[11px] font-bold text-paper">
                      {selected.overlay_text}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<Sparkles className="size-4" />}
                  loading={generatingImageId === selected.id}
                  disabled={busy || !canvas.connected}
                  onClick={() => void generateImage()}
                  className="flex-1"
                >
                  {selected.image_path ? 'Generate ulang gambar' : 'Generate gambar'}
                </Button>
                {selected.image_path && (
                  <Button variant="ghost" size="sm" disabled={busy} onClick={dropImage}>
                    Pakai foto produk
                  </Button>
                )}
              </div>
              {!canvas.connected && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-sun/60 bg-paper px-3 py-2 text-[11px] text-sun-ink">
                  <span>Canvas belum tersambung; generate gambar perlu tab Canvas Gemini.</span>
                  <Button size="sm" variant="ghost" loading={connecting} onClick={() => void openCanvas()}>
                    Buka
                  </Button>
                </div>
              )}
              <p className="text-[11px] leading-snug text-muted">
                Tanpa gambar AI, preview memakai foto produk asli sebagai acuan. Generate gambar memakai kredit Canvas.
              </p>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="scene-title" className="text-[12px] font-semibold">Judul scene</label>
                <input
                  id="scene-title"
                  value={selected.title}
                  onChange={(e) => updateSelected({ title: e.target.value })}
                  className={cx(inputCls, 'h-10')}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <span className="text-[12px] font-semibold">Tipe scene</span>
                  <Select
                    label="Tipe scene"
                    value={selected.scene_type}
                    onChange={(v) => updateSelected({ scene_type: v as VideoProductSceneType })}
                    options={SCENE_TYPE_OPTIONS}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="scene-duration" className="text-[12px] font-semibold">Durasi (detik)</label>
                  <input
                    id="scene-duration"
                    type="number"
                    min={0.5}
                    max={60}
                    step={0.5}
                    value={selected.duration_sec}
                    onChange={(e) => {
                      const n = Number(e.target.value)
                      updateSelected({ duration_sec: Number.isFinite(n) ? Math.max(0.5, n) : 0.5 })
                    }}
                    className={cx(inputCls, 'h-10')}
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="scene-narration" className="text-[12px] font-semibold">Narasi / voice-over</label>
                <textarea
                  id="scene-narration"
                  rows={3}
                  value={selected.narration}
                  onChange={(e) => updateSelected({ narration: e.target.value })}
                  className={cx(inputCls, 'resize-y py-2.5 text-[13px] leading-relaxed')}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="scene-prompt" className="text-[12px] font-semibold">Prompt visual</label>
                <textarea
                  id="scene-prompt"
                  rows={5}
                  value={selected.visual_prompt}
                  onChange={(e) => updateSelected({ visual_prompt: e.target.value })}
                  placeholder="Deskripsi visual satu frame untuk generate gambar…"
                  className={cx(inputCls, 'resize-y py-2.5 text-[12.5px] leading-relaxed')}
                />
                <p className="text-[11px] leading-snug text-muted">
                  Tulis untuk satu frame. Jangan minta teks/caption di dalam gambar; teks overlay diatur terpisah.
                </p>
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="scene-overlay" className="text-[12px] font-semibold">Teks overlay</label>
                <input
                  id="scene-overlay"
                  value={selected.overlay_text}
                  onChange={(e) => updateSelected({ overlay_text: e.target.value })}
                  placeholder="Opsional, mis. Kulit Cerah"
                  className={cx(inputCls, 'h-10')}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="text-[12px] font-semibold">Foto produk acuan</span>
                <Select
                  label="Foto produk acuan"
                  value={selected.product_photo ?? photos[0] ?? ''}
                  onChange={(v) => updateSelected({ product_photo: v })}
                  options={
                    photos.length
                      ? photos.map((file, i) => ({ value: file, label: `Foto ${i + 1}${i === 0 ? ' (utama)' : ''}` }))
                      : [{ value: '', label: 'Belum ada foto' }]
                  }
                />
                <p className="text-[11px] leading-snug text-muted">
                  Foto ini jadi referensi identitas produk saat generate gambar.
                </p>
              </div>
            </div>
          </aside>
        )}
      </div>

      <footer className="flex min-w-0 shrink-0 flex-wrap items-center gap-3 border-t border-line bg-surface px-6 py-3">
        <div className="flex min-w-0 flex-col">
          <span className="text-[13px] font-semibold">
            {scenes.length} scene · {fmtSec(totalSec)} / target {fmtSec(project.duration_sec)}
          </span>
          <span className={cx('text-[11px]', durationMismatch ? 'text-sun-ink' : 'text-muted')}>
            {durationMismatch
              ? 'Total durasi scene belum sama dengan durasi project.'
              : dirty
                ? 'Ada perubahan storyboard yang belum disimpan.'
                : 'Storyboard tersimpan di project ini.'}
          </span>
        </div>
        <div className="flex-1" />
        <Button
          variant="secondary"
          icon={<Save className="size-4" />}
          loading={saving}
          disabled={!dirty || busy}
          onClick={() => void saveInternal()}
        >
          Simpan storyboard
        </Button>
        <Button
          variant="primary"
          icon={<ArrowRight className="size-4" />}
          disabled={busy}
          onClick={() => void nextStep()}
        >
          Lanjut ke editor
        </Button>
      </footer>
    </div>
  )
}
