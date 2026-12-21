import { Construction, ShoppingBag } from 'lucide-react'
import { AppHeader } from '../components/AppHeader'
import { DashboardLayout } from '../components/DashboardLayout'

/** Video Product — halaman kosong; alurnya dibangun di Fase 2. */
export function Product() {
  return (
    <div className="flex h-full flex-col">
      <AppHeader active="home" />
      <DashboardLayout section="product">
        <main className="scroll-thin flex-1 overflow-y-auto">
          <div className="mx-auto flex max-w-[900px] flex-col items-start gap-4 px-12 pb-16 pt-14">
            <span className="flex size-12 items-center justify-center rounded-2xl border border-line bg-surface text-accent">
              <ShoppingBag className="size-6" />
            </span>
            <h1 className="font-display text-[40px] font-bold leading-tight tracking-[-0.02em]">Video Product</h1>
            <p className="max-w-[640px] text-[16px] leading-relaxed text-ink-2">
              Video pendek untuk jualan produk dari foto produk yang kamu siapkan sendiri — tidak ada copy-paste link. Foto
              produk diunggah (atau dibuat), lalu disusun jadi video dengan naskah iklan, suara, dan caption.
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
