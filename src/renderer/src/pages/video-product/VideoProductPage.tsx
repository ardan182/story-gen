import { useEffect, useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import type { VideoProduct } from '@shared/types'
import { AppHeader } from '../../components/AppHeader'
import { Spinner, cx } from '../../components/ui'
import { errorText } from '../../lib/format'
import { useApp } from '../../store/app'
import { ProductStep } from './ProductStep'
import { ScriptStep } from './ScriptStep'

const STEPS = [
  { id: 1, label: 'Produk' },
  { id: 2, label: 'Naskah' },
  { id: 3, label: 'Storyboard' },
  { id: 4, label: 'Editor' },
  { id: 5, label: 'Render' }
]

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
        if (p.script_json && p.status !== 'draft') setStep(2)
      })
      .catch((e) => setError(errorText(e)))
      .finally(() => setLoading(false))
  }, [id])

  return (
    <div className="flex h-full flex-col">
      <AppHeader active="home" />
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-4 px-8 py-4">
          <button
            type="button"
            aria-label="Kembali ke daftar Video Product"
            onClick={() => go({ name: 'product' })}
            className="flex size-9 items-center justify-center rounded-full border border-line bg-paper text-ink-2 hover:border-ink-2 hover:text-ink"
          >
            <ArrowLeft className="size-4" />
          </button>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Video Product</p>
            <h1 className="truncate font-display text-[24px] font-bold leading-tight tracking-[-0.01em]">
              {project?.name ?? 'Memuat…'}
            </h1>
          </div>
          <nav aria-label="Tahap Video Product" className="flex flex-wrap items-center gap-1.5">
            {STEPS.map((s, i) => (
              <div key={s.id} className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    if (s.id <= 2) setStep(s.id)
                    else toast('info', `Tahap ${s.label} akan dibangun di fase berikutnya.`)
                  }}
                  className={cx(
                    'flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[12px] font-semibold transition-colors',
                    s.id === step
                      ? 'border-ink bg-ink text-paper'
                      : s.id < step
                        ? 'border-ink/30 bg-paper text-ink hover:border-ink-2'
                        : 'border-line bg-paper text-muted hover:border-ink-2 hover:text-ink'
                  )}
                >
                  <span
                    className={cx(
                      'flex size-4 items-center justify-center rounded-full text-[10px] font-bold',
                      s.id === step ? 'bg-paper text-ink' : s.id < step ? 'bg-sand text-ink' : 'bg-sand text-muted'
                    )}
                  >
                    {s.id}
                  </span>
                  <span>{s.label}</span>
                </button>
                {i < STEPS.length - 1 && <span className="h-px w-3 bg-line" />}
              </div>
            ))}
          </nav>
        </div>
      </header>

      <main className="scroll-thin flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[1440px] px-8 py-6">
          {loading ? (
            <div className="flex min-h-[240px] items-center justify-center gap-2 text-sm text-muted">
              <Spinner /> Memuat Video Product…
            </div>
          ) : error ? (
            <div className="flex min-h-[240px] flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-line-2 text-center text-sm text-muted">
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
            step === 1 ? (
              <ProductStep project={project} onUpdated={setProject} onNext={() => setStep(2)} />
            ) : (
              <ScriptStep project={project} onUpdated={setProject} />
            )
          ) : null}
        </div>
      </main>
    </div>
  )
}
