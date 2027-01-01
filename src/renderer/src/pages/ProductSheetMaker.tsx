import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import {
  Copy,
  Download,
  MoreHorizontal,
  RefreshCw,
  Search,
  Sparkles,
  Star,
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

function sheetSrc(asset: ProductAsset): string {
  return `studio://prodlib/${asset.id}/${asset.sheet_path}?v=${asset.updated_at}`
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
  const [draftSnapshot, setDraftSnapshot] = useState<{ category: string; description: string; styleId: string; photoKey: string } | null>(null)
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
  const [renamingAsset, setRenamingAsset] = useState<ProductAsset | null>(null)
  const [renameText, setRenameText] = useState('')
  const [renameSaving, setRenameSaving] = useState(false)
  const activeRegen = useRef<string | null>(null)
  const [regenBusy, setRegenBusy] = useState(false)
  const [regenProgress, setRegenProgress] = useState<ProductProgress | null>(null)
  const [regenDraft, setRegenDraft] = useState<ProductDraft | null>(null)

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
  }, [selected?.id])

  const photoKey = photos.map((p) => p.id).join('|')
  const draftStale = !!draft && (
    draftSnapshot?.category !== category ||
    draftSnapshot?.description !== description.trim() ||
    draftSnapshot?.styleId !== styleId ||
    draftSnapshot?.photoKey !== photoKey
  )

  const filteredAssets = useMemo(() => {
    const q = query.trim().toLowerCase()
    return assets.filter(
      (a) => (categoryFilter === 'all' || a.category === categoryFilter) && (!q || a.name.toLowerCase().includes(q))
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
  const canGenerate = !disabledReason || disabledReason === 'Sedang membuat sheet…' ? !generating : false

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
        photos: photos.map(p => p.dataUrl)
      })
      setDraft(result)
      setDraftSnapshot({ category, description: description.trim(), styleId, photoKey })
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setGenerating(false)
      setProgress(null)
    }
  }

  const save = async (): Promise<void> => {
    if (!draft || draftStale) return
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
      setDescription('')
      setPhotos([])
      void refreshAssets()
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setSaving(false)
    }
  }

  const duplicate = async (id: string): Promise<void> => {
    setBusyAsset(id)
    try {
      await window.api.productAssets.duplicate(id)
      toast('success', 'Sheet produk diduplikat.')
      void refreshAssets()
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setBusyAsset(null)
    }
  }

  const toggleFavorite = async (id: string): Promise<void> => {
    try {
      const updated = await window.api.productAssets.toggleFavorite(id)
      setAssets((prev) => prev.map((a) => (a.id === id ? updated : a)))
      if (selected?.id === id) setSelected(updated)
    } catch (e) {
      toast('error', errorText(e))
    }
  }

  const remove = async (id: string): Promise<void> => {
    const asset = assets.find((a) => a.id === id)
    if (!asset) return
    const ok = await confirmDialog({
      title: 'Hapus sheet produk?',
      body: `Sheet "${asset.name}" akan dihapus permanen.`,
      confirm: 'Hapus',
      danger: true
    })
    if (!ok) return
    setBusyAsset(id)
    try {
      await window.api.productAssets.remove(id)
      toast('success', 'Sheet produk dihapus.')
      void refreshAssets()
      if (selected?.id === id) setSelected(null)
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

  const closeRename = (): void => {
    setRenamingAsset(null)
    setRenameText('')
  }

  const saveRename = async (): Promise<void> => {
    if (!renamingAsset || !renameText.trim()) return
    setRenameSaving(true)
    try {
      const updated = await window.api.productAssets.rename(renamingAsset.id, renameText.trim())
      setAssets((prev) => prev.map((a) => (a.id === updated.id ? updated : a)))
      if (selected?.id === updated.id) setSelected(updated)
      toast('success', 'Nama produk diubah.')
      closeRename()
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setRenameSaving(false)
    }
  }

  const downloadSheet = async (id: string): Promise<void> => {
    try {
      await window.api.productAssets.downloadSheet(id)
    } catch (e) {
      toast('error', errorText(e))
    }
  }

  const startRegen = async (asset: ProductAsset): Promise<void> => {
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

  const applyRegen = async (asset: ProductAsset): Promise<void> => {
    if (!regenDraft || regenBusy) return
    setBusyAsset(asset.id)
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
      setBusyAsset(null)
    }
  }

  return (
    <>
      <AppHeader active="home" />
      <DashboardLayout section="productsheet">
        <div className="flex h-full min-h-0 flex-col">
          <div className="border-b border-border px-6 py-4">
            <h1 className="text-xl font-semibold">Product Sheet Maker</h1>
            <p className="text-sm text-muted">Buat sheet produk untuk Video Product</p>
          </div>

          <div className="px-6 py-4">
            <Segmented
              value={tab}
              onChange={(v) => setTab(v as Tab)}
              options={[
                { id: 'create', label: 'Buat Sheet Produk' },
                { id: 'assets', label: `Asset Produk (${assets.length})` }
              ]}
            />
          </div>

          {tab === 'create' && (
            <div className="flex-1 overflow-y-auto px-6 pb-6">
              <div className="mx-auto grid max-w-7xl grid-cols-1 gap-8 lg:grid-cols-2">
                {/* Left: Upload */}
                <div>
                  <h2 className="mb-4 text-base font-semibold">Foto Produk</h2>
                  <div
                    className="relative rounded-lg border-2 border-dashed border-border p-6 text-center transition hover:border-primary"
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={onDrop}
                  >
                    <Upload className="mx-auto mb-2 h-8 w-8 text-muted" />
                    <p className="mb-2 text-sm">Drag & drop atau klik untuk unggah</p>
                    <p className="mb-4 text-xs text-muted">JPG, PNG, WebP · Maks 6 MB/foto · 1–{MAX_PHOTOS} foto</p>
                    <Button onClick={() => fileRef.current?.click()}>Pilih Foto</Button>
                    <input
                      ref={fileRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      multiple
                      className="hidden"
                      onChange={onPickFiles}
                    />
                  </div>

                  {photos.length > 0 && (
                    <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                      {photos.map((p, i) => (
                        <div key={p.id} className="group relative aspect-square overflow-hidden rounded-lg border border-border">
                          <img src={p.dataUrl} alt={p.fileName} className="h-full w-full object-cover" />
                          {i === 0 && (
                            <div className="absolute left-2 top-2 rounded bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground">
                              Utama
                            </div>
                          )}
                          <div className="absolute inset-0 flex items-center justify-center gap-2 bg-black/50 opacity-0 transition group-hover:opacity-100">
                            {i > 0 && (
                              <button
                                onClick={() => promote(p.id)}
                                className="rounded bg-white/90 p-1.5 text-black hover:bg-white"
                                title="Jadikan utama"
                              >
                                <Star className="h-4 w-4" />
                              </button>
                            )}
                            <button
                              onClick={() => removePhoto(p.id)}
                              className="rounded bg-white/90 p-1.5 text-black hover:bg-white"
                              title="Hapus"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Right: Form + Preview */}
                <div className="flex flex-col gap-6">
                  <Field label="Nama Produk">
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Nama produk"
                      className={inputCls}
                      maxLength={100}
                    />
                  </Field>

                  <Field label="Kategori">
                    <Select
                      label="Kategori"
                      value={category}
                      onChange={setCategory}
                      options={[
                        { value: '', label: 'Pilih kategori' },
                        ...PRODUCT_CATEGORIES.map((c) => ({ value: c.id, label: c.name }))
                      ]}
                    />
                  </Field>

                  <Field label="Deskripsi (opsional)">
                    <textarea
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Deskripsi produk tambahan…"
                      className={cx(inputCls, 'min-h-[80px] resize-y')}
                      maxLength={500}
                    />
                    <div className="mt-1 text-xs text-muted">{description.length}/500</div>
                  </Field>

                  <Field label="Gaya Showcase">
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {PRODUCT_SHOWCASE_STYLES.map((style) => (
                        <button
                          key={style.id}
                          type="button"
                          onClick={() => setStyleId(style.id)}
                          className={cx(
                            'rounded-lg border px-3 py-2 text-left text-xs transition',
                            styleId === style.id ? 'border-ink bg-ink text-paper' : 'border-line bg-paper hover:border-ink-2'
                          )}
                        >
                          <span className="font-semibold">{style.name}</span>
                          <span className="mt-1 block line-clamp-2 opacity-75">{style.prompt}</span>
                        </button>
                      ))}
                    </div>
                  </Field>

                  <div className="flex flex-col gap-3">
                    <Button
                      onClick={generate}
                      disabled={!canGenerate}
                      className="w-full"
                      title={disabledReason}
                    >
                      <Sparkles className="mr-2 h-4 w-4" />
                      Generate Sheet Produk
                    </Button>

                    {generating && progress && (
                      <div className="rounded-lg border border-border p-4">
                        <Progress value={progress.progress * 100} />
                        <p className="mt-2 text-sm text-muted">{progress.message}</p>
                      </div>
                    )}

                    {draft && (
                      <div className="rounded-lg border border-border p-4">
                        <img src={draft.sheetUrl} alt="Sheet produk" className="w-full rounded" />
                        {draftStale && (
                          <p className="mt-3 text-sm text-yellow-600">
                            ⚠️ Data berubah. Generate ulang atau simpan yang ini.
                          </p>
                        )}
                        <div className="mt-3 flex gap-2">
                          <Button onClick={save} disabled={saving || draftStale} className="flex-1">
                            Simpan ke Asset Produk
                          </Button>
                          <Button onClick={generate} variant="secondary">
                            <RefreshCw className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'assets' && (
            <div className="flex-1 overflow-y-auto px-6 pb-6">
              <div className="mb-4 flex flex-wrap gap-3">
                <div className="flex-1">
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                    <input
                      type="text"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Cari nama produk…"
                      className={cx(inputCls, 'pl-9')}
                    />
                  </div>
                </div>
                <Select
                  label="Filter kategori"
                  value={categoryFilter}
                  onChange={setCategoryFilter}
                  options={[
                    { value: 'all', label: 'Semua kategori' },
                    ...PRODUCT_CATEGORIES.map((c) => ({ value: c.id, label: c.name }))
                  ]}
                />
              </div>

              {assetsLoading ? (
                <div className="flex h-64 items-center justify-center">
                  <Spinner />
                </div>
              ) : filteredAssets.length === 0 ? (
                <div className="flex h-64 flex-col items-center justify-center text-muted">
                  <p>Belum ada sheet produk.</p>
                  <Button onClick={() => setTab('create')} variant="secondary" className="mt-4">
                    Buat Sheet Produk
                  </Button>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {filteredAssets.map((asset) => (
                    <div
                      key={asset.id}
                      className="group relative overflow-hidden rounded-lg border border-border transition hover:border-primary"
                    >
                      <div
                        className="aspect-video cursor-pointer bg-muted"
                        onClick={() => setSelected(asset)}
                      >
                        <img
                          src={sheetSrc(asset)}
                          alt={asset.name}
                          className="h-full w-full object-cover"
                        />
                      </div>
                      <div className="p-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex-1 min-w-0">
                            <h3 className="truncate font-medium">{asset.name}</h3>
                            <div className="mt-1 flex flex-wrap gap-1">
                              <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted">
                                {PRODUCT_CATEGORIES.find((c) => c.id === asset.category)?.name || asset.category}
                              </span>
                              <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted">
                                {PRODUCT_SHOWCASE_STYLES.find((s) => s.id === asset.style_id)?.name || asset.style_id}
                              </span>
                            </div>
                            <p className="mt-1 text-xs text-muted">{relativeTime(asset.updated_at)}</p>
                          </div>
                          <div className="flex gap-1">
                            {asset.favorite === 1 && <Star className="h-4 w-4 fill-yellow-400 text-yellow-400" />}
                            <Menu
                              trigger={(open) => (
                                <button type="button" aria-label="Opsi asset" onClick={open} className="rounded p-1 hover:bg-muted">
                                  <MoreHorizontal className="h-4 w-4" />
                                </button>
                              )}
                              items={[
                                { label: 'Lihat detail', run: () => setSelected(asset) },
                                { label: asset.favorite ? 'Batal favorit' : 'Favorit', run: () => void toggleFavorite(asset.id) },
                                { label: 'Download sheet', run: () => void downloadSheet(asset.id) },
                                { label: 'Ganti nama', run: () => openRename(asset) },
                                { label: 'Duplikat', run: () => void duplicate(asset.id) },
                                { label: 'Hapus', run: () => void remove(asset.id), danger: true }
                              ]}
                            />
                          </div>
                        </div>
                      </div>
                      {busyAsset === asset.id && (
                        <div className="absolute inset-0 flex items-center justify-center bg-black/50">
                          <Spinner />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </DashboardLayout>

      {/* Detail Modal */}
      {selected && (
        <Modal open onClose={() => setSelected(null)} title={selected.name}>
          <div className="space-y-4">
            <img
              src={sheetSrc(selected)}
              alt={selected.name}
              className="w-full rounded-lg"
            />
            <div className="grid grid-cols-2 gap-2 text-sm">
              <div>
                <p className="text-muted">Kategori</p>
                <p className="font-medium">
                  {PRODUCT_CATEGORIES.find((c) => c.id === selected.category)?.name || selected.category}
                </p>
              </div>
              <div>
                <p className="text-muted">Gaya</p>
                <p className="font-medium">
                  {PRODUCT_SHOWCASE_STYLES.find((s) => s.id === selected.style_id)?.name || selected.style_id}
                </p>
              </div>
            </div>
            {selected.description && (
              <div>
                <p className="text-sm text-muted">Deskripsi</p>
                <p className="text-sm">{selected.description}</p>
              </div>
            )}
            {parsePhotoNames(selected.photos_json).length > 0 && (
              <div>
                <p className="mb-2 text-sm text-muted">Foto sumber</p>
                <div className="grid grid-cols-4 gap-2">
                  {parsePhotoNames(selected.photos_json).map((photo) => (
                    <img
                      key={photo}
                      src={`studio://prodlib/${selected.id}/${photo}`}
                      alt={photo}
                      className="aspect-square w-full rounded object-cover"
                    />
                  ))}
                </div>
              </div>
            )}

            {regenBusy && regenProgress && (
              <div className="rounded-lg border border-border p-3">
                <Progress value={regenProgress.progress * 100} />
                <p className="mt-2 text-sm text-muted">{regenProgress.message}</p>
              </div>
            )}

            {regenDraft && (
              <div className="rounded-lg border border-border p-3">
                <p className="mb-2 text-sm font-medium">Preview sheet baru</p>
                <img src={regenDraft.sheetUrl} alt="Sheet baru" className="w-full rounded" />
                <div className="mt-3 flex gap-2">
                  <Button
                    onClick={() => void applyRegen(selected)}
                    disabled={busyAsset === selected.id}
                    className="flex-1"
                  >
                    Simpan ganti sheet
                  </Button>
                  <Button onClick={() => setRegenDraft(null)} variant="secondary">
                    Batal
                  </Button>
                </div>
              </div>
            )}

            <div className="flex gap-2">
              <Button
                onClick={() => void startRegen(selected)}
                disabled={!canvas.connected || regenBusy}
                variant="secondary"
                className="flex-1"
                title={!canvas.connected ? 'Canvas belum tersambung' : undefined}
              >
                <Sparkles className="mr-2 h-4 w-4" />
                Generate ulang
              </Button>
              <Button onClick={() => void downloadSheet(selected.id)} variant="secondary" className="flex-1">
                <Download className="mr-2 h-4 w-4" />
                Download Sheet
              </Button>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => void duplicate(selected.id)} variant="secondary" className="flex-1">
                <Copy className="mr-2 h-4 w-4" />
                Duplikat
              </Button>
              <Button onClick={() => void toggleFavorite(selected.id)} variant="secondary" className="flex-1">
                <Star className="mr-2 h-4 w-4" />
                {selected.favorite ? 'Batal favorit' : 'Favorit'}
              </Button>
              <Button
                onClick={() => {
                  const target = selected
                  setSelected(null)
                  openRename(target)
                }}
                variant="secondary"
                className="flex-1"
              >
                Ganti nama
              </Button>
              <Button onClick={() => void remove(selected.id)} variant="secondary" className="flex-1">
                Hapus
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Rename Modal */}
      {renamingAsset && (
        <Modal open onClose={closeRename} title="Ganti Nama Produk">
          <div className="space-y-4">
            <Field label="Nama produk">
              <input
                type="text"
                value={renameText}
                onChange={(e) => setRenameText(e.target.value)}
                className={inputCls}
                maxLength={100}
                autoFocus
              />
            </Field>
            <div className="flex gap-2">
              <Button onClick={saveRename} disabled={!renameText.trim() || renameSaving} className="flex-1">
                Simpan
              </Button>
              <Button onClick={closeRename} variant="secondary">
                Batal
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </>
  )
}
