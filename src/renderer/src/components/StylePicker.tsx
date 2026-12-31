import { useState } from 'react'
import { Check } from 'lucide-react'
import { STYLE_CATEGORIES, VISUAL_STYLES, type StyleCategory } from '@shared/styles'
import { StyleSwatch } from './StyleArt'
import { Segmented, cx } from './ui'

const CATEGORY_LABEL: Record<StyleCategory, string> = { '2d': '2D', '3d': '3D', realistis: 'Realistis' }

export function StylePicker({
  value,
  onChange,
  columns = 4
}: {
  value: string
  onChange: (id: string) => void
  /** 6 = compact grid for the Character Sheet Maker left column; 4 = default IdeaStep picker. */
  columns?: 4 | 6
}) {
  const current = VISUAL_STYLES.find((s) => s.id === value)
  const [cat, setCat] = useState<StyleCategory | 'all'>('all')
  const list = VISUAL_STYLES.filter((s) => cat === 'all' || s.category === cat)
  const compact = columns === 6
  return (
    <div className="flex flex-col gap-3">
      <Segmented value={cat} onChange={setCat} options={STYLE_CATEGORIES.map((c) => ({ id: c.id, label: c.label }))} size="sm" className="self-start" />
      <div className={compact ? 'grid grid-cols-6 gap-2' : 'grid grid-cols-4 gap-2.5'}>
        {list.map((s) => {
          const on = s.id === value
          return (
            <button
              key={s.id}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(s.id)}
              className={cx(
                'group relative flex flex-col overflow-hidden bg-surface text-left transition-shadow',
                compact ? 'rounded-xl' : 'rounded-[14px]',
                on ? 'border-2 border-accent shadow-ink-md' : 'border border-line hover:border-line-3'
              )}
            >
              <span className="relative block aspect-[4/3] w-full overflow-hidden border-b border-line bg-sand">
                <StyleSwatch
                  styleId={s.id}
                  className="size-full transition-transform duration-500 ease-out group-hover:scale-[1.06]"
                  iconSize={24}
                />
                <span className={cx('absolute left-1.5 top-1.5 rounded-full bg-ink/75 font-semibold text-paper', compact ? 'px-1 py-0.5 text-[9px]' : 'px-1.5 py-0.5 text-[10px]')}>
                  {CATEGORY_LABEL[s.category]}
                </span>
                {on && (
                  <span className={cx('absolute right-1 top-1 flex items-center justify-center rounded-full border-[1.5px] border-ink bg-accent text-white', compact ? 'size-4' : 'right-1.5 top-1.5 size-5')}>
                    <Check className="size-3" strokeWidth={3} />
                  </span>
                )}
              </span>
              <span className={cx('flex flex-col gap-0.5', compact ? 'px-1.5 pb-1.5 pt-1' : 'px-2 pb-2 pt-1.5')}>
                <span className={cx('line-clamp-2 font-semibold leading-tight', compact ? 'text-[11px]' : 'text-[13px]')}>{s.name}</span>
                <span className={cx('leading-snug text-ink-2', compact ? 'line-clamp-1 text-[10px]' : 'line-clamp-2 text-[11px]')}>{s.niche}</span>
              </span>
            </button>
          )
        })}
      </div>
      {current && cat !== 'all' && current.category !== cat && <p className="text-[13px] text-muted">Terpilih: {current.name}</p>}
    </div>
  )
}
