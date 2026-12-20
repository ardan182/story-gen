import { useEffect, useMemo, useRef, useState } from 'react'
import {
  CalendarClock,
  CircleAlert,
  CircleCheck,
  CloudUpload,
  Film,
  FolderOpen,
  FolderSearch,
  Link2,
  Monitor,
  MoreHorizontal,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Smartphone,
  SquarePlay,
  Trash2,
  Unlink,
  Upload as UploadIcon
} from 'lucide-react'
import type {
  ContentAccount,
  ContentConnections,
  ContentFormat,
  ContentPlatform,
  ContentPost,
  ContentPrivacy,
  ContentStatus,
  ContentTarget,
  Library,
  LibraryVideo,
  PickedVideo
} from '@shared/types'
import { AppHeader } from '../components/AppHeader'
import { Select } from '../components/Select'
import { Badge, Button, Chip, Field, IconButton, Menu, Modal, Segmented, Switch, confirmDialog, cx, inputCls } from '../components/ui'
import { errorText, mmss } from '../lib/format'
import { useApp } from '../store/app'

const PLATFORM: Record<ContentPlatform, string> = { youtube: 'YouTube', facebook: 'Facebook', instagram: 'Instagram' }
const FORMAT: Record<ContentFormat, string> = { video: 'Video', short: 'Shorts', reel: 'Reels' }
const STATUS: Record<ContentStatus, { label: string; tone: 'draft' | 'info' | 'warn' | 'ok' | 'bad' }> = {
  queued: { label: 'Antre', tone: 'draft' },
  sending: { label: 'Mengirim', tone: 'info' },
  scheduled: { label: 'Terjadwal', tone: 'info' },
  published: { label: 'Tayang', tone: 'ok' },
  failed: { label: 'Gagal', tone: 'bad' },
  uncertain: { label: 'Perlu dicek', tone: 'warn' },
  missed: { label: 'Terlewat', tone: 'warn' },
  canceled: { label: 'Dibatalkan', tone: 'draft' }
}
const PRIVACY: { id: ContentPrivacy; label: string }[] = [
  { id: 'public', label: 'Publik' },
  { id: 'unlisted', label: 'Tidak publik' },
  { id: 'private', label: 'Pribadi' }
]

type Tab = 'list' | 'calendar' | 'upload' | 'process' | 'accounts'
const TABS: { id: Tab; label: string }[] = [
  { id: 'list', label: 'Video' },
  { id: 'calendar', label: 'Kalender' },
  { id: 'upload', label: 'Upload' },
  { id: 'process', label: 'Proses' },
  { id: 'accounts', label: 'Akun' }
]

function fmtDate(ts: number): string {
  return new Date(ts).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

function shortDate(ts: number): string {
  return new Date(ts).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })
}

/** studio://video/<base64url path><ext> — the protocol handler streams the file with Range support. */
function videoUrl(path: string): string {
  const b64 = btoa(unescape(encodeURIComponent(path))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  const ext = path.slice(path.lastIndexOf('.')).toLowerCase()
  return `studio://video/${b64}${ext}`
}

/** Publish: local render library + uploads/schedules to connected accounts. */
export function Content() {
  const { go, toast } = useApp()
  const [tab, setTab] = useState<Tab>('list')
  const [posts, setPosts] = useState<ContentPost[] | null>(null)
  const [conns, setConns] = useState<ContentConnections | null>(null)
  const [lib, setLib] = useState<Library | null>(null)
  const [libLoading, setLibLoading] = useState(false)
  const [toUpload, setToUpload] = useState<PickedVideo | null>(null)

  const loadPosts = (): void => {
    void window.api.content
      .list()
      .then(setPosts)
      .catch((e) => toast('error', errorText(e)))
    void window.api.content
      .connections()
      .then(setConns)
      .catch((e) => toast('error', errorText(e)))
  }

  const loadLib = (): void => {
    setLibLoading(true)
    void window.api.content
      .library()
      .then(setLib)
      .catch((e) => toast('error', errorText(e)))
      .finally(() => setLibLoading(false))
  }

  useEffect(() => {
    loadPosts()
    loadLib()
    return window.api.on.content(() => loadPosts())
  }, [])

  const accounts = useMemo(() => {
    if (!conns) return []
    return [...conns.youtube.accounts, ...conns.facebook.accounts, ...conns.instagram.accounts]
  }, [conns])

  const activeCount = (posts ?? []).reduce((n, p) => n + p.targets.filter((t) => t.status === 'queued' || t.status === 'sending').length, 0)
  const postCount = (posts ?? []).length

  const act = async (fn: () => Promise<unknown>, okText?: string): Promise<void> => {
    try {
      await fn()
      loadPosts()
      if (okText) toast('success', okText)
    } catch (e) {
      toast('error', errorText(e))
    }
  }

  const startUpload = (v: LibraryVideo): void => {
    setToUpload({ path: v.path, name: v.name, width: v.width, height: v.height, durationMs: v.durationMs, sizeBytes: v.sizeBytes })
    setTab('upload')
  }

  return (
    <div className="flex h-full flex-col">
      <AppHeader active="content" />
      <main className="scroll-thin flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-[1280px] flex-col gap-6 px-12 pb-14 pt-10">
          <div className="flex flex-wrap items-end gap-4">
            <div className="flex-1">
              <h1 className="font-display text-[38px] font-bold leading-tight tracking-[-0.02em]">Publish</h1>
              <p className="mt-1.5 text-[15px] text-ink-2">
                {tab === 'list'
                  ? 'Pustaka video hasil render di komputer ini. Putar, tandai, atau kirim ke channel yang terhubung.'
                  : 'Unggah video ke channel YouTube dan atur jadwal tayangnya.'}{' '}
                {activeCount > 0 ? `${activeCount} sedang dalam antrean.` : ''}
              </p>
            </div>
            <nav aria-label="Bagian Publish" className="flex gap-1.5 rounded-xl border border-line bg-sand p-[3px]">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={tab === t.id}
                  onClick={() => setTab(t.id)}
                  className={cx(
                    'flex h-9 items-center gap-1.5 rounded-[9px] px-3.5 text-sm font-medium transition-colors',
                    tab === t.id ? 'bg-surface text-ink shadow-[0_0_0_1px_var(--color-line)]' : 'text-ink-2 hover:text-ink'
                  )}
                >
                  {t.label}
                  {t.id === 'process' && postCount > 0 && (
                    <span className={cx('rounded-full px-1.5 text-[11px] font-semibold', tab === t.id ? 'bg-sand text-ink-2' : 'bg-draft text-ink-2')}>
                      {postCount}
                    </span>
                  )}
                </button>
              ))}
            </nav>
          </div>

          {tab === 'list' && (
            <LibraryView lib={lib} loading={libLoading} posts={posts} onReload={loadLib} onUpload={startUpload} onToast={toast} />
          )}
          {tab === 'calendar' && <Calendar posts={posts} onAct={act} />}
          {tab === 'upload' && (
            <Upload
              accounts={accounts}
              initial={toUpload}
              onConsumed={() => setToUpload(null)}
              onDone={() => {
                setTab('process')
                loadPosts()
                loadLib()
              }}
            />
          )}
          {tab === 'process' && <PostList posts={posts} onAct={act} />}
          {tab === 'accounts' && <Accounts conns={conns} onAct={act} onGoProjects={() => go({ name: 'projects' })} />}
        </div>
      </main>
    </div>
  )
}

// ---------- library (local exports) ----------

const RANK: ContentStatus[] = ['sending', 'queued', 'scheduled', 'published', 'uncertain', 'failed', 'missed', 'canceled']

function LibraryView({
  lib,
  loading,
  posts,
  onReload,
  onUpload,
  onToast
}: {
  lib: Library | null
  loading: boolean
  posts: ContentPost[] | null
  onReload: () => void
  onUpload: (v: LibraryVideo) => void
  onToast: (tone: 'error' | 'success', text: string) => void
}) {
  const [filter, setFilter] = useState<'all' | 'todo' | 'done'>('all')
  const [shape, setShape] = useState<'all' | 'portrait' | 'landscape'>('all')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<'recent' | 'old' | 'large' | 'long'>('recent')
  const [playing, setPlaying] = useState<LibraryVideo | null>(null)

  const videos = lib?.videos ?? []
  const targetsOf = (v: LibraryVideo): ContentTarget[] =>
    (posts ?? [])
      .filter((p) => p.filePath === v.path)
      .flatMap((p) => p.targets)
      .filter((t) => t.status !== 'canceled')
  const titleOf = (v: LibraryVideo): string => (v.projectTitle ?? v.name).toLowerCase()
  const q = query.trim().toLowerCase()
  const searched = videos.filter((v) => !q || titleOf(v).includes(q))
  const todo = videos.filter((v) => !v.uploaded).length
  const scheduled = (posts ?? []).flatMap((p) => p.targets).filter((t) => t.status === 'scheduled' || t.status === 'queued' || t.status === 'sending').length
  const shown = searched
    .filter((v) => filter === 'all' || (filter === 'done') === v.uploaded)
    .sort((a, b) =>
      sort === 'recent'
        ? b.renderedAt - a.renderedAt
        : sort === 'old'
          ? a.renderedAt - b.renderedAt
          : sort === 'large'
            ? b.sizeBytes - a.sizeBytes
            : b.durationMs - a.durationMs
    )
  const portrait = shape === 'landscape' ? [] : shown.filter((v) => v.height > v.width)
  const landscape = shape === 'portrait' ? [] : shown.filter((v) => v.height <= v.width)

  const mark = async (v: LibraryVideo, uploaded: boolean | null): Promise<void> => {
    try {
      await window.api.content.mark(v.path, uploaded)
      onReload()
    } catch (e) {
      onToast('error', errorText(e))
    }
  }

  const changeFolder = async (): Promise<void> => {
    try {
      const f = await window.api.exporter.pickFolder()
      if (f) onReload()
    } catch (e) {
      onToast('error', errorText(e))
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="flex flex-wrap items-center gap-x-2 text-sm text-ink-2">
          <span className="font-semibold text-ink">{videos.length} video</span>
          <span aria-hidden className="text-line-3">·</span>
          <span>{todo} belum diupload</span>
          <span aria-hidden className="text-line-3">·</span>
          <span>{scheduled} terjadwal</span>
        </p>
        <div className="ml-auto flex min-w-0 items-center gap-2">
          <span className="min-w-0 max-w-[300px] truncate text-[12.5px] text-muted" title={lib?.folder}>
            Folder ekspor: {lib?.folder ?? '…'}
          </span>
          <Button size="sm" icon={<FolderOpen className="size-4" />} onClick={() => void window.api.content.openFolder()}>
            Buka
          </Button>
          <Button size="sm" icon={<FolderSearch className="size-4" />} onClick={() => void changeFolder()}>
            Ganti
          </Button>
          <IconButton label="Muat ulang pustaka" size={36} onClick={onReload}>
            <RefreshCw className={cx('size-4', loading && 'animate-spin')} />
          </IconButton>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Segmented
          value={filter}
          onChange={setFilter}
          size="sm"
          options={[
            { id: 'all', label: `Semua (${videos.length})` },
            { id: 'todo', label: `Belum diupload (${todo})` },
            { id: 'done', label: `Sudah diupload (${videos.length - todo})` }
          ]}
        />
        <Segmented
          value={shape}
          onChange={setShape}
          size="sm"
          options={[
            { id: 'all', label: 'Semua' },
            {
              id: 'portrait',
              title: 'Video tegak 9:16 (Reels & Shorts)',
              label: (
                <span className="inline-flex items-center gap-1.5">
                  <Smartphone className="size-3.5" />
                  Potret ({videos.filter((v) => v.height > v.width).length})
                </span>
              )
            },
            {
              id: 'landscape',
              title: 'Video landscape 16:9',
              label: (
                <span className="inline-flex items-center gap-1.5">
                  <Monitor className="size-3.5" />
                  Landscape ({videos.filter((v) => v.height <= v.width).length})
                </span>
              )
            }
          ]}
        />
        <label className="flex h-9 min-w-[180px] flex-1 items-center gap-2 rounded-full border border-line bg-sand px-3 text-muted sm:max-w-[240px]">
          <Search className="size-[15px] shrink-0" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari judul video"
            aria-label="Cari judul video"
            className="min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none placeholder:text-muted"
          />
        </label>
        <Select
          value={sort}
          onChange={setSort}
          size="sm"
          searchable={false}
          label="Urutkan"
          className="w-[168px]"
          options={[
            { value: 'recent', label: 'Terbaru' },
            { value: 'old', label: 'Terlama' },
            { value: 'large', label: 'Terbesar' },
            { value: 'long', label: 'Durasi terlama' }
          ]}
        />
      </div>

      {!lib && loading && <p className="text-sm text-muted">Membaca video di folder ekspor…</p>}

      {lib && videos.length === 0 && (
        <div className="flex flex-col items-center gap-3 rounded-2xl border-[1.5px] border-dashed border-line-3 px-6 py-14 text-center">
          <CloudUpload className="size-8 text-accent" />
          <h2 className="text-[18px] font-bold">Belum ada video hasil render</h2>
          <p className="max-w-[480px] text-sm text-muted">
            Video yang diekspor dari langkah Editor &amp; ekspor muncul di sini, siap diunggah ke YouTube. Folder yang dibaca:{' '}
            <span className="font-medium text-ink-2">{lib.folder}</span>
          </p>
        </div>
      )}

      {lib && videos.length > 0 && shown.length === 0 && (
        <p className="text-sm text-muted">
          {q
            ? `Tidak ada video yang judulnya memuat “${query.trim()}”.`
            : shape === 'portrait'
              ? 'Tidak ada video potret dengan status ini.'
              : shape === 'landscape'
                ? 'Tidak ada video landscape dengan status ini.'
                : 'Tidak ada video dengan status ini.'}
        </p>
      )}

      {portrait.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="flex items-center gap-2 text-[15px] font-semibold">
            <Smartphone className="size-[18px] text-ink-2" />
            Reels &amp; Shorts
            <span className="text-[13px] font-normal text-muted">video tegak 9:16 · {portrait.length}</span>
          </h2>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(168px,1fr))] gap-4">
            {portrait.map((v) => (
              <VideoCard key={v.path} v={v} targets={targetsOf(v)} onPlay={() => setPlaying(v)} onUpload={() => onUpload(v)} onMark={(m) => void mark(v, m)} />
            ))}
          </div>
        </section>
      )}

      {landscape.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="flex items-center gap-2 text-[15px] font-semibold">
            <Monitor className="size-[18px] text-ink-2" />
            Video landscape
            <span className="text-[13px] font-normal text-muted">16:9 · {landscape.length}</span>
          </h2>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-4">
            {landscape.map((v) => (
              <VideoCard key={v.path} v={v} targets={targetsOf(v)} onPlay={() => setPlaying(v)} onUpload={() => onUpload(v)} onMark={(m) => void mark(v, m)} />
            ))}
          </div>
        </section>
      )}

      {playing && (
        <PlayerModal
          v={playing}
          onClose={() => setPlaying(null)}
          onUpload={() => {
            setPlaying(null)
            onUpload(playing)
          }}
        />
      )}
    </div>
  )
}

function fitOf(v: LibraryVideo): { label: string; ok: boolean } {
  const vertical = v.height > v.width
  const sec = v.durationMs / 1000
  if (vertical) return sec <= 180 ? { label: 'Cocok Shorts', ok: true } : { label: 'Terlalu panjang untuk Shorts', ok: false }
  return { label: 'Cocok video biasa', ok: true }
}

function VideoCard({
  v,
  targets,
  onPlay,
  onUpload,
  onMark
}: {
  v: LibraryVideo
  targets: ContentTarget[]
  onPlay: () => void
  onUpload: () => void
  onMark: (uploaded: boolean | null) => void
}) {
  const vertical = v.height > v.width
  const [hover, setHover] = useState(false)
  const fit = fitOf(v)
  const chips = (['youtube', 'facebook', 'instagram'] as ContentPlatform[]).flatMap((p) => {
    const mine = targets.filter((t) => t.platform === p)
    const best = RANK.map((s) => mine.find((t) => t.status === s)).find(Boolean)
    return best ? [{ ...best, count: mine.length }] : []
  })
  return (
    <article className="flex flex-col overflow-hidden rounded-2xl border border-line bg-surface">
      <div
        className={cx('group relative w-full bg-sand', vertical ? 'aspect-[9/16]' : 'aspect-video')}
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
      >
        {hover ? (
          <video
            src={`${videoUrl(v.path)}#t=0.1`}
            muted
            autoPlay
            loop
            playsInline
            preload="none"
            aria-hidden
            className="size-full object-cover"
          />
        ) : (
          v.coverUrl && <img src={v.coverUrl} alt="" className="size-full object-cover" loading="lazy" />
        )}
        <button
          type="button"
          onClick={onPlay}
          aria-label={`Putar ${v.projectTitle ?? v.name}`}
          className="absolute inset-0 flex items-center justify-center bg-ink/0 transition-colors hover:bg-ink/25 focus-visible:bg-ink/25 focus-visible:outline-none"
        >
          <span className="flex size-11 items-center justify-center rounded-full bg-accent text-white opacity-0 shadow-[0_6px_18px_#1f1d1a55] transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
            <Play className="ml-0.5 size-5" fill="currentColor" />
          </span>
        </button>
        <span className="pointer-events-none absolute bottom-2 right-2 rounded-md bg-ink/85 px-1.5 py-0.5 font-mono text-[11px] text-paper">
          {mmss(v.durationMs)}
        </span>
        {v.uploaded ? (
          <span className="pointer-events-none absolute left-2 top-2 flex items-center gap-1 rounded-full bg-ok-soft px-2 py-0.5 text-[11px] font-semibold text-ok-ink">
            <CircleCheck className="size-3" />
            Diupload{v.uploadedAt ? ` ${shortDate(v.uploadedAt)}` : ''}
          </span>
        ) : (
          <span className="pointer-events-none absolute left-2 top-2 flex items-center gap-1 rounded-full bg-draft px-2 py-0.5 text-[11px] font-semibold text-ink-2">
            Belum diupload
          </span>
        )}
      </div>
      <div className="flex flex-col gap-1.5 px-3 pb-2.5 pt-2.5">
        <h3 className="line-clamp-2 min-h-[34px] text-sm font-semibold leading-snug" title={v.projectTitle ?? v.name}>
          {v.projectTitle ?? v.name.replace(/\.[^.]+$/, '')}
        </h3>
        <p className="text-[12px] text-muted">
          {v.width}×{v.height} · {(v.sizeBytes / 1024 / 1024).toFixed(1)} MB · {shortDate(v.renderedAt)}
        </p>
        <span
          className={cx(
            'self-start rounded-md px-1.5 py-0.5 text-[11px] font-semibold',
            fit.ok ? 'bg-info-soft text-info-ink' : 'bg-draft text-ink-2'
          )}
        >
          {fit.label}
        </span>
        {chips.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {chips.map((c) => (
              <Badge key={c.platform} tone={STATUS[c.status].tone}>
                {PLATFORM[c.platform]} · {STATUS[c.status].label}
              </Badge>
            ))}
          </div>
        )}
        <div className="mt-1 flex items-center gap-1.5">
          <Button size="sm" variant="primary" icon={<UploadIcon className="size-4" />} className="flex-1" onClick={onUpload}>
            Upload
          </Button>
          <Menu
            trigger={(open) => (
              <IconButton label={`Opsi ${v.projectTitle ?? v.name}`} size={36} onClick={open}>
                <MoreHorizontal className="size-[18px]" />
              </IconButton>
            )}
            items={[
              { label: 'Putar', icon: <Play className="size-4" />, run: onPlay },
              { label: 'Buka file di folder', icon: <FolderOpen className="size-4" />, run: () => void window.api.content.revealFile(v.path) },
              v.uploaded
                ? { label: 'Tandai belum diupload', icon: <RotateCcw className="size-4" />, run: () => onMark(false) }
                : { label: 'Tandai sudah diupload', icon: <CircleCheck className="size-4" />, run: () => onMark(true) }
            ]}
          />
        </div>
      </div>
    </article>
  )
}

function PlayerModal({ v, onClose, onUpload }: { v: LibraryVideo; onClose: () => void; onUpload: () => void }) {
  const vertical = v.height > v.width
  return (
    <Modal
      open
      onClose={onClose}
      title={v.projectTitle ?? v.name}
      subtitle={`${v.width}×${v.height} · ${mmss(v.durationMs)} · ${(v.sizeBytes / 1024 / 1024).toFixed(1)} MB`}
      width={vertical ? 520 : 900}
    >
      <div className={cx('mx-auto w-full overflow-hidden rounded-xl bg-black', vertical ? 'max-w-[300px]' : '')}>
        <video src={videoUrl(v.path)} controls autoPlay className="block max-h-[62vh] w-full" />
      </div>
      <div className="flex items-center justify-between gap-2">
        <Button variant="ghost" icon={<FolderOpen className="size-4" />} onClick={() => void window.api.content.revealFile(v.path)}>
          Buka di folder
        </Button>
        <Button variant="primary" icon={<UploadIcon className="size-4" />} onClick={onUpload}>
          Upload video ini
        </Button>
      </div>
    </Modal>
  )
}

// ---------- process list ----------

function PostList({ posts, onAct }: { posts: ContentPost[] | null; onAct: (fn: () => Promise<unknown>, ok?: string) => Promise<void> }) {
  const [reschedule, setReschedule] = useState<ContentTarget | null>(null)

  if (!posts) return null
  if (posts.length === 0)
    return (
      <div className="flex flex-col items-center gap-3 rounded-2xl border-[1.5px] border-dashed border-line-3 px-6 py-16 text-center">
        <CloudUpload className="size-8 text-ink-2" />
        <p className="text-base font-semibold">Belum ada video yang diunggah.</p>
        <p className="max-w-[460px] text-sm text-muted">
          Pilih video dari tab Video atau tab Upload, lalu pilih channel YouTube tujuan. Video bisa langsung dikirim atau dijadwalkan.
        </p>
      </div>
    )

  return (
    <>
      <div className="flex flex-col gap-3">
        {posts.map((p) => (
          <article key={p.id} className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4">
            <div className="flex items-start gap-3">
              <div className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-line bg-sand text-ink-2">
                <Film className="size-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-base font-semibold">{p.title}</h2>
                <p className="mt-0.5 truncate text-[13px] text-muted">
                  {p.filePath} · {mmss(p.durationMs)} · {p.width}×{p.height} · {(p.sizeBytes / 1024 / 1024).toFixed(1)} MB
                </p>
              </div>
              <IconButton label="Buka file di folder" onClick={() => void onAct(() => window.api.content.revealFile(p.filePath))}>
                <Link2 className="size-4" />
              </IconButton>
              <IconButton
                label="Hapus dari daftar"
                onClick={async () => {
                  const ok = await confirmDialog({
                    title: 'Hapus dari daftar?',
                    body: `“${p.title}” akan hilang dari daftar proses. File video dan video yang sudah tayang di YouTube tidak ikut terhapus.`,
                    confirm: 'Hapus',
                    danger: true
                  })
                  if (ok) await onAct(() => window.api.content.removePost(p.id))
                }}
              >
                <Trash2 className="size-4" />
              </IconButton>
            </div>
            <div className="flex flex-col gap-2">
              {p.targets.map((t) => (
                <div key={t.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-paper px-3 py-2.5">
                  <Badge tone={STATUS[t.status].tone}>{STATUS[t.status].label}</Badge>
                  <span className="text-sm font-semibold">{PLATFORM[t.platform]}</span>
                  <span className="text-[13px] text-ink-2">· {t.accountName}</span>
                  <Badge tone="draft">{FORMAT[t.format]}</Badge>
                  {t.scheduledAt && <span className="text-[13px] text-ink-2">· {fmtDate(t.scheduledAt)}</span>}
                  {t.permalink && (
                    <button
                      type="button"
                      onClick={() => void window.api.app.openExternal(t.permalink!)}
                      className="text-[13px] font-medium text-accent underline-offset-2 hover:underline"
                    >
                      Buka di YouTube
                    </button>
                  )}
                  <div className="flex-1" />
                  {t.status === 'sending' && (
                    <span className="text-[13px] text-ink-2">
                      {Math.round(t.progress * 100)}% {t.message ? `· ${t.message}` : ''}
                    </span>
                  )}
                  {t.status === 'queued' && <span className="text-[13px] text-muted">{t.message ?? 'Dalam antrean'}</span>}
                  {(t.status === 'scheduled' || t.status === 'published') && (
                    <IconButton label="Ubah jadwal" size={34} onClick={() => setReschedule(t)}>
                      <Pencil className="size-4" />
                    </IconButton>
                  )}
                  {(t.status === 'failed' || t.status === 'uncertain' || t.status === 'canceled' || t.status === 'missed') && (
                    <Button
                      size="sm"
                      variant="secondary"
                      icon={<RotateCcw className="size-4" />}
                      onClick={() => void onAct(() => window.api.content.retry(t.id))}
                    >
                      Kirim ulang
                    </Button>
                  )}
                  {(t.status === 'queued' || t.status === 'sending' || t.status === 'scheduled') && (
                    <Button size="sm" variant="ghost" onClick={() => void onAct(() => window.api.content.cancel(t.id))}>
                      Batalkan
                    </Button>
                  )}
                  {(t.error || t.warning) && (
                    <p className={cx('flex w-full items-start gap-1.5 text-[13px]', t.error ? 'text-bad-ink' : 'text-sun-ink')}>
                      <CircleAlert className="mt-0.5 size-4 shrink-0" />
                      {t.error ?? t.warning}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </article>
        ))}
      </div>
      {reschedule && (
        <RescheduleModal
          target={reschedule}
          onClose={() => setReschedule(null)}
          onSave={async (at) => {
            await onAct(() => window.api.content.reschedule(reschedule.id, at))
            setReschedule(null)
          }}
        />
      )}
    </>
  )
}

function RescheduleModal({ target, onClose, onSave }: { target: ContentTarget; onClose: () => void; onSave: (at: number | null) => Promise<void> }) {
  const [value, setValue] = useState(target.scheduledAt ? new Date(target.scheduledAt - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '')
  const { toast } = useApp()
  return (
    <Modal open onClose={onClose} title="Ubah jadwal" subtitle={`${PLATFORM[target.platform]} · ${target.accountName}`} width={460}>
      <Field label="Waktu tayang" hint="Kosongkan untuk menayangkan sekarang.">
        <input type="datetime-local" value={value} onChange={(e) => setValue(e.target.value)} className={cx(inputCls, 'h-11')} />
      </Field>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          Batal
        </Button>
        <Button
          variant="primary"
          onClick={() => {
            if (!value) {
              void onSave(null)
              return
            }
            const at = new Date(value).getTime()
            if (!Number.isFinite(at) || at <= Date.now()) {
              toast('error', 'Pilih waktu yang masih akan datang.')
              return
            }
            void onSave(at)
          }}
        >
          Simpan
        </Button>
      </div>
    </Modal>
  )
}

// ---------- calendar ----------

function Calendar({ posts, onAct }: { posts: ContentPost[] | null; onAct: (fn: () => Promise<unknown>, ok?: string) => Promise<void> }) {
  const items = useMemo(() => {
    const all: { target: ContentTarget; post: ContentPost; at: number }[] = []
    for (const post of posts ?? [])
      for (const t of post.targets) {
        const at = t.publishedAt ?? t.scheduledAt
        if (at) all.push({ target: t, post, at })
      }
    return all.sort((a, b) => a.at - b.at)
  }, [posts])

  if (!posts) return null
  if (items.length === 0)
    return (
      <p className="rounded-2xl border-[1.5px] border-dashed border-line-3 px-6 py-14 text-center text-sm text-muted">
        Belum ada jadwal. Jadwalkan video di tab Upload, atau ubah jadwal target yang sudah ada di tab Proses.
      </p>
    )

  const byDay = new Map<string, typeof items>()
  for (const it of items) {
    const key = new Date(it.at).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
    const list = byDay.get(key) ?? []
    list.push(it)
    byDay.set(key, list)
  }

  return (
    <div className="flex flex-col gap-5">
      {[...byDay.entries()].map(([day, list]) => (
        <section key={day} className="flex flex-col gap-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-ink-2">
            <CalendarClock className="size-4" />
            {day}
          </h2>
          {list.map(({ target: t, post, at }) => (
            <div key={t.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface px-4 py-3">
              <span className="w-[68px] shrink-0 font-mono text-sm text-ink-2">
                {new Date(at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
              </span>
              <Badge tone={STATUS[t.status].tone}>{STATUS[t.status].label}</Badge>
              <span className="min-w-0 flex-1 truncate text-sm font-semibold">{post.title}</span>
              <span className="text-[13px] text-ink-2">
                {PLATFORM[t.platform]} · {t.accountName}
              </span>
              {t.status === 'scheduled' && (
                <Button size="sm" variant="ghost" onClick={() => void onAct(() => window.api.content.cancel(t.id))}>
                  Batalkan
                </Button>
              )}
            </div>
          ))}
        </section>
      ))}
    </div>
  )
}

// ---------- upload ----------

function Upload({
  accounts,
  initial,
  onConsumed,
  onDone
}: {
  accounts: ContentAccount[]
  initial: PickedVideo | null
  onConsumed: () => void
  onDone: () => void
}) {
  const { toast } = useApp()
  const [video, setVideo] = useState<PickedVideo | null>(initial)
  const [title, setTitle] = useState(initial ? initial.name.replace(/\.[^.]+$/, '') : '')
  const [body, setBody] = useState('')
  const [tags, setTags] = useState('')
  const [privacy, setPrivacy] = useState<ContentPrivacy>('public')
  const [kids, setKids] = useState(false)
  const [aiLabel, setAiLabel] = useState(true)
  const [when, setWhen] = useState<'now' | 'later'>('now')
  const [at, setAt] = useState('')
  const [busy, setBusy] = useState(false)
  const consumed = useRef(false)

  useEffect(() => {
    if (initial && !consumed.current) {
      consumed.current = true
      setVideo(initial)
      setTitle(initial.name.replace(/\.[^.]+$/, ''))
      onConsumed()
    }
  }, [initial, onConsumed])

  const youtube = accounts.filter((a) => a.platform === 'youtube')
  const [picked, setPicked] = useState<Record<string, boolean>>({})

  const pick = async (): Promise<void> => {
    try {
      const v = await window.api.content.pickVideo()
      if (!v) return
      setVideo(v)
      if (!title) setTitle(v.name.replace(/\.[^.]+$/, ''))
    } catch (e) {
      toast('error', errorText(e))
    }
  }

  if (youtube.length === 0)
    return (
      <div className="flex flex-col items-start gap-3 rounded-2xl border-[1.5px] border-dashed border-line-3 px-6 py-10">
        <p className="text-base font-semibold">Belum ada channel YouTube yang terhubung.</p>
        <p className="max-w-[560px] text-sm text-muted">
          Buka tab Akun: isi Client ID dan Client Secret dari Google Cloud, lalu hubungkan channel YouTube. Setelah itu video bisa diunggah dari sini.
        </p>
      </div>
    )

  const chosen = youtube.filter((a) => picked[a.id])

  const submit = async (): Promise<void> => {
    if (!video) {
      toast('error', 'Pilih file video dulu.')
      return
    }
    if (!title.trim()) {
      toast('error', 'Isi judul videonya dulu.')
      return
    }
    if (chosen.length === 0) {
      toast('error', 'Pilih minimal satu channel tujuan.')
      return
    }
    let scheduledAt: number | null = null
    if (when === 'later') {
      const ts = new Date(at).getTime()
      if (!at || !Number.isFinite(ts)) {
        toast('error', 'Pilih tanggal dan jam tayangnya dulu.')
        return
      }
      scheduledAt = ts
    }
    setBusy(true)
    try {
      await window.api.content.create({
        path: video.path,
        title: title.trim(),
        scheduledAt,
        targets: chosen.map((a) => ({
          accountId: a.id,
          body,
          tags: tags
            .split(/[,\n]/)
            .map((s) => s.trim())
            .filter(Boolean),
          privacy,
          madeForKids: kids,
          aiLabel
        }))
      })
      toast('success', scheduledAt ? 'Video dijadwalkan.' : 'Video masuk antrean upload.')
      onDone()
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)_360px] items-start gap-6">
      <div className="flex flex-col gap-5 rounded-2xl border border-line bg-surface p-5">
        <section className="flex flex-col gap-2">
          <h2 className="text-base font-semibold">1. Video</h2>
          {video ? (
            <div className="flex items-center gap-3 rounded-xl border border-line bg-paper px-3.5 py-3">
              <SquarePlay className="size-5 shrink-0 text-ink-2" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{video.name}</p>
                <p className="text-[13px] text-muted">
                  {mmss(video.durationMs)} · {video.width}×{video.height} · {(video.sizeBytes / 1024 / 1024).toFixed(1)} MB
                </p>
              </div>
              <Button size="sm" variant="ghost" onClick={() => void pick()}>
                Ganti
              </Button>
            </div>
          ) : (
            <Button icon={<Plus className="size-4" />} onClick={() => void pick()}>
              Pilih file video (MP4)
            </Button>
          )}
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-base font-semibold">2. Tujuan</h2>
          <div className="flex flex-col gap-1.5">
            {youtube.map((a) => (
              <label key={a.id} className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-line px-3.5 py-2.5 hover:border-ink-2">
                <input type="checkbox" checked={!!picked[a.id]} onChange={(e) => setPicked((p) => ({ ...p, [a.id]: e.target.checked }))} className="size-4 accent-[var(--color-ink)]" />
                <span className="text-sm font-semibold">{a.name}</span>
                <span className="text-[13px] text-muted">Channel YouTube</span>
              </label>
            ))}
          </div>
          <p className="text-[13px] text-muted">Facebook Page dan Instagram Reels belum didukung — sambungannya menyusul.</p>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-base font-semibold">3. Detail YouTube</h2>
          <Field label="Judul" hint={`${title.length}/100 karakter`}>
            <input value={title} onChange={(e) => setTitle(e.target.value.slice(0, 100))} className={cx(inputCls, 'h-11')} placeholder="Judul video di YouTube" />
          </Field>
          <Field label="Deskripsi">
            <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={4} className={cx(inputCls, 'py-2.5')} placeholder="Deskripsi video. Tambahkan #shorts bila video tegak ≤ 3 menit." />
          </Field>
          <Field label="Tag" hint="Pisahkan dengan koma. Maksimal 500 karakter total.">
            <input value={tags} onChange={(e) => setTags(e.target.value)} className={cx(inputCls, 'h-11')} placeholder="sejarah, teknologi, cerita" />
          </Field>
          <Field label="Privasi">
            <div className="flex gap-1.5">
              {PRIVACY.map((p) => (
                <Chip key={p.id} on={privacy === p.id} onClick={() => setPrivacy(p.id)}>
                  {p.label}
                </Chip>
              ))}
            </div>
          </Field>
          <div className="flex items-center gap-3">
            <Switch on={kids} onChange={setKids} label="Dibuat untuk anak" />
            <span className="text-sm">Dibuat untuk anak (made for kids)</span>
          </div>
          <div className="flex items-center gap-3">
            <Switch on={aiLabel} onChange={setAiLabel} label="Tandai konten AI" />
            <span className="text-sm">Tandai sebagai konten AI (synthetic media)</span>
          </div>
        </section>
      </div>

      <aside className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5">
        <h2 className="text-base font-semibold">4. Waktu</h2>
        <div className="flex flex-col gap-1.5">
          <button
            type="button"
            onClick={() => setWhen('now')}
            className={cx('flex h-11 items-center gap-2.5 rounded-xl border px-3.5 text-sm font-medium', when === 'now' ? 'border-ink bg-sand' : 'border-line hover:border-ink-2')}
          >
            Kirim sekarang
          </button>
          <button
            type="button"
            onClick={() => setWhen('later')}
            className={cx('flex h-11 items-center gap-2.5 rounded-xl border px-3.5 text-sm font-medium', when === 'later' ? 'border-ink bg-sand' : 'border-line hover:border-ink-2')}
          >
            Jadwalkan
          </button>
        </div>
        {when === 'later' && (
          <Field label="Tanggal dan jam" hint="YouTube menyimpan video sebagai Pribadi lalu menayangkannya sendiri tepat waktu — PC boleh mati.">
            <input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} className={cx(inputCls, 'h-11')} />
          </Field>
        )}
        <div className="flex-1" />
        <Button variant="primary" loading={busy} onClick={() => void submit()}>
          {when === 'later' ? 'Jadwalkan video' : 'Unggah sekarang'}
        </Button>
      </aside>
    </div>
  )
}

// ---------- accounts ----------

function Accounts({ conns, onAct }: { conns: ContentConnections | null; onAct: (fn: () => Promise<unknown>, ok?: string) => Promise<void>; onGoProjects: () => void }) {
  const { toast } = useApp()
  const [clientId, setClientId] = useState('')
  const [clientSecret, setClientSecret] = useState('')
  const [connecting, setConnecting] = useState(false)

  if (!conns) return null
  const yt = conns.youtube

  const connect = async (): Promise<void> => {
    setConnecting(true)
    try {
      const acc = await window.api.content.connectYoutube()
      toast('success', `Channel ${acc.name} terhubung.`)
      window.location.reload()
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setConnecting(false)
    }
  }

  return (
    <div className="flex max-w-[760px] flex-col gap-5">
      <section className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-5">
        <h2 className="text-base font-semibold">Channel YouTube</h2>
        {yt.accounts.map((a) => (
          <div key={a.id} className="flex items-center gap-3 rounded-xl border border-line bg-paper px-3.5 py-3">
            <div className="flex size-9 items-center justify-center rounded-full bg-ink text-sm font-bold text-paper">{a.name.slice(0, 1).toUpperCase()}</div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{a.name}</p>
              <p className="text-[13px] text-muted">Channel YouTube</p>
            </div>
            <Button
              size="sm"
              variant="ghost"
              icon={<Unlink className="size-4" />}
              onClick={async () => {
                const ok = await confirmDialog({
                  title: `Putuskan ${a.name}?`,
                  body: 'Video yang sudah tayang tetap ada di daftar. Upload baru ke channel ini tidak bisa sampai dihubungkan lagi.',
                  confirm: 'Putuskan',
                  danger: true
                })
                if (ok) {
                  await window.api.content.disconnect(a.id)
                  window.location.reload()
                }
              }}
            >
              Putuskan
            </Button>
          </div>
        ))}

        {!yt.clientSaved ? (
          <>
            <p className="text-sm text-ink-2">
              Pabrik Cerita memakai aplikasi Google Cloud milikmu sendiri untuk mengunggah. Buat project di Google Cloud Console, aktifkan
              <span className="font-semibold"> YouTube Data API v3</span>, buat <span className="font-semibold">OAuth client ID</span> jenis
              <span className="font-semibold"> Desktop app</span>, lalu salin Client ID dan Client Secret ke sini. Kuncinya disimpan terenkripsi di komputer ini.
            </p>
            <Field label="Client ID">
              <input value={clientId} onChange={(e) => setClientId(e.target.value)} className={cx(inputCls, 'h-11 font-mono text-[13px]')} placeholder="1234567890-xxxx.apps.googleusercontent.com" />
            </Field>
            <Field label="Client Secret">
              <input type="password" value={clientSecret} onChange={(e) => setClientSecret(e.target.value)} className={cx(inputCls, 'h-11 font-mono text-[13px]')} placeholder="GOCSPX-…" />
            </Field>
            <div>
              <Button
                variant="primary"
                onClick={() =>
                  void onAct(async () => {
                    await window.api.content.saveYoutubeClient(clientId, clientSecret)
                    setClientSecret('')
                  }, 'Client YouTube tersimpan.')
                }
              >
                Simpan Client ID
              </Button>
            </div>
          </>
        ) : (
          <>
            <p className="text-sm text-ink-2">
              Client Google tersimpan ({yt.clientHint}).{' '}
              <button
                type="button"
                onClick={() => void onAct(() => window.api.content.clearYoutubeClient(), 'Client YouTube dihapus.')}
                className="font-medium text-accent underline-offset-2 hover:underline"
              >
                Hapus client
              </button>
            </p>
            <div>
              <Button variant="primary" loading={connecting} icon={<Link2 className="size-4" />} onClick={() => void connect()}>
                Hubungkan channel YouTube
              </Button>
            </div>
          </>
        )}
      </section>

      <section className="flex flex-col gap-2 rounded-2xl border border-line bg-paper p-5">
        <h2 className="text-base font-semibold">Facebook Page & Instagram</h2>
        <p className="text-sm text-muted">Belum didukung di versi ini. Menyusul setelah YouTube terbukti jalan.</p>
      </section>
    </div>
  )
}
