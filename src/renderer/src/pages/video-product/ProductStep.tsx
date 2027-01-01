import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import { Image as ImageIcon, Plus, Sparkles, Star, Upload, X } from 'lucide-react'
import type {
  BackgroundAsset,
  PresenterAsset,
  ProductAsset,
  ProductCategory,
  VideoProduct,
  VideoProductAspect,
  VoiceOption
} from '@shared/types'
import {
  BACKGROUND_CATEGORIES,
  NARRATION_FORMATS,
  PRODUCT_CATEGORIES,
  VIDEO_VISUAL_STYLES
} from '@shared/styles'
import { Button, Field, Segmented, Spinner, confirmDialog, cx, inputCls } from '../../components/ui'
import { Select } from '../../components/Select'
import { ProductPicker } from '../../components/ProductPicker'
import { PresenterPicker } from '../../components/PresenterPicker'
import { BackgroundPicker } from '../../components/BackgroundPicker'
import { errorText } from '../../lib/format'
import { useApp } from '../../store/app'

const MAX_PHOTOS = 8
const MAX_FILE = 6 * 1024 * 1024

function parsePhotos(raw: string): string[] {
  try {
    const list = JSON.parse(raw) as unknown
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

function parseBenefits(raw: string | null): string[] {
  if (!raw) return []
  try {
    const list = JSON.parse(raw) as unknown
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(new Error('Gagal membaca foto'))
    reader.readAsDataURL(file)
  })
}

function photoUrl(project: VideoProduct, file: string): string {
  return `studio://vprod/${project.id}/product-photos/${file}?v=${project.updated_at}`
}

function presenterSheetUrl(a: PresenterAsset): string {
  return `studio://presenterlib/${a.id}/${a.sheet_path}?v=${a.updated_at}`
}

function presenterPortraitUrl(a: PresenterAsset): string | null {
  return a.portrait_path ? `studio://presenterlib/${a.id}/${a.portrait_path}?v=${a.updated_at}` : null
}

function backgroundUrl(a: BackgroundAsset): string {
  return `studio://bglib/${a.file_path}?v=${a.updated_at}`
}

function backgroundCategoryName(id: string): string {
  return BACKGROUND_CATEGORIES.find((c) => c.id === id)?.name ?? id
}

export function ProductStep({
  project,
  onUpdated
}: {
  project: VideoProduct
  onUpdated: (project: VideoProduct) => void
}) {
  const toast = useApp((s) => s.toast)
  const [name, setName] = useState(project.name === 'Video produk baru' ? '' : project.name)
  const [category, setCategory] = useState<string>(project.category)
  const [price, setPrice] = useState(project.price ?? '')
  const [benefitsText, setBenefitsText] = useState(parseBenefits(project.benefits_json).join('\n'))
  const [problem, setProblem] = useState(project.problem ?? '')
  const [targetAudience, setTargetAudience] = useState(project.target_audience ?? '')
  const [cta, setCta] = useState(project.cta || 'Cek keranjang kuning')
  const [format, setFormat] = useState<VideoProductAspect>(project.format)
  const [durationSec, setDurationSec] = useState(project.duration_sec)
  const [language, setLanguage] = useState(project.language || 'Indonesia')
  const [narratorVoice, setNarratorVoice] = useState(project.narrator_voice)
  const [narrationFormat, setNarrationFormat] = useState(project.narration_format)
  const [visualStyle, setVisualStyle] = useState(project.visual_style)
  const [presenterId, setPresenterId] = useState<string | null>(project.presenter_id)
  const [backgroundId, setBackgroundId] = useState<string | null>(project.background_id)

  const [voices, setVoices] = useState<VoiceOption[]>([])
  const [presenters, setPresenters] = useState<PresenterAsset[]>([])
  const [backgrounds, setBackgrounds] = useState<BackgroundAsset[]>([])
  const [pickerProduct, setPickerProduct] = useState(false)
  const [pickerPresenter, setPickerPresenter] = useState(false)
  const [pickerBackground, setPickerBackground] = useState(false)
  const [uploadingPhotos, setUploadingPhotos] = useState(false)
  const [saving, setSaving] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const photos = useMemo(() => parsePhotos(project.product_photos_json), [project.product_photos_json])
  const presenter = useMemo(() => presenters.find((p) => p.id === presenterId) ?? null, [presenters, presenterId])
  const background = useMemo(() => backgrounds.find((b) => b.id === backgroundId) ?? null, [backgrounds, backgroundId])

  useEffect(() => {
    window.api.settings
      .voices('gemini')
      .then(setVoices)
      .catch(() => setVoices([]))
    window.api.presenterAssets
      .list()
      .then(setPresenters)
      .catch(() => setPresenters([]))
    window.api.backgroundAssets
      .list()
      .then(setBackgrounds)
      .catch(() => setBackgrounds([]))
  }, [])

  const addFiles = async (incoming: FileList | File[]): Promise<void> => {
    const files = Array.from(incoming)
    if (!files.length) return
    const room = MAX_PHOTOS - photos.length
    if (room <= 0) {
      toast('error', `Maksimal ${MAX_PHOTOS} foto produk.`)
      return
    }
    const dataUrls: string[] = []
    let skipped = 0
    for (const file of files.slice(0, room)) {
      if (!/^image\/(png|jpeg|webp)$/i.test(file.type) || file.size > MAX_FILE) {
        skipped++
        continue
      }
      try {
        dataUrls.push(await readFileAsDataUrl(file))
      } catch {
        skipped++
      }
    }
    if (files.length > room) toast('error', `Maksimal ${MAX_PHOTOS} foto. Foto berlebih diabaikan.`)
    if (skipped > 0) toast('error', `${skipped} foto dilewati. Pakai JPG/PNG/WebP maksimal 6 MB per foto.`)
    if (!dataUrls.length) return
    setUploadingPhotos(true)
    try {
      const updated = await window.api.videoProduct.addPhotos(project.id, dataUrls)
      onUpdated(updated)
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setUploadingPhotos(false)
    }
  }

  const onPickFiles = (e: ChangeEvent<HTMLInputElement>): void => {
    if (e.target.files) void addFiles(e.target.files)
    e.target.value = ''
  }

  const onDrop = (e: DragEvent<HTMLDivElement>): void => {
    e.preventDefault()
    if (e.dataTransfer.files?.length) void addFiles(e.dataTransfer.files)
  }

  const removePhoto = async (file: string): Promise<void> => {
    try {
      const updated = await window.api.videoProduct.removePhoto(project.id, file)
      onUpdated(updated)
    } catch (e) {
      toast('error', errorText(e))
    }
  }

  const promotePhoto = async (file: string): Promise<void> => {
    try {
      const updated = await window.api.videoProduct.promotePhoto(project.id, file)
      onUpdated(updated)
    } catch (e) {
      toast('error', errorText(e))
    }
  }

  const applyProductAsset = async (asset: ProductAsset): Promise<void> => {
    if (photos.length > 0) {
      const ok = await confirmDialog({
        title: 'Ganti foto produk?',
        body: `Foto produk saat ini akan diganti dengan foto sumber dari "${asset.name}".`,
        confirm: 'Ganti foto',
        danger: true
      })
      if (!ok) return
    }
    try {
      const updated = await window.api.videoProduct.setPhotosFromAsset(project.id, asset.id)
      onUpdated(updated)
      toast('success', `Foto produk diambil dari "${asset.name}".`)
    } catch (e) {
      toast('error', errorText(e))
    }
  }

  const applyPresenter = async (asset: PresenterAsset): Promise<void> => {
    setPresenterId(asset.id)
    try {
      const updated = await window.api.videoProduct.update(project.id, { presenter_id: asset.id })
      onUpdated(updated)
    } catch (e) {
      setPresenterId(project.presenter_id)
      toast('error', errorText(e))
    }
  }

  const clearPresenter = async (): Promise<void> => {
    setPresenterId(null)
    try {
      const updated = await window.api.videoProduct.update(project.id, { presenter_id: null })
      onUpdated(updated)
    } catch (e) {
      setPresenterId(project.presenter_id)
      toast('error', errorText(e))
    }
  }

  const applyBackground = async (asset: BackgroundAsset): Promise<void> => {
    setBackgroundId(asset.id)
    try {
      const updated = await window.api.videoProduct.update(project.id, { background_id: asset.id })
      onUpdated(updated)
    } catch (e) {
      setBackgroundId(project.background_id)
      toast('error', errorText(e))
    }
  }

  const clearBackground = async (): Promise<void> => {
    setBackgroundId(null)
    try {
      const updated = await window.api.videoProduct.update(project.id, { background_id: null })
      onUpdated(updated)
    } catch (e) {
      setBackgroundId(project.background_id)
      toast('error', errorText(e))
    }
  }

  const benefits = benefitsText
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 5)

  const incompleteReason = !name.trim()
    ? 'Isi nama produk dulu.'
    : !category
      ? 'Pilih kategori produk dulu.'
      : photos.length === 0
        ? 'Unggah minimal satu foto produk.'
        : ''

  const save = async (next?: 'script'): Promise<void> => {
    if (incompleteReason) {
      toast('error', incompleteReason)
      return
    }
    setSaving(true)
    try {
      const updated = await window.api.videoProduct.update(project.id, {
        name: name.trim(),
        category: category as ProductCategory,
        price: price.trim() || null,
        benefits,
        problem: problem.trim() || null,
        target_audience: targetAudience.trim() || null,
        cta: cta.trim() || 'Cek keranjang kuning',
        format,
        duration_sec: durationSec,
        language,
        narrator_voice: narratorVoice,
        narration_format: narrationFormat,
        visual_style: visualStyle,
        presenter_id: presenterId,
        background_id: backgroundId
      })
      onUpdated(updated)
      toast('success', 'Produk disimpan.')
      if (next === 'script') toast('info', 'Langkah Naskah akan dibangun di fase berikutnya.')
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setSaving(false)
    }
  }

  const voiceOptions = useMemo(() => {
    const list = voices.map((v) => ({ value: v.id, label: v.name }))
    if (narratorVoice && !list.some((o) => o.value === narratorVoice)) {
      list.unshift({ value: narratorVoice, label: narratorVoice })
    }
    return list.length ? list : [{ value: narratorVoice || 'Kore', label: narratorVoice || 'Kore' }]
  }, [voices, narratorVoice])

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[280px_minmax(0,1fr)] xl:grid-cols-[280px_minmax(0,1fr)_340px]">
        {/* 1 Foto Produk */}
        <section className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5">
          <div className="flex items-center gap-2">
            <span className="flex size-6 items-center justify-center rounded-full bg-ink text-xs font-bold text-paper">1</span>
            <h2 className="text-[17px] font-semibold">Foto Produk</h2>
            <span className="ml-auto text-[12px] text-muted">{photos.length}/{MAX_PHOTOS}</span>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            multiple
            className="hidden"
            onChange={onPickFiles}
          />
          {photos.length < MAX_PHOTOS && (
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={onDrop}
              onClick={() => !uploadingPhotos && fileRef.current?.click()}
              className="flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-[1.5px] border-dashed border-line-2 bg-paper px-3 py-5 text-center"
            >
              {uploadingPhotos ? <Spinner className="size-5" /> : <Upload className="size-5 text-ink-2" />}
              <p className="text-[12.5px] text-ink-2">
                {uploadingPhotos ? 'Mengunggah foto…' : 'Tarik foto ke sini atau klik untuk pilih'}
              </p>
              <p className="text-[11px] text-muted">JPG/PNG/WebP · maks 6 MB</p>
            </div>
          )}
          {photos.length > 0 && (
            <div className="grid grid-cols-3 gap-2.5">
              {photos.map((file, i) => (
                <div key={file} className="relative aspect-square overflow-hidden rounded-xl border border-line bg-sand">
                  <img src={photoUrl(project, file)} alt={`Foto produk ${i + 1}`} className="size-full object-cover" />
                  {i === 0 ? (
                    <span className="absolute left-1 top-1 rounded bg-accent px-1.5 py-0.5 text-[10px] font-semibold text-white">
                      Utama
                    </span>
                  ) : (
                    <button
                      type="button"
                      title="Jadikan utama"
                      aria-label="Jadikan utama"
                      onClick={() => void promotePhoto(file)}
                      className="absolute left-1 top-1 flex size-6 items-center justify-center rounded-full bg-ink/75 text-paper hover:bg-ink"
                    >
                      <Star className="size-3" />
                    </button>
                  )}
                  <button
                    type="button"
                    title="Hapus foto"
                    aria-label="Hapus foto"
                    onClick={() => void removePhoto(file)}
                    className="absolute right-1 top-1 flex size-6 items-center justify-center rounded-full bg-ink/75 text-paper hover:bg-ink"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
          <Button
            variant="secondary"
            size="sm"
            icon={<ImageIcon className="size-4" />}
            onClick={() => setPickerProduct(true)}
            className="w-full"
          >
            Ambil dari Asset Produk
          </Button>
        </section>

        {/* 2 Info Produk */}
        <section className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5">
          <div className="flex items-center gap-2">
            <span className="flex size-6 items-center justify-center rounded-full bg-ink text-xs font-bold text-paper">2</span>
            <h2 className="text-[17px] font-semibold">Info Produk</h2>
          </div>
          <Field label="Nama video / produk">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={100}
              placeholder="Contoh: Serum Glow Vitamin C"
              className={cx(inputCls, 'h-11')}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <span className="text-[13px] font-semibold text-ink">Kategori produk</span>
              <Select
                label="Kategori produk"
                value={category}
                onChange={setCategory}
                options={[
                  { value: 'other', label: 'Pilih kategori' },
                  ...PRODUCT_CATEGORIES.map((c) => ({ value: c.id, label: c.name }))
                ]}
              />
            </div>
            <Field label="Harga (opsional)">
              <input
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="Contoh: Rp89.000"
                className={cx(inputCls, 'h-11')}
              />
            </Field>
          </div>
          <Field label="Keunggulan utama" hint="Satu keunggulan per baris. Maksimal 5 poin.">
            <textarea
              value={benefitsText}
              onChange={(e) => setBenefitsText(e.target.value)}
              rows={3}
              placeholder={'Ringan dan cepat menyerap\nTidak lengket\nCocok untuk kulit kusam'}
              className={cx(inputCls, 'resize-y py-2.5 leading-relaxed')}
            />
          </Field>
          <Field label="Masalah yang diselesaikan">
            <textarea
              value={problem}
              onChange={(e) => setProblem(e.target.value)}
              rows={2}
              placeholder="Contoh: kulit kusam dan terasa kering setelah aktivitas"
              className={cx(inputCls, 'resize-y py-2.5 leading-relaxed')}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Target pembeli">
              <input
                value={targetAudience}
                onChange={(e) => setTargetAudience(e.target.value)}
                placeholder="Contoh: perempuan 18–35"
                className={cx(inputCls, 'h-11')}
              />
            </Field>
            <Field label="Call to action">
              <input
                value={cta}
                onChange={(e) => setCta(e.target.value)}
                placeholder="Cek keranjang kuning"
                className={cx(inputCls, 'h-11')}
              />
            </Field>
          </div>

          <div className="flex flex-col gap-3 border-t border-line pt-4">
            <p className="text-[12px] font-semibold uppercase tracking-wide text-muted">Pengaturan video</p>
            <div className="flex flex-col gap-1.5">
              <span className="text-[13px] font-semibold text-ink">Format</span>
              <Segmented<VideoProductAspect>
                value={format}
                onChange={setFormat}
                options={[
                  { id: '9:16', label: 'Shorts 9:16' },
                  { id: '1:1', label: 'Feed 1:1' },
                  { id: '16:9', label: 'Landscape 16:9' }
                ]}
                className="self-start"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-[13px] font-semibold text-ink">Durasi</span>
              <Segmented<string>
                value={String(durationSec)}
                onChange={(v) => setDurationSec(Number(v))}
                options={[
                  { id: '15', label: '15 detik' },
                  { id: '30', label: '30 detik' },
                  { id: '45', label: '45 detik' },
                  { id: '60', label: '60 detik' }
                ]}
                className="self-start"
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <span className="text-[13px] font-semibold text-ink">Bahasa narasi</span>
                <Select
                  label="Bahasa narasi"
                  value={language}
                  onChange={setLanguage}
                  options={[
                    { value: 'Indonesia', label: 'Bahasa Indonesia' },
                    { value: 'English', label: 'English' }
                  ]}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="text-[13px] font-semibold text-ink">Suara narator</span>
                <Select label="Suara narator" value={narratorVoice} onChange={setNarratorVoice} options={voiceOptions} />
              </div>
            </div>
          </div>
        </section>

        {/* 3 Gaya Video */}
        <section className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5 xl:sticky xl:top-4">
          <div className="flex items-center gap-2">
            <span className="flex size-6 items-center justify-center rounded-full bg-ink text-xs font-bold text-paper">3</span>
            <h2 className="text-[17px] font-semibold">Gaya Video</h2>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] font-semibold text-ink">Format narasi</span>
            <div className="grid grid-cols-2 gap-2">
              {NARRATION_FORMATS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={narrationFormat === f.id}
                  onClick={() => setNarrationFormat(f.id)}
                  className={cx(
                    'flex flex-col gap-0.5 rounded-xl border px-2.5 py-2 text-left transition-colors',
                    narrationFormat === f.id ? 'border-ink bg-ink text-paper' : 'border-line bg-paper hover:border-ink-2'
                  )}
                >
                  <span className="text-[12px] font-semibold leading-tight">{f.name}</span>
                  <span className={cx('text-[10.5px] leading-snug', narrationFormat === f.id ? 'text-paper/70' : 'text-muted')}>
                    {f.description}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1.5 border-t border-line pt-3">
            <span className="text-[13px] font-semibold text-ink">Gaya visual</span>
            <div className="grid grid-cols-2 gap-2">
              {VIDEO_VISUAL_STYLES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  aria-pressed={visualStyle === s.id}
                  onClick={() => setVisualStyle(s.id)}
                  className={cx(
                    'flex flex-col gap-0.5 rounded-xl border px-2.5 py-2 text-left transition-colors',
                    visualStyle === s.id ? 'border-ink bg-ink text-paper' : 'border-line bg-paper hover:border-ink-2'
                  )}
                >
                  <span className="text-[12px] font-semibold leading-tight">{s.name}</span>
                  <span className={cx('text-[10.5px] leading-snug', visualStyle === s.id ? 'text-paper/70' : 'text-muted')}>
                    {s.description}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-2 border-t border-line pt-3">
            <span className="text-[13px] font-semibold text-ink">Presenter</span>
            {presenter ? (
              <div className="flex items-center gap-3 rounded-xl border border-line bg-paper p-2.5">
                <img
                  src={presenterPortraitUrl(presenter) ?? presenterSheetUrl(presenter)}
                  alt={presenter.name}
                  className="size-12 shrink-0 rounded-lg border border-line object-cover"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-semibold">{presenter.name}</p>
                  <p className="truncate text-[11px] text-muted">{presenter.voice_note ?? 'Tanpa catatan suara'}</p>
                </div>
                <Button size="sm" variant="secondary" onClick={() => setPickerPresenter(true)}>
                  Ganti
                </Button>
                <Button size="sm" variant="ghost" onClick={() => void clearPresenter()}>
                  Hapus
                </Button>
              </div>
            ) : (
              <Button
                variant="secondary"
                size="sm"
                icon={<Plus className="size-4" />}
                onClick={() => setPickerPresenter(true)}
                className="w-full"
              >
                Pilih presenter
              </Button>
            )}
            <p className="text-[11px] leading-snug text-muted">Dipakai untuk Presenter, Dialog, dan Review Jujur.</p>
          </div>

          <div className="flex flex-col gap-2 border-t border-line pt-3">
            <span className="text-[13px] font-semibold text-ink">Background</span>
            {background ? (
              <div className="flex items-center gap-3 rounded-xl border border-line bg-paper p-2.5">
                <img
                  src={backgroundUrl(background)}
                  alt={background.name}
                  className="h-12 w-20 shrink-0 rounded-lg border border-line object-cover"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-semibold">{background.name}</p>
                  <p className="text-[11px] text-muted">{backgroundCategoryName(background.category)}</p>
                </div>
                <Button size="sm" variant="secondary" onClick={() => setPickerBackground(true)}>
                  Ganti
                </Button>
                <Button size="sm" variant="ghost" onClick={() => void clearBackground()}>
                  Hapus
                </Button>
              </div>
            ) : (
              <Button
                variant="secondary"
                size="sm"
                icon={<ImageIcon className="size-4" />}
                onClick={() => setPickerBackground(true)}
                className="w-full"
              >
                Pilih background
              </Button>
            )}
          </div>
        </section>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-4">
        <p className="text-[12px] text-muted">
          {incompleteReason || 'Foto dan pengaturan tersimpan otomatis. Klik Simpan produk untuk menyimpan info produk.'}
        </p>
        <div className="flex items-center gap-2">
          <Button variant="secondary" disabled={!!incompleteReason || saving} loading={saving} onClick={() => void save()}>
            Simpan produk
          </Button>
          <Button
            variant="primary"
            icon={<Sparkles className="size-4" />}
            disabled={!!incompleteReason || saving}
            onClick={() => void save('script')}
          >
            Lanjut ke naskah
          </Button>
        </div>
      </div>

      <ProductPicker open={pickerProduct} onClose={() => setPickerProduct(false)} onSelect={(a) => void applyProductAsset(a)} />
      <PresenterPicker open={pickerPresenter} onClose={() => setPickerPresenter(false)} onSelect={(a) => void applyPresenter(a)} />
      <BackgroundPicker
        open={pickerBackground}
        onClose={() => setPickerBackground(false)}
        selectedId={backgroundId}
        onSelect={(a) => void applyBackground(a)}
      />
    </div>
  )
}
