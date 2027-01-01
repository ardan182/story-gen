import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { ArrowLeft, Download, Image as ImageIcon, MoreHorizontal, Search, Star, Trash2, Upload, X } from 'lucide-react'
import type { BackgroundAsset } from '@shared/types'
import { BACKGROUND_CATEGORIES } from '@shared/styles'
import { Select } from './Select'
import { Button, Field, Menu, Modal, Segmented, Spinner, confirmDialog, cx, inputCls } from './ui'
import { errorText, relativeTime } from '../lib/format'
import { useApp } from '../store/app'

type View = 'library' | 'upload' | 'detail'
type Tab = 'template' | 'mine'

function bgUrl(asset: BackgroundAsset): string {
  return `studio://bglib/${asset.file_path}?v=${asset.updated_at}`
}

function categoryName(id: string): string {
  return BACKGROUND_CATEGORIES.find((c) => c.id === id)?.name ?? id
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(new Error('Gagal membaca gambar'))
    reader.readAsDataURL(file)
  })
}

export function BackgroundPicker({
  open,
  onClose,
  onSelect,
  selectedId
}: {
  open: boolean
  onClose: () => void
  onSelect?: (asset: BackgroundAsset) => void
  selectedId?: string | null
}) {
  const toast = useApp((s) => s.toast)
  const [view, setView] = useState<View>('library')
  const [tab, setTab] = useState<Tab>('template')
  const [assets, setAssets] = useState<BackgroundAsset[]>([])
  const [loading, setLoading] = useState(false)
  const [query, setQuery] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [detail, setDetail] = useState<BackgroundAsset | null>(null)
  const [downloading, setDownloading] = useState<string | null>(null)

  // Upload form
  const [upDataUrl, setUpDataUrl] = useState('')
  const [upFileName, setUpFileName] = useState('')
  const [upName, setUpName] = useState('')
  const [upCategory, setUpCategory] = useState('')
  const [uploading, setUploading] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const refresh = async (): Promise<void> => {
    setLoading(true)
    try {
      setAssets(await window.api.backgroundAssets.list())
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!open) return
    setView('library')
    setTab('template')
    setDetail(null)
    setQuery('')
    setCategoryFilter('all')
    setUpDataUrl('')
    setUpFileName('')
    setUpName('')
    setUpCategory('')
    void refresh()
  }, [open])

  const templates = useMemo(() => assets.filter((a) => a.is_template === 1), [assets])
  const mine = useMemo(() => assets.filter((a) => a.is_template === 0), [assets])

  const visible = useMemo(() => {
    const source = tab === 'template' ? templates : mine
    const q = query.trim().toLowerCase()
    return source.filter(
      (a) =>
        (categoryFilter === 'all' || a.category === categoryFilter) &&
        (!q || a.name.toLowerCase().includes(q))
    )
  }, [assets, tab, templates, mine, query, categoryFilter])

  const close = (): void => {
    if (uploading) return
    onClose()
  }

  const openDetail = (asset: BackgroundAsset): void => {
    setDetail(asset)
    setView('detail')
  }

  const choose = (asset: BackgroundAsset): void => {
    if (!onSelect) return
    onSelect(asset)
    onClose()
  }

  const toggleFavorite = async (asset: BackgroundAsset): Promise<void> => {
    try {
      const updated = await window.api.backgroundAssets.toggleFavorite(asset.id)
      setAssets((prev) => prev.map((a) => (a.id === updated.id ? updated : a)))
      if (detail?.id === updated.id) setDetail(updated)
    } catch (e) {
      toast('error', errorText(e))
    }
  }

  const removeAsset = async (asset: BackgroundAsset): Promise<void> => {
    if (asset.is_template === 1) return
    const ok = await confirmDialog({
      title: 'Hapus background?',
      body: `Background "${asset.name}" akan dihapus permanen dari Background saya.`,
      confirm: 'Hapus',
      danger: true
    })
    if (!ok) return
    try {
      await window.api.backgroundAssets.remove(asset.id)
      setAssets((prev) => prev.filter((a) => a.id !== asset.id))
      if (detail?.id === asset.id) {
        setDetail(null)
        setView('library')
      }
      toast('success', 'Background dihapus.')
    } catch (e) {
      toast('error', errorText(e))
    }
  }

  const downloadAsset = async (asset: BackgroundAsset): Promise<void> => {
    setDownloading(asset.id)
    try {
      await window.api.backgroundAssets.download(asset.id)
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setDownloading(null)
    }
  }

  const pickUploadFile = async (e: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!/^image\/(png|jpeg|webp)$/i.test(file.type) || file.size > 10 * 1024 * 1024) {
      toast('error', 'Pakai JPG, PNG, atau WebP maksimal 10 MB.')
      return
    }
    try {
      setUpDataUrl(await readFileAsDataUrl(file))
      setUpFileName(file.name)
    } catch (err) {
      toast('error', errorText(err))
    }
  }

  const startUpload = (): void => {
    setUpDataUrl('')
    setUpFileName('')
    setUpName('')
    setUpCategory('')
    setView('upload')
  }

  const submitUpload = async (): Promise<void> => {
    if (!upDataUrl) return
    if (!upName.trim()) {
      toast('error', 'Isi nama background dulu.')
      return
    }
    if (!upCategory) {
      toast('error', 'Pilih kategori background dulu.')
      return
    }
    setUploading(true)
    try {
      const saved = await window.api.backgroundAssets.upload({
        dataUrl: upDataUrl,
        name: upName.trim(),
        category: upCategory
      })
      toast('success', `Background "${saved.name}" disimpan.`)
      await refresh()
      setTab('mine')
      setView('library')
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setUploading(false)
    }
  }

  const title = view === 'upload' ? 'Upload background' : view === 'detail' ? 'Detail background' : 'Pilih background'

  return (
    <Modal open={open} onClose={close} title={title} width={960}>
      {view === 'upload' && (
        <div className="flex flex-col gap-4">
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => void pickUploadFile(e)}
          />
          <div
            className="flex flex-col items-center justify-center gap-2 rounded-xl border-[1.5px] border-dashed border-line-2 bg-paper px-4 py-6 text-center"
            onClick={() => !upDataUrl && fileRef.current?.click()}
          >
            {upDataUrl ? (
              <div className="relative w-full max-w-[420px] overflow-hidden rounded-xl border border-line">
                <img src={upDataUrl} alt="Preview background" className="aspect-video w-full object-cover" />
                <button
                  type="button"
                  aria-label="Hapus gambar"
                  onClick={(e) => {
                    e.stopPropagation()
                    setUpDataUrl('')
                    setUpFileName('')
                  }}
                  className="absolute right-2 top-2 flex size-7 items-center justify-center rounded-full bg-ink/80 text-paper hover:bg-ink"
                >
                  <X className="size-4" />
                </button>
              </div>
            ) : (
              <>
                <ImageIcon className="size-6 text-ink-2" />
                <p className="text-sm text-ink-2">
                  Tarik atau{' '}
                  <button
                    type="button"
                    className="font-semibold text-ink underline underline-offset-2"
                    onClick={(e) => {
                      e.stopPropagation()
                      fileRef.current?.click()
                    }}
                  >
                    pilih gambar background
                  </button>
                </p>
                <p className="text-[12px] text-muted">JPG, PNG, WebP · maksimal 10 MB · resolusi disarankan 1080×1920</p>
              </>
            )}
            {upDataUrl && upFileName && <p className="max-w-full truncate text-[12px] text-muted">{upFileName}</p>}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nama background" hint="Contoh: Kamar saya, Meja kerja, Studio mini.">
              <input
                value={upName}
                onChange={(e) => setUpName(e.target.value)}
                maxLength={80}
                placeholder="Nama background"
                className={cx(inputCls, 'h-11')}
              />
            </Field>
            <div className="flex flex-col gap-1.5">
              <span className="text-[13px] font-semibold text-ink">Kategori</span>
              <Select
                label="Kategori background"
                value={upCategory}
                onChange={setUpCategory}
                options={[
                  { value: '', label: 'Pilih kategori' },
                  ...BACKGROUND_CATEGORIES.map((c) => ({ value: c.id, label: c.name }))
                ]}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 border-t border-line pt-4">
            <Button variant="ghost" onClick={() => setView('library')} disabled={uploading}>
              Batal
            </Button>
            <Button
              variant="primary"
              icon={<Upload className="size-4" />}
              loading={uploading}
              disabled={!upDataUrl || !upName.trim() || !upCategory}
              onClick={() => void submitUpload()}
            >
              Simpan ke Background saya
            </Button>
          </div>
        </div>
      )}

      {view === 'detail' && detail && (
        <div className="flex flex-col gap-4">
          <div className="overflow-hidden rounded-xl border border-line bg-paper">
            <img src={bgUrl(detail)} alt={detail.name} className="max-h-[46vh] w-full object-contain" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-line-2 bg-sand px-2.5 py-[3px] text-xs font-semibold">
              {categoryName(detail.category)}
            </span>
            <span className="rounded-full border border-line-2 bg-sand px-2.5 py-[3px] text-xs font-semibold">
              {detail.is_template === 1 ? 'Template' : 'Upload saya'}
            </span>
            {detail.favorite === 1 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-sun px-2.5 py-[3px] text-xs font-semibold text-sun-ink">
                <Star className="size-3 fill-current" /> Favorit
              </span>
            )}
            <span className="text-[12px] text-muted">Diperbarui {relativeTime(detail.updated_at)}</span>
          </div>
          <p className="text-[15px] font-semibold">{detail.name}</p>
          <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
            <Button variant="ghost" icon={<ArrowLeft className="size-4" />} onClick={() => setView('library')}>
              Kembali
            </Button>
            {detail.is_template === 0 && (
              <Button
                variant="ghost"
                icon={<Trash2 className="size-4" />}
                onClick={() => void removeAsset(detail)}
              >
                Hapus
              </Button>
            )}
            <Button
              variant="secondary"
              icon={<Download className="size-4" />}
              loading={downloading === detail.id}
              onClick={() => void downloadAsset(detail)}
            >
              Download
            </Button>
            <Button
              variant="secondary"
              icon={<Star className={cx('size-4', detail.favorite === 1 && 'fill-current')} />}
              onClick={() => void toggleFavorite(detail)}
            >
              {detail.favorite === 1 ? 'Hapus favorit' : 'Jadikan favorit'}
            </Button>
            {onSelect && (
              <Button variant="primary" onClick={() => choose(detail)}>
                Pakai background ini
              </Button>
            )}
          </div>
        </div>
      )}

      {view === 'library' && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Segmented<Tab>
              value={tab}
              onChange={(v) => setTab(v)}
              options={[
                { id: 'template', label: `Template (${templates.length})` },
                { id: 'mine', label: `Background saya (${mine.length})` }
              ]}
            />
            <Button variant="secondary" size="sm" icon={<Upload className="size-4" />} onClick={startUpload}>
              Upload background
            </Button>
          </div>
          <div className="flex items-center gap-3">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari nama background"
                aria-label="Cari nama background"
                className={cx(inputCls, 'h-10 pl-9')}
              />
            </div>
            <div className="w-[220px] shrink-0">
              <Select
                label="Filter kategori background"
                value={categoryFilter}
                onChange={setCategoryFilter}
                options={[
                  { value: 'all', label: 'Semua kategori' },
                  ...BACKGROUND_CATEGORIES.map((c) => ({ value: c.id, label: c.name }))
                ]}
                size="sm"
                className="h-10"
              />
            </div>
          </div>

          {loading ? (
            <div className="flex min-h-[220px] items-center justify-center gap-2 text-sm text-muted">
              <Spinner /> Memuat background…
            </div>
          ) : visible.length === 0 ? (
            <div className="flex min-h-[220px] flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-line-2 px-6 py-10 text-center text-sm text-muted">
              {tab === 'template'
                ? 'Template background belum tersedia. Pastikan folder resources/backgrounds ada lalu buka ulang halaman ini.'
                : 'Belum ada background upload. Klik Upload background untuk menambah latar sendiri.'}
            </div>
          ) : (
            <div className="grid max-h-[58vh] grid-cols-3 gap-4 overflow-y-auto pr-1 scroll-thin">
              {visible.map((a) => (
                <article
                  key={a.id}
                  className={cx(
                    'group relative flex flex-col overflow-hidden rounded-2xl border bg-surface transition-shadow hover:shadow-ink-md',
                    selectedId === a.id ? 'border-ink ring-2 ring-ink/20' : 'border-line'
                  )}
                >
                  <button
                    type="button"
                    onClick={() => (onSelect ? choose(a) : openDetail(a))}
                    className="flex flex-col text-left"
                  >
                    <div className="relative aspect-video w-full overflow-hidden border-b border-line bg-paper">
                      <img
                        src={bgUrl(a)}
                        alt={a.name}
                        className="size-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                      />
                      <div className="absolute left-2 top-2 flex max-w-[calc(100%-56px)] flex-wrap items-center gap-1.5">
                        <span className="rounded-full border border-ink/20 bg-surface/95 px-2.5 py-[3px] text-[11px] font-semibold text-ink">
                          {categoryName(a.category)}
                        </span>
                        {a.favorite === 1 && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-sun px-2 py-[3px] text-[11px] font-semibold text-sun-ink">
                            <Star className="size-3 fill-current" /> Favorit
                          </span>
                        )}
                        {selectedId === a.id && (
                          <span className="rounded-full bg-ink px-2 py-[3px] text-[11px] font-semibold text-paper">Dipilih</span>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-col gap-0.5 px-3 py-2.5">
                      <span className="line-clamp-2 text-[14px] font-semibold leading-snug">{a.name}</span>
                      <span className="text-[11px] text-muted">{relativeTime(a.updated_at)}</span>
                    </div>
                  </button>
                  <div className="absolute right-2 top-2 z-10" onClick={(e) => e.stopPropagation()}>
                    <Menu
                      trigger={(openMenu) => (
                        <button
                          type="button"
                          aria-label="Opsi background"
                          onClick={openMenu}
                          className="flex size-8 items-center justify-center rounded-full border border-ink/15 bg-surface/95 text-ink-2 shadow-sm hover:border-ink-2 hover:text-ink"
                        >
                          <MoreHorizontal className="size-[18px]" />
                        </button>
                      )}
                      items={[
                        { label: 'Lihat detail', run: () => openDetail(a) },
                        {
                          label: a.favorite === 1 ? 'Hapus favorit' : 'Jadikan favorit',
                          icon: <Star className={cx('size-4', a.favorite === 1 && 'fill-current')} />,
                          run: () => void toggleFavorite(a)
                        },
                        {
                          label: 'Download',
                          icon: <Download className="size-4" />,
                          run: () => void downloadAsset(a)
                        },
                        ...(a.is_template === 0
                          ? [
                              {
                                label: 'Hapus',
                                icon: <Trash2 className="size-4" />,
                                danger: true,
                                run: () => void removeAsset(a)
                              }
                            ]
                          : [])
                      ]}
                    />
                  </div>
                </article>
              ))}
            </div>
          )}
          {onSelect && (
            <p className="text-[12px] text-muted">Klik salah satu background untuk langsung memakainya di video.</p>
          )}
        </div>
      )}
    </Modal>
  )
}
