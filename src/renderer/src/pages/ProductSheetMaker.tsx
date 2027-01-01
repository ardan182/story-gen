import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import {
  Copy,
  Download,
  ExternalLink,
  Image as ImageIcon,
  MoreHorizontal,
  Pencil,
  RefreshCw,
  Search,
  Sparkles,
  Star,
  Trash2,
  Upload,
  X
} from 'lucide-react'
import type { ProductAsset } from '@shared/types'
import { PRODUCT_CATEGORIES, PRODUCT_SHOWCASE_STYLES } from '@shared/styles'
import { AppHeader } from '../components/AppHeader'
import { DashboardLayout } from '../components/DashboardLayout'
import { Select } from '../components/Select'
import { Button, Field, Menu, Modal, Progress, Segmented, Spinner, confirmDialog, cx, inputCls } from '../components/ui'
import { useCanvasStatus } from '../lib/useCanvas'
import { errorText, relativeTime } from '../lib/format'
import { useApp } from '../store/app'

type Tab = 'create' | 'assets'

interface UploadPhoto {
  id: string
  dataUrl: string
  fileName: string
}

interface ProductProgress {
  requestId: string
  progress: number
  message: string
}

interface ProductDraft {
  draftId: string
  sheetUrl: string
}

const MAX_PHOTOS = 8
const MAX_FILE = 6 * 1024 * 1024

const STYLE_HINTS: Record<string, string> = {
  'clean-white': 'Latar putih bersih, fokus produk',
  'lifestyle-natural': 'Meja kayu, tanaman, cahaya alami',
  'flat-lay': 'Dari atas, tertata rapi',
  minimalist: 'Komposisi bersih, ruang kosong',
  'premium-luxury': 'Latar gelap, kesan mewah',
  ecommerce: 'Putih polos, gaya toko online',
  'outdoor-bright': 'Luar ruangan, cerah segar',
  'warm-cozy': 'Nada hangat, nyaman',
  'tech-futuristic': 'Gradien teknologi modern',
  'pastel-soft': 'Warna pastel lembut',
  'bold-vibrant': 'Warna berani, mencolok',
  'hands-in-use': 'Sedang dipakai, demo tangan'
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(new Error('Gagal membaca foto'))
    reader.readAsDataURL(file)
  })
}

function photoId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

function requestId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

function parsePhotoNames(raw: string): string[] {
  try {
    const list = JSON.parse(raw) as unknown
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

function styleName(id: string): string {
  return PRODUCT_SHOWCASE_STYLES.find((s) => s.id === id)?.name ?? id
}

function categoryName(id: string): string {
  return PRODUCT_CATEGORIES.find((c) => c.id === id)?.name ?? id
}

function sheetUrl(asset: ProductAsset): string {
  return `studio://prodlib/${asset.id}/${asset.sheet_path}?v=${asset.updated_at}`
}

function sourcePhotoUrls(asset: ProductAsset): string[] {
  return parsePhotoNames(asset.photos_json).map((file) => `studio://prodlib/${asset.id}/${file}`)
}

export function ProductSheetMaker() {
  const toast = useApp((s) => s.toast)
  const canvas = useCanvasStatus()
  const [tab, setTab] = useState<Tab>('create')

  // ---- Buat Sheet Produk ----
  const [name, setName] = useState('')
  const [category, setCategory] = useState('')
  const [description, setDescription] = useState('')
  const [styleId, setStyleId] = useState('')
  const [photos, setPhotos] = useState<UploadPhoto[]>([])
  const [generating, setGenerating] = useState(false)
  const [progress, setProgress] = useState<ProductProgress | null>(null)
  const [draft, setDraft] = useState<ProductDraft | null>(null)
  const [draftSnapshot, setDraftSnapshot] = useState<{
    category: string
    description: string
    styleId: string
    photoKey: string
  } | null>(null)
  const [saving, setSaving] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const activeRequest = useRef<string | null>(null)

  // ---- Asset Produk ----
  const [assets, setAssets] = useState<ProductAsset[]>([])
  const [assetsLoading, setAssetsLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [selected, setSelected] = useState<ProductAsset | null>(null)
  const [busyAsset, setBusyAsset] = useState<string | null>(null)
  const [downloading, setDownloading] = useState<string | null>(null)
  const [renamingAsset, setRenamingAsset] = useState<ProductAsset | null>(null)
  const [renameText, setRenameText] = useState('')
  const [renameSaving, setRenameSaving] = useState(false)
  const activeRegen = useRef<string | null>(null)
  const [regenBusy, setRegenBusy] = useState(false)
  const [regenProgress, setRegenProgress] = useState<ProductProgress | null>(null)
  const [regenDraft, setRegenDraft] = useState<ProductDraft | null>(null)
  const [replacing, setReplacing] = useState(false)

  const refreshAssets = async (): Promise<void> => {
    setAssetsLoading(true)
    try {
      setAssets(await window.api.productAssets.list())
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setAssetsLoading(false)
    }
  }

  useEffect(() => {
    void refreshAssets()
  }, [])

  useEffect(() => {
    const off = window.api.on.productAssets((e: ProductProgress) => {
      if (activeRequest.current === e.requestId) {
        setProgress(e)
        return
      }
      if (activeRegen.current === e.requestId) setRegenProgress(e)
    })
    return off
  }, [])

  useEffect(() => {
    activeRegen.current = null
    setRegenDraft(null)
    setRegenProgress(null)
    setRegenBusy(false)
    setReplacing(false)
  }, [selected?.id])

  const photoKey = photos.map((p) => p.id).join('|')
  const draftStale =
    !!draft &&
    (draftSnapshot?.category !== category ||
      draftSnapshot?.description !== description.trim() ||
      draftSnapshot?.styleId !== styleId ||
      draftSnapshot?.photoKey !== photoKey)

  const filteredAssets = useMemo(() => {
    const q = query.trim().toLowerCase()
    return assets.filter(
      (a) =>
        (categoryFilter === 'all' || a.category === categoryFilter) &&
        (!q || a.name.toLowerCase().includes(q))
    )
  }, [assets, query, categoryFilter])

  const disabledReason = !canvas.connected
    ? 'Canvas belum tersambung. Buka tab Canvas Gemini lewat ekstensi Chrome dulu.'
    : !name.trim()
      ? 'Isi nama produk dulu.'
      : !category
        ? 'Pilih kategori produk dulu.'
        : !styleId
          ? 'Pilih gaya showcase dulu.'
          : photos.length === 0
            ? 'Unggah minimal satu foto produk.'
            : generating
              ? 'Sedang membuat sheet…'
              : ''
  const canGenerate = !!disabledReason && disabledReason !== 'Sedang membuat sheet…' ? false : !generating

  const switchTab = async (next: Tab): Promise<void> => {
    if (next === tab) return
    if (next === 'assets' && generating) {
      toast('error', 'Tunggu proses generate selesai dulu.')
      return
    }
    if (next === 'assets' && draft) {
      const ok = await confirmDialog({
        title: 'Buang hasil generate?',
        body: 'Hasil generate ini belum disimpan ke Asset Produk. Kalau pindah tab, hasilnya dibuang. Foto, nama, dan kategori tetap ada di form.',
        confirm: 'Buang hasil',
        danger: true
      })
      if (!ok) return
      setDraft(null)
      setDraftSnapshot(null)
    }
    setTab(next)
  }

  const addFiles = async (incoming: FileList | File[]): Promise<void> => {
    const files = Array.from(incoming)
    if (!files.length) return
    const room = MAX_PHOTOS - photos.length
    if (room <= 0) {
      toast('error', `Maksimal ${MAX_PHOTOS} foto produk.`)
      return
    }
    const next: UploadPhoto[] = []
    let skipped = 0
    for (const file of files.slice(0, room)) {
      if (!/^image\/(png|jpeg|webp)$/i.test(file.type) || file.size > MAX_FILE) {
        skipped++
        continue
      }
      try {
        next.push({ id: photoId(), dataUrl: await readFileAsDataUrl(file), fileName: file.name })
      } catch {
        skipped++
      }
    }
    if (files.length > room) toast('error', `Maksimal ${MAX_PHOTOS} foto. Foto berlebih diabaikan.`)
    if (skipped > 0) toast('error', `${skipped} foto dilewati. Pakai JPG/PNG/WebP maksimal 6 MB per foto.`)
    if (next.length) setPhotos((prev) => [...prev, ...next].slice(0, MAX_PHOTOS))
  }

  const onPickFiles = (e: ChangeEvent<HTMLInputElement>): void => {
    if (e.target.files) void addFiles(e.target.files)
    e.target.value = ''
  }

  const onDrop = (e: DragEvent<HTMLDivElement>): void => {
    e.preventDefault()
    if (e.dataTransfer.files?.length) void addFiles(e.dataTransfer.files)
  }

  const promote = (id: string): void => {
    setPhotos((prev) => {
      const picked = prev.find((p) => p.id === id)
      if (!picked) return prev
      return [picked, ...prev.filter((p) => p.id !== id)]
    })
  }

  const removePhoto = (id: string): void => {
    setPhotos((prev) => prev.filter((p) => p.id !== id))
  }

  const generate = async (): Promise<void> => {
    if (disabledReason || generating) return
    const req = requestId()
    activeRequest.current = req
    setGenerating(true)
    setDraft(null)
    setProgress({ requestId: req, progress: 0.02, message: 'Menyiapkan…' })
    try {
      const result = await window.api.productAssets.generate({
        requestId: req,
        name: name.trim(),
        category,
        description: description.trim() || null,
        styleId,
        photos: photos.map((p) => p.dataUrl)
      })
      setDraft(result)
      setDraftSnapshot({ category, description: description.trim(), styleId, photoKey })
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      activeRequest.current = null
      setProgress(null)
      setGenerating(false)
    }
  }

  const saveDraft = async (): Promise<void> => {
    if (!draft) return
    if (draftStale) {
      toast('error', 'Input berubah setelah generate. Generate ulang dulu.')
      return
    }
    setSaving(true)
    try {
      await window.api.productAssets.saveNew({
        draftId: draft.draftId,
        name: name.trim(),
        category,
        description: description.trim() || null,
        styleId
      })
      toast('success', `Sheet produk "${name.trim()}" disimpan ke Asset Produk.`)
      setDraft(null)
      setDraftSnapshot(null)
      setName('')
      setCategory('')
      setDescription('')
      setStyleId('')
      setPhotos([])
      void refreshAssets()
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setSaving(false)
    }
  }

  const duplicateAsset = async (asset: ProductAsset): Promise<void> => {
    setBusyAsset(asset.id)
    try {
      await window.api.productAssets.duplicate(asset.id)
      toast('success', `Sheet "${asset.name}" diduplikat.`)
      void refreshAssets()
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setBusyAsset(null)
    }
  }

  const toggleFavorite = async (asset: ProductAsset): Promise<void> => {
    try {
      const updated = await window.api.productAssets.toggleFavorite(asset.id)
      setAssets((prev) => prev.map((a) => (a.id === updated.id ? updated : a)))
      if (selected?.id === updated.id) setSelected(updated)
    } catch (e) {
      toast('error', errorText(e))
    }
  }

  const removeAsset = async (asset: ProductAsset): Promise<void> => {
    const ok = await confirmDialog({
      title: 'Hapus sheet produk?',
      body: `Sheet "${asset.name}" akan dihapus permanen dari Asset Produk.`,
      confirm: 'Hapus',
      danger: true
    })
    if (!ok) return
    setBusyAsset(asset.id)
    try {
      await window.api.productAssets.remove(asset.id)
      toast('success', 'Sheet produk dihapus.')
      if (selected?.id === asset.id) setSelected(null)
      void refreshAssets()
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setBusyAsset(null)
    }
  }

  const openRename = (asset: ProductAsset): void => {
    setRenamingAsset(asset)
    setRenameText(asset.name)
  }

  const saveRename = async (): Promise<void> => {
    if (!renamingAsset || !renameText.trim()) return
    setRenameSaving(true)
    try {
      const updated = await window.api.productAssets.rename(renamingAsset.id, renameText.trim())
      setAssets((prev) => prev.map((a) => (a.id === updated.id ? updated : a)))
      if (selected?.id === updated.id) setSelected(updated)
      toast('success', 'Nama produk diubah.')
      setRenamingAsset(null)
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setRenameSaving(false)
    }
  }

  const downloadSheet = async (asset: ProductAsset): Promise<void> => {
    setDownloading(asset.id)
    try {
      await window.api.productAssets.downloadSheet(asset.id)
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setDownloading(null)
    }
  }

  const regenerateSelected = async (asset: ProductAsset): Promise<void> => {
    if (regenBusy) return
    const req = requestId()
    activeRegen.current = req
    setRegenBusy(true)
    setRegenDraft(null)
    setRegenProgress({ requestId: req, progress: 0.02, message: 'Menyiapkan…' })
    try {
      const result = await window.api.productAssets.regenerate({ requestId: req, assetId: asset.id })
      if (activeRegen.current === req) setRegenDraft(result)
    } catch (e) {
      if (activeRegen.current === req) toast('error', errorText(e))
    } finally {
      if (activeRegen.current === req) {
        setRegenBusy(false)
        setRegenProgress(null)
      }
    }
  }

  const applyRegenerated = async (asset: ProductAsset): Promise<void> => {
    if (!regenDraft || replacing) return
    setReplacing(true)
    try {
      const updated = await window.api.productAssets.replaceSheet({
        assetId: asset.id,
        draftId: regenDraft.draftId
      })
      setAssets((prev) => prev.map((a) => (a.id === updated.id ? updated : a)))
      setSelected(updated)
      setRegenDraft(null)
      toast('success', 'Sheet produk diperbarui.')
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setReplacing(false)
    }
  }

  const closeAsset = async (): Promise<void> => {
    if (regenDraft) {
      const ok = await confirmDialog({
        title: 'Buang hasil generate ulang?',
        body: 'Hasil generate ulang belum menggantikan sheet. Kalau modal ditutup, hasilnya dibuang.',
        confirm: 'Buang hasil',
        danger: true
      })
      if (!ok) return
    }
    setSelected(null)
    setRegenDraft(null)
  }

  return (
    <div className="flex h-full flex-col">
      <AppHeader active="home" />
      <DashboardLayout section="productsheet">
        <main className="scroll-thin flex-1 overflow-y-auto">
          <div className="mx-auto flex max-w-[1280px] flex-col gap-6 px-12 pb-16 pt-9">
            <div className="flex flex-wrap items-start gap-4">
              <div className="min-w-0 flex-1">
                <h1 className="font-display text-[38px] font-bold leading-tight tracking-[-0.02em]">
                  Product Sheet Maker
                </h1>
                <p className="mt-1.5 max-w-2xl text-[15px] leading-relaxed text-ink-2">
                  Upload foto produk, pilih gaya showcase, lalu buat sheet produk lewat Canvas Gemini untuk dipakai di Video Product.
                </p>
              </div>
              <div
                className={cx(
                  'flex items-center gap-2 rounded-full border px-3.5 py-2 text-[13px] font-semibold',
                  canvas.connected ? 'border-mint bg-mint-soft text-mint-ink' : 'border-sun bg-sun-soft text-sun-ink'
                )}
              >
                <span className={cx('size-2 rounded-full', canvas.connected ? 'bg-mint-ink' : 'bg-sun-ink')} />
                {canvas.connected
                  ? `Canvas tersambung${canvas.extensionVersion ? ` · v${canvas.extensionVersion}` : ''}`
                  : 'Canvas belum tersambung'}
                {!canvas.connected && (
                  <button
                    type="button"
                    className="ml-1 inline-flex items-center gap-1 underline underline-offset-2"
                    onClick={() => void window.api.canvas.focusTab().catch((e) => toast('error', errorText(e)))}
                  >
                    Buka tab <ExternalLink className="size-3.5" />
                  </button>
                )}
              </div>
            </div>

            <Segmented<Tab>
              value={tab}
              onChange={(v) => void switchTab(v)}
              options={[
                { id: 'create', label: 'Buat Sheet Produk' },
                { id: 'assets', label: `Asset Produk (${assets.length})` }
              ]}
              className="self-start"
            />

            {tab === 'create' ? (
              <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_460px]">
                <div className="flex flex-col gap-5">
                  <section className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5">
                    <div className="flex items-center gap-2">
                      <span className="flex size-6 items-center justify-center rounded-full bg-ink text-xs font-bold text-paper">1</span>
                      <h2 className="text-[17px] font-semibold">
                        Foto produk <span className="font-normal text-muted">(wajib, 1–8 foto)</span>
                      </h2>
                    </div>
                    <input
                      ref={fileRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      multiple
                      className="hidden"
                      onChange={onPickFiles}
                    />
                    <div
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={onDrop}
                      className="flex flex-col items-center justify-center gap-2 rounded-xl border-[1.5px] border-dashed border-line-2 bg-paper px-4 py-6 text-center"
                    >
                      <ImageIcon className="size-6 text-ink-2" />
                      <p className="text-sm text-ink-2">
                        Tarik foto produk ke sini atau{' '}
                        <button
                          type="button"
                          className="font-semibold text-ink underline underline-offset-2"
                          onClick={() => fileRef.current?.click()}
                        >
                          pilih file
                        </button>
                      </p>
                      <p className="text-[12px] text-muted">
                        JPG, PNG, atau WebP · maksimal 6 MB per foto · foto pertama jadi acuan utama
                      </p>
                    </div>
                    {photos.length > 0 && (
                      <div className="grid grid-cols-4 gap-3">
                        {photos.map((p, i) => (
                          <div key={p.id} className="flex flex-col gap-1.5">
                            <div className="relative aspect-square overflow-hidden rounded-xl border border-line bg-sand">
                              <img src={p.dataUrl} alt={p.fileName} className="size-full object-cover" />
                              <button
                                type="button"
                                aria-label={`Hapus ${p.fileName}`}
                                onClick={() => removePhoto(p.id)}
                                className="absolute right-1 top-1 flex size-6 items-center justify-center rounded-full bg-ink/75 text-paper hover:bg-ink"
                              >
                                <X className="size-3.5" />
                              </button>
                              {i === 0 && (
                                <span className="absolute left-1 top-1 inline-flex items-center gap-1 rounded-full bg-accent px-2 py-0.5 text-[10px] font-semibold text-white">
                                  <Star className="size-2.5" /> Utama
                                </span>
                              )}
                            </div>
                            {i > 0 && (
                              <button
                                type="button"
                                onClick={() => promote(p.id)}
                                className="truncate text-left text-[11px] font-medium text-ink-2 underline underline-offset-2 hover:text-ink"
                              >
                                Jadikan utama
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                    {photos.length > 0 && photos.length < MAX_PHOTOS && (
                      <button
                        type="button"
                        onClick={() => fileRef.current?.click()}
                        className="inline-flex items-center gap-1.5 self-start text-[13px] font-semibold text-ink underline underline-offset-2"
                      >
                        <Upload className="size-3.5" /> Tambah foto lain ({MAX_PHOTOS - photos.length} tersisa)
                      </button>
                    )}
                  </section>

                  <section className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5">
                    <div className="flex items-center gap-2">
                      <span className="flex size-6 items-center justify-center rounded-full bg-ink text-xs font-bold text-paper">2</span>
                      <h2 className="text-[17px] font-semibold">Identitas produk</h2>
                    </div>
                    <Field label="Nama produk" hint="Wajib untuk menyimpan ke Asset Produk.">
                      <input
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        maxLength={100}
                        placeholder="Contoh: Serum Glow Vitamin C"
                        className={cx(inputCls, 'h-11')}
                      />
                    </Field>
                    <div className="flex flex-col gap-1.5">
                      <span className="text-[13px] font-semibold text-ink">Kategori produk</span>
                      <Select
                        label="Kategori produk"
                        value={category}
                        onChange={setCategory}
                        options={[
                          { value: '', label: 'Pilih kategori', disabled: true },
                          ...PRODUCT_CATEGORIES.map((c) => ({ value: c.id, label: c.name }))
                        ]}
                      />
                      <p className="text-[12px] leading-snug text-muted">
                        Kategori dipakai untuk filter di Asset Produk dan konteks prompt.
                      </p>
                    </div>
                    <Field label="Deskripsi produk" hint="Opsional. Tambahkan detail penting yang harus dipertahankan: ukuran, varian, atau klaim yang benar.">
                      <textarea
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        rows={3}
                        maxLength={500}
                        placeholder="Contoh: Botol kaca 30 ml, label putih-hijau, tekstur serum bening..."
                        className={cx(inputCls, 'resize-y py-2.5 leading-relaxed')}
                      />
                    </Field>
                  </section>

                  <section id="csm-product-styles" className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5">
                    <div className="flex items-center gap-2">
                      <span className="flex size-6 items-center justify-center rounded-full bg-ink text-xs font-bold text-paper">3</span>
                      <h2 className="text-[17px] font-semibold">Gaya showcase produk</h2>
                    </div>
                    <p className="text-[13px] leading-relaxed text-ink-2">
                      Pilih latar dan komposisi sheet produk. Foto produk tetap jadi acuan bentuk, warna, logo, dan kemasan.
                    </p>
                    <div className="grid grid-cols-3 gap-2">
                      {PRODUCT_SHOWCASE_STYLES.map((style) => (
                        <button
                          key={style.id}
                          type="button"
                          aria-pressed={styleId === style.id}
                          onClick={() => setStyleId(style.id)}
                          className={cx(
                            'flex flex-col gap-0.5 rounded-xl border px-3 py-2.5 text-left transition-colors',
                            styleId === style.id
                              ? 'border-ink bg-ink text-paper'
                              : 'border-line bg-paper text-ink hover:border-ink-2'
                          )}
                        >
                          <span className="text-[12.5px] font-semibold leading-tight">{style.name}</span>
                          <span className={cx('text-[10.5px] leading-snug', styleId === style.id ? 'text-paper/70' : 'text-muted')}>
                            {STYLE_HINTS[style.id] ?? style.prompt}
                          </span>
                        </button>
                      ))}
                    </div>
                    {styleId && (
                      <p className="text-[13px] text-muted">
                        Terpilih: <span className="font-semibold text-ink">{styleName(styleId)}</span>
                      </p>
                    )}
                  </section>
                </div>

                <aside className="sticky top-4 flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5">
                  <h2 className="text-[17px] font-semibold">Hasil</h2>
                  {!generating && !draft && (
                    <>
                      <div className="flex min-h-[240px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-line-2 bg-paper px-5 py-8 text-center text-sm text-muted">
                        <Sparkles className="size-6 text-ink-2" />
                        <p>Hasil sheet produk akan muncul di sini.</p>
                      </div>
                      {photos[0] && styleId && (
                        <p className="text-[12px] text-muted">
                          Siap generate: {photos.length} foto · gaya {styleName(styleId)}
                        </p>
                      )}
                    </>
                  )}
                  {generating && (
                    <div className="flex min-h-[240px] flex-col justify-center gap-3 rounded-xl border border-line bg-paper px-5 py-8">
                      <div className="flex items-center gap-2 text-sm font-semibold">
                        <Spinner className="size-4" /> {progress?.message ?? 'Membuat sheet produk…'}
                      </div>
                      <Progress value={progress?.progress ?? 0.02} />
                      <p className="text-[12px] text-muted">Foto, nama, kategori, dan gaya tetap tersimpan di form kalau gagal.</p>
                    </div>
                  )}
                  {!generating && draft && (
                    <div className="flex flex-col gap-3">
                      <div className="overflow-hidden rounded-xl border border-line bg-paper">
                        <img src={draft.sheetUrl} alt="Hasil sheet produk" className="w-full" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">{name.trim() || 'Produk'}</p>
                        <p className="text-[12px] text-muted">
                          {category ? categoryName(category) : ''} · {styleId ? styleName(styleId) : ''}
                        </p>
                      </div>
                      {draftStale && (
                        <p className="rounded-xl border border-sun bg-sun-soft px-3 py-2 text-[12px] leading-snug text-sun-ink">
                          Foto, nama, kategori, atau gaya berubah. Klik Generate ulang dulu supaya hasil sesuai input terbaru.
                        </p>
                      )}
                      <div className="flex flex-wrap gap-2">
                        <Button variant="primary" loading={saving} disabled={draftStale} onClick={() => void saveDraft()} className="w-full">
                          Simpan ke Asset Produk
                        </Button>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <Button
                          size="sm"
                          variant="secondary"
                          icon={<RefreshCw className="size-4" />}
                          disabled={generating}
                          onClick={() => void generate()}
                        >
                          Generate ulang
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            document.getElementById('csm-product-styles')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                          }
                        >
                          Ganti gaya
                        </Button>
                      </div>
                      <Button size="sm" variant="ghost" icon={<Upload className="size-4" />} onClick={() => fileRef.current?.click()}>
                        Unggah foto lain
                      </Button>
                    </div>
                  )}

                  <div className="flex flex-col gap-2 border-t border-line pt-4">
                    <Button
                      variant="primary"
                      size="md"
                      loading={generating}
                      disabled={!!disabledReason || !canGenerate}
                      icon={<Sparkles className="size-4" />}
                      onClick={() => void generate()}
                      className="w-full"
                    >
                      {generating ? 'Membuat sheet…' : 'Generate sheet produk'}
                    </Button>
                    {disabledReason && !generating && (
                      <p className="text-[12px] leading-snug text-muted">{disabledReason}</p>
                    )}
                    {generating && progress && (
                      <p className="text-[12px] leading-snug text-muted">{progress.message}</p>
                    )}
                  </div>
                </aside>
              </div>
            ) : (
              <div className="flex flex-col gap-5">
                <div className="flex items-center gap-3">
                  <div className="relative w-[280px] shrink-0">
                    <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
                    <input
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Cari nama produk"
                      aria-label="Cari nama produk"
                      className={cx(inputCls, 'h-10 pl-9')}
                    />
                  </div>
                  <div className="w-[220px] shrink-0">
                    <Select
                      label="Filter kategori"
                      value={categoryFilter}
                      onChange={setCategoryFilter}
                      options={[
                        { value: 'all', label: 'Semua kategori' },
                        ...PRODUCT_CATEGORIES.map((c) => ({ value: c.id, label: c.name }))
                      ]}
                      size="sm"
                      className="h-10"
                    />
                  </div>
                  <div className="flex-1" />
                  <span className="text-sm text-muted">{filteredAssets.length} asset</span>
                </div>

                {assetsLoading ? (
                  <div className="flex min-h-[220px] items-center justify-center gap-2 text-sm text-muted">
                    <Spinner /> Memuat Asset Produk…
                  </div>
                ) : filteredAssets.length === 0 ? (
                  <div className="flex min-h-[220px] flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-line-2 px-6 py-10 text-center text-sm text-muted">
                    {assets.length === 0
                      ? 'Belum ada asset produk. Buat sheet pertama di tab Buat Sheet Produk lalu simpan hasilnya.'
                      : 'Tidak ada asset yang cocok dengan pencarian atau filter kategori.'}
                  </div>
                ) : (
                  <div className="grid grid-cols-4 gap-5">
                    {filteredAssets.map((a) => (
                      <article
                        key={a.id}
                        className="group relative flex flex-col overflow-hidden rounded-2xl border border-line bg-surface text-left transition-shadow hover:shadow-ink-md"
                      >
                        <button type="button" onClick={() => setSelected(a)} className="flex flex-col text-left">
                          <div className="relative aspect-video w-full overflow-hidden border-b border-line bg-paper">
                            <img
                              src={sheetUrl(a)}
                              alt={`Sheet produk ${a.name}`}
                              className="size-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                            />
                            <div className="absolute left-2 top-2 flex max-w-[calc(100%-64px)] flex-wrap items-center gap-1.5">
                              <span className="rounded-full border border-ink/20 bg-surface/95 px-2.5 py-[3px] text-xs font-semibold text-ink">
                                {categoryName(a.category)}
                              </span>
                              {a.favorite === 1 && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-sun px-2 py-[3px] text-[11px] font-semibold text-sun-ink">
                                  <Star className="size-3 fill-current" /> Favorit
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="flex flex-col gap-1 px-4 py-3">
                            <span className="line-clamp-2 text-[15px] font-semibold leading-snug">{a.name}</span>
                            <span className="truncate text-[12px] text-muted">
                              {styleName(a.style_id)} · {relativeTime(a.updated_at)}
                            </span>
                          </div>
                        </button>
                        <div className="absolute right-2 top-2 z-10" onClick={(e) => e.stopPropagation()}>
                          <Menu
                            trigger={(open) => (
                              <button
                                type="button"
                                aria-label="Opsi asset produk"
                                onClick={open}
                                className="flex size-8 items-center justify-center rounded-full border border-ink/15 bg-surface/95 text-ink-2 shadow-sm hover:border-ink-2 hover:text-ink"
                              >
                                <MoreHorizontal className="size-[18px]" />
                              </button>
                            )}
                            items={[
                              { label: 'Lihat detail', run: () => setSelected(a) },
                              {
                                label: a.favorite === 1 ? 'Hapus favorit' : 'Jadikan favorit',
                                icon: <Star className={cx('size-4', a.favorite === 1 && 'fill-current')} />,
                                run: () => void toggleFavorite(a)
                              },
                              {
                                label: 'Download sheet',
                                icon: <Download className="size-4" />,
                                run: () => void downloadSheet(a)
                              },
                              { label: 'Ganti nama', icon: <Pencil className="size-4" />, run: () => openRename(a) },
                              { label: 'Hapus', icon: <Trash2 className="size-4" />, danger: true, run: () => void removeAsset(a) }
                            ]}
                          />
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </main>
      </DashboardLayout>

      <Modal open={selected !== null} onClose={() => void closeAsset()} title={selected?.name ?? 'Asset produk'} width={920}>
        {selected && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-line-2 bg-sand px-2.5 py-[3px] text-xs font-semibold">
                {categoryName(selected.category)}
              </span>
              <span className="rounded-full border border-line-2 bg-sand px-2.5 py-[3px] text-xs font-semibold">
                {styleName(selected.style_id)}
              </span>
              {selected.favorite === 1 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-sun px-2.5 py-[3px] text-xs font-semibold text-sun-ink">
                  <Star className="size-3 fill-current" /> Favorit
                </span>
              )}
              <span className="text-[12px] text-muted">Disimpan {relativeTime(selected.updated_at)}</span>
            </div>

            {regenDraft ? (
              <div className="flex flex-col gap-3">
                <p className="text-sm font-semibold">Hasil generate ulang</p>
                <div className="max-h-[42vh] overflow-hidden rounded-xl border border-line bg-paper">
                  <img src={regenDraft.sheetUrl} alt="Hasil generate ulang" className="w-full object-contain" />
                </div>
                <div className="flex items-center justify-end gap-2">
                  <Button variant="ghost" onClick={() => setRegenDraft(null)} disabled={replacing}>
                    Batal
                  </Button>
                  <Button variant="primary" loading={replacing} onClick={() => void applyRegenerated(selected)}>
                    Simpan ganti sheet
                  </Button>
                </div>
              </div>
            ) : regenBusy ? (
              <div className="flex flex-col gap-3 rounded-xl border border-line bg-paper px-4 py-6">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Spinner /> {regenProgress?.message ?? 'Membuat ulang sheet produk…'}
                </div>
                <Progress value={regenProgress?.progress ?? 0.02} />
              </div>
            ) : (
              <>
                <div className="overflow-hidden rounded-xl border border-line bg-paper">
                  <img src={sheetUrl(selected)} alt={`Sheet produk ${selected.name}`} className="max-h-[46vh] w-full object-contain" />
                </div>

                {selected.description && (
                  <div className="rounded-xl border border-line bg-paper px-4 py-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Deskripsi produk</p>
                    <p className="mt-1 whitespace-pre-wrap text-[14px] leading-relaxed text-ink-2">{selected.description}</p>
                  </div>
                )}

                {sourcePhotoUrls(selected).length > 0 && (
                  <div className="flex flex-col gap-2">
                    <p className="text-[12px] font-semibold text-ink">Foto sumber</p>
                    <div className="flex flex-wrap gap-2">
                      {sourcePhotoUrls(selected).map((url, i) => (
                        <img
                          key={url}
                          src={url}
                          alt={`Foto sumber ${i + 1}`}
                          className="size-16 rounded-lg border border-line object-cover"
                        />
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
                  <Button
                    variant="ghost"
                    icon={<Trash2 className="size-4" />}
                    loading={busyAsset === selected.id}
                    onClick={() => void removeAsset(selected)}
                  >
                    Hapus
                  </Button>
                  <Button
                    variant="secondary"
                    icon={<Copy className="size-4" />}
                    loading={busyAsset === selected.id}
                    onClick={() => void duplicateAsset(selected)}
                  >
                    Duplikat
                  </Button>
                  <Button
                    variant="secondary"
                    icon={<Download className="size-4" />}
                    loading={downloading === selected.id}
                    onClick={() => void downloadSheet(selected)}
                  >
                    Download sheet
                  </Button>
                  <Button
                    variant="secondary"
                    icon={<Pencil className="size-4" />}
                    onClick={() => {
                      const target = selected
                      setSelected(null)
                      openRename(target)
                    }}
                  >
                    Ganti nama
                  </Button>
                  <Button
                    variant="secondary"
                    icon={<Star className={cx('size-4', selected.favorite === 1 && 'fill-current')} />}
                    onClick={() => void toggleFavorite(selected)}
                  >
                    {selected.favorite === 1 ? 'Hapus favorit' : 'Jadikan favorit'}
                  </Button>
                  <Button
                    variant="primary"
                    icon={<RefreshCw className="size-4" />}
                    disabled={regenBusy}
                    onClick={() => void regenerateSelected(selected)}
                  >
                    Generate ulang
                  </Button>
                </div>
              </>
            )}
          </div>
        )}
      </Modal>

      <Modal open={renamingAsset !== null} onClose={() => setRenamingAsset(null)} title="Ganti nama produk" width={460}>
        <div className="flex flex-col gap-4">
          <input
            autoFocus
            value={renameText}
            onChange={(e) => setRenameText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void saveRename()}
            maxLength={100}
            placeholder="Nama produk"
            className={cx(inputCls, 'h-11')}
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setRenamingAsset(null)}>
              Batal
            </Button>
            <Button variant="primary" loading={renameSaving} onClick={() => void saveRename()}>
              Simpan
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
