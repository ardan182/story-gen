import { useEffect, useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import type { ProductAsset } from '@shared/types'
import { PRODUCT_CATEGORIES } from '@shared/styles'
import { Select } from './Select'
import { Button, Modal, Spinner, cx, inputCls } from './ui'
import { errorText } from '../lib/format'
import { useApp } from '../store/app'

function categoryName(id: string): string {
  return PRODUCT_CATEGORIES.find((c) => c.id === id)?.name ?? id
}

function sheetUrl(asset: ProductAsset): string {
  return `studio://prodlib/${asset.id}/${asset.sheet_path}?v=${asset.updated_at}`
}

export function ProductPicker({
  open,
  onClose,
  onSelect
}: {
  open: boolean
  onClose: () => void
  onSelect: (asset: ProductAsset) => void
}) {
  const toast = useApp((s) => s.toast)
  const go = useApp((s) => s.go)
  const [assets, setAssets] = useState<ProductAsset[]>([])
  const [loading, setLoading] = useState(false)
  const [query, setQuery] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('all')

  useEffect(() => {
    if (!open) return
    setQuery('')
    setCategoryFilter('all')
    setLoading(true)
    window.api.productAssets
      .list()
      .then(setAssets)
      .catch((e) => toast('error', errorText(e)))
      .finally(() => setLoading(false))
  }, [open])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return assets.filter(
      (a) =>
        (categoryFilter === 'all' || a.category === categoryFilter) &&
        (!q || a.name.toLowerCase().includes(q))
    )
  }, [assets, query, categoryFilter])

  return (
    <Modal open={open} onClose={onClose} title="Ambil dari Asset Produk" width={920}>
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari nama produk"
              aria-label="Cari nama produk"
              className={cx(inputCls, 'h-10 pl-9')}
            />
          </div>
          <div className="w-[220px] shrink-0">
            <Select
              label="Filter kategori produk"
              value={categoryFilter}
              onChange={setCategoryFilter}
              options={[
                { value: 'all', label: 'Semua kategori' },
                ...PRODUCT_CATEGORIES.map((c) => ({ value: c.id, label: c.name }))
              ]}
              size="sm"
              className="h-10"
            />
          </div>
        </div>

        {loading ? (
          <div className="flex min-h-[220px] items-center justify-center gap-2 text-sm text-muted">
            <Spinner /> Memuat Asset Produk…
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex min-h-[220px] flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-line-2 px-6 py-10 text-center text-sm text-muted">
            <p>
              {assets.length === 0
                ? 'Belum ada Asset Produk. Buat sheet produk dulu di menu Product Sheet Maker.'
                : 'Tidak ada asset yang cocok dengan pencarian atau filter kategori.'}
            </p>
            {assets.length === 0 && (
              <Button
                variant="secondary"
                onClick={() => {
                  onClose()
                  go({ name: 'productsheet' })
                }}
              >
                Buka Product Sheet Maker
              </Button>
            )}
          </div>
        ) : (
          <div className="grid max-h-[58vh] grid-cols-3 gap-4 overflow-y-auto pr-1 scroll-thin">
            {filtered.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => {
                  onSelect(a)
                  onClose()
                }}
                className="group flex flex-col overflow-hidden rounded-2xl border border-line bg-surface text-left transition-shadow hover:shadow-ink-md"
              >
                <div className="aspect-video w-full overflow-hidden border-b border-line bg-paper">
                  <img
                    src={sheetUrl(a)}
                    alt={a.name}
                    className="size-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                  />
                </div>
                <div className="flex flex-col gap-1 px-3 py-2.5">
                  <span className="line-clamp-2 text-[14px] font-semibold leading-snug">{a.name}</span>
                  <span className="text-[11px] text-muted">{categoryName(a.category)}</span>
                </div>
              </button>
            ))}
          </div>
        )}
        <p className="text-[12px] text-muted">Pilih produk untuk menyalin foto sumbernya ke video ini.</p>
      </div>
    </Modal>
  )
}
