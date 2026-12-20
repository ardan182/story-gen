import { useEffect, useMemo, useState } from 'react'
import {
  CalendarClock,
  CircleAlert,
  CloudUpload,
  Film,
  Link2,
  Pencil,
  Plus,
  RotateCcw,
  SquarePlay,
  Trash2,
  Unlink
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
  PickedVideo
} from '@shared/types'
import { AppHeader } from '../components/AppHeader'
import { Badge, Button, Chip, Field, IconButton, Modal, Switch, confirmDialog, cx, inputCls } from '../components/ui'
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

type Tab = 'list' | 'calendar' | 'upload' | 'accounts'
const TABS: { id: Tab; label: string }[] = [
  { id: 'list', label: 'Konten' },
  { id: 'calendar', label: 'Kalender' },
  { id: 'upload', label: 'Upload' },
  { id: 'accounts', label: 'Akun' }
]

function fmtDate(ts: number): string {
  return new Date(ts).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

/** Konten: upload videos (YouTube for now) and schedule them. */
export function Content() {
  const { go, toast } = useApp()
  const [tab, setTab] = useState<Tab>('list')
  const [posts, setPosts] = useState<ContentPost[] | null>(null)
  const [conns, setConns] = useState<ContentConnections | null>(null)

  const load = (): void => {
    void window.api.content
      .list()
      .then(setPosts)
      .catch((e) => toast('error', errorText(e)))
    void window.api.content
      .connections()
      .then(setConns)
      .catch((e) => toast('error', errorText(e)))
  }

  useEffect(() => {
    load()
    return window.api.on.content(() => load())
  }, [])

  const accounts = useMemo(() => {
    if (!conns) return []
    return [...conns.youtube.accounts, ...conns.facebook.accounts, ...conns.instagram.accounts]
  }, [conns])

  const activeCount = (posts ?? []).reduce((n, p) => n + p.targets.filter((t) => t.status === 'queued' || t.status === 'sending').length, 0)

  const act = async (fn: () => Promise<unknown>, okText?: string): Promise<void> => {
    try {
      await fn()
      load()
      if (okText) toast('success', okText)
    } catch (e) {
      toast('error', errorText(e))
    }
  }

  return (
    <div className="flex h-full flex-col">
      <AppHeader active="content" />
      <main className="scroll-thin flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-[1280px] flex-col gap-6 px-12 pb-14 pt-10">
          <div className="flex flex-wrap items-end gap-4">
            <div className="flex-1">
              <h1 className="font-display text-[38px] font-bold leading-tight tracking-[-0.02em]">Konten</h1>
              <p className="mt-1.5 text-[15px] text-ink-2">
                Unggah video hasil ekspor ke channel YouTube dan atur jadwal tayangnya. {activeCount > 0 ? `${activeCount} sedang dalam antrean.` : ''}
              </p>
            </div>
            <div className="flex gap-1.5 rounded-xl border border-line bg-sand p-[3px]">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={tab === t.id}
                  onClick={() => setTab(t.id)}
                  className={cx(
                    'h-9 rounded-[9px] px-3.5 text-sm font-medium transition-colors',
                    tab === t.id ? 'bg-surface text-ink shadow-[0_0_0_1px_var(--color-line)]' : 'text-ink-2 hover:text-ink'
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {tab === 'list' && <PostList posts={posts} onAct={act} />}
          {tab === 'calendar' && <Calendar posts={posts} onAct={act} />}
          {tab === 'upload' && <Upload accounts={accounts} onDone={() => { setTab('list'); load() }} />}
          {tab === 'accounts' && <Accounts conns={conns} onAct={act} onGoProjects={() => go({ name: 'projects' })} />}
        </div>
      </main>
    </div>
  )
}

// ---------- list ----------

function PostList({ posts, onAct }: { posts: ContentPost[] | null; onAct: (fn: () => Promise<unknown>, ok?: string) => Promise<void> }) {
  const [reschedule, setReschedule] = useState<ContentTarget | null>(null)

  if (!posts) return null
  if (posts.length === 0)
    return (
      <div className="flex flex-col items-center gap-3 rounded-2xl border-[1.5px] border-dashed border-line-3 px-6 py-16 text-center">
        <CloudUpload className="size-8 text-ink-2" />
        <p className="text-base font-semibold">Belum ada video yang diunggah.</p>
        <p className="max-w-[460px] text-sm text-muted">
          Buka tab Upload, pilih file MP4 hasil ekspor, lalu pilih channel YouTube tujuan. Video bisa langsung dikirim atau dijadwalkan.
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
                    body: `“${p.title}” akan hilang dari daftar Konten. File video dan video yang sudah tayang di YouTube tidak ikut terhapus.`,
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
        Belum ada jadwal. Jadwalkan video di tab Upload, atau ubah jadwal target yang sudah ada di tab Konten.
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

function Upload({ accounts, onDone }: { accounts: ContentAccount[]; onDone: () => void }) {
  const { toast } = useApp()
  const [video, setVideo] = useState<PickedVideo | null>(null)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [tags, setTags] = useState('')
  const [privacy, setPrivacy] = useState<ContentPrivacy>('public')
  const [kids, setKids] = useState(false)
  const [aiLabel, setAiLabel] = useState(true)
  const [when, setWhen] = useState<'now' | 'later'>('now')
  const [at, setAt] = useState('')
  const [busy, setBusy] = useState(false)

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
          <p className="text-[13px] text-muted">
            Facebook Page dan Instagram Reels belum didukung — sambungannya menyusul.
          </p>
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
                  body: 'Konten yang sudah tayang tetap ada di daftar. Upload baru ke channel ini tidak bisa sampai dihubungkan lagi.',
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
