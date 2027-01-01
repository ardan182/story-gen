import { useEffect, useMemo, useState } from 'react'
import { Copy, FolderOpen, MoreHorizontal, Pencil, Plus, ShoppingBag, Trash2 } from 'lucide-react'
import type { VideoProduct } from '@shared/types'
import { AppHeader } from '../components/AppHeader'
import { DashboardLayout } from '../components/DashboardLayout'
import { Button, Menu, Modal, Spinner, confirmDialog, cx, inputCls } from '../components/ui'
import { errorText, relativeTime } from '../lib/format'
import { useApp } from '../store/app'

function firstPhoto(p: VideoProduct): string | null {
  try {
    const list = JSON.parse(p.product_photos_json) as unknown
    if (Array.isArray(list) && typeof list[0] === 'string') return list[0]
  } catch {
    // ignore
  }
  return null
}

function coverUrl(p: VideoProduct): string | null {
  const file = firstPhoto(p)
  return file ? `studio://vprod/${p.id}/product-photos/${file}?v=${p.updated_at}` : null
}

function formatLabel(format: string): string {
  if (format === '9:16') return 'Shorts 9:16'
  if (format === '1:1') return 'Feed 1:1'
  return 'Landscape 16:9'
}

function statusLabel(status: string): string {
  if (status === 'script-ready') return 'Naskah siap'
  if (status === 'storyboard-ready') return 'Storyboard siap'
  if (status === 'ready-to-render') return 'Siap dirender'
  if (status === 'rendered') return 'Sudah dirender'
  return 'Draf'
}

/** Video Product — dashboard project. */
export function Product() {
  const toast = useApp((s) => s.toast)
  const go = useApp((s) => s.go)
  const [projects, setProjects] = useState<VideoProduct[]>([])
  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [renaming, setRenaming] = useState<VideoProduct | null>(null)
  const [renameText, setRenameText] = useState('')
  const [renameSaving, setRenameSaving] = useState(false)

  const refresh = async (): Promise<void> => {
    setLoading(true)
    try {
      setProjects(await window.api.videoProduct.list())
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void refresh()
  }, [])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q ? projects.filter((p) => p.name.toLowerCase().includes(q)) : projects
  }, [projects, query])

  const createNew = async (): Promise<void> => {
    setCreating(true)
    try {
      const p = await window.api.videoProduct.create()
      go({ name: 'videoproduct', id: p.id })
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setCreating(false)
    }
  }

  const duplicate = async (p: VideoProduct): Promise<void> => {
    setBusy(p.id)
    try {
      await window.api.videoProduct.duplicate(p.id)
      toast('success', `Video "${p.name}" diduplikat.`)
      await refresh()
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setBusy(null)
    }
  }

  const remove = async (p: VideoProduct): Promise<void> => {
    const ok = await confirmDialog({
      title: 'Hapus video product?',
      body: `Project "${p.name}" beserta foto produknya akan dihapus permanen.`,
      confirm: 'Hapus',
      danger: true
    })
    if (!ok) return
    setBusy(p.id)
    try {
      await window.api.videoProduct.remove(p.id)
      toast('success', 'Video product dihapus.')
      await refresh()
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setBusy(null)
    }
  }

  const saveRename = async (): Promise<void> => {
    if (!renaming || !renameText.trim()) return
    setRenameSaving(true)
    try {
      const updated = await window.api.videoProduct.rename(renaming.id, renameText.trim())
      setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)))
      toast('success', 'Nama video diubah.')
      setRenaming(null)
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setRenameSaving(false)
    }
  }

  return (
    <div className="flex h-full flex-col">
      <AppHeader active="home" />
      <DashboardLayout section="product">
        <main className="scroll-thin flex-1 overflow-y-auto">
          <div className="mx-auto flex max-w-[1280px] flex-col gap-6 px-12 pb-16 pt-9">
            <div className="flex flex-wrap items-start gap-4">
              <div className="min-w-0 flex-1">
                <h1 className="font-display text-[38px] font-bold leading-tight tracking-[-0.02em]">Video Product</h1>
                <p className="mt-1.5 max-w-2xl text-[15px] leading-relaxed text-ink-2">
                  Buat video affiliate dari foto produk: naskah, storyboard, editor, lalu render MP4.
                </p>
              </div>
              <Button
                variant="primary"
                icon={<Plus className="size-4" />}
                loading={creating}
                onClick={() => void createNew()}
              >
                Buat video product
              </Button>
            </div>

            <div className="flex items-center gap-3">
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari nama video atau produk"
                aria-label="Cari nama video atau produk"
                className={cx(inputCls, 'h-10 max-w-[320px]')}
              />
              <div className="flex-1" />
              <span className="text-sm text-muted">{filtered.length} video</span>
            </div>

            {loading ? (
              <div className="flex min-h-[220px] items-center justify-center gap-2 text-sm text-muted">
                <Spinner /> Memuat Video Product…
              </div>
            ) : (
              <div className="grid grid-cols-4 gap-5">
                <button
                  type="button"
                  onClick={() => void createNew()}
                  disabled={creating}
                  className="flex min-h-[236px] flex-col items-center justify-center gap-2 rounded-2xl border-[1.5px] border-dashed border-line-2 bg-paper text-center text-ink-2 transition-colors hover:border-ink-2 hover:text-ink"
                >
                  <span className="flex size-11 items-center justify-center rounded-full border border-line bg-surface">
                    <Plus className="size-5" />
                  </span>
                  <span className="text-sm font-semibold">Buat video product</span>
                  <span className="max-w-[180px] text-[12px] leading-snug text-muted">
                    Mulai dari foto produk dan info affiliate
                  </span>
                </button>

                {filtered.length === 0 && projects.length > 0 && (
                  <div className="col-span-3 flex min-h-[236px] items-center justify-center rounded-2xl border border-dashed border-line-2 px-6 text-center text-sm text-muted">
                    Tidak ada video yang cocok dengan pencarian.
                  </div>
                )}
                {filtered.length === 0 && projects.length === 0 && (
                  <div className="col-span-3 flex min-h-[236px] items-center justify-center rounded-2xl border border-dashed border-line-2 px-6 text-center text-sm text-muted">
                    Belum ada video product. Klik Buat video product untuk mulai.
                  </div>
                )}

                {filtered.map((p) => {
                  const cover = coverUrl(p)
                  return (
                    <article
                      key={p.id}
                      className="group relative flex flex-col overflow-hidden rounded-2xl border border-line bg-surface transition-shadow hover:shadow-ink-md"
                    >
                      <button type="button" onClick={() => go({ name: 'videoproduct', id: p.id })} className="flex flex-col text-left">
                        <div className="relative aspect-video w-full overflow-hidden border-b border-line bg-sand">
                          {cover ? (
                            <img
                              src={cover}
                              alt={p.name}
                              className="size-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                            />
                          ) : (
                            <div className="flex size-full items-center justify-center text-ink-2">
                              <ShoppingBag className="size-9 opacity-40" />
                            </div>
                          )}
                          <span className="absolute left-2 top-2 rounded-full border border-ink/20 bg-surface/95 px-2.5 py-[3px] text-[11px] font-semibold text-ink">
                            {statusLabel(p.status)}
                          </span>
                        </div>
                        <div className="flex flex-col gap-1 px-4 py-3">
                          <span className="line-clamp-2 text-[15px] font-semibold leading-snug">{p.name}</span>
                          <span className="truncate text-[12px] text-muted">
                            {formatLabel(p.format)} · {p.duration_sec} detik
                          </span>
                          <span className="text-[11px] text-muted">Diubah {relativeTime(p.updated_at)}</span>
                        </div>
                      </button>
                      <div className="absolute right-2 top-2 z-10" onClick={(e) => e.stopPropagation()}>
                        <Menu
                          trigger={(open) => (
                            <button
                              type="button"
                              aria-label="Opsi video product"
                              onClick={open}
                              className="flex size-8 items-center justify-center rounded-full border border-ink/15 bg-surface/95 text-ink-2 shadow-sm hover:border-ink-2 hover:text-ink"
                            >
                              <MoreHorizontal className="size-[18px]" />
                            </button>
                          )}
                          items={[
                            {
                              label: 'Buka',
                              icon: <FolderOpen className="size-4" />,
                              run: () => go({ name: 'videoproduct', id: p.id })
                            },
                            {
                              label: 'Duplikat',
                              icon: <Copy className="size-4" />,
                              run: () => void duplicate(p)
                            },
                            {
                              label: 'Ganti nama',
                              icon: <Pencil className="size-4" />,
                              run: () => {
                                setRenaming(p)
                                setRenameText(p.name)
                              }
                            },
                            {
                              label: 'Hapus',
                              icon: <Trash2 className="size-4" />,
                              danger: true,
                              run: () => void remove(p)
                            }
                          ]}
                        />
                      </div>
                      {busy === p.id && (
                        <div className="absolute inset-0 flex items-center justify-center bg-paper/60">
                          <Spinner />
                        </div>
                      )}
                    </article>
                  )
                })}
              </div>
            )}
          </div>
        </main>
      </DashboardLayout>

      <Modal open={renaming !== null} onClose={() => setRenaming(null)} title="Ganti nama video product" width={460}>
        <div className="flex flex-col gap-4">
          <input
            autoFocus
            value={renameText}
            onChange={(e) => setRenameText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void saveRename()}
            maxLength={100}
            placeholder="Nama video"
            className={cx(inputCls, 'h-11')}
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setRenaming(null)}>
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
