import { useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  FileText,
  Flame,
  MessageCircle,
  RefreshCw,
  Save,
  Scissors,
  ShieldCheck,
  Sparkles,
  Timer
} from 'lucide-react'
import type { VideoProduct, VideoProductScript, VideoProductScriptOptions } from '@shared/types'
import { NARRATION_FORMATS, PRODUCT_CATEGORIES } from '@shared/styles'
import { Button, Spinner, confirmDialog, cx, inputCls } from '../../components/ui'
import { Select } from '../../components/Select'
import { errorText } from '../../lib/format'
import { useApp } from '../../store/app'

const EMPTY_SCRIPT: VideoProductScript = {
  hook: '',
  problem: '',
  solution: '',
  proof: '',
  cta: ''
}

const SCRIPT_BLOCKS: { key: keyof Pick<VideoProductScript, 'hook' | 'problem' | 'solution' | 'proof' | 'cta'>; label: string; hint: string }[] = [
  { key: 'hook', label: 'Hook', hint: 'Pembuka 2–4 detik pertama yang bikin penonton berhenti scroll.' },
  { key: 'problem', label: 'Masalah', hint: 'Masalah atau kebutuhan yang dialami target pembeli.' },
  { key: 'solution', label: 'Solusi', hint: 'Cara produk menyelesaikan masalah, fokus pada keunggulan.' },
  { key: 'proof', label: 'Bukti', hint: 'Detail produk atau alasan percaya yang jujur, tanpa mengarang.' },
  { key: 'cta', label: 'CTA', hint: 'Ajakan singkat sesuai CTA yang dipilih.' }
]

const TONE_OPTIONS = ['Santai', 'Profesional', 'Storytelling', 'Lucu', 'Edukatif']

const CLAIM_PATTERNS = [
  /\b100\s*%/gi,
  /\bdijamin\b/gi,
  /\bpasti sembuh\b/gi,
  /\bmenyembuhkan\b/gi,
  /\bmengobati\b/gi,
  /\bsembuh total\b/gi,
  /\btanpa efek samping\b/gi,
  /\bmenghilangkan penyakit\b/gi,
  /\bpemutihan instan\b/gi
]

function parseScript(raw: string | null): VideoProductScript {
  if (!raw) return { ...EMPTY_SCRIPT }
  try {
    const o = JSON.parse(raw) as Partial<VideoProductScript>
    return {
      hook: typeof o.hook === 'string' ? o.hook : '',
      problem: typeof o.problem === 'string' ? o.problem : '',
      solution: typeof o.solution === 'string' ? o.solution : '',
      proof: typeof o.proof === 'string' ? o.proof : '',
      cta: typeof o.cta === 'string' ? o.cta : '',
      tone: typeof o.tone === 'string' ? o.tone : undefined,
      estimated_sec: typeof o.estimated_sec === 'number' ? o.estimated_sec : undefined
    }
  } catch {
    return { ...EMPTY_SCRIPT }
  }
}

function hasScriptContent(s: VideoProductScript): boolean {
  return SCRIPT_BLOCKS.some((b) => s[b.key].trim().length > 0)
}

function scriptText(s: VideoProductScript): string {
  return SCRIPT_BLOCKS.map((b) => s[b.key]).join(' ').trim()
}

function wordCount(text: string): number {
  return text.split(/\s+/).filter(Boolean).length
}

function claimHints(text: string): string[] {
  const found: string[] = []
  for (const pattern of CLAIM_PATTERNS) {
    for (const m of text.matchAll(pattern)) {
      const value = m[0].toLowerCase()
      if (!found.includes(value)) found.push(value)
    }
  }
  return found
}

function parsePhotos(raw: string): string[] {
  try {
    const list = JSON.parse(raw) as unknown
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

function parseBenefits(raw: string | null): string[] {
  if (!raw) return []
  try {
    const list = JSON.parse(raw) as unknown
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

function categoryName(id: string): string {
  return PRODUCT_CATEGORIES.find((c) => c.id === id)?.name ?? id
}

export function ScriptStep({
  project,
  onUpdated
}: {
  project: VideoProduct
  onUpdated: (project: VideoProduct) => void
}) {
  const toast = useApp((s) => s.toast)
  const initial = useMemo(() => parseScript(project.script_json), [project.id])
  const [script, setScript] = useState<VideoProductScript>(initial)
  const [tone, setTone] = useState(initial.tone ?? 'Santai')
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [generating, setGenerating] = useState<string | null>(null)

  const totalText = scriptText(script)
  const words = wordCount(totalText)
  const estimatedSec = words > 0 ? Math.max(1, Math.round(words / 2.4)) : 0
  const hasContent = hasScriptContent(script)
  const hints = useMemo(() => claimHints(totalText), [totalText])
  const benefits = useMemo(() => parseBenefits(project.benefits_json), [project.benefits_json])
  const photos = useMemo(() => parsePhotos(project.product_photos_json), [project.product_photos_json])
  const firstPhoto = photos[0]
  const narration = NARRATION_FORMATS.find((f) => f.id === project.narration_format)
  const styleName = project.visual_style
  const busy = saving || generating !== null

  useEffect(() => {
    // Reset ketika project yang dibuka berubah.
    const next = parseScript(project.script_json)
    setScript(next)
    setTone(next.tone ?? 'Santai')
    setDirty(false)
  }, [project.id])

  const updateBlock = (key: keyof Pick<VideoProductScript, 'hook' | 'problem' | 'solution' | 'proof' | 'cta'>, value: string): void => {
    setScript((prev) => ({ ...prev, [key]: value }))
    setDirty(true)
  }

  const saveCurrent = async (silent = false): Promise<VideoProduct | null> => {
    if (!hasContent) {
      if (!silent) toast('error', 'Naskah masih kosong.')
      return null
    }
    setSaving(true)
    try {
      const updated = await window.api.videoProduct.saveScript(project.id, { ...script, tone })
      onUpdated(updated)
      setScript(parseScript(updated.script_json))
      setDirty(false)
      if (!silent) toast('success', 'Naskah disimpan.')
      return updated
    } catch (e) {
      if (!silent) toast('error', errorText(e))
      return null
    } finally {
      setSaving(false)
    }
  }

  const generate = async (options: VideoProductScriptOptions, label: string): Promise<void> => {
    const isFull = !options.action || options.action === 'full' || options.action === 'regenerate'
    if (isFull && hasContent) {
      const ok = await confirmDialog({
        title: 'Buat ulang naskah?',
        body: 'Naskah saat ini akan ditimpa dengan hasil generate baru dari brief produk.',
        confirm: 'Buat ulang',
        danger: true
      })
      if (!ok) return
    }
    if (!isFull && dirty && hasContent) {
      const saved = await saveCurrent(true)
      if (!saved) return
    }
    setGenerating(label)
    try {
      const updated = await window.api.videoProduct.generateScript(project.id, options)
      const next = parseScript(updated.script_json)
      setScript(next)
      setTone(next.tone ?? tone)
      setDirty(false)
      onUpdated(updated)
      toast('success', `Naskah siap (${label.toLowerCase()}).`)
    } catch (e) {
      toast('error', errorText(e))
    } finally {
      setGenerating(null)
    }
  }

  const nextStep = async (): Promise<void> => {
    if (!hasContent) {
      toast('error', 'Buat atau isi naskah dulu.')
      return
    }
    const saved = await saveCurrent(true)
    if (!saved) return
    toast('info', 'Naskah tersimpan. Step Storyboard akan dibangun di fase berikutnya.')
  }

  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[290px_minmax(0,1fr)] xl:grid-cols-[300px_minmax(0,1fr)_300px]">
      {/* Kiri: Brief */}
      <aside className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5 lg:sticky lg:top-4">
        <div className="flex items-center gap-2">
          <span className="flex size-6 items-center justify-center rounded-full bg-ink text-xs font-bold text-paper">1</span>
          <h2 className="text-[16px] font-semibold">Brief Produk</h2>
        </div>
        {firstPhoto && (
          <div className="aspect-video overflow-hidden rounded-xl border border-line bg-paper">
            <img
              src={`studio://vprod/${project.id}/product-photos/${firstPhoto}?v=${project.updated_at}`}
              alt={project.name}
              className="size-full object-cover"
            />
          </div>
        )}
        <div className="flex flex-col gap-1">
          <p className="text-[15px] font-semibold leading-snug">{project.name}</p>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-full border border-line-2 bg-sand px-2.5 py-[3px] text-[11px] font-semibold">
              {categoryName(project.category)}
            </span>
            <span className="rounded-full border border-line-2 bg-sand px-2.5 py-[3px] text-[11px] font-semibold">
              {project.format} · {project.duration_sec}s
            </span>
          </div>
          {project.price && <p className="mt-1 text-[13px] font-semibold text-accent">{project.price}</p>}
        </div>
        <div className="flex flex-col gap-1 border-t border-line pt-3 text-[12px]">
          <span className="font-semibold uppercase tracking-wide text-muted">Format</span>
          <span>{narration?.name ?? project.narration_format}</span>
          <span className="text-muted">{narration?.description}</span>
        </div>
        <div className="flex flex-col gap-1 border-t border-line pt-3 text-[12px]">
          <span className="font-semibold uppercase tracking-wide text-muted">Gaya visual</span>
          <span className="capitalize">{styleName.replace(/-/g, ' ')}</span>
        </div>
        {benefits.length > 0 && (
          <div className="flex flex-col gap-1 border-t border-line pt-3 text-[12px]">
            <span className="font-semibold uppercase tracking-wide text-muted">Keunggulan</span>
            <ul className="list-disc space-y-1 pl-4 text-ink-2">
              {benefits.map((b, i) => (
                <li key={i}>{b}</li>
              ))}
            </ul>
          </div>
        )}
        {project.problem && (
          <div className="flex flex-col gap-1 border-t border-line pt-3 text-[12px]">
            <span className="font-semibold uppercase tracking-wide text-muted">Masalah</span>
            <p className="text-ink-2">{project.problem}</p>
          </div>
        )}
        {project.target_audience && (
          <div className="flex flex-col gap-1 border-t border-line pt-3 text-[12px]">
            <span className="font-semibold uppercase tracking-wide text-muted">Target</span>
            <p className="text-ink-2">{project.target_audience}</p>
          </div>
        )}
        <div className="flex flex-col gap-1 border-t border-line pt-3 text-[12px]">
          <span className="font-semibold uppercase tracking-wide text-muted">CTA</span>
          <p className="font-medium">{project.cta}</p>
        </div>
      </aside>

      {/* Tengah: Naskah */}
      <section className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2">
            <span className="flex size-6 items-center justify-center rounded-full bg-ink text-xs font-bold text-paper">2</span>
            <h2 className="text-[17px] font-semibold">Naskah</h2>
          </div>
          <div className="flex-1" />
          {hasContent && (
            <span className="text-[12px] text-muted">
              {words} kata · ±{estimatedSec} detik (target {project.duration_sec} detik)
            </span>
          )}
          {dirty && <span className="rounded-full bg-sun px-2.5 py-[3px] text-[11px] font-semibold text-sun-ink">Belum disimpan</span>}
        </div>

        {generating ? (
          <div className="flex min-h-[360px] flex-col items-center justify-center gap-3 rounded-2xl border border-line bg-surface p-8 text-center">
            <Spinner className="size-6" />
            <div>
              <p className="text-[15px] font-semibold">{generating}…</p>
              <p className="mt-1 text-[12px] text-muted">Model sedang menyusun naskah dari brief produk. Jangan tutup halaman ini.</p>
            </div>
          </div>
        ) : !hasContent ? (
          <div className="flex min-h-[360px] flex-col items-center justify-center gap-4 rounded-2xl border border-dashed border-line-2 bg-paper px-6 text-center">
            <span className="flex size-12 items-center justify-center rounded-2xl border border-line bg-surface text-ink-2">
              <FileText className="size-6" />
            </span>
            <div>
              <p className="text-[15px] font-semibold">Belum ada naskah</p>
              <p className="mx-auto mt-1 max-w-[360px] text-[12.5px] leading-relaxed text-muted">
                Buat naskah iklan lima blok dari brief produk, lalu edit bagian mana pun sebelum lanjut ke storyboard.
              </p>
            </div>
            <Button
              variant="primary"
              icon={<Sparkles className="size-4" />}
              loading={generating !== null}
              onClick={() => void generate({ action: 'full' }, 'Menyusun naskah')}
            >
              Buat naskah
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {SCRIPT_BLOCKS.map((block, index) => {
              const value = script[block.key]
              const count = wordCount(value)
              return (
                <div key={block.key} className="rounded-2xl border border-line bg-surface p-4">
                  <div className="mb-2 flex items-start gap-2">
                    <span className="mt-[2px] flex size-5 shrink-0 items-center justify-center rounded-full bg-sand text-[11px] font-bold text-ink-2">
                      {index + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <label htmlFor={`script-${block.key}`} className="text-[14px] font-semibold">
                        {block.label}
                      </label>
                      <p className="text-[11.5px] leading-snug text-muted">{block.hint}</p>
                    </div>
                    <span className="shrink-0 text-[11px] text-muted">{count} kata</span>
                  </div>
                  <textarea
                    id={`script-${block.key}`}
                    value={value}
                    onChange={(e) => updateBlock(block.key, e.target.value)}
                    rows={block.key === 'hook' || block.key === 'cta' ? 2 : 3}
                    placeholder={`Tulis ${block.label.toLowerCase()} di sini…`}
                    className={cx(inputCls, 'resize-y py-2.5 text-[14px] leading-relaxed')}
                  />
                </div>
              )
            })}
            {hints.length > 0 && (
              <div className="flex items-start gap-2.5 rounded-2xl border border-sun/60 bg-paper px-4 py-3 text-[12px] leading-relaxed text-sun-ink">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                <div>
                  <p className="font-semibold">Kalimat yang perlu dicek: {hints.map((h) => `"${h}"`).join(', ')}</p>
                  <p className="mt-0.5">
                    Ini hanya pengingat, bukan validasi otomatis. Pastikan klaim sesuai bukti produk dan tidak menjanjikan
                    hasil medis/berlebihan.
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-4">
          <p className="text-[12px] text-muted">
            {dirty ? 'Ada perubahan naskah yang belum disimpan.' : hasContent ? 'Naskah tersimpan di project ini.' : 'Naskah belum dibuat.'}
          </p>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              icon={<Save className="size-4" />}
              loading={saving}
              disabled={!hasContent || generating !== null || !dirty}
              onClick={() => void saveCurrent()}
            >
              Simpan naskah
            </Button>
            <Button
              variant="primary"
              icon={<ArrowRight className="size-4" />}
              disabled={!hasContent || busy}
              onClick={() => void nextStep()}
            >
              Lanjut ke storyboard
            </Button>
          </div>
        </div>
      </section>

      {/* Kanan: Opsi naskah */}
      <aside className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-5 xl:sticky xl:top-4">
        <div className="flex items-center gap-2">
          <span className="flex size-6 items-center justify-center rounded-full bg-ink text-xs font-bold text-paper">3</span>
          <h2 className="text-[16px] font-semibold">Opsi Naskah</h2>
        </div>

        <Button
          variant="primary"
          icon={<Sparkles className="size-4" />}
          loading={generating === 'Menyusun naskah' || generating === 'Membuat ulang naskah'}
          disabled={busy && !generating}
          onClick={() =>
            void generate(
              { action: hasContent ? 'regenerate' : 'full' },
              hasContent ? 'Membuat ulang naskah' : 'Menyusun naskah'
            )
          }
          className="w-full"
        >
          {hasContent ? 'Buat ulang naskah' : 'Buat naskah'}
        </Button>

        <div className="flex flex-col gap-2 border-t border-line pt-4">
          <p className="text-[12px] font-semibold uppercase tracking-wide text-muted">Perbaiki cepat</p>
          <Button
            variant="secondary"
            size="sm"
            icon={<RefreshCw className="size-4" />}
            disabled={!hasContent || busy}
            onClick={() => void generate({ action: 'hook' }, 'Membuat ulang hook')}
            className="w-full justify-start"
          >
            Buat ulang hook
          </Button>
          <Button
            variant="secondary"
            size="sm"
            icon={<MessageCircle className="size-4" />}
            disabled={!hasContent || busy}
            onClick={() => void generate({ action: 'soft' }, 'Melembutkan penjualan')}
            className="w-full justify-start"
          >
            Lebih soft selling
          </Button>
          <Button
            variant="secondary"
            size="sm"
            icon={<Flame className="size-4" />}
            disabled={!hasContent || busy}
            onClick={() => void generate({ action: 'hard' }, 'Membuat lebih hard selling')}
            className="w-full justify-start"
          >
            Lebih hard selling
          </Button>
          <Button
            variant="secondary"
            size="sm"
            icon={<Scissors className="size-4" />}
            disabled={!hasContent || busy}
            onClick={() => void generate({ action: 'short' }, 'Memadatkan naskah')}
            className="w-full justify-start"
          >
            Lebih singkat
          </Button>
          <Button
            variant="secondary"
            size="sm"
            icon={<Timer className="size-4" />}
            disabled={!hasContent || busy}
            onClick={() => void generate({ action: 'urgency' }, 'Menambah urgency')}
            className="w-full justify-start"
          >
            Tambah urgency
          </Button>
          <Button
            variant="secondary"
            size="sm"
            icon={<ShieldCheck className="size-4" />}
            disabled={busy}
            onClick={() => void generate({ action: 'no-medical' }, 'Menghindari klaim medis')}
            className="w-full justify-start"
          >
            Hindari klaim medis
          </Button>
        </div>

        <div className="flex flex-col gap-2 border-t border-line pt-4">
          <p className="text-[12px] font-semibold uppercase tracking-wide text-muted">Gaya bahasa</p>
          <Select
            label="Gaya bahasa naskah"
            value={tone}
            onChange={setTone}
            options={TONE_OPTIONS.map((t) => ({ value: t, label: t }))}
          />
          <Button
            variant="secondary"
            size="sm"
            disabled={busy}
            onClick={() => void generate({ action: 'tone', tone }, 'Mengubah gaya bahasa')}
            className="w-full"
          >
            Ubah gaya
          </Button>
        </div>

        <p className="border-t border-line pt-3 text-[11px] leading-relaxed text-muted">
          Opsi di atas menimpa naskah saat ini. Simpan editan penting dulu. Hasil AI bisa keliru; cek klaim sebelum video
          dipublikasikan.
        </p>
      </aside>
    </div>
  )
}
