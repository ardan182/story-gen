import { useEffect, useRef, useState } from 'react'
import { Copy, Download, FolderOpen, Play, RefreshCw } from 'lucide-react'
import type { VideoProduct, VideoProductRenderOptions } from '@shared/types'
import { Button, Modal, Segmented, confirmDialog, cx, inputCls } from '../../components/ui'
import { errorText } from '../../lib/format'
import { useApp } from '../../store/app'

function slug(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'video'
}

function defaultName(project: VideoProduct): string {
  return project.output_path || `${slug(project.name)}-angle-01.mp4`
}

function sceneCount(raw: string | null): number {
  if (!raw) return 0
  try {
    const obj = JSON.parse(raw) as { scenes?: unknown[] }
    return Array.isArray(obj.scenes) ? obj.scenes.length : 0
  } catch {
    return 0
  }
}

function outputUrl(project: VideoProduct): string | null {
  if (!project.output_path) return null
  return `studio://vprod/${project.id}/${encodeURIComponent(project.output_path)}?v=${project.updated_at}`
}

export function RenderModal({
  open,
  onClose,
  project,
  onUpdated
}: {
  open: boolean
  onClose: () => void
  project: VideoProduct
  onUpdated: (project: VideoProduct) => void
}) {
  const toast = useApp((s) => s.toast)
  const go = useApp((s) => s.go)
  const [resolution, setResolution] = useState<'720' | '1080'>('1080')
  const [fps, setFps] = useState<'24' | '30'>('30')
  const [fileName, setFileName] = useState('')
  const [rendering, setRendering] = useState(false)
  const [progress, setProgress] = useState(0)
  const [message, setMessage] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const requestRef = useRef<string | null>(null)
  const [narratorOn, setNarratorOn] = useState(true)

  useEffect(() => {
    if (!open) return
    setResolution('1080')
    setFps('30')
    setFileName(defaultName(project))
    setRendering(false)
    setProgress(0)
    setMessage('')
    setError(null)
    requestRef.current = null
    window.api.videoProduct
      .getEditor(project.id)
      .then((s) => setNarratorOn(s.narrator_enabled))
      .catch(() => setNarratorOn(true))
  }, [open, project.id])

  useEffect(() => {
    if (!open) return
    const off = window.api.on.videoProductRender((e) => {
      if (!requestRef.current || e.requestId !== requestRef.current) return
      setProgress(e.progress)
      setMessage(e.message)
    })
    return off
  }, [open])

  const startRender = async (): Promise<void> => {
    if (rendering) return
    if (sceneCount(project.scenes_json) === 0) {
      toast('error', 'Buat storyboard dulu sebelum render.')
      return
    }
    try {
      const editor = await window.api.videoProduct.getEditor(project.id)
      setNarratorOn(editor.narrator_enabled)
      if (editor.narrator_enabled) {
        const ok = await confirmDialog({
          title: 'Mulai render MP4?',
          body: 'Render akan memanggil Gemini TTS untuk narasi suara dan memproses video dengan FFmpeg. Narasi memakai kredit provider TTS.',
          confirm: 'Render',
          danger: false
        })
        if (!ok) return
      }
    } catch (e) {
      toast('error', errorText(e))
      return
    }
    const requestId = `${Date.now()}-${Math.random().toString(36).slice(2)}`
    requestRef.current = requestId
    setRendering(true)
    setError(null)
    setProgress(0.01)
    setMessage('Menyiapkan render…')
    try {
      const opts: VideoProductRenderOptions = {
        resolution: Number(resolution) as 720 | 1080,
        fps: Number(fps) as 24 | 30,
        fileName: fileName.trim() || undefined
      }
      const updated = await window.api.videoProduct.render(project.id, opts, requestId)
      onUpdated(updated)
      setProgress(1)
      setMessage('Render MP4 selesai.')
      toast('success', 'Render MP4 selesai.')
    } catch (e) {
      const msg = errorText(e)
      setError(msg)
      toast('error', msg)
    } finally {
      setRendering(false)
    }
  }

  const openOutput = async (): Promise<void> => {
    try {
      await window.api.videoProduct.openOutput(project.id)
    } catch (e) {
      toast('error', errorText(e))
    }
  }

  const openFolder = async (): Promise<void> => {
    try {
      await window.api.videoProduct.openOutputFolder(project.id)
    } catch (e) {
      toast('error', errorText(e))
    }
  }

  const download = async (): Promise<void> => {
    setBusy('download')
    try {
      await window.api.videoProduct.downloadOutput(project.id)
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setBusy(null)
    }
  }

  const duplicate = async (): Promise<void> => {
    setBusy('duplicate')
    try {
      const copy = await window.api.videoProduct.duplicate(project.id)
      toast('success', `Versi baru dibuat: "${copy.name}"`)
      onClose()
      go({ name: 'videoproduct', id: copy.id })
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setBusy(null)
    }
  }

  const url = outputUrl(project)
  const hasOutput = !!project.output_path

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!rendering) onClose()
      }}
      title="Render Video Product"
      width={640}
    >
      <div className="flex flex-col gap-4">
        {url && hasOutput && (
          <div className="overflow-hidden rounded-xl border border-line bg-black">
            <video
              key={`${project.output_path}-${project.updated_at}`}
              src={url}
              controls
              className="mx-auto max-h-[42vh] w-full object-contain"
            />
          </div>
        )}

        {rendering && (
          <div className="flex flex-col gap-2 rounded-xl border border-line bg-paper p-4">
            <div className="flex items-center justify-between gap-3">
              <span className="text-[13px] font-semibold">{message || 'Merender video…'}</span>
              <span className="font-mono text-[12px] text-ink-2">{Math.round(progress * 100)}%</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-sand">
              <div
                className="h-full rounded-full bg-ink transition-all duration-300"
                style={{ width: `${Math.max(2, Math.round(progress * 100))}%` }}
              />
            </div>
            <p className="text-[11px] text-muted">
              Jangan tutup aplikasi atau panel ini sampai render selesai.
            </p>
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-[12px] leading-relaxed text-red-700">
            {error}
          </div>
        )}

        {hasOutput && !rendering && (
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" size="sm" icon={<Play className="size-4" />} onClick={() => void openOutput()}>
              Putar video
            </Button>
            <Button variant="secondary" size="sm" icon={<FolderOpen className="size-4" />} onClick={() => void openFolder()}>
              Buka folder
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon={<Download className="size-4" />}
              loading={busy === 'download'}
              onClick={() => void download()}
            >
              Unduh MP4
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon={<Copy className="size-4" />}
              loading={busy === 'duplicate'}
              onClick={() => void duplicate()}
            >
              Buat versi lain
            </Button>
          </div>
        )}

        {!rendering && (
          <>
            <div className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5">
                <span className="text-[12px] font-semibold">Resolusi</span>
                <Segmented<'720' | '1080'>
                  value={resolution}
                  onChange={setResolution}
                  options={[
                    { id: '720', label: '720p' },
                    { id: '1080', label: '1080p' }
                  ]}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="text-[12px] font-semibold">FPS</span>
                <Segmented<'24' | '30'>
                  value={fps}
                  onChange={setFps}
                  options={[
                    { id: '24', label: '24 fps' },
                    { id: '30', label: '30 fps' }
                  ]}
                />
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-[12px] font-semibold">Nama file MP4</span>
              <input
                value={fileName}
                onChange={(e) => setFileName(e.target.value)}
                placeholder="nama-produk-angle-01.mp4"
                className={cx(inputCls, 'h-10')}
              />
              <span className="text-[11px] text-muted">
                Output disimpan di folder project. Default: nama-produk-angle-01.mp4.
              </span>
            </div>
            <div className="rounded-xl border border-line bg-paper px-4 py-3 text-[12px] leading-relaxed text-ink-2">
              <p>
                {project.format} · {project.duration_sec} detik · {sceneCount(project.scenes_json)} scene
              </p>
              <p className="mt-0.5 text-muted">
                Narasi AI {narratorOn ? 'aktif (memakai Gemini TTS)' : 'nonaktif'} · caption/overlay/CTA mengikuti
                pengaturan Editor.
              </p>
            </div>
            <div className="flex justify-end gap-2 border-t border-line pt-4">
              <Button variant="ghost" onClick={onClose}>
                Tutup
              </Button>
              <Button
                variant="primary"
                icon={<RefreshCw className="size-4" />}
                loading={rendering}
                onClick={() => void startRender()}
              >
                {hasOutput ? 'Render ulang' : 'Render MP4'}
              </Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  )
}
