import { useState } from 'react'
import { Check } from 'lucide-react'
import { STYLE_CATEGORIES, VISUAL_STYLES, type StyleCategory } from '@shared/styles'
import { StyleSwatch } from './StyleArt'
import { Segmented, cx } from './ui'

const CATEGORY_LABEL: Record<StyleCategory, string> = { '2d': '2D', '3d': '3D', realistis: 'Realistis' }

export function StylePicker({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const current = VISUAL_STYLES.find((s) => s.id === value)
  const [cat, setCat] = useState<StyleCategory | 'all'>('all')
  const list = VISUAL_STYLES.filter((s) => cat === 'all' || s.category === cat)
  return (
    <div className="flex flex-col gap-3">
      <Segmented value={cat} onChange={setCat} options={STYLE_CATEGORIES.map((c) => ({ id: c.id, label: c.label }))} size="sm" className="self-start" />
      <div className="grid grid-cols-4 gap-2.5">
        {list.map((s) => {
          const on = s.id === value
          return (
            <button
              key={s.id}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(s.id)}
              className={cx(
                'group relative flex flex-col overflow-hidden rounded-[14px] bg-surface text-left transition-shadow',
                on ? 'border-2 border-accent shadow-ink-md' : 'border border-line hover:border-line-3'
              )}
            >
              <span className="relative block aspect-[4/3] w-full overflow-hidden border-b border-line bg-sand">
                <StyleSwatch
                  styleId={s.id}
                  className="size-full transition-transform duration-500 ease-out group-hover:scale-[1.06]"
                  iconSize={24}
                />
                <span className="absolute left-1.5 top-1.5 rounded-full bg-ink/75 px-1.5 py-0.5 text-[10px] font-semibold text-paper">
                  {CATEGORY_LABEL[s.category]}
                </span>
                {on && (
                  <span className="absolute right-1.5 top-1.5 flex size-5 items-center justify-center rounded-full border-[1.5px] border-ink bg-accent text-white">
                    <Check className="size-3" strokeWidth={3} />
                  </span>
                )}
              </span>
              <span className="flex flex-col gap-0.5 px-2 pb-2 pt-1.5">
                <span className="line-clamp-2 text-[13px] font-semibold leading-tight">{s.name}</span>
                <span className="line-clamp-2 text-[11px] leading-snug text-ink-2">{s.niche}</span>
              </span>
            </button>
          )
        })}
      </div>
      {current && cat !== 'all' && current.category !== cat && <p className="text-[13px] text-muted">Terpilih: {current.name}</p>}
    </div>
  )
}
