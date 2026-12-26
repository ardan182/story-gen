import { Construction, Users } from 'lucide-react'
import { AppHeader } from '../components/AppHeader'
import { DashboardLayout } from '../components/DashboardLayout'

/** Character Sheet Maker — placeholder; fitur akan dibangun di fase berikutnya. */
export function CharacterSheetMaker() {
  return (
    <div className="flex h-full flex-col">
      <AppHeader active="home" />
      <DashboardLayout section="charactersheet">
        <main className="scroll-thin flex-1 overflow-y-auto">
          <div className="mx-auto flex max-w-[900px] flex-col items-start gap-4 px-12 pb-16 pt-14">
            <span className="flex size-12 items-center justify-center rounded-2xl border border-line bg-surface text-accent">
              <Users className="size-6" />
            </span>
            <h1 className="font-display text-[40px] font-bold leading-tight tracking-[-0.02em]">Character Sheet Maker</h1>
            <p className="max-w-[640px] text-[16px] leading-relaxed text-ink-2">
              Buat lembar karakter konsisten untuk tiap adegan dan character. Fitur ini sedang disiapkan.
            </p>
            <div className="mt-2 flex items-center gap-2.5 rounded-xl border border-line bg-paper px-4 py-3 text-sm text-ink-2">
              <Construction className="size-[18px] shrink-0" />
              Segera hadir. Halaman ini masih kosong.
            </div>
          </div>
        </main>
      </DashboardLayout>
    </div>
  )
}
