import type { ReactNode } from 'react'
import { Film, Layers, MoreHorizontal, Plus } from 'lucide-react'
import { getStyle } from '@shared/styles'
import { StyleSwatch } from './StyleArt'
import { Badge, IconButton, Menu, cx } from './ui'
import { STATUS_META, type LibraryUnit } from '../lib/library'
import { mmss, relativeTime } from '../lib/format'

export interface CardMenuItem {
  label: string
  icon?: ReactNode
  danger?: boolean
  run: () => void
}

/** One uniform library card: either a whole series or a single video. */
export function UnitCard({
  unit,
  folderName,
  showFolder,
  onOpen,
  menuItems
}: {
  unit: LibraryUnit
  folderName?: string | null
  showFolder?: boolean
  onOpen: () => void
  menuItems: CardMenuItem[]
}) {
  const st = STATUS_META[unit.status]
  const series = unit.kind === 'series'
  return (
    <article className="flex flex-col overflow-hidden rounded-2xl border border-line bg-surface">
      <button type="button" onClick={onOpen} className="text-left">
        <div className="relative aspect-video w-full overflow-hidden border-b border-line">
          {unit.coverUrl ? (
            <img src={unit.coverUrl} alt="" className="size-full object-cover" />
          ) : (
            <StyleSwatch styleId={unit.styleId} className="size-full" iconSize={40} />
          )}
          <div className="absolute left-2.5 top-2.5 flex max-w-[calc(100%-20px)] flex-wrap items-center gap-1.5">
            {series ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-ink bg-ink px-2.5 py-[3px] text-xs font-semibold text-paper">
                <Layers className="size-3.5" />
                Series · {unit.episodeCount} episode
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full border border-ink bg-ink px-2.5 py-[3px] text-xs font-semibold text-paper">
                <Film className="size-3.5" />
                1 Video
              </span>
            )}
            <span className="rounded-full border border-ink/20 bg-surface/95 px-2.5 py-[3px] text-xs font-semibold text-ink">
              {getStyle(unit.styleId).name}
            </span>
          </div>
          {unit.totalMs > 0 && (
            <span className="absolute bottom-2.5 right-2.5 rounded-md bg-ink px-2 py-[3px] font-mono text-xs text-paper">
              {mmss(unit.totalMs)}
            </span>
          )}
        </div>
        <div className="line-clamp-2 min-h-[46px] px-4 pb-0.5 pt-3.5 text-base font-semibold leading-snug">{unit.title}</div>
      </button>
      <div className="flex items-center gap-2 py-2 pl-4 pr-2">
        <Badge tone={st.tone}>{st.label}</Badge>
        {series ? (
          <span className="truncate text-[12px] text-muted">
            {unit.exportedCount}/{unit.episodeCount} siap{unit.missingSheets > 0 ? ' · karakter kurang' : ''}
          </span>
        ) : (
          showFolder && folderName ? (
            <span className="truncate text-[13px] text-muted">{folderName}</span>
          ) : (
            <span className="truncate text-[13px] text-muted">{relativeTime(unit.updatedAt)}</span>
          )
        )}
        <div className="flex-1" />
        <Menu
          trigger={(open) => (
            <IconButton label={series ? 'Opsi series' : 'Opsi proyek'} onClick={open} className="border-transparent" size={36}>
              <MoreHorizontal className="size-[18px]" />
            </IconButton>
          )}
          items={menuItems}
        />
      </div>
    </article>
  )
}

export function NewUnitCard({
  label,
  hint,
  onClick,
  className
}: {
  label: string
  hint: string
  onClick: () => void
  className?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cx(
        'flex min-h-[236px] flex-col items-center justify-center gap-2.5 rounded-2xl border-[1.5px] border-dashed border-line-3 text-ink-2 hover:border-ink-2 hover:bg-surface',
        className
      )}
    >
      <span className="flex size-[50px] items-center justify-center rounded-full border-[1.5px] border-ink bg-accent text-white shadow-ink">
        <Plus className="size-5" strokeWidth={2.2} />
      </span>
      <span className="text-base font-semibold text-ink">{label}</span>
      <span className="px-4 text-center text-[13px] leading-snug">{hint}</span>
    </button>
  )
}
