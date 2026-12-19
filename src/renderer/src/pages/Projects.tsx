import { useEffect, useMemo, useState } from 'react'
import { ChevronRight, Copy, FolderInput, FolderKanban, FolderOpen, FolderPlus, MoreHorizontal, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { getStyle } from '@shared/styles'
import type { Folder, ProjectStatus, ProjectSummary } from '@shared/types'
import { AppHeader } from '../components/AppHeader'
import { StyleSwatch } from '../components/StyleArt'
import { Badge, Button, Chip, IconButton, Menu, Modal, confirmDialog, cx, inputCls } from '../components/ui'
import { errorText, mmss, relativeTime } from '../lib/format'
import { useApp } from '../store/app'

const STATUS: Record<ProjectStatus, { label: string; tone: 'draft' | 'info' | 'warn' | 'ok' }> = {
  draft: { label: 'Draf', tone: 'draft' },
  script: { label: 'Naskah', tone: 'info' },
  storyboard: { label: 'Storyboard', tone: 'info' },
  editing: { label: 'Editing', tone: 'warn' },
  exported: { label: 'Diekspor', tone: 'ok' }
}

const FILTERS: { id: 'all' | 'draft' | 'progress' | 'exported'; label: string; match: (s: ProjectStatus) => boolean }[] = [
  { id: 'all', label: 'Semua', match: () => true },
  { id: 'draft', label: 'Draf', match: (s) => s === 'draft' },
  { id: 'progress', label: 'Dalam proses', match: (s) => s === 'script' || s === 'storyboard' || s === 'editing' },
  { id: 'exported', label: 'Diekspor', match: (s) => s === 'exported' }
]

/**
 * The library page: every project, grouped into folders by hand. Folders are shelves only — deleting
 * one never deletes its projects, they drop back into "Proyek di luar folder".
 */
export function Projects() {
  const { go, toast } = useApp()
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null)
  const [folders, setFolders] = useState<Folder[] | null>(null)
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>('all')
  const [query, setQuery] = useState('')
  const [openFolder, setOpenFolder] = useState<string | null>(null)
  // Folder name dialog: null while closed, '' for a new one, or the folder being renamed.
  const [nameDialog, setNameDialog] = useState<{ id: string | null; name: string } | null>(null)
  const [moving, setMoving] = useState<ProjectSummary | null>(null)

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

  const visible = useMemo(() => {
    const f = FILTERS.find((x) => x.id === filter)!
    const q = query.trim().toLowerCase()
    return (projects ?? []).filter(
      (p) => f.match(p.status) && (!openFolder || p.folderId === openFolder) && (!q || p.title.toLowerCase().includes(q))
    )
  }, [projects, filter, query, openFolder])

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
          ? `Folder ini kosong setelah dihapus, tapi ${f.projectCount} proyek di dalamnya tetap aman — semuanya pindah ke “Proyek di luar folder”.`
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

  const move = async (p: ProjectSummary, folderId: string | null): Promise<void> => {
    try {
      await window.api.projects.setFolder(p.id, folderId)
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
                {projects?.length ?? 0} proyek · {folders?.length ?? 0} folder. Kelompokkan sesuka kamu, hapus folder tidak
                menghapus video.
              </p>
            </div>
            <label className="flex h-11 w-[320px] items-center gap-2 rounded-full border border-line bg-sand px-3.5 text-muted">
              <Search className="size-[18px]" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={current ? `Cari di ${current.name}` : 'Cari proyek'}
                aria-label="Cari proyek"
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
                <span className={cx('text-xs', openFolder === null ? 'text-line-2' : 'text-muted')}>{projects?.length ?? 0} proyek</span>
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
                      <span className={cx('text-xs', on ? 'text-line-2' : 'text-muted')}>{f.projectCount} proyek</span>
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
              {FILTERS.map((f) => {
                const pool = (projects ?? []).filter((p) => !openFolder || p.folderId === openFolder)
                const count = pool.filter((p) => f.match(p.status)).length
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

          <div className="grid grid-cols-4 gap-5">
            <button
              type="button"
              onClick={() => go({ name: 'home' })}
              className="flex min-h-[248px] flex-col items-center justify-center gap-2.5 rounded-2xl border-[1.5px] border-dashed border-line-3 text-ink-2 hover:border-ink-2 hover:bg-surface"
            >
              <span className="flex size-[54px] items-center justify-center rounded-full border-[1.5px] border-ink bg-accent text-white shadow-ink">
                <Plus className="size-6" strokeWidth={2.2} />
              </span>
              <span className="text-base font-semibold text-ink">Proyek baru</span>
              <span className="text-center text-[13px] leading-snug">Mulai dari ide di beranda</span>
            </button>

            {visible.map((p) => {
              const st = STATUS[p.status]
              const inFolder = p.folderId ? folderName.get(p.folderId) : null
              return (
                <article key={p.id} className="flex flex-col overflow-hidden rounded-2xl border border-line bg-surface">
                  <button type="button" onClick={() => go({ name: 'project', id: p.id })} className="text-left">
                    <div className="relative aspect-video w-full overflow-hidden border-b border-line">
                      {p.coverUrl ? (
                        <img src={p.coverUrl} alt="" className="size-full object-cover" />
                      ) : (
                        <StyleSwatch styleId={p.styleId} className="size-full" iconSize={40} />
                      )}
                      <span className="absolute left-2.5 top-2.5 rounded-full border border-ink bg-surface px-2.5 py-[3px] text-xs font-semibold">
                        {getStyle(p.styleId).name}
                      </span>
                      {p.totalMs > 0 && (
                        <span className="absolute bottom-2.5 right-2.5 rounded-md bg-ink px-2 py-[3px] font-mono text-xs text-paper">
                          {mmss(p.totalMs)}
                        </span>
                      )}
                    </div>
                    <div className="line-clamp-2 min-h-[46px] px-4 pb-0.5 pt-3.5 text-base font-semibold leading-snug">{p.title}</div>
                  </button>
                  <div className="flex items-center gap-2 py-2 pl-4 pr-2">
                    <Badge tone={st.tone}>{st.label}</Badge>
                    {!openFolder && inFolder && (
                      <span className="flex min-w-0 items-center gap-1 truncate text-[13px] text-muted">
                        <FolderOpen className="size-3.5 shrink-0" />
                        <span className="truncate">{inFolder}</span>
                      </span>
                    )}
                    <span className="truncate text-[13px] text-muted">{relativeTime(p.updatedAt)}</span>
                    <div className="flex-1" />
                    <Menu
                      trigger={(open) => (
                        <IconButton label="Opsi proyek" onClick={open} className="border-transparent" size={36}>
                          <MoreHorizontal className="size-[18px]" />
                        </IconButton>
                      )}
                      items={[
                        { label: 'Buka', icon: <FolderOpen className="size-4" />, run: () => go({ name: 'project', id: p.id }) },
                        { label: 'Pindahkan ke folder', icon: <FolderInput className="size-4" />, run: () => setMoving(p) },
                        { label: 'Duplikat', icon: <Copy className="size-4" />, run: () => void duplicate(p) },
                        { label: 'Hapus', icon: <Trash2 className="size-4" />, danger: true, run: () => void remove(p) }
                      ]}
                    />
                  </div>
                </article>
              )
            })}
          </div>

          {projects && visible.length === 0 && (
            <p className="text-sm text-muted">
              {openFolder
                ? 'Folder ini masih kosong. Pindahkan proyek ke sini lewat menu ⋮ › Pindahkan ke folder.'
                : query.trim()
                  ? 'Tidak ada proyek yang cocok dengan pencarian.'
                  : 'Belum ada proyek.'}
            </p>
          )}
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

      <Modal
        open={moving !== null}
        onClose={() => setMoving(null)}
        title="Pindahkan ke folder"
        subtitle={moving ? `“${moving.title}”` : undefined}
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
                <span className="text-xs text-muted">{f.projectCount} proyek</span>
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
