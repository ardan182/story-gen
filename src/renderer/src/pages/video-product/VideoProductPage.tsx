import { useEffect, useState } from 'react'
import { ArrowLeft, Check, Film, Play } from 'lucide-react'
import type { VideoProduct } from '@shared/types'
import { Badge, Button, Spinner, cx } from '../../components/ui'
import { errorText, relativeTime } from '../../lib/format'
import { useCanvasStatus } from '../../lib/useCanvas'
import { useApp } from '../../store/app'
import { ProductStep } from './ProductStep'
import { ScriptStep } from './ScriptStep'
import { StoryboardStep } from './StoryboardStep'

const STEPS = [
  { id: 1, label: 'Produk' },
  { id: 2, label: 'Naskah' },
  { id: 3, label: 'Storyboard' },
  { id: 4, label: 'Editor' }
]

function statusLabel(status: string): string {
  if (status === 'script-ready') return 'Naskah siap'
  if (status === 'storyboard-ready') return 'Storyboard siap'
  if (status === 'ready-to-render') return 'Siap dirender'
  if (status === 'rendered') return 'Sudah dirender'
  return 'Draf'
}

function photoCount(raw: string): number {
  try {
    const list = JSON.parse(raw) as unknown
    return Array.isArray(list) ? list.length : 0
  } catch {
    return 0
  }
}

function hasScript(raw: string | null): boolean {
  if (!raw) return false
  try {
    const s = JSON.parse(raw) as Record<string, unknown>
    return ['hook', 'problem', 'solution', 'proof', 'cta'].some((k) => typeof s[k] === 'string' && (s[k] as string).trim())
  } catch {
    return false
  }
}

function sceneCount(raw: string | null): number {
  if (!raw) return 0
  try {
    const obj = JSON.parse(raw) as { scenes?: unknown[] }
    return Array.isArray(obj.scenes) ? obj.scenes.length : 0
  } catch {
    return 0
  }
}

function CanvasStatus() {
  const canvas = useCanvasStatus()
  const toast = useApp((s) => s.toast)
  const [busy, setBusy] = useState(false)

  const open = async (): Promise<void> => {
    if (canvas.connected || busy) return
    setBusy(true)
    try {
      await window.api.canvas.focusTab()
      toast('success', 'Membuka tab Canvas Gemini di Chrome.')
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <button
      type="button"
      onClick={() => void open()}
      disabled={canvas.connected || busy}
      title={
        canvas.connected
          ? 'Canvas Gemini tersambung'
          : 'Klik untuk membuka tab Canvas Gemini di Chrome'
      }
      className={cx('inline-flex', !canvas.connected && 'cursor-pointer')}
    >
      <Badge tone={canvas.connected ? 'ok' : 'warn'}>
        {canvas.connected ? (
          <>
            <Check className="size-3" strokeWidth={3} />
            Canvas
          </>
        ) : (
          'Canvas off'
        )}
      </Badge>
    </button>
  )
}

function EditorPlaceholder({ onBack }: { onBack: () => void }) {
  return (
    <div className="flex h-full items-center justify-center px-6 py-10">
      <div className="flex max-w-[460px] flex-col items-center gap-4 text-center">
        <span className="flex size-12 items-center justify-center rounded-2xl border border-line bg-surface text-ink-2">
          <Film className="size-6" />
        </span>
        <div>
          <h2 className="font-display text-2xl font-bold">Editor</h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-ink-2">
            Step Editor (audio narator, caption, overlay, musik, dan transisi) akan dibangun di fase berikutnya. Storyboard
            kamu sudah tersimpan.
          </p>
        </div>
        <Button variant="secondary" onClick={onBack}>
          Kembali ke Storyboard
        </Button>
      </div>
    </div>
  )
}

export function VideoProductPage({ id }: { id: string }) {
  const toast = useApp((s) => s.toast)
  const go = useApp((s) => s.go)
  const [project, setProject] = useState<VideoProduct | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [step, setStep] = useState(1)

  useEffect(() => {
    setLoading(true)
    setError(null)
    setStep(1)
    window.api.videoProduct
      .get(id)
      .then((p) => {
        setProject(p)
        if (sceneCount(p.scenes_json) > 0) setStep(3)
        else if (hasScript(p.script_json) && p.status !== 'draft') setStep(2)
      })
      .catch((e) => setError(errorText(e)))
      .finally(() => setLoading(false))
  }, [id])

  const done = project
    ? {
        1: project.name !== 'Video produk baru' && photoCount(project.product_photos_json) > 0,
        2: hasScript(project.script_json),
        3: sceneCount(project.scenes_json) > 0,
        4: project.status === 'ready-to-render' || project.status === 'rendered'
      }
    : { 1: false, 2: false, 3: false, 4: false }

  return (
    <div className="flex h-full flex-col overflow-hidden bg-paper">
      <header className="grid h-[68px] shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-4 border-b border-line bg-surface px-5">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            aria-label="Kembali ke daftar Video Product"
            onClick={() => go({ name: 'product' })}
            className="flex size-9 shrink-0 items-center justify-center rounded-full border border-line bg-paper text-ink-2 hover:border-ink-2 hover:text-ink"
          >
            <ArrowLeft className="size-4" />
          </button>
          <div className="min-w-0">
            <h1 className="truncate font-display text-[21px] font-bold leading-tight tracking-[-0.01em]">
              {project?.name ?? 'Memuat…'}
            </h1>
            <div className="mt-0.5 flex items-center gap-1.5 text-[11.5px] text-muted">
              {project && (
                <>
                  <span>{statusLabel(project.status)}</span>
                  <span>·</span>
                  <span>Diubah {relativeTime(project.updated_at)}</span>
                </>
              )}
            </div>
          </div>
        </div>

        <nav
          aria-label="Tahap Video Product"
          className="flex items-center gap-0.5 rounded-full border border-line bg-paper p-1"
        >
          {STEPS.map((s) => {
            const active = s.id === step
            const isDone = !!done[s.id as keyof typeof done]
            return (
              <button
                key={s.id}
                type="button"
                aria-current={active ? 'step' : undefined}
                onClick={() => setStep(s.id)}
                className={cx(
                  'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] font-semibold transition-colors',
                  active ? 'bg-ink text-paper' : 'text-ink-2 hover:bg-sand'
                )}
              >
                <span
                  className={cx(
                    'flex size-4 items-center justify-center rounded-full text-[10px] font-bold',
                    active ? 'bg-paper text-ink' : isDone ? 'bg-ink text-paper' : 'bg-sand text-muted'
                  )}
                >
                  {isDone && !active ? <Check className="size-2.5" strokeWidth={3} /> : s.id}
                </span>
                <span>{s.label}</span>
              </button>
            )
          })}
        </nav>

        <div className="flex items-center justify-end gap-2">
          <CanvasStatus />
          <Button
            variant="primary"
            size="sm"
            icon={<Play className="size-4" />}
            onClick={() => toast('info', 'Render MP4 tersedia setelah Step Editor selesai (fase berikutnya).')}
          >
            Render
          </Button>
        </div>
      </header>

      <main className="min-h-0 min-w-0 flex-1 overflow-hidden">
        {loading ? (
          <div className="flex h-full items-center justify-center gap-2 text-sm text-muted">
            <Spinner /> Memuat Video Product…
          </div>
        ) : error ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center text-sm text-muted">
            <p>{error}</p>
            <button
              type="button"
              onClick={() => go({ name: 'product' })}
              className="font-semibold text-ink underline underline-offset-2"
            >
              Kembali ke daftar
            </button>
          </div>
        ) : project ? (
          step === 1 || step === 2 ? (
            <div className="scroll-thin h-full overflow-y-auto px-6 pb-10 pt-5">
              {step === 1 ? (
                <ProductStep project={project} onUpdated={setProject} onNext={() => setStep(2)} />
              ) : (
                <ScriptStep project={project} onUpdated={setProject} onNext={() => setStep(3)} />
              )}
            </div>
          ) : step === 3 ? (
            <StoryboardStep project={project} onUpdated={setProject} onNext={() => setStep(4)} />
          ) : (
            <EditorPlaceholder onBack={() => setStep(3)} />
          )
        ) : null}
      </main>
    </div>
  )
}
