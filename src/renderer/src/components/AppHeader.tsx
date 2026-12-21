import { CalendarClock, FolderKanban, House, SlidersHorizontal } from 'lucide-react'
import type { ReactNode } from 'react'
import { Logo } from './Logo'
import { Button, cx } from './ui'
import { useApp } from '../store/app'

const NAV = [
  { id: 'home' as const, label: 'Dashboard', icon: House },
  { id: 'projects' as const, label: 'Proyek', icon: FolderKanban },
  { id: 'content' as const, label: 'Publish', icon: CalendarClock }
]

/**
 * The app's menu bar. Shown on the top-level pages (Beranda, Proyek, Pengaturan) only — inside a
 * project the ProjectHeader takes over so the work area keeps the full width.
 */
export function AppHeader({ active, children }: { active: 'home' | 'projects' | 'content' | 'settings'; children?: ReactNode }) {
  const go = useApp((s) => s.go)
  return (
    <header className="flex h-[68px] shrink-0 items-center gap-6 border-b border-line bg-surface px-8">
      <button type="button" onClick={() => go({ name: 'home' })}>
        <Logo />
      </button>
      <nav aria-label="Menu utama" className="ml-2 flex items-center gap-1">
        {NAV.map((n) => {
          const on = active === n.id
          return (
            <button
              key={n.id}
              type="button"
              aria-current={on ? 'page' : undefined}
              onClick={() => go({ name: n.id })}
              className={cx(
                'flex h-10 items-center gap-2 rounded-full px-3.5 text-[15px] transition-colors',
                on ? 'bg-ink font-semibold text-paper' : 'font-medium text-ink hover:bg-sand'
              )}
            >
              <n.icon className="size-[18px]" />
              {n.label}
            </button>
          )
        })}
      </nav>
      <div className="flex-1" />
      {children}
      {active !== 'settings' && (
        <Button icon={<SlidersHorizontal className="size-[18px]" />} onClick={() => go({ name: 'settings', back: { name: active } })}>
          Pengaturan
        </Button>
      )}
    </header>
  )
}
