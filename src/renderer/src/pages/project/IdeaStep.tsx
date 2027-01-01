import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Bot, Check, Play, Sparkles, Square } from 'lucide-react'
import { DURATIONS, LANGUAGES, STORY_CATEGORIES, categoryOf, clipCountFor, llmName } from '@shared/models'
import { getStyle } from '@shared/styles'
import { wordCount } from '@shared/script'
import type { Clip, KeyStatus, LlmProvider, TtsProvider, VoiceOption } from '@shared/types'
import { Select } from '../../components/Select'
import { StylePicker } from '../../components/StylePicker'
import { Badge, Button, Chip, Field, Segmented, confirmDialog, cx } from '../../components/ui'
import { errorText, mmss } from '../../lib/format'
import { geminiPreview } from '../../lib/voicePreviews'
import { TTS_NAMES, ttsReadiness, usableTts } from '../../lib/keys'
import { useApp } from '../../store/app'
import { useProject } from '../../store/project'

/** Read-only look at the narration that was just written; edits belong to the Naskah step. */
function ScriptPreview({ clips, onOpen }: { clips: Clip[]; onOpen: () => void }) {
  const words = clips.reduce((n, c) => n + wordCount(c.narration), 0)
  const total = clips.reduce((n, c) => n + c.durationMs, 0)
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-line-2 bg-surface p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold">Naskah siap</span>
        <Badge tone="ok">
          <Check className="size-3" strokeWidth={3} />
          {clips.length} adegan
        </Badge>
        <span className="text-[13px] text-muted">
          {words} kata · ± {mmss(total)}
        </span>
        <div className="flex-1" />
        <Button size="sm" variant="secondary" icon={<ArrowRight className="size-4" />} onClick={onOpen}>
          Rapikan
        </Button>
      </div>
      <ol className="scroll-thin flex max-h-[340px] flex-col gap-2.5 overflow-y-auto pr-1">
        {clips.map((c, i) => (
          <li key={c.id} className="flex flex-col gap-0.5 border-b border-dashed border-line pb-2.5 last:border-0 last:pb-0">
            <div className="flex items-baseline gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">Adegan</span>
              <span className="min-w-0 flex-1 text-[13.5px] font-semibold text-ink">{c.title.trim() || `Adegan ${i + 1}`}</span>
              <span className="shrink-0 font-mono text-[11.5px] text-muted">{mmss(c.durationMs)}</span>
            </div>
            {c.story.trim() && (
              <div className="flex gap-2 text-[12.5px] leading-relaxed">
                <span className="w-[54px] shrink-0 pt-px text-[11px] font-semibold uppercase tracking-wide text-muted">Alur</span>
                <span className="min-w-0 flex-1 text-ink-2">{c.story.trim()}</span>
              </div>
            )}
            <div className="flex gap-2 text-[12.5px] leading-relaxed">
              <span className="w-[54px] shrink-0 pt-px text-[11px] font-semibold uppercase tracking-wide text-muted">Narasi</span>
              <span className="min-w-0 flex-1 text-ink">{c.narration.trim() || '—'}</span>
            </div>
          </li>
        ))}
      </ol>
      <span className="text-[12.5px] text-muted">Isi adegan diubah di langkah Naskah.</span>
    </div>
  )
}

/** One sample plays at a time, from the list rows or the button beside the picker. */
function usePreviewPlayer(): { playing: string | null; toggle: (id: string, url: string) => void } {
  const audio = useRef<HTMLAudioElement | null>(null)
  const [playing, setPlaying] = useState<string | null>(null)
  useEffect(() => () => audio.current?.pause(), [])
  return {
    playing,
    toggle: (id, url) => {
      audio.current?.pause()
      if (playing === id) return setPlaying(null)
      const a = new Audio(url)
      a.onended = () => setPlaying(null)
      audio.current = a
      setPlaying(id)
      void a.play().catch(() => setPlaying(null))
    }
  }
}

function VoicePicker({ provider, value, onChange }: { provider: TtsProvider; value: string; onChange: (v: string) => void }) {
  const [voices, setVoices] = useState<VoiceOption[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const player = usePreviewPlayer()

  useEffect(() => {
    setVoices(null)
    setError(null)
    window.api.settings
      .voices(provider)
      .then((list) => {
        // Gemini samples ship with the app; ElevenLabs sends its own preview links.
        const v = provider === 'gemini' ? list.map((x) => ({ ...x, previewUrl: x.previewUrl ?? geminiPreview(x.id, x.name) })) : list
        setVoices(v)
        if (!v.some((x) => x.id === value) && v[0]) onChange(v[0].id)
      })
      .catch((e) => setError(errorText(e)))
  }, [provider])

  const urlOf = (id: string): string | null => voices?.find((v) => v.id === id)?.previewUrl ?? null
  const current = voices?.find((v) => v.id === value)

  const playButton = (id: string, size: 'row' | 'field') => {
    const url = urlOf(id)
    if (!url) return null
    const on = player.playing === id
    return (
      <button
        type="button"
        aria-label={on ? 'Hentikan contoh suara' : 'Dengarkan contoh suara'}
        title={on ? 'Hentikan' : 'Dengarkan contoh'}
        onClick={() => player.toggle(id, url)}
        className={cx(
          'flex shrink-0 items-center justify-center rounded-full border transition-colors',
          size === 'row' ? 'size-7' : 'size-12 rounded-xl',
          on ? 'border-accent bg-accent text-white' : 'border-line-2 bg-surface text-ink hover:border-ink-2'
        )}
      >
        {on ? <Square className="size-3.5" fill="currentColor" /> : <Play className="ml-px size-3.5" fill="currentColor" />}
      </button>
    )
  }

  if (error) return <p className="flex h-12 flex-1 items-center rounded-xl bg-bad-soft px-3.5 text-[13px] text-bad-ink">{error}</p>
  return (
    <>
      <Select
        label="Suara narator"
        size="lg"
        value={value}
        onChange={onChange}
        disabled={!voices}
        className="flex-1"
        menuWidth={380}
        renderAction={(o) => playButton(o.value, 'row')}
        options={
          voices
            ? voices.map((v) =>
                // Gemini tones are short; ElevenLabs labels are longer, so they go on a second line.
                provider === 'gemini' ? { value: v.id, label: v.name, hint: v.description || undefined } : { value: v.id, label: v.name, note: v.description || undefined }
              )
            : [{ value, label: 'Memuat daftar suara…' }]
        }
      />
      {current && playButton(current.id, 'field')}
    </>
  )
}

export function IdeaStep({ previousCliffhanger }: { previousCliffhanger?: string }) {
  const { project, clips, updateProject, flush, load } = useProject()
  const { toast, go } = useApp()
  const [busy, setBusy] = useState(false)
  const [writer, setWriter] = useState<{ provider: LlmProvider; model: string } | null>(null)
  const [keys, setKeys] = useState<KeyStatus[]>([])
  const [finalBusy, setFinalBusy] = useState(false)
  const [seriesBusy, setSeriesBusy] = useState(false)
  const [seriesProgress, setSeriesProgress] = useState<string | null>(null)
  const [seriesError, setSeriesError] = useState<string | null>(null)
  const [followBusy, setFollowBusy] = useState(false)
  const seriesId = project?.seriesId
  useEffect(() => {
    if (!seriesId) return
    let alive = true
    const poll = (): void => { void window.api.series.progress(seriesId).then((text) => { if (alive) setSeriesProgress(text) }).catch(() => { if (alive) setSeriesProgress(null) }) }
    poll()
    const timer = setInterval(poll, 1500)
    return () => { alive = false; clearInterval(timer) }
  }, [seriesId])

  useEffect(() => {
    void window.api.settings.get().then((s) => setWriter({ provider: s.llmProvider, model: s.llmModels[s.llmProvider] }))
    void window.api.settings.keys().then(setKeys)
  }, [])

  // Before any narration exists, move to a narrator service that has a working key.
  const hasVoice = clips.some((c) => c.audioAssetId)
  useEffect(() => {
    if (!project || !keys.length || hasVoice || useApp.getState().seriesOperation) return
    const use = usableTts(project.ttsProvider, keys)
    if (use !== project.ttsProvider) updateProject({ ttsProvider: use, ttsVoice: use === 'gemini' ? 'Charon' : '' })
  }, [keys, project?.id])

  if (!project) return null
  const ready = ttsReadiness(keys)
  const blocked = keys.length ? (['gemini', 'elevenlabs'] as const).filter((p) => !ready[p].ok) : []
  const openSettings = async (): Promise<void> => {
    try {
      await flush()
    } catch (e) {
      toast('error', `Perubahan belum tersimpan: ${errorText(e)}`)
    }
    go({ name: 'settings', back: { name: 'project', id: project.id } })
  }

  const cat = categoryOf(project.category)
  const clipCount = clipCountFor(project.durationSec, cat.sceneSec)
  const perClip = Math.round(project.durationSec / clipCount)

  const runAll = async (): Promise<void> => {
    if (!project.seriesId || (project.episodeNumber ?? 1) !== 1 || seriesBusy || seriesProgress || !useApp.getState().beginSeriesOperation(project.id)) return
    setSeriesBusy(true)
    setSeriesError(null)
    try {
      await flush()
      const version = useProject.getState().savedAt
      try { await window.api.series.run(project.seriesId) } finally {
        const bundle = await window.api.projects.get(project.id)
        const current = useProject.getState()
        if (current.project?.id === project.id && current.saveState === 'saved' && current.savedAt === version) load(bundle)
        else if (current.project?.id === project.id) toast('error', 'Perubahan lokal belum dimuat ulang. Simpan perubahan dan buka ulang episode.')
      }
      toast('success', 'Antrean series selesai.')
    } catch (e) {
      setSeriesError(errorText(e))
    } finally {
      useApp.getState().endSeriesOperation(project.id)
      setSeriesBusy(false)
      void window.api.series.progress(project.seriesId).then(setSeriesProgress).catch(() => setSeriesProgress(null))
    }
  }

  const followSeries = async (): Promise<void> => {
    if (!project.seriesId) return
    setFollowBusy(true)
    try {
      await flush()
      const bundle = await window.api.series.followSettings(project.id)
      load(bundle)
      toast('success', 'Pengaturan episode mengikuti series.')
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setFollowBusy(false)
    }
  }

  const compose = async (): Promise<void> => {
    if (!project.synopsis.trim()) {
      toast('error', 'Tulis ide cerita atau sinopsis dulu.')
      return
    }
    if (clips.length) {
      const ok = await confirmDialog({
        title: 'Susun ulang naskah?',
        body: `Proyek ini sudah punya ${clips.length} adegan. Menyusun ulang akan mengganti semua adegan beserta naskahnya. Pemeran tetap ada, sedangkan gambar dan suara lama tersimpan di riwayat tapi tidak lagi terpasang.`,
        confirm: 'Susun ulang'
      })
      if (!ok) return
    }
    setBusy(true)
    try {
      await flush()
      const bundle = await window.api.story.script(project.id)
      load(bundle)
      toast('success', `${bundle.clips.length} adegan siap. Baca dan rapikan naskahnya dulu.`)
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="relative h-full">
      <div className="scroll-thin h-full overflow-y-auto pb-28">
        <div className="mx-auto grid max-w-[1400px] grid-cols-[minmax(0,1fr)_540px] gap-10 px-14 pt-8">
          <div className="flex flex-col gap-[22px]">
            <div>
              <p className="text-[13px] font-semibold text-accent">Langkah 1 dari 4</p>
              <h1 className="mt-1.5 font-display text-[40px] font-bold leading-tight tracking-[-0.02em]">Ceritakan idemu</h1>
              <p className="mt-2 text-[15px] text-ink-2">
                Sebut tokoh, tempat, dan akhir ceritanya. Makin jelas, makin rapi susunan klip dari AI.
              </p>
            </div>

            {project.seriesId && (
              <div className="flex flex-col gap-2 rounded-2xl border border-accent/40 bg-accent-soft px-4 py-3">
                <div className="flex items-center justify-between gap-3">
                  <div><p className="text-[11px] font-bold uppercase tracking-wide text-accent-dark">Series · Episode {project.episodeNumber ?? 1}</p><p className="mt-0.5 text-sm font-semibold">{project.title}</p></div>
                  <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={!!project.seriesNotes?.final} disabled={finalBusy || seriesBusy || !!seriesProgress} onChange={async (e) => { const final = e.target.checked; if (!useApp.getState().beginSeriesOperation(project.id)) return; setFinalBusy(true); try { await flush(); const state = useProject.getState(); const version = state.savedAt; await window.api.series.setFinal(project.id, final); const bundle = await window.api.projects.get(project.id); const current = useProject.getState(); if (current.project?.id === project.id && current.saveState === 'saved' && current.savedAt === version) load(bundle); else toast('error', 'Episode berubah saat menyimpan. Simpan perubahan lalu buka ulang episode.') } catch (err) { toast('error', errorText(err)) } finally { useApp.getState().endSeriesOperation(project.id); setFinalBusy(false) } }} /> Episode terakhir / Tamat</label>
                </div>
                {(project.episodeNumber ?? 1) > 1 && previousCliffhanger && <p className="text-[12.5px] leading-relaxed text-ink-2"><b>Dari episode sebelumnya:</b> {previousCliffhanger}</p>}
                <p className="text-[12px] text-muted">{project.seriesNotes?.final ? 'Naskah wajib menutup konflik utama.' : 'Naskah wajib berakhir dengan cliffhanger untuk episode berikutnya.'}</p>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-accent/20 pt-2 text-[12.5px] text-ink-2">
                  {(project.episodeNumber ?? 1) === 1 ? (
                    <span>Pengaturan episode 1 otomatis dipakai untuk semua episode.</span>
                  ) : project.settingsCustom ? (
                    <>
                      <span>Pengaturan episode ini khusus.</span>
                      <Button size="sm" variant="secondary" loading={followBusy} disabled={seriesBusy || !!seriesProgress || finalBusy} onClick={() => void followSeries()}>
                        Ikuti pengaturan series
                      </Button>
                    </>
                  ) : (
                    <span>Mengikuti pengaturan series dari Episode 1.</span>
                  )}
                </div>
                {(project.episodeNumber ?? 1) === 1 && <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm" variant="primary" loading={seriesBusy} disabled={!!seriesProgress || finalBusy} icon={!seriesBusy && <Sparkles className="size-4" />} onClick={() => void runAll()}>
                    {seriesProgress ? 'Antrean berjalan…' : seriesError ? 'Lanjutkan episode yang belum selesai' : 'Generate semua episode'}
                  </Button>
                  {seriesProgress && <span className="text-[12.5px] font-medium text-accent-dark" role="status">{seriesProgress}</span>}
                  {seriesError && <span className="text-[12.5px] text-bad-ink" role="alert">{seriesError}</span>}
                </div>}
              </div>
            )}

            <div className="flex flex-col gap-2 rounded-2xl border-[1.5px] border-ink bg-surface px-[18px] pb-3 pt-4 shadow-ink-md">
              <label htmlFor="sinopsis" className="text-[13px] font-semibold text-ink-2">
                Ide cerita atau sinopsis
              </label>
              <textarea
                id="sinopsis"
                rows={5}
                value={project.synopsis}
                maxLength={4000}
                onChange={(e) => updateProject({ synopsis: e.target.value })}
                placeholder={cat.placeholder}
                className="resize-none bg-transparent text-base leading-relaxed outline-none placeholder:text-muted/70"
              />
              <div className="flex items-center justify-between text-xs text-muted">
                <span>Tips: tulis juga suasana yang kamu mau, misalnya tegang, lucu, atau haru.</span>
                <span className="font-mono">{project.synopsis.length.toLocaleString('id-ID')} / 4.000</span>
              </div>
            </div>

            {project.storyMode === 'narasi' && (
              <div className="flex flex-col gap-2">
                <span className="text-sm font-semibold">Tema cerita</span>
                <div className="flex flex-wrap gap-2">
                  {STORY_CATEGORIES.map((c) => (
                    <Chip
                      key={c.id}
                      on={project.category === c.id}
                      title={c.note}
                      onClick={() => updateProject({ category: c.id })}
                      className="h-10 px-4"
                    >
                      {c.name}
                    </Chip>
                  ))}
                </div>
                <span className="text-[13px] text-muted">{cat.note}</span>
              </div>
            )}

            <div className="flex flex-col gap-2">
              <span className="text-sm font-semibold">Durasi video</span>
              <div className="flex flex-wrap gap-2">
                {DURATIONS.map((d) => (
                  <Chip
                    key={d.sec}
                    on={project.durationSec === d.sec}
                    disabled={d.soon}
                    title={d.soon ? 'Segera hadir' : undefined}
                    onClick={() => !d.soon && updateProject({ durationSec: d.sec })}
                    className="h-10 px-4 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {d.label}
                    {d.soon && <span className="ml-1 text-[11px] font-normal opacity-80">(segera hadir)</span>}
                  </Chip>
                ))}
              </div>
              <span className="text-[13px] text-muted">
                Sekitar {clipCount} klip, masing-masing kurang lebih {perClip} detik. Durasi akhir mengikuti panjang suara narasi.
              </span>
            </div>

            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] gap-5">
              <Field label="Bahasa naskah dan suara">
                <Select
                  label="Bahasa naskah dan suara"
                  size="lg"
                  value={project.language}
                  onChange={(v) => updateProject({ language: v })}
                  options={LANGUAGES.map((l) => ({ value: l.code, label: l.label }))}
                />
              </Field>
              <div className="flex flex-col gap-1.5">
                <span className="text-sm font-semibold">Format</span>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: '16:9', label: '16:9', sub: 'YouTube', w: 26, h: 15 },
                      { id: '9:16', label: '9:16', sub: 'Shorts, Reels, TikTok', w: 13, h: 22 }
                    ] as const
                  ).map((f) => {
                    const on = project.aspectRatio === f.id
                    return (
                      <button
                        key={f.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() => updateProject({ aspectRatio: f.id })}
                        className={cx(
                          'flex h-12 items-center gap-2.5 rounded-xl px-3 text-left',
                          on ? 'border-2 border-accent bg-accent-soft' : 'border border-line-2 bg-surface hover:border-ink-2'
                        )}
                      >
                        <span className="flex w-[26px] justify-center">
                          <span className="rounded-[3px] border-[1.8px] border-ink" style={{ width: f.w, height: f.h }} />
                        </span>
                        <span className="flex flex-col leading-tight">
                          <span className="text-sm font-semibold">{f.label}</span>
                          <span className="text-xs text-ink-2">{f.sub}</span>
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-sm font-semibold">Suara narator</span>
              <div className="flex items-center gap-2">
                <Segmented
                  value={project.ttsProvider}
                  onChange={(v) => updateProject({ ttsProvider: v, ttsVoice: v === 'gemini' ? 'Charon' : '' })}
                  options={(['gemini', 'elevenlabs'] as const).map((p) => ({
                    id: p,
                    label: TTS_NAMES[p],
                    disabled: blocked.includes(p),
                    title: ready[p].reason ?? undefined
                  }))}
                />
                <VoicePicker provider={project.ttsProvider} value={project.ttsVoice} onChange={(v) => updateProject({ ttsVoice: v })} />
              </div>
              {blocked.length > 0 && (
                <span className="text-[13px] text-muted">
                  {blocked.length === 2
                    ? 'Belum ada kunci suara narator yang valid, jadi suara belum bisa dibuat.'
                    : `${ready[blocked[0]].reason}, jadi ${TTS_NAMES[blocked[0]]} belum bisa dipilih.`}{' '}
                  <button type="button" onClick={() => void openSettings()} className="font-semibold text-accent-dark hover:underline">
                    Atur di Pengaturan
                  </button>
                </span>
              )}
            </div>

            {clips.length > 0 && <ScriptPreview clips={clips} onOpen={() => updateProject({ step: 2 })} />}
          </div>

          <aside className="flex flex-col gap-3.5 self-start rounded-[18px] border border-line bg-surface p-5">
            <div className="flex items-baseline justify-between">
              <h2 className="font-display text-[22px] font-bold">Gaya visual</h2>
              <span className="text-[13px] text-muted">{getStyle(project.styleId).name}</span>
            </div>
            <p className="-mt-1.5 text-[13px] text-ink-2">Dipakai untuk semua gambar di proyek ini, termasuk lembar karakter.</p>
            <StylePicker value={project.styleId} onChange={(id) => updateProject({ styleId: id })} />
          </aside>
        </div>
      </div>

      <footer className="absolute inset-x-0 bottom-0 flex h-[84px] items-center gap-4 border-t border-line bg-surface px-14">
        <div className="flex flex-col gap-0.5">
          <span className="text-[15px] font-semibold">± {clipCount} adegan</span>
          <span className="flex items-center gap-1.5 text-[13px] text-muted">
            <Bot className="size-3.5" />
            Disusun oleh {writer ? `${llmName(writer.provider)} · ` : ''}
            <span className={cx('font-mono', writer && !writer.model && 'text-accent-dark')}>{writer ? writer.model || 'model belum dipilih' : '…'}</span>
            <button type="button" onClick={() => void openSettings()} className="font-semibold text-accent-dark hover:underline">
              Ganti
            </button>
          </span>
        </div>
        <div className="flex-1" />
        {clips.length > 0 && !busy && (
          <Button size="lg" onClick={() => updateProject({ step: 2 })}>
            Lihat naskah
          </Button>
        )}
        <Button variant="primary" size="lg" className="h-[50px]" loading={busy} icon={!busy && <Sparkles className="size-[18px]" />} onClick={() => void compose()}>
          {clips.length ? 'Susun ulang naskah' : 'Susun naskah'}
        </Button>
      </footer>
    </div>
  )
}
