import { AudioLines, BookOpen, Clapperboard, Contact, Lightbulb, MessagesSquare, Scissors, ShoppingBag, Users, Package } from 'lucide-react'
import type { ReactNode } from 'react'
import type { StoryMode } from '@shared/types'
import { cx } from './ui'
import { useApp } from '../store/app'

const CERITA: { id: StoryMode; label: string; icon: typeof BookOpen }[] = [
  { id: 'narasi', label: 'Narasi', icon: BookOpen },
  { id: 'dialog', label: 'Dialog', icon: MessagesSquare },
  { id: 'motion', label: 'Motion', icon: Clapperboard }
]

/**
 * Sidebar Dashboard: Cerita (Narasi · Dialog · Motion), lalu Video Product dan Autoclip.
 * Only the Dashboard uses it — Proyek, Publish and the project workspace stay full width.
 */
export function DashboardLayout({ children, section }: { children: ReactNode; section?: 'product' | 'productsheet' | 'presenter' | 'autoclip' | 'soundtotext' | 'gudangide' | 'charactersheet' }) {
  const { go, storyMode, setStoryMode } = useApp()
  // Story-mode items are only active on the Dashboard itself; tool pages highlight their own item.
  const storySectionActive = !section
  const item = (on: boolean): string =>
    cx(
      'flex h-11 w-full items-center gap-3 rounded-xl px-3.5 text-left text-[15px] transition-colors',
      on ? 'bg-ink font-semibold text-paper' : 'font-medium text-ink hover:bg-sand'
    )

  return (
    <div className="grid min-h-0 flex-1 grid-cols-[240px_minmax(0,1fr)]">
      <aside className="flex min-h-0 flex-col border-r border-line bg-surface">
        <nav aria-label="Menu pembuatan" className="scroll-thin flex flex-col gap-1 overflow-y-auto px-3 pb-3 pt-6">
          <p className="px-2 pb-1 text-[11px] font-semibold tracking-[0.08em] text-ink-2">CERITA</p>
          <button
            type="button"
            aria-current={section === 'gudangide' ? 'page' : undefined}
            onClick={() => go({ name: 'gudangide' })}
            className={item(section === 'gudangide')}
          >
            <Lightbulb className="size-[18px] shrink-0" />
            Gudang Ide
          </button>
          {CERITA.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-current={storySectionActive && storyMode === c.id ? 'page' : undefined}
              onClick={() => {
                setStoryMode(c.id)
                go({ name: 'home' })
              }}
              className={item(storySectionActive && storyMode === c.id)}
            >
              <c.icon className="size-[18px] shrink-0" />
              {c.label}
            </button>
          ))}
          <div className="my-3 h-px bg-line" />
          <button
            type="button"
            aria-current={section === 'charactersheet' ? 'page' : undefined}
            onClick={() => go({ name: 'charactersheet' })}
            className={item(section === 'charactersheet')}
          >
            <Users className="size-[18px] shrink-0" />
            Character Sheet Maker
          </button>
          <button
            type="button"
            aria-current={section === 'presenter' ? 'page' : undefined}
            onClick={() => go({ name: 'presenter' })}
            className={item(section === 'presenter')}
          >
            <Contact className="size-[18px] shrink-0" />
            Asset Presenter
          </button>
          <button
            type="button"
            aria-current={section === 'productsheet' ? 'page' : undefined}
            onClick={() => go({ name: 'productsheet' })}
            className={item(section === 'productsheet')}
          >
            <Package className="size-[18px] shrink-0" />
            Product Sheet Maker
          </button>
          <button
            type="button"
            aria-current={section === 'product' ? 'page' : undefined}
            onClick={() => go({ name: 'product' })}
            className={item(section === 'product')}
          >
            <ShoppingBag className="size-[18px] shrink-0" />
            Video Product
          </button>
          <button
            type="button"
            aria-current={section === 'autoclip' ? 'page' : undefined}
            onClick={() => go({ name: 'autoclip' })}
            className={item(section === 'autoclip')}
          >
            <Scissors className="size-[18px] shrink-0" />
            Autoclip
          </button>
          <button
            type="button"
            aria-current={section === 'soundtotext' ? 'page' : undefined}
            onClick={() => go({ name: 'soundtotext' })}
            className={item(section === 'soundtotext')}
          >
            <AudioLines className="size-[18px] shrink-0" />
            Sound to Text
          </button>
        </nav>
      </aside>
      <div className="flex min-h-0 flex-col">{children}</div>
    </div>
  )
}
