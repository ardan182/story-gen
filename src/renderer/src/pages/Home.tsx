import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, ArrowRight, Copy, Film, FolderKanban, FolderOpen, Layers, LayoutGrid, Pencil, Trash2 } from 'lucide-react'
import { DURATIONS, LANGUAGES, STORY_CATEGORIES, categoryOf, llmName } from '@shared/models'
import type { ApiProvider, AppSettings, AspectRatio, KeyStatus, ProjectSummary, StoryCategory, StoryMode, TtsProvider } from '@shared/types'
import { AppHeader } from '../components/AppHeader'
import { DashboardLayout } from '../components/DashboardLayout'
import { Select, type SelectOption } from '../components/Select'
import { StyleMenu } from '../components/StyleMenu'
import { StyleSwatch } from '../components/StyleArt'
import { Button, Chip, Modal, confirmDialog, cx } from '../components/ui'
import { errorText } from '../lib/format'
import { LIBRARY_FILTERS, buildUnits, type LibraryUnit } from '../lib/library'
import { UnitCard } from '../components/LibraryCards'
import { RenameSeriesModal } from '../components/RenameSeriesModal'
import { TTS_NAMES, ttsReadiness, usableTts } from '../lib/keys'
import { useCanvasStatus } from '../lib/useCanvas'
import { useApp } from '../store/app'

const HOME_LIMIT = 4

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
  const { go, toast, storyMode, projectFormat: format, setProjectFormat: setFormat } = useApp()
  const mode = MODES[storyMode]
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null)
  const [keys, setKeys] = useState<KeyStatus[]>([])
  const [appSettings, setAppSettings] = useState<AppSettings | null>(null)
  const [filter, setFilter] = useState<(typeof LIBRARY_FILTERS)[number]['id']>('all')
  const [synopsis, setSynopsis] = useState('')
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
  const [renamingSeries, setRenamingSeries] = useState<LibraryUnit | null>(null)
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
  const units = useMemo(() => buildUnits(projects ?? []), [projects])
  const filteredUnits = useMemo(() => {
    const f = LIBRARY_FILTERS.find((x) => x.id === filter)!
    return units.filter((u) => f.match(u.status))
  }, [units, filter])
  const seriesUnits = useMemo(() => filteredUnits.filter((u) => u.kind === 'series').slice(0, HOME_LIMIT), [filteredUnits])
  const videoUnits = useMemo(() => filteredUnits.filter((u) => u.kind === 'video').slice(0, HOME_LIMIT), [filteredUnits])

  // Ganti tema tidak boleh menghapus ide atau menimpa durasi yang sudah dipilih user.
  const pickCategory = (id: StoryCategory): void => {
    setCategory(id)
    setCategoryPickerOpen(false)
  }

  const cleanSynopsis = synopsis.trim()
  const ideaReady = cleanSynopsis.length > 0

  const start = async (): Promise<void> => {
    if (!ideaReady) {
      toast('error', 'Tulis ide cerita dulu sebelum mulai.')
      return
    }
    setCreating(true)
    try {
      const b = await window.api.projects.create({ synopsis: cleanSynopsis, durationSec, language, aspectRatio, styleId, ttsProvider: tts, storyMode, category: storyMode === 'narasi' ? category : undefined, format: storyMode === 'narasi' ? format : 'video', seriesTitle: storyMode === 'narasi' && format === 'series' ? seriesTitle : undefined, seriesPremise: storyMode === 'narasi' && format === 'series' ? cleanSynopsis : undefined, seriesEpisodeCount: storyMode === 'narasi' && format === 'series' ? seriesEpisodeCount : undefined })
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
              {([
                { id: 'video', label: 'Satu video', icon: Film },
                { id: 'series', label: 'Series / Episode', icon: Layers }
              ] as const).map((o) => (
                <button key={o.id} type="button" role="tab" aria-selected={format === o.id} onClick={() => setFormat(o.id)} className={cx('flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold', format === o.id ? 'bg-ink text-paper shadow-sm' : 'text-ink-2 hover:text-ink')}>
                  <o.icon className="size-4 shrink-0" />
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
            {!ideaReady && (
              <p className="text-[13px] font-medium text-sun-ink">Tulis ide cerita dulu sebelum mulai.</p>
            )}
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
              <Button variant="primary" size="lg" loading={creating} disabled={!ideaReady || creating} onClick={() => void start()}>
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

        <section className="mx-auto flex max-w-[1280px] flex-col gap-7 px-12 pb-12 pt-11">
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
              {LIBRARY_FILTERS.map((f) => {
                const count = units.filter((u) => f.match(u.status)).length
                return (
                  <Chip key={f.id} on={filter === f.id} onClick={() => setFilter(f.id)}>
                    {f.label}
                    <span className={cx('text-xs', filter === f.id ? 'text-line-2' : 'text-muted')}>{count}</span>
                  </Chip>
                )
              })}
            </div>
          </div>

          <div className="flex flex-col gap-3.5">
            <div className="flex items-center gap-2.5">
              <h3 className="font-display text-[21px] font-bold tracking-[-0.01em]">Series</h3>
              <span className="text-sm text-muted">{units.filter((u) => u.kind === 'series').length}</span>
            </div>
            <div className="grid grid-cols-4 gap-5">
              {seriesUnits.length === 0 && (
                <div className="col-span-4 flex min-h-[160px] items-center justify-center rounded-2xl border border-dashed border-line-2 px-6 text-center text-sm text-muted">
                  Belum ada series. Pilih tab “Series / Episode” di atas, tulis ide, lalu Mulai.
                </div>
              )}
              {seriesUnits.map((u) => (
                <UnitCard
                  key={u.id}
                  unit={u}
                  onOpen={() => go({ name: 'series', id: u.id })}
                  menuItems={[
                    { label: 'Buka series', icon: <FolderOpen className="size-4" />, run: () => go({ name: 'series', id: u.id }) },
                    { label: 'Ganti nama', icon: <Pencil className="size-4" />, run: () => setRenamingSeries(u) },
                    { label: 'Hapus series', icon: <Trash2 className="size-4" />, danger: true, run: () => void removeSeries(u) }
                  ]}
                />
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-3.5">
            <div className="flex items-center gap-2.5">
              <h3 className="font-display text-[21px] font-bold tracking-[-0.01em]">Video tunggal</h3>
              <span className="text-sm text-muted">{units.filter((u) => u.kind === 'video').length}</span>
            </div>
            <div className="grid grid-cols-4 gap-5">
              {videoUnits.length === 0 && (
                <div className="col-span-4 flex min-h-[160px] items-center justify-center rounded-2xl border border-dashed border-line-2 px-6 text-center text-sm text-muted">
                  Belum ada video tunggal. Pilih tab “Satu video” di atas, tulis ide, lalu Mulai.
                </div>
              )}
              {videoUnits.map((u) => {
                const p = u.episodes[0]
                return (
                  <UnitCard
                    key={u.id}
                    unit={u}
                    onOpen={() => go({ name: 'project', id: p.id })}
                    menuItems={[
                      { label: 'Buka', icon: <FolderOpen className="size-4" />, run: () => go({ name: 'project', id: p.id }) },
                      { label: 'Duplikat', icon: <Copy className="size-4" />, run: () => void duplicate(p) },
                      { label: 'Hapus', icon: <Trash2 className="size-4" />, danger: true, run: () => void remove(p) }
                    ]}
                  />
                )
              })}
            </div>
          </div>
        </section>
      </main>
      </DashboardLayout>

      <RenameSeriesModal unit={renamingSeries} onClose={() => setRenamingSeries(null)} onSaved={refresh} />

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
