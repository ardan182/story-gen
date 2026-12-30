import { useEffect, useState } from 'react'
import { Button, Modal, inputCls } from './ui'
import { errorText } from '../lib/format'
import type { LibraryUnit } from '../lib/library'
import { useApp } from '../store/app'

export function RenameSeriesModal({
  unit,
  onClose,
  onSaved
}: {
  unit: Pick<LibraryUnit, 'id' | 'title'> | null
  onClose: () => void
  onSaved: () => void
}) {
  const toast = useApp((s) => s.toast)
  const [name, setName] = useState('')
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    setName(unit?.title ?? '')
  }, [unit?.id, unit?.title])

  const save = async (): Promise<void> => {
    if (!unit) return
    const clean = name.trim()
    if (!clean) {
      toast('error', 'Isi judul seriesnya dulu.')
      return
    }
    setSaving(true)
    try {
      await window.api.series.rename(unit.id, clean)
      toast('success', 'Judul series diperbarui.')
      onSaved()
      onClose()
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal open={unit !== null} onClose={onClose} title="Ganti nama series" width={460}>
      <div className="flex flex-col gap-4">
        <input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && void save()}
          placeholder="Judul series"
          maxLength={120}
          className={inputCls}
        />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Batal
          </Button>
          <Button variant="primary" loading={saving} onClick={() => void save()}>
            Simpan
          </Button>
        </div>
      </div>
    </Modal>
  )
}
