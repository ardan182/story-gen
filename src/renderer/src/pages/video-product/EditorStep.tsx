import { useEffect, useMemo, useRef, useState } from 'react'
import { Captions, Megaphone, Music, Type, Volume2 } from 'lucide-react'
import type {
  VideoProduct,
  VideoProductCtaSettings,
  VideoProductEditorSettings,
  VideoProductScene,
  VideoProductStoryboard
} from '@shared/types'
import { Badge, Button, Segmented, Spinner, cx, inputCls } from '../../components/ui'
import { Select } from '../../components/Select'
import { errorText } from '../../lib/format'
import { useApp } from '../../store/app'

type InspectorTab = 'audio' | 'caption' | 'overlay' | 'cta'

const INSPECTOR_TABS: { id: InspectorTab; label: string; icon: typeof Volume2 }[] = [
  { id: 'audio', label: 'Audio', icon: Volume2 },
  { id: 'caption', label: 'Caption', icon: Captions },
  { id: 'overlay', label: 'Overlay', icon: Type },
  { id: 'cta', label: 'CTA', icon: Megaphone }
]

function parsePhotos(raw: string): string[] {
  try {
    const list = JSON.parse(raw) as unknown
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

function parseScenes(raw: string | null): VideoProductScene[] {
  if (!raw) return []
  try {
    const obj = JSON.parse(raw) as Partial<VideoProductStoryboard>
    return Array.isArray(obj.scenes) ? obj.scenes : []
  } catch {
    return []
  }
}

function formatSec(sec: number): string {
  const r = Math.round(sec * 10) / 10
  return `${Number.isInteger(r) ? r : r.toFixed(1)} dtk`
}

function baseName(rel: string): string {
  const parts = rel.split(/[\\/]/)
  return parts[parts.length - 1] || rel
}

function ToggleRow({
  label,
  hint,
  checked,
  onChange,
  disabled
}: {
  label: string
  hint?: string
  checked: boolean
  onChange: (v: boolean) => void
  disabled?: boolean
}) {
  return (
    <label className={cx('flex cursor-pointer items-start gap-2.5', disabled && 'opacity-50')}>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 size-4 accent-ink"
      />
      <span className="min-w-0">
        <span className="block text-[12.5px] font-semibold">{label}</span>
        {hint && <span className="block text-[11px] leading-snug text-muted">{hint}</span>}
      </span>
    </label>
  )
}

function RangeRow({
  label,
  value,
  onChange,
  disabled
}: {
  label: string
  value: number
  onChange: (v: number) => void
  disabled?: boolean
}) {
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 100)
  return (
    <label className={cx('flex flex-col gap-1.5', disabled && 'opacity-50')}>
      <span className="flex items-center justify-between text-[12px] font-semibold">
        <span>{label}</span>
        <span className="font-mono text-[11px] text-muted">{pct}%</span>
      </span>
      <input
        type="range"
        min={0}
        max={100}
        step={1}
        value={pct}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value) / 100)}
        className="h-1.5 w-full accent-ink"
      />
    </label>
  )
}

export function EditorStep({
  project,
  onOpenRender
}: {
  project: VideoProduct
  onOpenRender: () => void
}) {
  const toast = useApp((s) => s.toast)
  const scenes = useMemo(() => parseScenes(project.scenes_json), [project.scenes_json])
  const photos = useMemo(() => parsePhotos(project.product_photos_json), [project.product_photos_json])
  const [tab, setTab] = useState<InspectorTab>('audio')
  const [settings, setSettings] = useState<VideoProductEditorSettings | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(scenes[0]?.id ?? null)
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const loadedRef = useRef(false)

  useEffect(() => {
    loadedRef.current = false
    setSettings(null)
    setSelectedId(scenes[0]?.id ?? null)
    window.api.videoProduct
      .getEditor(project.id)
      .then((s) => {
        setSettings(s)
        loadedRef.current = true
        setDirty(false)
      })
      .catch((e) => toast('error', errorText(e)))
  }, [project.id])

  useEffect(() => {
    if (!settings || !dirty || !loadedRef.current) return
    const timer = window.setTimeout(() => {
      window.api.videoProduct
        .saveEditor(project.id, settings)
        .then((saved) => {
          setSettings(saved)
          setDirty(false)
        })
        .catch((e) => toast('error', errorText(e)))
    }, 450)
    return () => window.clearTimeout(timer)
  }, [settings, dirty, project.id])

  const update = (patch: Partial<VideoProductEditorSettings>): void => {
    setSettings((prev) => (prev ? { ...prev, ...patch } : prev))
    setDirty(true)
  }
  const updateCaption = (patch: Partial<VideoProductEditorSettings['caption']>): void => {
    setSettings((prev) => (prev ? { ...prev, caption: { ...prev.caption, ...patch } } : prev))
    setDirty(true)
  }
  const updateOverlay = (patch: Partial<VideoProductEditorSettings['overlay']>): void => {
    setSettings((prev) => (prev ? { ...prev, overlay: { ...prev.overlay, ...patch } } : prev))
    setDirty(true)
  }
  const updateCta = (patch: Partial<VideoProductCtaSettings>): void => {
    setSettings((prev) => (prev ? { ...prev, cta: { ...prev.cta, ...patch } } : prev))
    setDirty(true)
  }

  const saveNow = async (silent = true): Promise<boolean> => {
    if (!settings) return false
    setSaving(true)
    try {
      const saved = await window.api.videoProduct.saveEditor(project.id, settings)
      setSettings(saved)
      setDirty(false)
      if (!silent) toast('success', 'Pengaturan editor disimpan.')
      return true
    } catch (e) {
      toast('error', errorText(e))
      return false
    } finally {
      setSaving(false)
    }
  }

  const openRender = async (): Promise<void> => {
    if (dirty) {
      const ok = await saveNow(true)
      if (!ok) return
    }
    onOpenRender()
  }

  const pickMusic = async (): Promise<void> => {
    try {
      const next = await window.api.videoProduct.pickMusic(project.id)
      setSettings(next)
      setDirty(false)
      if (next.music_file) toast('success', `Musik dipilih: ${baseName(next.music_file)}`)
    } catch (e) {
      toast('error', errorText(e))
    }
  }

  const selected = scenes.find((s) => s.id === selectedId) ?? scenes[0] ?? null
  const selectedIndex = selected ? scenes.findIndex((s) => s.id === selected.id) : -1
  const totalSec = scenes.reduce((sum, s) => sum + (Number(s.duration_sec) || 0), 0)

  const previewSrc = useMemo(() => {
    if (!selected) return null
    if (selected.image_path) {
      return `studio://vprod/${project.id}/scenes/${encodeURIComponent(selected.image_path)}?v=${project.updated_at}`
    }
    const file = selected.product_photo && photos.includes(selected.product_photo) ? selected.product_photo : photos[0]
    return file
      ? `studio://vprod/${project.id}/product-photos/${encodeURIComponent(file)}?v=${project.updated_at}`
      : null
  }, [selected, photos, project.id, project.updated_at])

  const aspectClass =
    project.format === '9:16' ? 'aspect-[9/16]' : project.format === '1:1' ? 'aspect-square' : 'aspect-video'
  const previewWidthClass =
    project.format === '9:16' ? 'w-[190px]' : project.format === '1:1' ? 'w-[300px]' : 'w-[min(100%,560px)]'

  const captionPosClass =
    settings?.caption.position === 'atas'
      ? 'top-[10%]'
      : settings?.caption.position === 'tengah'
        ? 'top-1/2 -translate-y-1/2'
        : 'bottom-[9%]'
  const ctaPosClass =
    settings?.cta.position === 'atas'
      ? 'top-[22%]'
      : settings?.cta.position === 'tengah'
        ? 'top-1/2 -translate-y-1/2'
        : 'bottom-[24%]'

  if (!scenes.length) {
    return (
      <div className="flex h-full items-center justify-center px-6 text-center text-sm text-muted">
        Buat storyboard dulu di tab Storyboard sebelum membuka Editor.
      </div>
    )
  }

  if (!settings) {
    return (
      <div className="flex h-full items-center justify-center gap-2 text-sm text-muted">
        <Spinner /> Memuat pengaturan editor…
      </div>
    )
  }

  return (
    <div className="grid h-full min-h-0" style={{ gridTemplateRows: 'minmax(0,1fr) 124px' }}>
      <div className="grid min-h-0 grid-cols-[84px_minmax(0,1fr)_360px]">
        <nav aria-label="Panel editor" className="flex flex-col items-center gap-1.5 border-r border-line bg-surface py-3">
          {INSPECTOR_TABS.map((t) => {
            const Icon = t.icon
            const active = tab === t.id
            return (
              <button
                key={t.id}
                type="button"
                aria-pressed={active}
                onClick={() => setTab(t.id)}
                className={cx(
                  'flex w-[64px] flex-col items-center gap-1 rounded-2xl px-1 py-2 text-[10.5px] font-semibold transition-colors',
                  active ? 'bg-ink text-paper' : 'text-ink-2 hover:bg-sand'
                )}
              >
                <Icon className="size-[18px]" />
                {t.label}
              </button>
            )
          })}
        </nav>

        <section className="flex min-h-0 min-w-0 flex-col overflow-hidden bg-paper">
          <div className="flex h-12 shrink-0 items-center gap-2 border-b border-line bg-surface px-4">
            <span className="text-[12px] font-semibold">Preview</span>
            {selected && (
              <span className="truncate text-[12px] text-muted">
                Scene {selectedIndex + 1} · {selected.title} · {formatSec(selected.duration_sec)}
              </span>
            )}
            <div className="flex-1" />
            <Badge tone="draft" className="text-[10.5px]">
              {project.format} · {project.duration_sec} dtk
            </Badge>
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden p-5">
            <div
              className={cx(
                'relative overflow-hidden rounded-xl border border-line bg-sand shadow-ink-md',
                previewWidthClass,
                aspectClass
              )}
            >
              {previewSrc ? (
                <img src={previewSrc} alt={selected?.title ?? 'Preview'} className="size-full object-cover" />
              ) : (
                <div className="flex size-full items-center justify-center text-sm text-muted">Tidak ada gambar</div>
              )}

              {settings.overlay.headline.trim() && (
                <div className="absolute left-[6%] top-[5%] max-w-[62%] text-[12px] font-extrabold leading-tight text-white drop-shadow-[0_2px_2px_rgba(0,0,0,0.75)]">
                  {settings.overlay.headline}
                </div>
              )}
              {settings.overlay.promo_badge.trim() && (
                <div className="absolute right-[5%] top-[5%] rounded-md border-2 border-[#111] bg-[#FFD84D] px-1.5 py-0.5 text-[10px] font-extrabold leading-tight text-[#111]">
                  {settings.overlay.promo_badge}
                </div>
              )}
              {settings.overlay.price.trim() && (
                <div className="absolute bottom-[6%] left-[5%] text-[13px] font-extrabold leading-none text-[#FFE14D] drop-shadow-[0_2px_2px_rgba(0,0,0,0.8)]">
                  {settings.overlay.price}
                </div>
              )}

              {settings.caption.enabled && selected?.narration.trim() && (
                <div
                  className={cx('absolute inset-x-2 text-center', captionPosClass)}
                  style={{
                    color: settings.caption.highlight_words
                      ? settings.caption.highlight_color
                      : settings.caption.color
                  }}
                >
                  <span
                    className={cx(
                      'inline text-[11px] leading-snug',
                      settings.caption.style === 'bold' || settings.caption.style === 'boxed'
                        ? 'font-extrabold'
                        : 'font-semibold',
                      settings.caption.style === 'boxed' && 'bg-black/70 px-1.5 py-0.5',
                      settings.caption.size === 'kecil'
                        ? 'text-[9.5px]'
                        : settings.caption.size === 'besar'
                          ? 'text-[12.5px]'
                          : 'text-[11px]'
                    )}
                    style={{ textShadow: '0 2px 2px rgba(0,0,0,0.85)' }}
                  >
                    {selected.narration}
                  </span>
                </div>
              )}

              {selectedIndex === scenes.length - 1 && settings.cta.text.trim() && (
                <div className={cx('absolute inset-x-3 flex justify-center', ctaPosClass)}>
                  <span
                    className={cx(
                      'max-w-[88%] text-center text-[12px] font-extrabold leading-tight',
                      settings.cta.style === 'pill' && 'rounded-full bg-[#FF5722] px-3 py-1.5 text-white',
                      settings.cta.style === 'banner' && 'w-full bg-[#FF5722] px-2 py-1 text-white',
                      settings.cta.style === 'bold' && 'text-[#FFD84D] drop-shadow-[0_2px_2px_rgba(0,0,0,0.85)]'
                    )}
                  >
                    {settings.cta.text}
                  </span>
                </div>
              )}
            </div>
          </div>
        </section>

        <aside className="flex min-h-0 min-w-0 flex-col overflow-hidden border-l border-line bg-surface">
          <div className="flex h-12 shrink-0 items-center justify-between border-b border-line px-4">
            <span className="text-[13px] font-semibold">
              {INSPECTOR_TABS.find((t) => t.id === tab)?.label}
            </span>
            <span className="text-[11px] text-muted">
              {saving ? 'Menyimpan…' : dirty ? 'Menyimpan perubahan…' : 'Tersimpan otomatis'}
            </span>
          </div>
          <div className="scroll-thin flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
            {tab === 'audio' && (
              <>
                <ToggleRow
                  label="Narasi suara AI"
                  hint={`Suara ${project.narrator_voice} · ${project.language}. Memakai Gemini TTS saat render.`}
                  checked={settings.narrator_enabled}
                  onChange={(v) => update({ narrator_enabled: v })}
                />
                <RangeRow
                  label="Volume narator"
                  value={settings.narrator_volume}
                  onChange={(v) => update({ narrator_volume: v })}
                  disabled={!settings.narrator_enabled}
                />
                <div className="border-t border-line pt-4">
                  <div className="mb-2 flex items-center gap-2">
                    <Music className="size-4 text-ink-2" />
                    <span className="text-[12.5px] font-semibold">Musik background</span>
                  </div>
                  {settings.music_file ? (
                    <div className="mb-3 flex items-center gap-2 rounded-xl border border-line bg-paper px-3 py-2">
                      <span className="min-w-0 flex-1 truncate text-[12px] font-medium">{baseName(settings.music_file)}</span>
                      <Button size="sm" variant="ghost" onClick={() => update({ music_file: null })}>
                        Hapus
                      </Button>
                    </div>
                  ) : (
                    <p className="mb-3 text-[11.5px] text-muted">Belum ada musik background.</p>
                  )}
                  <Button size="sm" variant="secondary" icon={<Music className="size-4" />} onClick={() => void pickMusic()}>
                    {settings.music_file ? 'Ganti musik' : 'Pilih musik'}
                  </Button>
                  <p className="mt-1.5 text-[11px] text-muted">Format yang didukung: MP3, WAV, M4A, OGG.</p>
                </div>
                <RangeRow
                  label="Volume musik"
                  value={settings.music_volume}
                  onChange={(v) => update({ music_volume: v })}
                  disabled={!settings.music_file}
                />
                <ToggleRow
                  label="Fade in / fade out musik"
                  checked={settings.music_fade}
                  onChange={(v) => update({ music_fade: v })}
                  disabled={!settings.music_file}
                />
              </>
            )}

            {tab === 'caption' && (
              <>
                <ToggleRow
                  label="Aktifkan caption otomatis"
                  hint="Diambil dari narasi tiap scene lalu dibakar ke video."
                  checked={settings.caption.enabled}
                  onChange={(v) => updateCaption({ enabled: v })}
                />
                <div className="flex flex-col gap-1.5">
                  <span className="text-[12px] font-semibold">Gaya caption</span>
                  <Segmented
                    value={settings.caption.style}
                    onChange={(v) => updateCaption({ style: v })}
                    options={[
                      { id: 'basic', label: 'Basic' },
                      { id: 'bold', label: 'Bold' },
                      { id: 'boxed', label: 'Boxed' }
                    ]}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <span className="text-[12px] font-semibold">Ukuran</span>
                  <Segmented
                    value={settings.caption.size}
                    onChange={(v) => updateCaption({ size: v })}
                    options={[
                      { id: 'kecil', label: 'Kecil' },
                      { id: 'sedang', label: 'Sedang' },
                      { id: 'besar', label: 'Besar' }
                    ]}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <span className="text-[12px] font-semibold">Posisi</span>
                  <Segmented
                    value={settings.caption.position}
                    onChange={(v) => updateCaption({ position: v })}
                    options={[
                      { id: 'atas', label: 'Atas' },
                      { id: 'tengah', label: 'Tengah' },
                      { id: 'bawah', label: 'Bawah' }
                    ]}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1.5">
                    <span className="text-[12px] font-semibold">Warna caption</span>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={settings.caption.color}
                        onChange={(e) => updateCaption({ color: e.target.value })}
                        className="size-9 rounded-lg border border-line bg-paper p-0.5"
                      />
                      <span className="font-mono text-[11px] text-muted">{settings.caption.color}</span>
                    </div>
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className="text-[12px] font-semibold">Warna highlight</span>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={settings.caption.highlight_color}
                        onChange={(e) => updateCaption({ highlight_color: e.target.value })}
                        className="size-9 rounded-lg border border-line bg-paper p-0.5"
                      />
                      <span className="font-mono text-[11px] text-muted">{settings.caption.highlight_color}</span>
                    </div>
                  </label>
                </div>
                <ToggleRow
                  label="Highlight kata kunci"
                  hint="Pakai warna highlight untuk teks caption."
                  checked={settings.caption.highlight_words}
                  onChange={(v) => updateCaption({ highlight_words: v })}
                />
              </>
            )}

            {tab === 'overlay' && (
              <>
                <div className="flex flex-col gap-1.5">
                  <span className="text-[12px] font-semibold">Headline</span>
                  <input
                    value={settings.overlay.headline}
                    onChange={(e) => updateOverlay({ headline: e.target.value })}
                    maxLength={90}
                    placeholder="Contoh: Kulit Cerah Setiap Hari"
                    className={cx(inputCls, 'h-10')}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <span className="text-[12px] font-semibold">Harga</span>
                  <input
                    value={settings.overlay.price}
                    onChange={(e) => updateOverlay({ price: e.target.value })}
                    maxLength={40}
                    placeholder="Contoh: Rp89.000"
                    className={cx(inputCls, 'h-10')}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <span className="text-[12px] font-semibold">Badge promo</span>
                  <input
                    value={settings.overlay.promo_badge}
                    onChange={(e) => updateOverlay({ promo_badge: e.target.value })}
                    maxLength={40}
                    placeholder="Contoh: PROMO 50%"
                    className={cx(inputCls, 'h-10')}
                  />
                </div>
                <p className="text-[11px] leading-relaxed text-muted">
                  Kosongkan field untuk menyembunyikan overlay. Overlay tampil sepanjang video.
                </p>
              </>
            )}

            {tab === 'cta' && (
              <>
                <div className="flex flex-col gap-1.5">
                  <span className="text-[12px] font-semibold">Teks CTA</span>
                  <input
                    value={settings.cta.text}
                    onChange={(e) => updateCta({ text: e.target.value })}
                    maxLength={80}
                    placeholder="Cek keranjang kuning"
                    className={cx(inputCls, 'h-10')}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <span className="text-[12px] font-semibold">Posisi</span>
                  <Segmented
                    value={settings.cta.position}
                    onChange={(v) => updateCta({ position: v })}
                    options={[
                      { id: 'atas', label: 'Atas' },
                      { id: 'tengah', label: 'Tengah' },
                      { id: 'bawah', label: 'Bawah' }
                    ]}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <span className="text-[12px] font-semibold">Gaya badge</span>
                  <Select
                    label="Gaya badge CTA"
                    value={settings.cta.style}
                    onChange={(v) => updateCta({ style: v })}
                    options={[
                      { value: 'pill', label: 'Pill' },
                      { value: 'banner', label: 'Banner' },
                      { value: 'bold', label: 'Bold' }
                    ]}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <span className="text-[12px] font-semibold">Durasi tampil (detik)</span>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    step={0.5}
                    value={settings.cta.duration_sec}
                    onChange={(e) => updateCta({ duration_sec: Math.max(1, Math.min(10, Number(e.target.value) || 3)) })}
                    className={cx(inputCls, 'h-10 w-28')}
                  />
                  <p className="text-[11px] text-muted">
                    Tampil di {settings.cta.duration_sec} detik terakhir dari total {formatSec(totalSec)}.
                  </p>
                </div>
              </>
            )}
          </div>
        </aside>
      </div>

      <div className="flex min-w-0 items-stretch border-t border-line bg-surface">
        <div className="flex w-[84px] shrink-0 flex-col items-center justify-center border-r border-line px-2 text-center">
          <span className="text-[10.5px] uppercase tracking-wide text-muted">Scenes</span>
          <span className="font-display text-[20px] font-bold leading-tight">{scenes.length}</span>
        </div>
        <div className="scroll-thin flex min-w-0 flex-1 items-stretch gap-2 overflow-x-auto px-4 py-3">
          {scenes.map((s, i) => {
            const on = s.id === selected?.id
            const src = s.image_path
              ? `studio://vprod/${project.id}/scenes/${encodeURIComponent(s.image_path)}?v=${project.updated_at}`
              : s.product_photo
                ? `studio://vprod/${project.id}/product-photos/${encodeURIComponent(s.product_photo)}?v=${project.updated_at}`
                : photos[0]
                  ? `studio://vprod/${project.id}/product-photos/${encodeURIComponent(photos[0])}?v=${project.updated_at}`
                  : null
            return (
              <button
                key={s.id}
                type="button"
                aria-pressed={on}
                onClick={() => setSelectedId(s.id)}
                style={{ flexGrow: Math.max(1, s.duration_sec) }}
                className={cx(
                  'relative flex min-w-[110px] max-w-[230px] flex-1 basis-0 flex-col justify-end overflow-hidden rounded-xl border text-left transition-colors',
                  on ? 'border-2 border-accent shadow-ink-md' : 'border-line hover:border-line-3'
                )}
              >
                {src && <img src={src} alt="" className="absolute inset-0 size-full object-cover" />}
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-black/20" />
                <span className="absolute left-1.5 top-1.5 rounded bg-black/70 px-1.5 py-0.5 font-mono text-[10px] text-white">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <span className="absolute right-1.5 top-1.5 rounded bg-surface/90 px-1.5 py-0.5 font-mono text-[10px]">
                  {formatSec(s.duration_sec)}
                </span>
                <div className="relative min-w-0 px-2 pb-1.5">
                  <p className="truncate text-[11.5px] font-semibold text-white">{s.title}</p>
                  <p className="line-clamp-2 text-[10px] leading-snug text-white/75">{s.narration}</p>
                </div>
              </button>
            )
          })}
        </div>
        <div className="flex w-[190px] shrink-0 flex-col justify-center gap-2 border-l border-line px-4">
          <span className="text-[10.5px] uppercase tracking-wide text-muted">Total durasi</span>
          <span className="text-[15px] font-semibold leading-none">{formatSec(totalSec)}</span>
          <Button
            variant="primary"
            size="sm"
            loading={saving}
            onClick={() => void openRender()}
            className="mt-1 w-full"
          >
            Lanjut ke render
          </Button>
        </div>
      </div>
    </div>
  )
}
