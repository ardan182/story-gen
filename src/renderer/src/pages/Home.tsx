import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, ArrowRight, Copy, FolderKanban, FolderOpen, LayoutGrid, MoreHorizontal, Plus, Trash2 } from 'lucide-react'
import { DURATIONS, LANGUAGES, STORY_CATEGORIES, categoryOf, llmName } from '@shared/models'
import { getStyle } from '@shared/styles'
import type { ApiProvider, AppSettings, AspectRatio, KeyStatus, ProjectFormat, ProjectStatus, ProjectSummary, StoryCategory, StoryMode, TtsProvider } from '@shared/types'
import { AppHeader } from '../components/AppHeader'
import { DashboardLayout } from '../components/DashboardLayout'
import { Select, type SelectOption } from '../components/Select'
import { StyleSwatch } from '../components/StyleArt'
import { StyleMenu } from '../components/StyleMenu'
import { Badge, Button, Chip, IconButton, Menu, Modal, confirmDialog, cx } from '../components/ui'
import { errorText, mmss, relativeTime } from '../lib/format'
import { TTS_NAMES, ttsReadiness, usableTts } from '../lib/keys'
import { useCanvasStatus } from '../lib/useCanvas'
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

const HOME_LIMIT = 6

/** Per-mode copy for the idea box: Narasi (cerita), Dialog (tokoh bicara), Motion (teks/grafik bergerak). */
const MODES: Record<
  StoryMode,
  { label: string; placeholder: string; suggestions: string[] }
> = {
  narasi: {
    label: 'Ide cerita atau sinopsis',
    placeholder:
      'Contoh: Gajah Mada bersumpah tidak akan menikmati palapa sebelum Nusantara bersatu. Para menteri menertawakannya, tapi dia membuktikannya…',
    suggestions: [
      'Asal-usul Sumpah Palapa dan bagaimana Gajah Mada menepatinya',
      'Misteri Segitiga Bermuda: fakta dan mitosnya',
      'Kenapa kucing suka masuk ke dalam kotak?'
    ]
  },
  dialog: {
    label: 'Tokoh dan ceritanya',
    placeholder:
      'Contoh: Seorang ayah pulang setelah sepuluh tahun merantau, dan anaknya tidak lagi mengenalinya…',
    suggestions: [
      'Ayah yang pulang setelah sepuluh tahun merantau',
      'Kakak dan adik berebut rumah warisan orang tua',
      'Dua sahabat lama bertemu lagi di reuni sekolah'
    ]
  },
  motion: {
    label: 'Ide motion grafis',
    placeholder:
      'Contoh: Tiga hal yang diam-diam bikin uang Rp1.000 cepat habis, dijelaskan dengan angka dan grafik sederhana…',
    suggestions: [
      '5 fakta tentang antariksa dalam 30 detik',
      'Kenapa uang Rp1.000 dulu bisa beli bakso, sekarang tidak?',
      'Cara kerja mesin ATM dalam tiga langkah'
    ]
  }
}

/** "a, b dan c" */
function joinList(items: string[]): string {
  return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} dan ${items[items.length - 1]}`
}

const ASPECTS: SelectOption<AspectRatio>[] = [
  { value: '16:9', label: '16:9 · YouTube', icon: <span className="block h-[10px] w-[17px] rounded-[2px] border-[1.5px] border-ink" /> },
  { value: '9:16', label: '9:16 · Shorts', icon: <span className="mx-[3px] block h-[16px] w-[10px] rounded-[2px] border-[1.5px] border-ink" /> }
]

const CATEGORY_PREVIEW_STYLE: Record<StoryCategory, string> = {
  story: 'cinematic',
  pov: 'archival',
  sejarah: 'archival',
  tipografi: 'collage',
  ensiklopedia: 'documentary',
  bisnis: 'editorial'
}

function ThemePicker({ onPick }: { onPick: (id: StoryCategory) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-[12px] font-semibold text-muted">Tema cerita</span>
      <div className="grid grid-cols-3 gap-2">
        {STORY_CATEGORIES.map((c) => (
          <button
            key={c.id}
            type="button"
            title={c.note}
            onClick={() => onPick(c.id)}
            className="group flex flex-col overflow-hidden rounded-xl border border-line-2 bg-surface text-left hover:border-ink-2"
          >
            <span className="relative block h-24 w-full overflow-hidden bg-sand">
              <StyleSwatch styleId={CATEGORY_PREVIEW_STYLE[c.id]} className="size-full" />
              <span className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/10 to-transparent" />
              <span className="absolute bottom-2 left-3 text-sm font-bold text-white drop-shadow">{c.name}</span>
            </span>
            <span className="min-h-12 px-3 py-2 text-[11.5px] leading-snug text-ink-2">{c.note}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

export function Home() {
  const { go, toast, storyMode } = useApp()
  const mode = MODES[storyMode]
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null)
  const [keys, setKeys] = useState<KeyStatus[]>([])
  const [appSettings, setAppSettings] = useState<AppSettings | null>(null)
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>('all')
  const [synopsis, setSynopsis] = useState('')
  const [format, setFormat] = useState<ProjectFormat>('video')
  const [seriesTitle, setSeriesTitle] = useState('')
  const [seriesEpisodeCount, setSeriesEpisodeCount] = useState(3)
  const [durationSec, setDurationSec] = useState(60)
  const [language, setLanguage] = useState('id')
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('16:9')
  const [styleId, setStyleId] = useState('stickman')
  const [tts, setTts] = useState<TtsProvider>('gemini')
  // Tema cerita di mode Narasi; pilihan terakhir diingat selama app terbuka.
  const [category, setCategory] = useState<StoryCategory>('story')
  const [categoryPickerOpen, setCategoryPickerOpen] = useState(false)
  const cat = categoryOf(category)
  const [creating, setCreating] = useState(false)
  const canvas = useCanvasStatus()

  // Copy suggestions belong to one mode; a new mode starts with an empty box.
  useEffect(() => {
    setSynopsis('')
  }, [storyMode])

  const refresh = (): void => {
    window.api.projects
      .list()
      .then(setProjects)
      .catch((e) => toast('error', errorText(e)))
  }

  useEffect(() => {
    refresh()
    void window.api.settings.keys().then(setKeys)
    void window.api.settings.get().then((s) => {
      setAppSettings(s)
      setTts(s.defaultTtsProvider)
      setLanguage(s.defaultLanguage)
    })
  }, [])

  // Start on a narrator service that has a working key.
  useEffect(() => {
    if (appSettings && keys.length) setTts(usableTts(appSettings.defaultTtsProvider, keys))
  }, [appSettings, keys])

  const ttsOptions = useMemo((): SelectOption<TtsProvider>[] => {
    const ready = ttsReadiness(keys)
    return (['gemini', 'elevenlabs'] as const).map((p) => {
      const blocked = keys.length > 0 && !ready[p].ok
      return { value: p, label: TTS_NAMES[p], disabled: blocked, note: blocked ? `${ready[p].reason}. Atur di Pengaturan.` : undefined }
    })
  }, [keys])

  const setupIssues = useMemo(() => {
    if (!appSettings || !keys.length) return []
    // A key counts once it is saved and did not fail its last check.
    const ok = (p: ApiProvider): boolean => {
      const k = keys.find((x) => x.provider === p)
      return !!k?.configured && k.lastOk !== false
    }
    const issues: { what: string; blocks: string }[] = []
    if (!canvas.connected) issues.push({ what: 'ekstensi Chrome "Mesin Video Gen"', blocks: 'gambar' })
    const llm = appSettings.llmProvider
    if (!ok(llm)) issues.push({ what: `kunci ${llmName(llm)}`, blocks: 'cerita' })
    else if (!appSettings.llmModels[llm]) issues.push({ what: `model ${llmName(llm)}`, blocks: 'cerita' })
    // Narration needs just one working voice service; every project can pick either one.
    const tts = ttsReadiness(keys)
    if (!tts.gemini.ok && !tts.elevenlabs.ok) issues.push({ what: 'kunci Gemini atau ElevenLabs', blocks: 'suara narator' })
    return issues
  }, [keys, appSettings, canvas.connected])

  // Beranda hanya menampilkan ringkasan; seluruh katalog (dan folder) ada di halaman Proyek.
  const visible = useMemo(() => {
    const f = FILTERS.find((x) => x.id === filter)!
    return (projects ?? [])
      .filter((p) => f.match(p.status))
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, HOME_LIMIT)
  }, [projects, filter])

  // Ganti tema tidak boleh menghapus ide atau menimpa durasi yang sudah dipilih user.
  const pickCategory = (id: StoryCategory): void => {
    setCategory(id)
    setCategoryPickerOpen(false)
  }

  const start = async (): Promise<void> => {
    setCreating(true)
    try {
      const b = await window.api.projects.create({ synopsis, durationSec, language, aspectRatio, styleId, ttsProvider: tts, storyMode, category: storyMode === 'narasi' ? category : undefined, format: storyMode === 'narasi' ? format : 'video', seriesTitle: storyMode === 'narasi' && format === 'series' ? seriesTitle : undefined, seriesPremise: storyMode === 'narasi' && format === 'series' ? synopsis : undefined, seriesEpisodeCount: storyMode === 'narasi' && format === 'series' ? seriesEpisodeCount : undefined })
      go({ name: 'project', id: b.project.id })
    } catch (e) {
      toast('error', errorText(e))
      setCreating(false)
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
    await window.api.projects.remove(p.id)
    refresh()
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
      <AppHeader active="home">
        {setupIssues.length > 0 && <span className="size-2 rounded-full bg-accent" />}
      </AppHeader>

      <DashboardLayout>
      <main className="scroll-thin flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-[1280px] flex-col gap-5 px-12 pt-11">
          {setupIssues.length > 0 && (
            <div className="flex items-center gap-3 rounded-2xl border border-sun bg-sun-soft px-4 py-3 text-sm text-sun-ink">
              <AlertTriangle className="size-[18px] shrink-0" />
              <span className="flex-1">
                Sebelum mulai, atur dulu {joinList(setupIssues.map((i) => i.what))} di Pengaturan. Tanpa itu,{' '}
                {joinList([...new Set(setupIssues.map((i) => i.blocks))])} belum bisa dibuat.
              </span>
              <Button size="sm" variant="secondary" onClick={() => go({ name: 'settings', back: { name: 'home' } })}>
                Atur sekarang
              </Button>
            </div>
          )}
          <div>
            <h1 className="font-display text-[46px] font-bold leading-[1.08] tracking-[-0.025em]">
              {storyMode === 'dialog' ? 'Siapa yang mau bicara hari ini?' : storyMode === 'motion' ? 'Apa yang mau digerakkan hari ini?' : 'Mau bikin video apa hari ini?'}
            </h1>
            <p className="mt-3 text-[17px] text-ink-2">
              Tulis idenya. AI menyusun klip, naskah, dan suaranya, lalu kamu tinggal merapikan di editor.
            </p>
          </div>
          {storyMode === 'narasi' && (
            <div className="flex items-center gap-1 rounded-xl border border-line bg-sand p-1 self-start" role="tablist" aria-label="Jenis video">
              {([{ id: 'video', label: 'Satu video' }, { id: 'series', label: 'Series / Episode' }] as const).map((o) => (
                <button key={o.id} type="button" role="tab" aria-selected={format === o.id} onClick={() => setFormat(o.id)} className={cx('rounded-lg px-4 py-2 text-sm font-semibold', format === o.id ? 'bg-ink text-paper shadow-sm' : 'text-ink-2 hover:text-ink')}>
                  {o.label}
                </button>
              ))}
            </div>
          )}
          <div className="flex flex-col gap-3 rounded-[18px] border-[1.5px] border-ink bg-surface py-5 pl-6 pr-5 shadow-ink-lg">
            <div className="flex items-center gap-2">
              <label htmlFor="ide" className="text-[13px] font-semibold text-ink-2">
                {storyMode === 'narasi' && format === 'series' ? 'Premis utama series' : mode.label}
              </label>
              <span className="rounded-full bg-sand px-2 py-0.5 text-[11px] font-semibold text-ink-2">
                {storyMode === 'narasi' ? 'Narasi' : storyMode === 'dialog' ? 'Dialog' : 'Motion'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[12px] font-semibold text-muted">Tema</span>
              <Button
                size="sm"
                variant={storyMode === 'narasi' ? 'secondary' : 'ghost'}
                icon={<LayoutGrid className="size-4" />}
                disabled={storyMode !== 'narasi'}
                onClick={() => setCategoryPickerOpen((v) => !v)}
                aria-expanded={categoryPickerOpen}
              >
                {storyMode === 'narasi' ? cat.name : 'Bisa dipakai saat narasi'}
              </Button>
            </div>
            {storyMode === 'narasi' && format === 'series' && (
              <input value={seriesTitle} onChange={(e) => setSeriesTitle(e.target.value)} placeholder="Judul series, misalnya Misteri Surat dari Pasar Tua" className="h-11 rounded-xl border border-line-2 bg-transparent px-3 text-base outline-none focus:border-ink" />
            )}
            <textarea
              id="ide"
              rows={3}
              value={synopsis}
              onChange={(e) => setSynopsis(e.target.value)}
              placeholder={storyMode === 'narasi' ? cat.placeholder : mode.placeholder}
              className="resize-none bg-transparent text-lg leading-relaxed outline-none placeholder:text-muted/70"
            />
            <div className="flex flex-wrap items-center gap-2 border-t border-dashed border-line pt-3.5">
              {storyMode === 'narasi' && format === 'series' && <Select variant="pill" label="Jumlah episode" value={seriesEpisodeCount} onChange={setSeriesEpisodeCount} options={Array.from({ length: 18 }, (_, i) => ({ value: i + 1, label: `${i + 1} episode` }))} />}
              {storyMode === 'narasi' && format === 'series' && <span className="text-xs text-ink-2">Semua draft episode dibuat dengan durasi yang dipilih.</span>}
              <Select
                variant="pill"
                label={storyMode === 'narasi' && format === 'series' ? 'Durasi per episode' : 'Durasi'}
                value={durationSec}
                onChange={setDurationSec}
                options={DURATIONS.map((d) => ({
                  value: d.sec,
                  label: d.label,
                  disabled: d.soon,
                  note: d.soon ? 'segera hadir' : undefined
                }))}
              />
              <Select
                variant="pill"
                label="Bahasa"
                value={language}
                onChange={setLanguage}
                options={LANGUAGES.map((l) => ({ value: l.code, label: l.label }))}
                menuWidth={200}
              />
              <Select variant="pill" label="Format" value={aspectRatio} onChange={setAspectRatio} options={ASPECTS} menuWidth={200} />
              <StyleMenu value={styleId} onChange={setStyleId} />
              <Select variant="pill" label="Suara narator" value={tts} onChange={setTts} options={ttsOptions} menuWidth={280} />
              <div className="flex-1" />
              <Button variant="primary" size="lg" loading={creating} onClick={() => void start()}>
                Mulai
                <ArrowRight className="size-[18px]" />
              </Button>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[13px] text-ink-2">
            <span>Coba ide ini:</span>
            {(storyMode === 'narasi' ? cat.suggestions : mode.suggestions).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSynopsis(s)}
                className="h-9 rounded-full border border-dashed border-line-3 px-3.5 text-[13px] text-ink-2 hover:border-ink-2 hover:text-ink"
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        <section className="mx-auto flex max-w-[1280px] flex-col gap-[18px] px-12 pb-12 pt-11">
          <div className="flex items-center gap-4">
            <h2 className="font-display text-[27px] font-bold tracking-[-0.015em]">Proyek kamu</h2>
            <div className="flex-1" />
            <Button
              size="sm"
              variant="secondary"
              icon={<FolderKanban className="size-[16px]" />}
              onClick={() => go({ name: 'projects' })}
            >
              Lihat semua
            </Button>
            <div className="ml-2 flex gap-1.5">
              {FILTERS.map((f) => {
                const count = (projects ?? []).filter((p) => f.match(p.status)).length
                return (
                  <Chip key={f.id} on={filter === f.id} onClick={() => setFilter(f.id)}>
                    {f.label}
                    <span className={cx('text-xs', filter === f.id ? 'text-line-2' : 'text-muted')}>{count}</span>
                  </Chip>
                )
              })}
            </div>
          </div>

          <div className="grid grid-cols-4 gap-5">
            <button
              type="button"
              onClick={() => void start()}
              className="flex min-h-[262px] flex-col items-center justify-center gap-2.5 rounded-2xl border-[1.5px] border-dashed border-line-3 text-ink-2 hover:border-ink-2 hover:bg-surface"
            >
              <span className="flex size-[54px] items-center justify-center rounded-full border-[1.5px] border-ink bg-accent text-white shadow-ink">
                <Plus className="size-6" strokeWidth={2.2} />
              </span>
              <span className="text-base font-semibold text-ink">Proyek baru</span>
              <span className="text-[13px]">Mulai dari ide atau sinopsis</span>
            </button>

            {visible.map((p) => {
              const st = STATUS[p.status]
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
                        { label: 'Duplikat', icon: <Copy className="size-4" />, run: () => void duplicate(p) },
                        { label: 'Hapus', icon: <Trash2 className="size-4" />, danger: true, run: () => void remove(p) }
                      ]}
                    />
                  </div>
                </article>
              )
            })}
          </div>
          {projects && projects.length === 0 && (
            <p className="text-sm text-muted">Belum ada proyek. Tulis ide di atas lalu klik Mulai.</p>
          )}
        </section>
      </main>
      </DashboardLayout>

      <Modal
        open={categoryPickerOpen && storyMode === 'narasi'}
        onClose={() => setCategoryPickerOpen(false)}
        title="Pilih tema cerita"
        width={640}
      >
        <ThemePicker onPick={pickCategory} />
      </Modal>
    </div>
  )
}
