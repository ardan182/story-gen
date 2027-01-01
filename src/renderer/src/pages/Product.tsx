import { useState } from 'react'
import { Construction, Image as ImageIcon, ShoppingBag } from 'lucide-react'
import type { BackgroundAsset } from '@shared/types'
import { AppHeader } from '../components/AppHeader'
import { DashboardLayout } from '../components/DashboardLayout'
import { BackgroundPicker } from '../components/BackgroundPicker'
import { Button } from '../components/ui'

/** Video Product — halaman awal; modul background sudah tersedia untuk diuji. */
export function Product() {
  const [pickerOpen, setPickerOpen] = useState(false)
  const [background, setBackground] = useState<BackgroundAsset | null>(null)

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

            <section className="mt-2 flex w-full max-w-[640px] flex-col gap-4 rounded-2xl border border-line bg-surface p-5">
              <div className="flex items-center gap-2">
                <ImageIcon className="size-5 text-ink-2" />
                <h2 className="text-[17px] font-semibold">Background video</h2>
              </div>
              <p className="text-[13px] leading-relaxed text-ink-2">
                Pilih latar dari template bawaan atau upload background sendiri. Background yang sudah diupload tersimpan di
                Background saya dan bisa dipakai ulang.
              </p>
              {background ? (
                <div className="flex items-center gap-4 rounded-xl border border-line bg-paper p-3">
                  <img
                    src={`studio://bglib/${background.file_path}?v=${background.updated_at}`}
                    alt={background.name}
                    className="h-20 w-32 shrink-0 rounded-lg border border-line object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{background.name}</p>
                    <p className="text-[12px] text-muted">Background terpilih</p>
                  </div>
                  <Button size="sm" variant="secondary" onClick={() => setPickerOpen(true)}>
                    Ganti
                  </Button>
                </div>
              ) : (
                <Button
                  variant="primary"
                  icon={<ImageIcon className="size-4" />}
                  onClick={() => setPickerOpen(true)}
                  className="self-start"
                >
                  Pilih background
                </Button>
              )}
            </section>

            <div className="mt-2 flex items-center gap-2.5 rounded-xl border border-line bg-paper px-4 py-3 text-sm text-ink-2">
              <Construction className="size-[18px] shrink-0" />
              Alur lengkap Video Product (Produk → Naskah → Storyboard → Editor → Render) menyusul di fase berikutnya.
            </div>
          </div>
        </main>
      </DashboardLayout>

      <BackgroundPicker
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        selectedId={background?.id}
        onSelect={(asset) => setBackground(asset)}
      />
    </div>
  )
}
