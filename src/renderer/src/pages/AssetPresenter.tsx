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
import type { PresenterAsset } from '@shared/types'
import { VOICE_CHARACTERISTICS } from '@shared/styles'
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

interface PresenterProgress {
  requestId: string
  progress: number
  message: string
}

interface PresenterDraft {
  draftId: string
  sheetUrl: string
  portraitUrl: string | null
}

const MAX_PHOTOS = 5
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

function voiceName(id: string | null): string {
  if (!id) return 'Tanpa catatan suara'
  return VOICE_CHARACTERISTICS.find((v) => v.id === id)?.name ?? id
}

function sheetUrl(asset: PresenterAsset): string {
  return `studio://presenterlib/${asset.id}/${asset.sheet_path}?v=${asset.updated_at}`
}

function portraitUrl(asset: PresenterAsset): string | null {
  return asset.portrait_path
    ? `studio://presenterlib/${asset.id}/${asset.portrait_path}?v=${asset.updated_at}`
    : null
}

function sourcePhotoUrls(asset: PresenterAsset): string[] {
  return parsePhotoNames(asset.photos_json).map((file) => `studio://presenterlib/${asset.id}/${file}`)
}

export function AssetPresenter() {
  const toast = useApp((s) => s.toast)
  const canvas = useCanvasStatus()
  const [tab, setTab] = useState<Tab>('create')

  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [voiceNote, setVoiceNote] = useState('')
  const [photos, setPhotos] = useState<UploadPhoto[]>([])
  const [generating, setGenerating] = useState(false)
  const [progress, setProgress] = useState<PresenterProgress | null>(null)
  const [draft, setDraft] = useState<PresenterDraft | null>(null)
  const [draftSnapshot, setDraftSnapshot] = useState<{
    description: string
    voiceNote: string
    photoKey: string
  } | null>(null)
  const [saving, setSaving] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const activeRequest = useRef<string | null>(null)

  const [assets, setAssets] = useState<PresenterAsset[]>([])
  const [assetsLoading, setAssetsLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [voiceFilter, setVoiceFilter] = useState('all')
  const [selected, setSelected] = useState<PresenterAsset | null>(null)
  const [busyAsset, setBusyAsset] = useState<string | null>(null)
  const [downloading, setDownloading] = useState<string | null>(null)
  const [renamingAsset, setRenamingAsset] = useState<PresenterAsset | null>(null)
  const [renameText, setRenameText] = useState('')
  const [renameSaving, setRenameSaving] = useState(false)
  const activeRegen = useRef<string | null>(null)
  const [regenBusy, setRegenBusy] = useState(false)
  const [regenProgress, setRegenProgress] = useState<PresenterProgress | null>(null)
  const [regenDraft, setRegenDraft] = useState<PresenterDraft | null>(null)
  const [replacing, setReplacing] = useState(false)

  const refreshAssets = async (): Promise<void> => {
    setAssetsLoading(true)
    try {
      setAssets(await window.api.presenterAssets.list())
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
    const off = window.api.on.presenterAssets((e: PresenterProgress) => {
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
    (draftSnapshot?.description !== description.trim() ||
      draftSnapshot?.voiceNote !== voiceNote ||
      draftSnapshot?.photoKey !== photoKey)

  const filteredAssets = useMemo(() => {
    const q = query.trim().toLowerCase()
    return assets.filter(
      (a) =>
        (voiceFilter === 'all' || (a.voice_note ?? '') === voiceFilter) &&
        (!q || a.name.toLowerCase().includes(q))
    )
  }, [assets, query, voiceFilter])

  const disabledReason = !canvas.connected
    ? 'Canvas belum tersambung. Buka tab Canvas Gemini lewat ekstensi Chrome dulu.'
    : !name.trim()
      ? 'Isi nama presenter dulu.'
      : photos.length === 0
        ? 'Unggah minimal satu foto presenter.'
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
        body: 'Hasil generate ini belum disimpan ke Asset Presenter. Kalau pindah tab, hasilnya dibuang. Foto, nama, dan catatan suara tetap ada di form.',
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
      toast('error', `Maksimal ${MAX_PHOTOS} foto presenter.`)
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
      const result = await window.api.presenterAssets.generate({
        requestId: req,
        name: name.trim(),
        description: description.trim() || null,
        voiceNote: voiceNote || null,
        photos: photos.map((p) => p.dataUrl)
      })
      setDraft(result)
      setDraftSnapshot({ description: description.trim(), voiceNote, photoKey })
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
      await window.api.presenterAssets.saveNew({
        draftId: draft.draftId,
        name: name.trim(),
        description: description.trim() || null,
        voiceNote: voiceNote || null
      })
      toast('success', `Sheet presenter "${name.trim()}" disimpan ke Asset Presenter.`)
      setDraft(null)
      setDraftSnapshot(null)
      setName('')
      setDescription('')
      setVoiceNote('')
      setPhotos([])
      void refreshAssets()
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setSaving(false)
    }
  }

  const duplicateAsset = async (asset: PresenterAsset): Promise<void> => {
    setBusyAsset(asset.id)
    try {
      await window.api.presenterAssets.duplicate(asset.id)
      toast('success', `Presenter "${asset.name}" diduplikat.`)
      void refreshAssets()
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setBusyAsset(null)
    }
  }

  const toggleFavorite = async (asset: PresenterAsset): Promise<void> => {
    try {
      const updated = await window.api.presenterAssets.toggleFavorite(asset.id)
      setAssets((prev) => prev.map((a) => (a.id === updated.id ? updated : a)))
      if (selected?.id === updated.id) setSelected(updated)
    } catch (e) {
      toast('error', errorText(e))
    }
  }

  const removeAsset = async (asset: PresenterAsset): Promise<void> => {
    const ok = await confirmDialog({
      title: 'Hapus sheet presenter?',
      body: `Sheet presenter "${asset.name}" akan dihapus permanen dari Asset Presenter.`,
      confirm: 'Hapus',
      danger: true
    })
    if (!ok) return
    setBusyAsset(asset.id)
    try {
      await window.api.presenterAssets.remove(asset.id)
      toast('success', 'Sheet presenter dihapus.')
      if (selected?.id === asset.id) setSelected(null)
      void refreshAssets()
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setBusyAsset(null)
    }
  }

  const openRename = (asset: PresenterAsset): void => {
    setRenamingAsset(asset)
    setRenameText(asset.name)
  }

  const saveRename = async (): Promise<void> => {
    if (!renamingAsset || !renameText.trim()) return
    setRenameSaving(true)
    try {
      const updated = await window.api.presenterAssets.rename(renamingAsset.id, renameText.trim())
      setAssets((prev) => prev.map((a) => (a.id === updated.id ? updated : a)))
      if (selected?.id === updated.id) setSelected(updated)
      toast('success', 'Nama presenter diubah.')
      setRenamingAsset(null)
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setRenameSaving(false)
    }
  }

  const downloadSheet = async (asset: PresenterAsset): Promise<void> => {
    setDownloading(`${asset.id}:sheet`)
    try {
      await window.api.presenterAssets.downloadSheet(asset.id)
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setDownloading(null)
    }
  }

  const downloadPortrait = async (asset: PresenterAsset): Promise<void> => {
    setDownloading(`${asset.id}:portrait`)
    try {
      await window.api.presenterAssets.downloadPortrait(asset.id)
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setDownloading(null)
    }
  }

  const regenerateSelected = async (asset: PresenterAsset): Promise<void> => {
    if (regenBusy) return
    const req = requestId()
    activeRegen.current = req
    setRegenBusy(true)
    setRegenDraft(null)
    setRegenProgress({ requestId: req, progress: 0.02, message: 'Menyiapkan…' })
    try {
      const result = await window.api.presenterAssets.regenerate({ requestId: req, assetId: asset.id })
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

  const applyRegenerated = async (asset: PresenterAsset): Promise<void> => {
    if (!regenDraft || replacing) return
    setReplacing(true)
    try {
      const updated = await window.api.presenterAssets.replaceSheet({
        assetId: asset.id,
        draftId: regenDraft.draftId
      })
      setAssets((prev) => prev.map((a) => (a.id === updated.id ? updated : a)))
      setSelected(updated)
      setRegenDraft(null)
      toast('success', 'Sheet presenter diperbarui.')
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
      <DashboardLayout section="presenter">
        <main className="scroll-thin flex-1 overflow-y-auto">
          <div className="mx-auto flex max-w-[1280px] flex-col gap-6 px-12 pb-16 pt-9">
            <div className="flex flex-wrap items-start gap-4">
              <div className="min-w-0 flex-1">
                <h1 className="font-display text-[38px] font-bold leading-tight tracking-[-0.02em]">Asset Presenter</h1>
                <p className="mt-1.5 max-w-2xl text-[15px] leading-relaxed text-ink-2">
                  Buat sheet presenter dari foto orang asli untuk video product. Sheet dipakai ulang di berbagai video affiliate.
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
                { id: 'create', label: 'Buat Sheet Presenter' },
                { id: 'assets', label: `Daftar Presenter (${assets.length})` }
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
                        Foto presenter <span className="font-normal text-muted">(wajib, 1–5 foto)</span>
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
                        Tarik foto presenter ke sini atau{' '}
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
                      <div className="grid grid-cols-5 gap-3">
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
                        <Upload className="size-3.5" /> Tambah foto sudut lain ({MAX_PHOTOS - photos.length} tersisa)
                      </button>
                    )}
                  </section>

                  <section className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5">
                    <div className="flex items-center gap-2">
                      <span className="flex size-6 items-center justify-center rounded-full bg-ink text-xs font-bold text-paper">2</span>
                      <h2 className="text-[17px] font-semibold">Identitas presenter</h2>
                    </div>
                    <Field label="Nama presenter" hint="Wajib untuk menyimpan ke Asset Presenter.">
                      <input
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        maxLength={100}
                        placeholder="Contoh: Sarah, review skincare harian"
                        className={cx(inputCls, 'h-11')}
                      />
                    </Field>
                    <Field label="Deskripsi penampilan" hint="Opsional. Tambahkan ciri yang harus dipertahankan: usia, rambut, gaya pakaian, atau ekspresi.">
                      <textarea
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        rows={3}
                        maxLength={500}
                        placeholder="Contoh: Perempuan 25-an, rambut panjang hitam, kaos putih, senyum ramah..."
                        className={cx(inputCls, 'resize-y py-2.5 leading-relaxed')}
                      />
                    </Field>
                    <div className="flex flex-col gap-1.5">
                      <span className="text-[13px] font-semibold text-ink">Karakteristik suara</span>
                      <Select
                        label="Karakteristik suara"
                        value={voiceNote}
                        onChange={setVoiceNote}
                        options={[
                          { value: '', label: 'Tanpa catatan suara' },
                          ...VOICE_CHARACTERISTICS.map((v) => ({ value: v.id, label: v.name }))
                        ]}
                      />
                      <p className="text-[12px] leading-snug text-muted">Opsional, untuk mencocokkan gaya suara TTS saat video product dibuat.</p>
                    </div>
                  </section>
                </div>

                <aside className="sticky top-4 flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5">
                  <h2 className="text-[17px] font-semibold">Hasil</h2>
                  {!generating && !draft && (
                    <>
                      <div className="flex min-h-[240px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-line-2 bg-paper px-5 py-8 text-center text-sm text-muted">
                        <Sparkles className="size-6 text-ink-2" />
                        <p>Hasil sheet presenter 9 panel + portrait akan muncul di sini.</p>
                      </div>
                      {photos[0] && (
                        <p className="text-[12px] text-muted">Siap generate: {photos.length} foto presenter</p>
                      )}
                    </>
                  )}
                  {generating && (
                    <div className="flex min-h-[240px] flex-col justify-center gap-3 rounded-xl border border-line bg-paper px-5 py-8">
                      <div className="flex items-center gap-2 text-sm font-semibold">
                        <Spinner className="size-4" /> {progress?.message ?? 'Membuat sheet presenter…'}
                      </div>
                      <Progress value={progress?.progress ?? 0.02} />
                      <p className="text-[12px] text-muted">Foto dan identitas presenter tetap tersimpan di form kalau gagal.</p>
                    </div>
                  )}
                  {!generating && draft && (
                    <div className="flex flex-col gap-3">
                      <div className="overflow-hidden rounded-xl border border-line bg-paper">
                        <img src={draft.sheetUrl} alt="Hasil sheet presenter" className="w-full" />
                      </div>
                      <div className="flex items-center gap-3">
                        {draft.portraitUrl ? (
                          <img
                            src={draft.portraitUrl}
                            alt="Hasil portrait"
                            className="size-16 rounded-xl border border-line object-cover"
                          />
                        ) : (
                          <span className="flex size-16 items-center justify-center rounded-xl border border-dashed border-line text-[11px] text-muted">
                            Portrait gagal
                          </span>
                        )}
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold">{name.trim() || 'Presenter'}</p>
                          <p className="text-[12px] text-muted">{voiceName(voiceNote || null)}</p>
                        </div>
                      </div>
                      {draftStale && (
                        <p className="rounded-xl border border-sun bg-sun-soft px-3 py-2 text-[12px] leading-snug text-sun-ink">
                          Deskripsi, suara, atau foto berubah. Klik Generate ulang dulu supaya hasil sesuai input terbaru.
                        </p>
                      )}
                      <div className="flex flex-wrap gap-2">
                        <Button variant="primary" loading={saving} disabled={draftStale} onClick={() => void saveDraft()} className="w-full">
                          Simpan ke Asset Presenter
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
                        <Button size="sm" variant="ghost" icon={<Upload className="size-4" />} onClick={() => fileRef.current?.click()}>
                          Unggah foto lain
                        </Button>
                      </div>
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
                      {generating ? 'Membuat sheet…' : 'Generate sheet presenter'}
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
                      placeholder="Cari nama presenter"
                      aria-label="Cari nama presenter"
                      className={cx(inputCls, 'h-10 pl-9')}
                    />
                  </div>
                  <div className="w-[220px] shrink-0">
                    <Select
                      label="Filter karakteristik suara"
                      value={voiceFilter}
                      onChange={setVoiceFilter}
                      options={[
                        { value: 'all', label: 'Semua suara' },
                        { value: '', label: 'Tanpa catatan suara' },
                        ...VOICE_CHARACTERISTICS.map((v) => ({ value: v.id, label: v.name }))
                      ]}
                      size="sm"
                      className="h-10"
                    />
                  </div>
                  <div className="flex-1" />
                  <span className="text-sm text-muted">{filteredAssets.length} presenter</span>
                </div>

                {assetsLoading ? (
                  <div className="flex min-h-[220px] items-center justify-center gap-2 text-sm text-muted">
                    <Spinner /> Memuat Asset Presenter…
                  </div>
                ) : filteredAssets.length === 0 ? (
                  <div className="flex min-h-[220px] flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-line-2 px-6 py-10 text-center text-sm text-muted">
                    {assets.length === 0
                      ? 'Belum ada presenter. Buat sheet pertama di tab Buat Sheet Presenter lalu simpan hasilnya.'
                      : 'Tidak ada presenter yang cocok dengan pencarian atau filter suara.'}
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
                              alt={`Sheet presenter ${a.name}`}
                              className="size-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                            />
                            {portraitUrl(a) && (
                              <img
                                src={portraitUrl(a) ?? ''}
                                alt=""
                                className="absolute bottom-2 right-2 size-12 rounded-xl border-2 border-surface object-cover shadow-ink"
                              />
                            )}
                            <div className="absolute left-2 top-2 flex max-w-[calc(100%-64px)] flex-wrap items-center gap-1.5">
                              <span className="rounded-full border border-ink/20 bg-surface/95 px-2.5 py-[3px] text-xs font-semibold text-ink">
                                {voiceName(a.voice_note)}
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
                            <span className="text-[12px] text-muted">{relativeTime(a.updated_at)}</span>
                          </div>
                        </button>
                        <div className="absolute right-2 top-2 z-10" onClick={(e) => e.stopPropagation()}>
                          <Menu
                            trigger={(open) => (
                              <button
                                type="button"
                                aria-label="Opsi asset presenter"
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

      <Modal open={selected !== null} onClose={() => void closeAsset()} title={selected?.name ?? 'Asset presenter'} width={920}>
        {selected && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-line-2 bg-sand px-2.5 py-[3px] text-xs font-semibold">
                {voiceName(selected.voice_note)}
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
                <div className="flex items-center justify-between gap-3">
                  {regenDraft.portraitUrl ? (
                    <img src={regenDraft.portraitUrl} alt="Portrait baru" className="size-16 rounded-xl border border-line object-cover" />
                  ) : (
                    <span className="text-[12px] text-muted">Portrait gagal dibuat.</span>
                  )}
                  <div className="flex items-center gap-2">
                    <Button variant="ghost" onClick={() => setRegenDraft(null)} disabled={replacing}>
                      Batal
                    </Button>
                    <Button variant="primary" loading={replacing} onClick={() => void applyRegenerated(selected)}>
                      Simpan ganti sheet
                    </Button>
                  </div>
                </div>
              </div>
            ) : regenBusy ? (
              <div className="flex flex-col gap-3 rounded-xl border border-line bg-paper px-4 py-6">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Spinner /> {regenProgress?.message ?? 'Membuat ulang sheet presenter…'}
                </div>
                <Progress value={regenProgress?.progress ?? 0.02} />
              </div>
            ) : (
              <>
                <div className="grid grid-cols-[minmax(0,1fr)_180px] gap-4">
                  <div className="overflow-hidden rounded-xl border border-line bg-paper">
                    <img src={sheetUrl(selected)} alt={`Sheet presenter ${selected.name}`} className="max-h-[46vh] w-full object-contain" />
                  </div>
                  <div className="flex flex-col gap-3">
                    {portraitUrl(selected) ? (
                      <img src={portraitUrl(selected) ?? ''} alt="Portrait" className="aspect-square w-full rounded-xl border border-line object-cover" />
                    ) : (
                      <div className="flex aspect-square items-center justify-center rounded-xl border border-dashed border-line text-[12px] text-muted">
                        Tanpa portrait
                      </div>
                    )}
                    <div className="flex flex-col gap-1 text-[12px] text-muted">
                      <span className="font-semibold text-ink">{sourcePhotoUrls(selected).length} foto sumber</span>
                      <span>Tersimpan untuk generate ulang.</span>
                    </div>
                  </div>
                </div>

                {selected.description && (
                  <div className="rounded-xl border border-line bg-paper px-4 py-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Deskripsi penampilan</p>
                    <p className="mt-1 whitespace-pre-wrap text-[14px] leading-relaxed text-ink-2">{selected.description}</p>
                  </div>
                )}

                {sourcePhotoUrls(selected).length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {sourcePhotoUrls(selected).map((url, i) => (
                      <img key={url} src={url} alt={`Foto sumber ${i + 1}`} className="size-16 rounded-lg border border-line object-cover" />
                    ))}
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
                    loading={downloading === `${selected.id}:sheet`}
                    onClick={() => void downloadSheet(selected)}
                  >
                    Download sheet
                  </Button>
                  {portraitUrl(selected) && (
                    <Button
                      variant="secondary"
                      icon={<Download className="size-4" />}
                      loading={downloading === `${selected.id}:portrait`}
                      onClick={() => void downloadPortrait(selected)}
                    >
                      Download portrait
                    </Button>
                  )}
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

      <Modal open={renamingAsset !== null} onClose={() => setRenamingAsset(null)} title="Ganti nama presenter" width={460}>
        <div className="flex flex-col gap-4">
          <input
            autoFocus
            value={renameText}
            onChange={(e) => setRenameText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void saveRename()}
            maxLength={100}
            placeholder="Nama presenter"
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
