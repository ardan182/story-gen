import { useEffect, useMemo, useState } from 'react'
import { Plus, Search } from 'lucide-react'
import type { PresenterAsset } from '@shared/types'
import { VOICE_CHARACTERISTICS } from '@shared/styles'
import { Select } from './Select'
import { Button, Modal, Spinner, cx, inputCls } from './ui'
import { errorText } from '../lib/format'
import { useApp } from '../store/app'

function voiceName(id: string | null): string {
  if (!id) return 'Tanpa catatan suara'
  return VOICE_CHARACTERISTICS.find((v) => v.id === id)?.name ?? id
}

function sheetUrl(asset: PresenterAsset): string {
  return `studio://presenterlib/${asset.id}/${asset.sheet_path}?v=${asset.updated_at}`
}

function portraitUrl(asset: PresenterAsset): string | null {
  return asset.portrait_path
    ? `studio://presenterlib/${asset.id}/${asset.portrait_path}?v=${asset.updated_at}`
    : null
}

export function PresenterPicker({
  open,
  onClose,
  onSelect
}: {
  open: boolean
  onClose: () => void
  onSelect: (asset: PresenterAsset) => void
}) {
  const toast = useApp((s) => s.toast)
  const go = useApp((s) => s.go)
  const [assets, setAssets] = useState<PresenterAsset[]>([])
  const [loading, setLoading] = useState(false)
  const [query, setQuery] = useState('')
  const [voiceFilter, setVoiceFilter] = useState('all')

  useEffect(() => {
    if (!open) return
    setQuery('')
    setVoiceFilter('all')
    setLoading(true)
    window.api.presenterAssets
      .list()
      .then(setAssets)
      .catch((e) => toast('error', errorText(e)))
      .finally(() => setLoading(false))
  }, [open])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return assets.filter(
      (a) =>
        (voiceFilter === 'all' || (a.voice_note ?? '') === voiceFilter) &&
        (!q || a.name.toLowerCase().includes(q))
    )
  }, [assets, query, voiceFilter])

  return (
    <Modal open={open} onClose={onClose} title="Pilih presenter" width={920}>
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari nama presenter"
              aria-label="Cari nama presenter"
              className={cx(inputCls, 'h-10 pl-9')}
            />
          </div>
          <div className="w-[220px] shrink-0">
            <Select
              label="Filter karakteristik suara"
              value={voiceFilter}
              onChange={setVoiceFilter}
              options={[
                { value: 'all', label: 'Semua suara' },
                { value: '', label: 'Tanpa catatan suara' },
                ...VOICE_CHARACTERISTICS.map((v) => ({ value: v.id, label: v.name }))
              ]}
              size="sm"
              className="h-10"
            />
          </div>
        </div>

        {loading ? (
          <div className="flex min-h-[220px] items-center justify-center gap-2 text-sm text-muted">
            <Spinner /> Memuat Asset Presenter…
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex min-h-[220px] flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-line-2 px-6 py-10 text-center text-sm text-muted">
            <p>
              {assets.length === 0
                ? 'Belum ada Asset Presenter. Buat sheet presenter dulu di menu Asset Presenter.'
                : 'Tidak ada presenter yang cocok dengan pencarian atau filter suara.'}
            </p>
            {assets.length === 0 && (
              <Button
                variant="secondary"
                onClick={() => {
                  onClose()
                  go({ name: 'presenter' })
                }}
              >
                Buka Asset Presenter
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
                <div className="relative aspect-video w-full overflow-hidden border-b border-line bg-paper">
                  <img
                    src={sheetUrl(a)}
                    alt={a.name}
                    className="size-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                  />
                  {portraitUrl(a) && (
                    <img
                      src={portraitUrl(a) ?? ''}
                      alt=""
                      className="absolute bottom-2 right-2 size-12 rounded-xl border-2 border-surface object-cover shadow-ink"
                    />
                  )}
                </div>
                <div className="flex flex-col gap-1 px-3 py-2.5">
                  <span className="line-clamp-2 text-[14px] font-semibold leading-snug">{a.name}</span>
                  <span className="text-[11px] text-muted">{voiceName(a.voice_note)}</span>
                </div>
              </button>
            ))}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[12px] text-muted">Pilih presenter untuk dipakai di video ini.</p>
          <Button
            variant="ghost"
            size="sm"
            icon={<Plus className="size-4" />}
            onClick={() => {
              onClose()
              go({ name: 'presenter' })
            }}
          >
            Buat presenter baru
          </Button>
        </div>
      </div>
    </Modal>
  )
}
