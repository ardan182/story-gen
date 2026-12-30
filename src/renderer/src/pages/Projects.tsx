import { useEffect, useMemo, useState } from 'react'
import { ChevronRight, Copy, FolderInput, FolderKanban, FolderOpen, FolderPlus, MoreHorizontal, Pencil, Search, Trash2 } from 'lucide-react'
import type { Folder, ProjectSummary } from '@shared/types'
import { AppHeader } from '../components/AppHeader'
import { Button, Chip, IconButton, Menu, Modal, confirmDialog, cx, inputCls } from '../components/ui'
import { errorText } from '../lib/format'
import { LIBRARY_FILTERS, buildUnits, type LibraryUnit } from '../lib/library'
import { NewUnitCard, UnitCard } from '../components/LibraryCards'
import { RenameSeriesModal } from '../components/RenameSeriesModal'
import { useApp } from '../store/app'

/**
 * The library page: every project, grouped into folders by hand. Folders are shelves only — deleting
 * one never deletes its projects, they drop back into "Proyek di luar folder".
 */
export function Projects() {
  const { go, toast, startProject } = useApp()
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null)
  const [folders, setFolders] = useState<Folder[] | null>(null)
  const [filter, setFilter] = useState<(typeof LIBRARY_FILTERS)[number]['id']>('all')
  const [query, setQuery] = useState('')
  const [openFolder, setOpenFolder] = useState<string | null>(null)
  // Folder name dialog: null while closed, '' for a new one, or the folder being renamed.
  const [nameDialog, setNameDialog] = useState<{ id: string | null; name: string } | null>(null)
  const [moving, setMoving] = useState<LibraryUnit | null>(null)
  const [renamingSeries, setRenamingSeries] = useState<LibraryUnit | null>(null)

  const refresh = (): void => {
    void window.api.projects
      .list()
      .then(setProjects)
      .catch((e) => toast('error', errorText(e)))
    void window.api.folders
      .list()
      .then(setFolders)
      .catch((e) => toast('error', errorText(e)))
  }

  useEffect(refresh, [])

  const folderName = useMemo(() => {
    const m = new Map<string, string>()
    for (const f of folders ?? []) m.set(f.id, f.name)
    return m
  }, [folders])

  const units = useMemo(() => buildUnits(projects ?? []), [projects])
  const visibleUnits = useMemo(() => {
    const f = LIBRARY_FILTERS.find((x) => x.id === filter)!
    const q = query.trim().toLowerCase()
    return units.filter(
      (u) =>
        f.match(u.status) &&
        (!openFolder || u.folderId === openFolder) &&
        (!q || u.title.toLowerCase().includes(q) || u.episodes.some((e) => e.title.toLowerCase().includes(q)))
    )
  }, [units, filter, query, openFolder])
  const seriesUnits = useMemo(() => visibleUnits.filter((u) => u.kind === 'series'), [visibleUnits])
  const videoUnits = useMemo(() => visibleUnits.filter((u) => u.kind === 'video'), [visibleUnits])

  const current = openFolder ? folders?.find((f) => f.id === openFolder) ?? null : null

  const saveFolderName = async (): Promise<void> => {
    if (!nameDialog) return
    const name = nameDialog.name.trim()
    if (!name) {
      toast('error', 'Isi nama foldernya dulu.')
      return
    }
    try {
      if (nameDialog.id) await window.api.folders.rename(nameDialog.id, name)
      else await window.api.folders.create(name)
      setNameDialog(null)
      refresh()
    } catch (e) {
      toast('error', errorText(e))
    }
  }

  const removeFolder = async (f: Folder): Promise<void> => {
    const ok = await confirmDialog({
      title: `Hapus folder “${f.name}”?`,
      body:
        f.projectCount > 0
          ? `Folder ini kosong setelah dihapus, tapi ${f.projectCount} item di dalamnya tetap aman — semuanya pindah ke “Proyek di luar folder”.`
          : 'Folder ini kosong. Tidak ada proyek yang terhapus.',
      confirm: 'Hapus folder',
      danger: true
    })
    if (!ok) return
    try {
      await window.api.folders.remove(f.id)
      if (openFolder === f.id) setOpenFolder(null)
      refresh()
    } catch (e) {
      toast('error', errorText(e))
    }
  }

  const move = async (u: LibraryUnit, folderId: string | null): Promise<void> => {
    try {
      if (u.kind === 'series') await window.api.series.setFolder(u.id, folderId)
      else await window.api.projects.setFolder(u.id, folderId)
      setMoving(null)
      refresh()
      toast('success', folderId ? `Dipindah ke “${folderName.get(folderId) ?? 'folder'}”.` : 'Dipindah ke luar folder.')
    } catch (e) {
      toast('error', errorText(e))
    }
  }

  const remove = async (p: ProjectSummary): Promise<void> => {
    const ok = await confirmDialog({
      title: 'Hapus proyek?',
      body: `“${p.title}” beserta semua gambar, video, dan suaranya akan dihapus dari komputer ini. Tindakan ini tidak bisa dibatalkan.`,
      confirm: 'Hapus proyek',
      danger: true
    })
    if (!ok) return
    try {
      await window.api.projects.remove(p.id)
      refresh()
    } catch (e) {
      toast('error', errorText(e))
    }
  }

  const removeSeries = async (u: LibraryUnit): Promise<void> => {
    const ok = await confirmDialog({
      title: 'Hapus series?',
      body: `“${u.title}” beserta ${u.episodeCount ?? u.episodes.length} episode dan semua gambar, video, serta suaranya akan dihapus dari komputer ini. Tindakan ini tidak bisa dibatalkan.`,
      confirm: 'Hapus series',
      danger: true
    })
    if (!ok) return
    try {
      await window.api.series.remove(u.id)
      refresh()
    } catch (e) {
      toast('error', errorText(e))
    }
  }

  const duplicate = async (p: ProjectSummary): Promise<void> => {
    try {
      await window.api.projects.duplicate(p.id)
      refresh()
    } catch (e) {
      toast('error', errorText(e))
    }
  }

  return (
    <div className="flex h-full flex-col">
      <AppHeader active="projects" />
      <main className="scroll-thin flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-[1280px] flex-col gap-6 px-12 pb-14 pt-10">
          <div className="flex flex-wrap items-end gap-4">
            <div className="flex-1">
              <h1 className="font-display text-[38px] font-bold leading-tight tracking-[-0.02em]">Proyek kamu</h1>
              <p className="mt-1.5 text-[15px] text-ink-2">
                {units.length} item · {folders?.length ?? 0} folder. Series dan video tunggal dipisah supaya rapi; hapus folder tidak
                menghapus video.
              </p>
            </div>
            <label className="flex h-11 w-[320px] items-center gap-2 rounded-full border border-line bg-sand px-3.5 text-muted">
              <Search className="size-[18px]" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={current ? `Cari di ${current.name}` : 'Cari series atau video'}
                aria-label="Cari series atau video"
                className="flex-1 bg-transparent text-sm text-ink outline-none"
              />
            </label>
          </div>

          <section aria-label="Folder" className="flex flex-wrap items-stretch gap-3">
            <button
              type="button"
              onClick={() => setOpenFolder(null)}
              className={cx(
                'flex min-w-[150px] flex-col justify-between gap-3 rounded-2xl border px-4 py-3.5 text-left transition-colors',
                openFolder === null ? 'border-ink bg-ink text-paper' : 'border-line bg-surface hover:border-ink-2'
              )}
            >
              <FolderKanban className={cx('size-[18px]', openFolder === null ? 'text-paper' : 'text-ink-2')} />
              <span>
                <span className="block text-sm font-semibold">Semua proyek</span>
                <span className={cx('text-xs', openFolder === null ? 'text-line-2' : 'text-muted')}>{units.length} item</span>
              </span>
            </button>

            {(folders ?? []).map((f) => {
              const on = openFolder === f.id
              return (
                <div
                  key={f.id}
                  className={cx(
                    'flex min-w-[190px] items-start gap-1 rounded-2xl border px-4 py-3.5 transition-colors',
                    on ? 'border-ink bg-ink text-paper' : 'border-line bg-surface hover:border-ink-2'
                  )}
                >
                  <button type="button" onClick={() => setOpenFolder(f.id)} className="flex flex-1 flex-col gap-3 text-left">
                    <FolderOpen className={cx('size-[18px]', on ? 'text-paper' : 'text-ink-2')} />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold">{f.name}</span>
                      <span className={cx('text-xs', on ? 'text-line-2' : 'text-muted')}>{f.projectCount} item</span>
                    </span>
                  </button>
                  <Menu
                    trigger={(open) => (
                      <IconButton
                        label={`Opsi folder ${f.name}`}
                        onClick={open}
                        size={32}
                        className={cx('border-transparent', on ? 'text-line-2 hover:text-paper' : '')}
                      >
                        <MoreHorizontal className="size-4" />
                      </IconButton>
                    )}
                    items={[
                      { label: 'Ganti nama', icon: <Pencil className="size-4" />, run: () => setNameDialog({ id: f.id, name: f.name }) },
                      { label: 'Hapus folder', icon: <Trash2 className="size-4" />, danger: true, run: () => void removeFolder(f) }
                    ]}
                  />
                </div>
              )
            })}

            <button
              type="button"
              onClick={() => setNameDialog({ id: null, name: '' })}
              className="flex min-w-[170px] flex-col items-center justify-center gap-2 rounded-2xl border-[1.5px] border-dashed border-line-3 px-4 py-3.5 text-ink-2 hover:border-ink-2 hover:bg-surface"
            >
              <FolderPlus className="size-5" />
              <span className="text-sm font-semibold text-ink">Folder baru</span>
            </button>
          </section>

          <div className="flex items-center gap-4">
            <div className="flex gap-1.5">
              {LIBRARY_FILTERS.map((f) => {
                const pool = units.filter((u) => !openFolder || u.folderId === openFolder)
                const count = pool.filter((u) => f.match(u.status)).length
                return (
                  <Chip key={f.id} on={filter === f.id} onClick={() => setFilter(f.id)}>
                    {f.label}
                    <span className={cx('text-xs', filter === f.id ? 'text-line-2' : 'text-muted')}>{count}</span>
                  </Chip>
                )
              })}
            </div>
            <div className="flex-1" />
            {current && (
              <button
                type="button"
                onClick={() => setOpenFolder(null)}
                className="flex items-center gap-1 text-[13px] font-medium text-ink-2 hover:text-ink"
              >
                Semua proyek
                <ChevronRight className="size-4" />
                <span className="font-semibold text-ink">{current.name}</span>
              </button>
            )}
          </div>

          <div className="flex flex-col gap-8">
            <section className="flex flex-col gap-3.5">
              <div className="flex items-center gap-2.5">
                <h2 className="font-display text-[22px] font-bold tracking-[-0.01em]">Series</h2>
                <span className="text-sm text-muted">{seriesUnits.length}</span>
              </div>
              <div className="grid grid-cols-4 gap-5">
                <NewUnitCard label="Buat Series" hint="Cerita multi-episode dengan karakter yang nyambung" onClick={() => startProject('series')} />
                {seriesUnits.length === 0 && (
                  <div className="col-span-3 flex min-h-[236px] items-center justify-center rounded-2xl border border-dashed border-line-2 px-6 text-center text-sm text-muted">
                    {query.trim() ? 'Tidak ada series yang cocok dengan pencarian.' : 'Belum ada series di sini.'}
                  </div>
                )}
                {seriesUnits.map((u) => (
                  <UnitCard
                    key={u.id}
                    unit={u}
                    showFolder={!openFolder}
                    folderName={u.folderId ? folderName.get(u.folderId) ?? null : null}
                    onOpen={() => go({ name: 'series', id: u.id })}
                    menuItems={[
                      { label: 'Buka series', icon: <FolderOpen className="size-4" />, run: () => go({ name: 'series', id: u.id }) },
                      { label: 'Pindahkan ke folder', icon: <FolderInput className="size-4" />, run: () => setMoving(u) },
                      { label: 'Ganti nama', icon: <Pencil className="size-4" />, run: () => setRenamingSeries(u) },
                      { label: 'Hapus series', icon: <Trash2 className="size-4" />, danger: true, run: () => void removeSeries(u) }
                    ]}
                  />
                ))}
              </div>
            </section>

            <section className="flex flex-col gap-3.5">
              <div className="flex items-center gap-2.5">
                <h2 className="font-display text-[22px] font-bold tracking-[-0.01em]">Video tunggal</h2>
                <span className="text-sm text-muted">{videoUnits.length}</span>
              </div>
              <div className="grid grid-cols-4 gap-5">
                <NewUnitCard label="Buat 1 Video" hint="Video satuan dari ide atau sinopsis" onClick={() => startProject('video')} />
                {videoUnits.length === 0 && (
                  <div className="col-span-3 flex min-h-[236px] items-center justify-center rounded-2xl border border-dashed border-line-2 px-6 text-center text-sm text-muted">
                    {query.trim() ? 'Tidak ada video yang cocok dengan pencarian.' : 'Belum ada video tunggal di sini.'}
                  </div>
                )}
                {videoUnits.map((u) => {
                  const p = u.episodes[0]
                  return (
                    <UnitCard
                      key={u.id}
                      unit={u}
                      showFolder={!openFolder}
                      folderName={u.folderId ? folderName.get(u.folderId) ?? null : null}
                      onOpen={() => go({ name: 'project', id: p.id })}
                      menuItems={[
                        { label: 'Buka', icon: <FolderOpen className="size-4" />, run: () => go({ name: 'project', id: p.id }) },
                        { label: 'Pindahkan ke folder', icon: <FolderInput className="size-4" />, run: () => setMoving(u) },
                        { label: 'Duplikat', icon: <Copy className="size-4" />, run: () => void duplicate(p) },
                        { label: 'Hapus', icon: <Trash2 className="size-4" />, danger: true, run: () => void remove(p) }
                      ]}
                    />
                  )
                })}
              </div>
            </section>
          </div>
        </div>
      </main>

      <Modal
        open={nameDialog !== null}
        onClose={() => setNameDialog(null)}
        title={nameDialog?.id ? 'Ganti nama folder' : 'Folder baru'}
        subtitle="Folder hanya untuk merapikan daftar. Isinya tetap proyek yang sama."
        width={460}
      >
        <div className="flex flex-col gap-4">
          <input
            autoFocus
            value={nameDialog?.name ?? ''}
            onChange={(e) => setNameDialog((d) => (d ? { ...d, name: e.target.value } : d))}
            onKeyDown={(e) => e.key === 'Enter' && void saveFolderName()}
            placeholder="Contoh: Sejarah Indonesia"
            maxLength={60}
            className={inputCls}
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setNameDialog(null)}>
              Batal
            </Button>
            <Button variant="primary" onClick={() => void saveFolderName()}>
              Simpan
            </Button>
          </div>
        </div>
      </Modal>

      <RenameSeriesModal unit={renamingSeries} onClose={() => setRenamingSeries(null)} onSaved={refresh} />

      <Modal
        open={moving !== null}
        onClose={() => setMoving(null)}
        title="Pindahkan ke folder"
        subtitle={moving ? `“${moving.title}”${moving.kind === 'series' ? ' · semua episode ikut pindah' : ''}` : undefined}
        width={460}
      >
        <div className="flex flex-col gap-1.5">
          {(folders ?? []).map((f) => {
            const on = moving?.folderId === f.id
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => moving && void move(moving, f.id)}
                className={cx(
                  'flex h-11 items-center gap-2.5 rounded-xl border px-3.5 text-left text-sm font-medium',
                  on ? 'border-ink bg-sand' : 'border-line hover:border-ink-2'
                )}
              >
                <FolderOpen className="size-[18px] text-ink-2" />
                <span className="flex-1 truncate">{f.name}</span>
                <span className="text-xs text-muted">{f.projectCount} item</span>
              </button>
            )
          })}
          <button
            type="button"
            onClick={() => moving && void move(moving, null)}
            className={cx(
              'flex h-11 items-center gap-2.5 rounded-xl border px-3.5 text-left text-sm font-medium',
              moving?.folderId === null ? 'border-ink bg-sand' : 'border-line hover:border-ink-2'
            )}
          >
            <FolderKanban className="size-[18px] text-ink-2" />
            <span className="flex-1">Tanpa folder</span>
          </button>
          {(folders ?? []).length === 0 && (
            <p className="pt-1 text-[13px] text-muted">Belum ada folder. Buat dulu di halaman ini lewat tombol “Folder baru”.</p>
          )}
        </div>
      </Modal>
    </div>
  )
}
