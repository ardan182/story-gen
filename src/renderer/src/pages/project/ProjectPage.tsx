import { useEffect, useRef, useState } from 'react'
import { Download } from 'lucide-react'
import { needsVisual } from '@shared/script'
import type { SeriesOverview, Step } from '@shared/types'
import { Button, Spinner } from '../../components/ui'
import { errorText } from '../../lib/format'
import { useApp } from '../../store/app'
import { useProject } from '../../store/project'
import { EditorStep } from './EditorStep'
import { ExportDialog } from './ExportDialog'
import { IdeaStep } from './IdeaStep'
import { ProjectHeader } from './ProjectHeader'
import { ScriptStep } from './ScriptStep'
import { StoryboardStep } from './StoryboardStep'

function SeriesBar({ seriesId, episodeNumber, overview }: { seriesId: string; episodeNumber: number; overview: SeriesOverview | null }) {
  const { go, toast } = useApp()
  const [busy, setBusy] = useState(false)
  const switching = useRef(false)
  const switchEpisode = async (targetId: string): Promise<void> => {
    const current = useProject.getState().project
    if (switching.current || targetId === current?.id) return
    switching.current = true
    setBusy(true)
    try {
      try {
        await useProject.getState().flush()
      } catch (e) {
        // Navigation must stay possible even when a real conflict rejects the save; the store keeps
        // the unsaved draft so the edit is not lost when the episode changes.
        toast('error', `Perubahan belum tersimpan: ${errorText(e)}`)
      }
      go({ name: 'project', id: targetId })
    } finally { switching.current = false; setBusy(false) }
  }
  if (!overview || overview.series.id !== seriesId) return null
  return <div className="flex shrink-0 flex-col border-b border-line bg-sand px-6 text-[13px]">
    <div className="flex min-h-12 items-center gap-3">
    <span className="font-semibold">SERIES · {overview.series.title}</span><span className="text-muted">Episode {episodeNumber} dari {overview.episodes.length}</span><span className="flex-1" />
    <button type="button" className="text-accent-dark hover:underline" onClick={() => toast('info', overview.episodes.map((e) => `Episode ${e.episodeNumber}: ${e.title}`).join(' · '))}>Lihat episode</button>
    </div>
    <div className="flex min-h-9 w-full items-center gap-1 overflow-x-auto" role="tablist" aria-label="Episode">
      {overview.episodes.map((e) => (
        <button key={e.id} type="button" role="tab" aria-selected={e.episodeNumber === episodeNumber} disabled={busy}
          className={`rounded-t-lg px-3 py-1.5 text-[12px] ${e.episodeNumber === episodeNumber ? 'border border-b-0 border-[#FF0000] bg-[#FF0000] font-semibold text-white' : e.missingSheets > 0 ? 'bg-sun-soft font-medium text-sun-ink hover:bg-sun' : 'text-ink-2 hover:bg-surface/60'}`}
          onClick={() => void switchEpisode(e.id)}>
          Episode {e.episodeNumber}{e.notes.final ? ' · akhir' : ''}{e.missingSheets > 0 ? ` · ${e.missingSheets} karakter belum dibuat` : ''}
        </button>
      ))}
    </div>
  </div>
}

export function ProjectPage({ id }: { id: string }) {
  const { load, loaded, project, clips } = useProject()
  const { toast, go } = useApp()
  const seriesOperation = useApp((s) => s.seriesOperation)
  const [exportOpen, setExportOpen] = useState(false)
  const [overview, setOverview] = useState<SeriesOverview | null>(null)
  const seriesSteps = useApp((s) => s.seriesSteps)
  const setSeriesStep = useApp((s) => s.setSeriesStep)
  const seriesId = project?.seriesId
  const activeStep: Step = seriesId ? (seriesSteps[seriesId] ?? project?.step ?? 1) : (project?.step ?? 1)
  useEffect(() => {
    let alive = true
    setOverview(null)
    if (seriesId && !seriesOperation) void window.api.series.overview(seriesId).then((value) => { if (alive) setOverview(value) }).catch((e) => { if (alive) toast('error', errorText(e)) })
    return () => { alive = false }
  }, [seriesId, seriesOperation])

  useEffect(() => {
    let alive = true
    const open = async (): Promise<void> => {
      const previous = useProject.getState().project
      if (previous?.id === id) return
      if (previous) {
        if (useProject.getState().saveState !== 'error') {
          try {
            await useProject.getState().flush()
          } catch (e) {
            if (!alive) return
            toast('error', `Perubahan belum tersimpan: ${errorText(e)}`)
          }
        }
        if (!alive) return
      }
      let b = await window.api.projects.get(id)
      if (b.project.seriesId && (b.project.episodeNumber ?? 0) > 1) {
        try { b = await window.api.series.inherit(id, b.project.updatedAt) }
        catch (e) {
          if (alive) toast('error', `Referensi tidak diwariskan: ${errorText(e)}`)
          b = await window.api.projects.get(id)
        }
      }
      if (alive) {
        // Swap the loaded episode in one synchronous step so the workspace does not flash a spinner.
        if (previous && previous.id !== id) useProject.getState().unload(previous.id)
        load(b)
      }
    }
    void open().catch((e) => {
      if (!alive) return
      toast('error', errorText(e))
      const previous = useProject.getState().project
      if (previous && previous.id !== id) go({ name: 'project', id: previous.id })
      else go({ name: 'home' })
    })
    return () => { alive = false }
  }, [id])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (useApp.getState().seriesOperation) {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') e.preventDefault()
        return
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        void useProject.getState().save()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  if (!loaded || !project)
    return (
      <div className="flex h-full items-center justify-center gap-2 text-ink-2">
        <Spinner />
        Membuka proyek…
      </div>
    )

  // Keep the previous episode on screen while the next one loads; a full-screen spinner here
  // caused a distracting ~1s flash on episode switches.
  const switchingEpisode = project.id !== id

  const done: Step[] = []
  if (clips.length) done.push(1)
  if (clips.length && !clips.some(needsVisual)) done.push(2)
  if (clips.length && clips.every((c) => c.imageAssetId)) done.push(3)

  return (
    <div className="relative flex h-full flex-col">
      <div className="flex h-full flex-col" inert={!!seriesOperation || switchingEpisode}>
      <ProjectHeader
        doneSteps={done}
        activeStep={activeStep}
        onActiveStepChange={seriesId ? (step) => setSeriesStep(seriesId, step) : undefined}
        right={
          activeStep === 4 ? (
            <Button variant="primary" icon={<Download className="size-[18px]" />} onClick={() => setExportOpen(true)}>
              Ekspor video
            </Button>
          ) : undefined
        }
      />
      {project.seriesId && project.episodeNumber && <SeriesBar seriesId={project.seriesId} episodeNumber={project.episodeNumber} overview={overview} />}
      <div className="min-h-0 flex-1">
        {activeStep === 1 && <IdeaStep previousCliffhanger={overview?.series.id === project.seriesId ? overview.episodes.find((episode) => episode.episodeNumber === (project.episodeNumber ?? 0) - 1)?.notes.cliffhanger : undefined} />}
        {activeStep === 2 && <ScriptStep />}
        {activeStep === 3 && <StoryboardStep />}
        {activeStep === 4 && <EditorStep />}
      </div>
      <ExportDialog open={exportOpen} onClose={() => setExportOpen(false)} />
      </div>
      {switchingEpisode && <div role="status" aria-live="polite" className="pointer-events-none absolute inset-x-0 top-0 z-50 h-0.5 overflow-hidden bg-surface"><div className="h-full w-1/2 animate-pulse bg-accent" /></div>}
      {seriesOperation && <div role="status" aria-live="polite" className="absolute inset-0 z-50 flex items-center justify-center bg-surface/70 text-sm font-semibold"><Spinner />&nbsp; Operasi series berjalan. Mohon tunggu…</div>}
    </div>
  )
}
