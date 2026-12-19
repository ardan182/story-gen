import { Check, ExternalLink, Film, Image as ImageIcon, Move, Users } from 'lucide-react'
import type { ReactNode } from 'react'
import { Badge, Button, cx } from '../../components/ui'
import { errorText } from '../../lib/format'
import { useCanvasStatus } from '../../lib/useCanvas'
import { useApp } from '../../store/app'

function LargeCard({
  icon,
  title,
  badge,
  disabled,
  children
}: {
  icon: ReactNode
  title: string
  badge?: ReactNode
  disabled?: boolean
  children: ReactNode
}) {
  return (
    <div
      aria-disabled={disabled || undefined}
      className={cx(
        'flex min-h-[248px] min-w-0 flex-col gap-3 rounded-3xl border-[1.5px] bg-surface p-6',
        disabled ? 'border-dashed border-line-2' : 'border-line-2'
      )}
    >
      <div className="flex items-start gap-3.5">
        <span
          className={cx(
            'flex size-12 shrink-0 items-center justify-center rounded-2xl border-[1.5px] border-ink',
            disabled ? 'bg-sand text-muted shadow-none' : 'bg-accent-soft text-accent-dark shadow-ink'
          )}
        >
          {icon}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1 pt-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className={cx('font-display text-[18px] font-bold leading-tight', disabled && 'text-ink-2')}>{title}</span>
            {badge}
          </div>
        </div>
      </div>
      {children}
    </div>
  )
}

/** Image generation source (Canvas Gemini via Chrome) and the status of the future AI video source. */
export function ModelSection({ clipCount }: { clipCount: number }) {
  const canvas = useCanvasStatus()
  const { toast } = useApp()

  const focusCanvas = async (): Promise<void> => {
    try {
      await window.api.canvas.focusTab()
    } catch (e) {
      toast('error', errorText(e))
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-baseline gap-2">
        <span className="text-sm font-semibold">Gambar dan video</span>
        <span className="text-[13px] text-muted">tanpa kunci API — lewat Chrome</span>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <LargeCard
          icon={<ImageIcon className="size-5" />}
          title="Gambar klip & lembar karakter"
          badge={<Badge tone="info">Canvas Gemini</Badge>}
        >
          <p className="text-[13px] leading-relaxed text-ink-2">
            Gambar klip dan lembar karakter dibuat di <strong className="font-semibold text-ink">Canvas Gemini</strong> yang terbuka di Chrome,
            memakai akun Google kamu sendiri. Tidak perlu kunci API.
          </p>
          <div className="flex flex-col gap-1.5 text-[12.5px] leading-snug text-muted">
            <span className="flex items-start gap-1.5">
              <Users className="mt-px size-3.5 shrink-0" />
              Lembar karakter menjaga wajah dan kostum tokoh tetap sama di tiap klip.
            </span>
            <span className="flex items-start gap-1.5">
              <ImageIcon className="mt-px size-3.5 shrink-0" />
              {clipCount} gambar klip akan dibuat untuk proyek ini.
            </span>
          </div>
          {!canvas.connected && (
            <p className="rounded-lg bg-sun-soft px-2.5 py-1.5 text-xs text-sun-ink">
              Pasang ekstensi Chrome "Mesin Video Gen", lalu buka tab app Canvas Gemini dan biarkan tersambung.
            </p>
          )}
          <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-dashed border-line pt-3">
            {canvas.connected ? (
              <Badge tone="ok">
                <Check className="size-3" strokeWidth={3} />
                Connected
              </Badge>
            ) : (
              <Badge tone="draft">Belum tersambung</Badge>
            )}
            {canvas.connected && canvas.extensionVersion && <span className="text-xs text-muted">Ekstensi v{canvas.extensionVersion}</span>}
            <div className="flex-1" />
            <Button size="sm" icon={<ExternalLink className="size-4" />} onClick={() => void focusCanvas()}>
              Buka tab Canvas
            </Button>
          </div>
        </LargeCard>

        <LargeCard icon={<Film className="size-5" />} title="Video AI" disabled>
          <p className="text-[13px] leading-relaxed text-ink-2">
            Belum tersedia — sumber video berikutnya (Nexa/Muse/Flow) belum disambungkan.
          </p>
          <p className="flex items-start gap-1.5 text-[12.5px] leading-snug text-muted">
            <Move className="mt-px size-3.5 shrink-0" />
            Sementara itu, pakai Gerak kamera yang dirender gratis di komputer.
          </p>
          <div className="mt-auto flex items-center gap-2 border-t border-dashed border-line pt-3">
            <Badge tone="draft">Belum tersedia</Badge>
          </div>
        </LargeCard>
      </div>
    </div>
  )
}
