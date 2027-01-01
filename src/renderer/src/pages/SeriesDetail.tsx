import { useEffect, useState } from 'react'
import { ArrowLeft, ChevronRight, MoreHorizontal, Pencil, Play, Trash2 } from 'lucide-react'
import { getStyle } from '@shared/styles'
import type { SeriesOverview } from '@shared/types'
import { AppHeader } from '../components/AppHeader'
import { StyleSwatch } from '../components/StyleArt'
import { Button, IconButton, Menu, confirmDialog, cx } from '../components/ui'
import { Badge } from '../components/ui'
import { RenameSeriesModal } from '../components/RenameSeriesModal'
import { errorText, mmss, relativeTime } from '../lib/format'
import { STATUS_META } from '../lib/library'
import { useApp } from '../store/app'

export function SeriesDetail({ id }: { id: string }) {
  const { go, toast } = useApp()
  const [overview, setOverview] = useState<SeriesOverview | null>(null)
  const [renaming, setRenaming] = useState(false)
  const [showPremise, setShowPremise] = useState(false)

  const refresh = (): void => {
    window.api.series
      .overview(id)
      .then(setOverview)
      .catch((e) => toast('error', errorText(e)))
  }

  useEffect(refresh, [id])

  const remove = async (): Promise<void> => {
    if (!overview) return
    const ok = await confirmDialog({
      title: 'Hapus series?',
      body: `“${overview.series.title}” beserta ${overview.series.episodeCount} episode dan semua gambar, video, serta suaranya akan dihapus dari komputer ini. Tindakan ini tidak bisa dibatalkan.`,
      confirm: 'Hapus series',
      danger: true
    })
    if (!ok) return
    try {
      await window.api.series.remove(overview.series.id)
      go({ name: 'projects' })
    } catch (e) {
      toast('error', errorText(e))
    }
  }

  if (!overview) {
    return (
      <div className="flex h-full flex-col">
        <AppHeader active="projects" />
        <main className="flex flex-1 items-center justify-center text-sm text-muted">Memuat series…</main>
      </div>
    )
  }

  const episodes = [...overview.episodes].sort((a, b) => a.episodeNumber - b.episodeNumber)
  const exported = episodes.filter((e) => e.status === 'exported').length
  const missing = episodes.reduce((sum, e) => sum + e.missingSheets, 0)
  const last = episodes.reduce<(typeof episodes)[number] | null>((best, e) => (!best || e.updatedAt > best.updatedAt ? e : best), null)
  const styleId = episodes[0]?.styleId ?? 'stickman'
  const totalMs = episodes.reduce((sum, e) => sum + e.totalMs, 0)

  return (
    <div className="flex h-full flex-col">
      <AppHeader active="projects" />
      <main className="scroll-thin flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-[1280px] flex-col gap-6 px-12 pb-14 pt-9">
          <div className="flex items-start gap-4">
            <button
              type="button"
              onClick={() => go({ name: 'projects' })}
              className="mt-1.5 flex size-9 shrink-0 items-center justify-center rounded-full border border-line bg-surface text-ink-2 hover:border-ink-2 hover:text-ink"
              aria-label="Kembali ke Proyek"
            >
              <ArrowLeft className="size-[18px]" />
            </button>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-ink px-2.5 py-[3px] text-xs font-semibold text-paper">
                  Series · {episodes.length} episode
                </span>
                <span className="rounded-full border border-line-2 bg-surface px-2.5 py-[3px] text-xs font-semibold text-ink-2">
                  {getStyle(styleId).name}
                </span>
                {missing > 0 && (
                  <span className="rounded-full border border-sun bg-sun-soft px-2.5 py-[3px] text-xs font-semibold text-sun-ink">
                    {missing} karakter belum punya sheet
                  </span>
                )}
              </div>
              <h1 className="mt-2 font-display text-[38px] font-bold leading-tight tracking-[-0.02em]">{overview.series.title}</h1>
              {overview.series.premise ? (
                <div className="mt-2 max-w-3xl">
                  <div className={cx('whitespace-pre-line text-[15px] leading-relaxed text-ink-2', showPremise ? 'scroll-thin max-h-[320px] overflow-y-auto pr-2' : 'line-clamp-3')}>
                    {overview.series.premise}
                  </div>
                  {(overview.series.premise.length > 240 || overview.series.premise.includes('\n')) && (
                    <button
                      type="button"
                      aria-expanded={showPremise}
                      onClick={() => setShowPremise((v) => !v)}
                      className="mt-1.5 text-[13px] font-semibold text-accent hover:underline"
                    >
                      {showPremise ? 'Ringkas premis' : 'Lihat selengkapnya'}
                    </button>
                  )}
                </div>
              ) : (
                <p className="mt-1.5 max-w-3xl text-[15px] text-ink-2">Belum ada premis series.</p>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-2 pt-1">
              {last && (
                <Button variant="primary" icon={<Play className="size-[16px]" />} onClick={() => go({ name: 'project', id: last.id })}>
                  Lanjutkan Episode {last.episodeNumber}
                </Button>
              )}
              <Menu
                trigger={(open) => (
                  <IconButton label="Opsi series" onClick={open} size={40}>
                    <MoreHorizontal className="size-[18px]" />
                  </IconButton>
                )}
                items={[
                  { label: 'Ganti nama series', icon: <Pencil className="size-4" />, run: () => setRenaming(true) },
                  { label: 'Hapus series', icon: <Trash2 className="size-4" />, danger: true, run: () => void remove() }
                ]}
              />
            </div>
          </div>

          <div className="grid grid-cols-4 gap-4">
            <div className="rounded-2xl border border-line bg-surface px-5 py-4">
              <div className="text-xs font-semibold uppercase tracking-wide text-muted">Episode</div>
              <div className="mt-1 font-display text-[28px] font-bold">{episodes.length}</div>
              <div className="text-[13px] text-muted">dari rencana {overview.series.episodeCount} episode</div>
            </div>
            <div className="rounded-2xl border border-line bg-surface px-5 py-4">
              <div className="text-xs font-semibold uppercase tracking-wide text-muted">Siap / diekspor</div>
              <div className="mt-1 font-display text-[28px] font-bold">{exported}<span className="text-lg text-muted">/{episodes.length}</span></div>
              <div className="text-[13px] text-muted">episode selesai diekspor</div>
            </div>
            <div className="rounded-2xl border border-line bg-surface px-5 py-4">
              <div className="text-xs font-semibold uppercase tracking-wide text-muted">Durasi total</div>
              <div className="mt-1 font-display text-[28px] font-bold">{totalMs > 0 ? mmss(totalMs) : '—'}</div>
              <div className="text-[13px] text-muted">akumulasi semua episode</div>
            </div>
            <div className="rounded-2xl border border-line bg-surface px-5 py-4">
              <div className="text-xs font-semibold uppercase tracking-wide text-muted">Karakter kurang</div>
              <div className={cx('mt-1 font-display text-[28px] font-bold', missing > 0 ? 'text-sun-ink' : '')}>{missing}</div>
              <div className="text-[13px] text-muted">perlu dibuat sheet-nya</div>
            </div>
          </div>

          <section className="overflow-hidden rounded-2xl border border-line bg-surface">
            <div className="flex items-center gap-3 border-b border-line px-5 py-4">
              <h2 className="font-display text-[21px] font-bold tracking-[-0.01em]">Daftar episode</h2>
              <span className="text-sm text-muted">{episodes.length} episode</span>
            </div>
            <div className="min-w-[980px]">
              <div className="grid grid-cols-[64px_minmax(0,1fr)_120px_80px_86px_140px_128px_90px] items-center gap-3 border-b border-line bg-sand/60 px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-muted">
                <span>Ep</span>
                <span>Judul episode</span>
                <span>Status</span>
                <span>Adegan</span>
                <span>Durasi</span>
                <span>Karakter</span>
                <span>Diubah</span>
                <span />
              </div>
              {episodes.map((ep) => {
                const st = STATUS_META[ep.status]
                return (
                  <div
                    key={ep.id}
                    onClick={() => go({ name: 'project', id: ep.id })}
                    className="grid cursor-pointer grid-cols-[64px_minmax(0,1fr)_120px_80px_86px_140px_128px_90px] items-center gap-3 border-b border-line px-5 py-3 last:border-b-0 hover:bg-sand/50"
                  >
                    <span className="font-display text-[22px] font-bold text-ink-2">{ep.episodeNumber}</span>
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="relative aspect-video w-[92px] shrink-0 overflow-hidden rounded-lg border border-line">
                        {ep.coverUrl ? (
                          <img src={ep.coverUrl} alt="" className="size-full object-cover" />
                        ) : (
                          <StyleSwatch styleId={ep.styleId} className="size-full" iconSize={22} />
                        )}
                      </div>
                      <span className="line-clamp-2 text-sm font-semibold leading-snug">{ep.title}</span>
                    </div>
                    <span><Badge tone={st.tone}>{st.label}</Badge></span>
                    <span className="text-sm text-ink-2">{ep.clipCount} adegan</span>
                    <span className="font-mono text-sm text-ink-2">{ep.totalMs > 0 ? mmss(ep.totalMs) : '—'}</span>
                    <span>
                      {ep.missingSheets > 0 ? (
                        <span className="inline-flex rounded-full border border-sun bg-sun-soft px-2 py-0.5 text-[11px] font-semibold text-sun-ink">
                          {ep.missingSheets} belum dibuat
                        </span>
                      ) : (
                        <span className="text-sm text-muted">—</span>
                      )}
                    </span>
                    <span className="text-[13px] text-muted">{relativeTime(ep.updatedAt)}</span>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={(e) => {
                        e.stopPropagation()
                        go({ name: 'project', id: ep.id })
                      }}
                      icon={<ChevronRight className="size-4" />}
                    >
                      Buka
                    </Button>
                  </div>
                )
              })}
            </div>
          </section>
        </div>
      </main>

      <RenameSeriesModal
        unit={renaming ? { id: overview.series.id, title: overview.series.title } : null}
        onClose={() => setRenaming(false)}
        onSaved={refresh}
      />
    </div>
  )
}
