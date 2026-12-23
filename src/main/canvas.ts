import { WebSocketServer, type WebSocket } from 'ws'
import { EVENTS } from '@shared/api'
import { BrowserWindow } from 'electron'
import { sleep } from './services/http'

/**
 * Bridge to the "Mesin Video Gen" Chrome extension, which calls `window.bqCanvas` inside the
 * Gemini Canvas app. The desktop process never talks to Google: the open browser tab does.
 *
 * Port 47700 is ours. 47613 belongs to another product that may run on the same machine.
 */
const BRIDGE_PORT = 47700
const PROTOCOL = 1
const REQUEST_TIMEOUT_MS = 6 * 60 * 1000

type Mode = 'image' | 'text' | 'openTab'

interface Pending {
  resolve: (value: unknown) => void
  reject: (error: Error) => void
  timer: NodeJS.Timeout
}

export interface CanvasStatus {
  connected: boolean
  extensionVersion: string | null
  since: number | null
  /** Whether the open Canvas app forwards character sheets to Gemini (app v6+). */
  refs: boolean | null
}

let server: WebSocketServer | null = null
let client: WebSocket | null = null
let clientVersion: string | null = null
let clientRefs: boolean | null = null
let connectedSince: number | null = null
let nextId = 1
const pending = new Map<number, Pending>()

function status(): CanvasStatus {
  return {
    connected: client !== null && client.readyState === 1,
    extensionVersion: clientVersion,
    since: connectedSince,
    refs: clientRefs
  }
}

function broadcastStatus(): void {
  for (const w of BrowserWindow.getAllWindows()) {
    if (!w.isDestroyed()) w.webContents.send(EVENTS.canvas, status())
  }
}

function rejectAllPending(reason: string): void {
  for (const [, p] of pending) {
    clearTimeout(p.timer)
    p.reject(new Error(reason))
  }
  pending.clear()
}

/** Only a browser extension may talk to this port; a web page cannot forge the Origin header. */
function originAllowed(origin: string | undefined): boolean {
  return typeof origin === 'string' && origin.startsWith('chrome-extension://')
}

function handleMessage(raw: string): void {
  let msg: Record<string, unknown>
  try {
    msg = JSON.parse(raw) as Record<string, unknown>
  } catch {
    return
  }
  if (msg.type === 'ping') {
    client?.send(JSON.stringify({ type: 'pong' }))
    return
  }
  if (msg.type === 'hello') {
    clientVersion = typeof msg.version === 'string' ? msg.version : null
    clientRefs = typeof msg.refs === 'boolean' ? msg.refs : null
    connectedSince = Date.now()
    broadcastStatus()
    return
  }
  if (msg.type === 'result' && typeof msg.id === 'number') {
    const p = pending.get(msg.id)
    if (!p) return
    pending.delete(msg.id)
    clearTimeout(p.timer)
    if (msg.ok === true) p.resolve(msg.data)
    else p.reject(new Error(typeof msg.error === 'string' ? msg.error : 'Canvas menolak permintaan'))
  }
}

export function startCanvasBridge(): void {
  if (server) return
  server = new WebSocketServer({
    host: '127.0.0.1',
    port: BRIDGE_PORT,
    // Reference images travel through the bridge as base64. Up to five characters send a portrait and a
    // sheet each, so the 16 MB default was not enough (references are downscaled in generation.ts too).
    maxPayload: 64 * 1024 * 1024,
    verifyClient: (info, done) => {
      if (!originAllowed(info.origin)) {
        done(false, 403, 'Origin bukan ekstensi Chrome')
        return
      }
      done(true)
    }
  })

  server.on('connection', (socket: WebSocket) => {
    client = socket
    socket.on('message', (data) => handleMessage(String(data)))
    socket.on('close', () => {
      if (client === socket) {
        client = null
        clientVersion = null
        clientRefs = null
        connectedSince = null
        rejectAllPending('Sambungan ke ekstensi Canvas terputus')
        broadcastStatus()
      }
    })
    socket.on('error', () => socket.close())
    socket.send(JSON.stringify({ type: 'welcome', protocol: PROTOCOL }))
  })

  server.on('error', (err: NodeJS.ErrnoException) => {
    // A second copy of the app already listening is not fatal: the status just stays disconnected.
    if (err.code !== 'EADDRINUSE') console.error('[canvas] gagal membuka port bridge:', err.message)
  })
}

export function stopCanvasBridge(): void {
  rejectAllPending('Aplikasi ditutup')
  client?.close()
  client = null
  connectedSince = null
  server?.close()
  server = null
}

export function canvasStatus(): CanvasStatus {
  return status()
}

/** Sends one request to the extension and waits for its answer. */
function request<T>(
  mode: Mode,
  payload: Record<string, unknown> = {},
  timeoutMs = REQUEST_TIMEOUT_MS,
  signal?: AbortSignal
): Promise<T> {
  const socket = client
  if (!socket || socket.readyState !== 1) {
    return Promise.reject(
      new Error(
        'Ekstensi "Mesin Video Gen" belum tersambung. Buka Chrome dengan tab app Canvas Gemini, lalu sambungkan ekstensinya.'
      )
    )
  }
  if (signal?.aborted) return Promise.reject(new Error('Dibatalkan'))
  const id = nextId++
  return new Promise<T>((resolve, reject) => {
    const onAbort = (): void => {
      pending.delete(id)
      clearTimeout(timer)
      reject(new Error('Dibatalkan'))
    }
    const timer = setTimeout(() => {
      pending.delete(id)
      signal?.removeEventListener('abort', onAbort)
      reject(new Error('Canvas tidak menjawab dalam waktu yang wajar. Cek tab app Canvas Gemini, lalu coba lagi.'))
    }, timeoutMs)
    pending.set(id, {
      resolve: (value) => {
        signal?.removeEventListener('abort', onAbort)
        resolve(value as T)
      },
      reject: (err) => {
        signal?.removeEventListener('abort', onAbort)
        reject(err)
      },
      timer
    })
    signal?.addEventListener('abort', onAbort, { once: true })
    socket.send(JSON.stringify({ type: 'request', id, mode, payload }))
  })
}

export interface CanvasImageResult {
  data: string
  mimeType: string
  model: string
  ms: number
}

export interface CanvasTextResult {
  text: string
  model: string
  ms: number
}

export interface CanvasRef {
  name: string
  dataUrl: string
}

const RATE_LIMIT_BASE_MS = 30 * 60 * 1000
const RATE_LIMIT_MAX_MS = 4 * 60 * 60 * 1000
let rateLimitStrikes = 0
let rateLimitedUntil = 0

async function waitForRateLimit(signal?: AbortSignal): Promise<void> {
  const wait = rateLimitedUntil - Date.now()
  if (wait > 0) await sleep(wait, signal)
}

/** Exponential cooldown: 30 min, 60 min, 2 h, up to 4 h before the next request. */
function noteRateLimit(): number {
  const delay = Math.min(RATE_LIMIT_MAX_MS, RATE_LIMIT_BASE_MS * 2 ** rateLimitStrikes)
  rateLimitStrikes++
  rateLimitedUntil = Date.now() + delay
  return delay
}

const AUTH_ERROR = /\b401\b|unauthor|api key not valid|invalid api key|belum login|not signed in|\blogin\b/i
const LIMIT_ERROR = /limit|quota/i

/**
 * Draws one image in the open Canvas Gemini tab. Retries expired sessions (401) up to three attempts
 * with a growing pause, and puts the bridge in a cooldown when Google reports a limit or quota error.
 */
export async function canvasImage(prompt: string, aspect: string, refs: CanvasRef[] = [], signal?: AbortSignal): Promise<CanvasImageResult> {
  await waitForRateLimit(signal)
  let lastError: unknown
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const result = await request<CanvasImageResult>('image', { prompt, aspect, refs }, REQUEST_TIMEOUT_MS, signal)
      rateLimitStrikes = 0
      rateLimitedUntil = 0
      return result
    } catch (e) {
      lastError = e
      if (signal?.aborted) throw e
      const message = (e as Error)?.message ?? String(e)
      if (LIMIT_ERROR.test(message)) {
        const delay = noteRateLimit()
        const minutes = Math.max(1, Math.round(delay / 60000))
        throw new Error(`Canvas kena batas permintaan. Coba lagi sekitar ${minutes} menit lagi.`)
      }
      if (AUTH_ERROR.test(message) && attempt < 3) {
        await sleep(attempt * 2500, signal)
        continue
      }
      throw e
    }
  }
  throw lastError
}

export function canvasText(
  prompt: string,
  opts: { system?: string; schema?: boolean; maxTokens?: number; model?: string; signal?: AbortSignal } = {}
): Promise<CanvasTextResult> {
  return request<CanvasTextResult>(
    'text',
    {
      system: opts.system ?? '',
      prompt,
      schema: opts.schema ?? false,
      maxTokens: opts.maxTokens ?? 2048,
      model: opts.model ?? ''
    },
    REQUEST_TIMEOUT_MS,
    opts.signal
  )
}

/** Asks the extension to focus (or open) the Canvas tab, so the user can sign in when asked. */
export function canvasFocusTab(): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>('openTab', {}, 20_000)
}
