import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { basename, join } from 'node:path'
import { BrowserWindow, dialog, safeStorage, shell } from 'electron'
import ffmpegStatic from 'ffmpeg-static'
import type {
  ContentAccount,
  ContentConnections,
  ContentFormat,
  ContentInput,
  ContentPlatform,
  ContentPost,
  ContentTarget
} from '@shared/types'
import { getDb } from './db'
import { emit } from './events'
import { getSettings } from './settings'
import { binPath, dataDir } from './paths'

const YT_AUTH = 'https://accounts.google.com/o/oauth2/v2/auth'
const YT_TOKEN = 'https://oauth2.googleapis.com/token'
const YT_REVOKE = 'https://oauth2.googleapis.com/revoke'
const YT_API = 'https://www.googleapis.com/youtube/v3'
const YT_UPLOAD = 'https://www.googleapis.com/upload/youtube/v3'
const SCOPES = ['https://www.googleapis.com/auth/youtube.upload', 'https://www.googleapis.com/auth/youtube.readonly']
const YT_CATEGORY = '22'
const YT_TITLE_MAX = 100
const YT_DESCRIPTION_BYTES = 5000
const YT_TAGS_MAX = 500
const SHORTS_MAX_SEC = 180
const LOGIN_TIMEOUT_MS = 5 * 60 * 1000
const CHUNK = 8 * 1024 * 1024

const CLIENT_KEY = 'yt:client'
const refreshKey = (channelId: string): string => `yt:refresh:${channelId}`

type Row = Record<string, any>

// ---------- vault (safeStorage) ----------

function vaultAvailable(): boolean {
  return safeStorage.isEncryptionAvailable()
}

function readVault(key: string): string | null {
  const row = getDb().prepare('SELECT value FROM content_secrets WHERE key = ?').get(key) as { value: Buffer } | undefined
  if (!row) return null
  try {
    return vaultAvailable() ? safeStorage.decryptString(row.value) : row.value.toString('utf8')
  } catch {
    throw new Error('Kunci yang tersimpan tidak bisa dibuka lagi. Simpan ulang di Konten › Akun.')
  }
}

function writeVault(key: string, value: string): void {
  const enc = vaultAvailable() ? safeStorage.encryptString(value) : Buffer.from(value, 'utf8')
  getDb()
    .prepare(
      `INSERT INTO content_secrets (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
    )
    .run(key, enc, Date.now())
}

function deleteVault(key: string): void {
  getDb().prepare('DELETE FROM content_secrets WHERE key = ?').run(key)
}

function hint(value: string | null): string | null {
  if (!value) return null
  return value.length <= 8 ? '••••' : `${value.slice(0, 4)}••••${value.slice(-2)}`
}

// ---------- accounts ----------

const toAccount = (r: Row): ContentAccount => ({
  id: r.id,
  platform: r.platform,
  externalId: r.external_id,
  name: r.name,
  pictureUrl: r.picture_url ?? null,
  createdAt: r.created_at
})

export function listAccounts(): ContentAccount[] {
  return (getDb().prepare('SELECT * FROM content_accounts ORDER BY created_at').all() as Row[]).map(toAccount)
}

function upsertAccount(a: { platform: ContentPlatform; externalId: string; name: string; pictureUrl: string | null }): ContentAccount {
  const existing = getDb()
    .prepare('SELECT * FROM content_accounts WHERE platform = ? AND external_id = ?')
    .get(a.platform, a.externalId) as Row | undefined
  if (existing) {
    getDb()
      .prepare('UPDATE content_accounts SET name = ?, picture_url = ? WHERE id = ?')
      .run(a.name, a.pictureUrl, existing.id)
    return toAccount({ ...existing, name: a.name, picture_url: a.pictureUrl })
  }
  const row = {
    id: randomUUID(),
    platform: a.platform,
    external_id: a.externalId,
    name: a.name,
    picture_url: a.pictureUrl,
    created_at: Date.now()
  }
  getDb()
    .prepare('INSERT INTO content_accounts (id, platform, external_id, name, picture_url, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(row.id, row.platform, row.external_id, row.name, row.picture_url, row.created_at)
  return toAccount(row)
}

function getAccount(id: string): ContentAccount | null {
  const r = getDb().prepare('SELECT * FROM content_accounts WHERE id = ?').get(id) as Row | undefined
  return r ? toAccount(r) : null
}

// ---------- YouTube OAuth client ----------

function readClient(): { id: string; secret: string } | null {
  const raw = readVault(CLIENT_KEY)
  if (!raw) return null
  try {
    const v = JSON.parse(raw) as { id?: string; secret?: string }
    return v.id && v.secret ? { id: v.id, secret: v.secret } : null
  } catch {
    return null
  }
}

export function saveYoutubeClient(id: string, secret: string): void {
  const cleanId = id.trim()
  const cleanSecret = secret.trim()
  if (!cleanId || !cleanSecret) throw new Error('Isi Client ID dan Client Secret dari Google Cloud dulu.')
  if (!cleanId.endsWith('.apps.googleusercontent.com')) {
    throw new Error('Client ID Google bentuknya berakhiran .apps.googleusercontent.com. Salin ulang dari Google Cloud Console.')
  }
  writeVault(CLIENT_KEY, JSON.stringify({ id: cleanId, secret: cleanSecret }))
}

export function clearYoutubeClient(): void {
  deleteVault(CLIENT_KEY)
}

interface PendingLogin {
  server: Server
  reject: (e: Error) => void
}

let pendingLogin: PendingLogin | null = null

function page(title: string, body: string): string {
  return `<!doctype html><meta charset="utf-8"><title>${title}</title><body style="font-family:system-ui;background:#faf7f2;color:#1f1d1a;display:grid;place-items:center;height:100vh;margin:0"><div style="background:#fff;border:1px solid #e1e5eb;border-radius:16px;padding:28px 32px;max-width:440px"><h1 style="margin:0 0 8px;font-size:22px">${title}</h1><p style="margin:0;color:#525c6c;line-height:1.5">${body}</p></div></body>`
}

export function cancelConnect(): void {
  if (!pendingLogin) return
  pendingLogin.reject(new Error('Menghubungkan YouTube dibatalkan.'))
  pendingLogin.server.close()
  pendingLogin = null
}

function loginCode(client: { id: string; secret: string }, verifier: string): Promise<{ code: string; redirect: string }> {
  cancelConnect()
  const challenge = createHash('sha256').update(verifier).digest('base64url')
  const state = randomBytes(24).toString('base64url')
  return new Promise((resolve, reject) => {
    let timer: NodeJS.Timeout
    let redirect = ''
    const server = createServer((req, res) => {
      const port = server.address() && typeof server.address() === 'object' ? (server.address() as { port: number }).port : 0
      if (req.headers.host !== `127.0.0.1:${port}`) {
        res.writeHead(400).end()
        return
      }
      const url = new URL(req.url ?? '/', `http://127.0.0.1:${port}`)
      if (url.pathname !== '/') {
        res.writeHead(404).end()
        return
      }
      if (url.searchParams.get('state') !== state) {
        res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' }).end(page('Login tidak dikenal', 'Kembali ke Pabrik Cerita dan coba lagi.'))
        return
      }
      const error = url.searchParams.get('error')
      const code = url.searchParams.get('code')
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      if (error || !code) {
        res.end(page('YouTube belum terhubung', 'Izin tidak diberikan. Kembali ke Pabrik Cerita untuk mencoba lagi.'))
        finish(new Error(error === 'access_denied' ? 'Izin YouTube tidak diberikan.' : 'Login Google gagal. Coba lagi.'))
        return
      }
      res.end(page('YouTube terhubung', 'Kembali ke aplikasi Pabrik Cerita. Jendela ini boleh ditutup.'))
      finish(null, code)
    })
    const finish = (error: Error | null, code?: string): void => {
      clearTimeout(timer)
      pendingLogin = null
      setTimeout(() => server.close(), 500)
      if (error) reject(error)
      else resolve({ code: code!, redirect })
    }
    pendingLogin = { server, reject: (e) => finish(e) }
    server.on('error', () => finish(new Error('Port login lokal tidak bisa dibuka. Coba lagi.')))
    server.listen(0, '127.0.0.1', () => {
      const port = (server.address() as { port: number }).port
      redirect = `http://127.0.0.1:${port}`
      const auth = `${YT_AUTH}?${new URLSearchParams({
        client_id: client.id,
        redirect_uri: redirect,
        response_type: 'code',
        scope: SCOPES.join(' '),
        access_type: 'offline',
        prompt: 'consent',
        include_granted_scopes: 'true',
        state,
        code_challenge: challenge,
        code_challenge_method: 'S256'
      })}`
      timer = setTimeout(() => finish(new Error('Login Google terlalu lama. Coba lagi.')), LOGIN_TIMEOUT_MS)
      void shell.openExternal(auth)
    })
  })
}

async function tokenRequest(client: { id: string; secret: string }, body: Record<string, string>): Promise<any> {
  const res = await fetch(YT_TOKEN, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: client.id, client_secret: client.secret, ...body }).toString()
  })
  const data = (await res.json().catch(() => ({}))) as any
  if (!res.ok) {
    const msg = String(data?.error_description ?? data?.error ?? `HTTP ${res.status}`)
    throw new Error(`Google menolak permintaan token: ${msg}`)
  }
  return data
}

const access = new Map<string, { token: string; until: number }>()

async function channelOf(accessToken: string): Promise<{ id: string; title: string; picture: string | null }> {
  const res = await fetch(`${YT_API}/channels?part=snippet&mine=true`, { headers: { Authorization: `Bearer ${accessToken}` } })
  if (!res.ok) throw new Error(`Channel YouTube tidak terbaca: HTTP ${res.status}`)
  const data = (await res.json()) as any
  const ch = data?.items?.[0]
  if (!ch) throw new Error('Akun Google ini belum punya channel YouTube. Buat channel dulu di youtube.com.')
  return {
    id: String(ch.id),
    title: String(ch.snippet?.title ?? 'Channel YouTube'),
    picture: ch.snippet?.thumbnails?.default?.url ?? null
  }
}

export async function connectYoutube(): Promise<ContentAccount> {
  const client = readClient()
  if (!client) throw new Error('Isi Client ID dan Client Secret YouTube dulu.')
  const verifier = randomBytes(48).toString('base64url')
  const { code, redirect } = await loginCode(client, verifier)
  const data = await tokenRequest(client, { grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: redirect })
  if (!data.refresh_token) {
    throw new Error('Google tidak memberi izin akses offline. Hapus akses aplikasi ini di akun Google (myaccount.google.com › Keamanan), lalu hubungkan ulang.')
  }
  const ch = await channelOf(String(data.access_token))
  writeVault(refreshKey(ch.id), String(data.refresh_token))
  access.set(ch.id, { token: String(data.access_token), until: Date.now() + (Number(data.expires_in) || 3600) * 1000 - 120000 })
  return upsertAccount({ platform: 'youtube', externalId: ch.id, name: ch.title, pictureUrl: ch.picture })
}

export async function disconnectAccount(id: string): Promise<void> {
  const account = getAccount(id)
  if (!account) return
  if (account.platform === 'youtube') {
    const refresh = readVault(refreshKey(account.externalId))
    deleteVault(refreshKey(account.externalId))
    access.delete(account.externalId)
    if (refresh) {
      await fetch(YT_REVOKE, { method: 'POST', body: new URLSearchParams({ token: refresh }) }).catch(() => undefined)
    }
  }
  getDb().prepare('DELETE FROM content_accounts WHERE id = ?').run(id)
}

async function accessToken(channelId: string, force = false): Promise<string> {
  const cached = access.get(channelId)
  if (cached && !force && cached.until > Date.now()) return cached.token
  const client = readClient()
  const refresh = readVault(refreshKey(channelId))
  if (!client || !refresh) throw new Error('Channel YouTube ini belum terhubung di komputer ini. Hubungkan di Konten › Akun.')
  const data = await tokenRequest(client, { grant_type: 'refresh_token', refresh_token: refresh })
  const token = String(data.access_token)
  access.set(channelId, { token, until: Date.now() + (Number(data.expires_in) || 3600) * 1000 - 120000 })
  return token
}

// ---------- connections ----------

export function connections(): ContentConnections {
  const accounts = listAccounts()
  let clientSaved = false
  let clientHint: string | null = null
  try {
    const c = readClient()
    clientSaved = !!c
    clientHint = hint(c?.id ?? null)
  } catch {
    clientSaved = false
  }
  return {
    secure: vaultAvailable(),
    youtube: { clientSaved, clientHint, accounts: accounts.filter((a) => a.platform === 'youtube') },
    facebook: { accounts: accounts.filter((a) => a.platform === 'facebook'), available: false },
    instagram: { accounts: accounts.filter((a) => a.platform === 'instagram'), available: false }
  }
}

// ---------- video probing ----------

export interface PickedVideo {
  path: string
  name: string
  width: number
  height: number
  durationMs: number
  sizeBytes: number
}

function probe(absPath: string): Promise<{ durationMs: number | null; width: number | null; height: number | null }> {
  return new Promise((resolve) => {
    execFile(binPath(ffmpegStatic!), ['-hide_banner', '-i', absPath], { windowsHide: true }, (_err, _stdout, stderr) => {
      const text = String(stderr)
      const d = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(text)
      const size = /Stream #\d+:\d+.*?: Video:.*?,\s*(\d{2,5})x(\d{2,5})/.exec(text)
      resolve({
        durationMs: d ? Math.round((+d[1] * 3600 + +d[2] * 60 + +d[3]) * 1000) : null,
        width: size ? +size[1] : null,
        height: size ? +size[2] : null
      })
    })
  })
}

export async function probeVideo(absPath: string): Promise<PickedVideo> {
  if (!existsSync(absPath)) throw new Error('File video tidak ditemukan di komputer ini.')
  const info = await probe(absPath)
  if (!info.width || !info.height || !info.durationMs) throw new Error('File ini tidak terbaca sebagai video. Pilih file MP4 hasil ekspor.')
  return {
    path: absPath,
    name: basename(absPath),
    width: info.width,
    height: info.height,
    durationMs: info.durationMs,
    sizeBytes: statSync(absPath).size
  }
}

export async function pickVideo(): Promise<PickedVideo | null> {
  const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0] ?? null
  const res = await dialog.showOpenDialog(win!, {
    title: 'Pilih video untuk diunggah',
    properties: ['openFile'],
    filters: [{ name: 'Video MP4', extensions: ['mp4', 'mov'] }]
  })
  if (res.canceled || !res.filePaths[0]) return null
  return probeVideo(res.filePaths[0])
}

// ---------- format rules ----------

function vertical(v: { width: number; height: number }): boolean {
  return v.height > v.width
}

export function formatFor(platform: ContentPlatform, v: { width: number; height: number; durationMs: number }): { format: ContentFormat } | { blocked: string } {
  const sec = v.durationMs / 1000
  if (platform === 'youtube') return { format: vertical(v) && sec <= SHORTS_MAX_SEC ? 'short' : 'video' }
  if (platform === 'facebook') return { format: vertical(v) && sec >= 3 && sec <= 90 ? 'reel' : 'video' }
  if (!vertical(v)) return { blocked: 'Instagram Reels butuh video tegak 9:16.' }
  if (sec < 3) return { blocked: 'Reels Instagram minimal 3 detik.' }
  if (sec > 15 * 60) return { blocked: 'Reels Instagram maksimal 15 menit.' }
  if (v.width > 1920) return { blocked: 'Instagram menerima lebar paling besar 1920 px. Ekspor ulang di 1080p.' }
  return { format: 'reel' }
}

// ---------- posts & targets ----------

const toTarget = (r: Row): ContentTarget => ({
  id: r.id,
  postId: r.post_id,
  accountId: r.account_id,
  accountName: r.account_name,
  platform: r.platform,
  format: r.format,
  title: r.title,
  body: r.body,
  tags: JSON.parse(r.tags_json || '[]'),
  privacy: r.privacy ?? 'public',
  madeForKids: !!r.made_for_kids,
  aiLabel: r.ai_label !== 0,
  scheduledAt: r.scheduled_at ?? null,
  status: r.status,
  progress: r.progress ?? 0,
  message: r.message ?? null,
  error: r.error ?? null,
  warning: r.warning ?? null,
  remoteId: r.remote_id ?? null,
  permalink: r.permalink ?? null,
  publishedAt: r.published_at ?? null,
  updatedAt: r.updated_at
})

function getTargetRow(id: string): Row | null {
  return (getDb().prepare('SELECT * FROM content_targets WHERE id = ?').get(id) as Row | undefined) ?? null
}

function patchTarget(id: string, patch: Row): ContentTarget | null {
  const keys = Object.keys(patch)
  if (keys.length) {
    getDb()
      .prepare(`UPDATE content_targets SET ${keys.map((k) => `${k} = ?`).join(', ')}, updated_at = ? WHERE id = ?`)
      .run(...keys.map((k) => patch[k] ?? null), Date.now(), id)
  }
  const row = getTargetRow(id)
  if (!row) return null
  const t = toTarget(row)
  emit.content(t)
  return t
}

export function listPosts(): ContentPost[] {
  const db = getDb()
  const posts = db.prepare('SELECT * FROM content_posts ORDER BY created_at DESC').all() as Row[]
  const targets = db.prepare('SELECT * FROM content_targets ORDER BY rowid').all() as Row[]
  const byPost = new Map<string, ContentTarget[]>()
  for (const t of targets) {
    const list = byPost.get(t.post_id) ?? []
    list.push(toTarget(t))
    byPost.set(t.post_id, list)
  }
  return posts.map((p) => ({
    id: p.id,
    projectId: p.project_id ?? null,
    title: p.title,
    filePath: p.file_path,
    width: p.width,
    height: p.height,
    durationMs: p.duration_ms,
    sizeBytes: p.size_bytes,
    createdAt: p.created_at,
    targets: byPost.get(p.id) ?? []
  }))
}

function getPostRow(id: string): Row | null {
  return (getDb().prepare('SELECT * FROM content_posts WHERE id = ?').get(id) as Row | undefined) ?? null
}

function cleanTags(tags: string[]): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  let length = 0
  for (const raw of tags) {
    const tag = String(raw ?? '').replace(/[#<>,"]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100)
    if (!tag) continue
    const low = tag.toLowerCase()
    if (seen.has(low)) continue
    const add = tag.length + (/\s/.test(tag) ? 2 : 0) + (out.length ? 1 : 0)
    if (length + add > YT_TAGS_MAX) break
    length += add
    seen.add(low)
    out.push(tag)
  }
  return out
}

function scheduleProblem(platform: ContentPlatform, format: ContentFormat, at: number, now = Date.now()): string | null {
  if (at <= now + 60_000) return 'Pilih waktu paling cepat beberapa menit dari sekarang.'
  if (platform === 'facebook') {
    if (at < now + 11 * 60_000) return 'Facebook butuh jadwal paling cepat 11 menit dari sekarang.'
    const days = format === 'reel' ? 29 : 180
    if (at > now + days * 86_400_000) return `Facebook menerima jadwal paling lama ${days === 29 ? '29 hari' : '6 bulan'} ke depan.`
  }
  if (platform === 'youtube' && at > now + 365 * 86_400_000) return 'YouTube menerima jadwal paling lama 1 tahun ke depan.'
  return null
}

export async function createPost(input: ContentInput): Promise<ContentPost> {
  const title = String(input.title ?? '').trim()
  if (!title) throw new Error('Isi judul kontennya dulu.')
  const wanted = Array.isArray(input.targets) ? input.targets : []
  if (!wanted.length) throw new Error('Pilih minimal satu akun tujuan.')
  const info = await probeVideo(String(input.path ?? ''))
  const at = typeof input.scheduledAt === 'number' && input.scheduledAt > 0 ? input.scheduledAt : null
  const plan = wanted.map((w) => {
    const account = getAccount(w.accountId)
    if (!account) throw new Error('Akun tujuan tidak ditemukan. Muat ulang halaman Konten.')
    if (account.platform !== 'youtube') throw new Error(`${account.name}: unggah ke ${account.platform} belum didukung di versi ini.`)
    const f = formatFor(account.platform, info)
    if ('blocked' in f) throw new Error(`${account.name}: ${f.blocked}`)
    if (at) {
      const problem = scheduleProblem(account.platform, f.format, at)
      if (problem) throw new Error(problem)
    }
    return {
      account,
      format: f.format,
      title: String(w.title ?? '').trim() || title,
      body: String(w.body ?? ''),
      tags: cleanTags(w.tags ?? []),
      privacy: w.privacy === 'unlisted' || w.privacy === 'private' ? w.privacy : 'public',
      madeForKids: !!w.madeForKids,
      aiLabel: w.aiLabel !== false
    }
  })
  const id = randomUUID()
  const now = Date.now()
  const db = getDb()
  db.transaction(() => {
    db.prepare(
      `INSERT INTO content_posts (id, project_id, title, file_path, width, height, duration_ms, size_bytes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(id, input.projectId && getDb().prepare('SELECT 1 FROM projects WHERE id = ?').get(input.projectId) ? input.projectId : null, title, info.path, info.width, info.height, info.durationMs, info.sizeBytes, now)
    for (const p of plan) {
      db.prepare(
        `INSERT INTO content_targets (id, post_id, account_id, account_name, platform, format, title, body, tags_json,
           privacy, made_for_kids, ai_label, scheduled_at, status, progress, message, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'queued', 0, ?, ?)`
      ).run(
        randomUUID(),
        id,
        p.account.id,
        p.account.name,
        p.account.platform,
        p.format,
        p.title,
        p.body,
        JSON.stringify(p.tags),
        p.privacy,
        p.madeForKids ? 1 : 0,
        p.aiLabel ? 1 : 0,
        at,
        at ? 'Menunggu jadwal' : 'Dalam antrean',
        now
      )
    }
  })()
  kick()
  return listPosts().find((p) => p.id === id)!
}

export function removePost(id: string): void {
  for (const t of getDb().prepare('SELECT * FROM content_targets WHERE post_id = ?').all(id) as Row[]) {
    if (t.status === 'sending') cancelTarget(String(t.id))
  }
  getDb().prepare('DELETE FROM content_posts WHERE id = ?').run(id)
}

export function rescheduleTarget(id: string, at: number | null): void {
  const row = getTargetRow(id)
  if (!row) throw new Error('Konten tidak ditemukan.')
  if (row.status === 'published') throw new Error('Video ini sudah tayang. Ubah jadwalnya lewat YouTube Studio.')
  if (at) {
    const problem = scheduleProblem(row.platform, row.format, at)
    if (problem) throw new Error(problem)
  }
  patchTarget(id, { scheduled_at: at, status: row.status === 'scheduled' ? 'scheduled' : 'queued', error: null })
  if (row.remote_id && row.platform === 'youtube') {
    void updateYoutubeSchedule(String(row.id), at).catch((e) => patchTarget(String(row.id), { warning: (e as Error).message }))
  } else {
    kick()
  }
}

async function updateYoutubeSchedule(targetId: string, at: number | null): Promise<void> {
  const row = getTargetRow(targetId)
  if (!row || !row.remote_id) return
  const tok = await accessToken(String(row.account_id))
  const res = await fetch(`${YT_API}/videos?part=status`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      id: row.remote_id,
      status: at ? { privacyStatus: 'private', publishAt: new Date(at).toISOString() } : { privacyStatus: 'public' }
    })
  })
  if (!res.ok) throw new Error(`Jadwal YouTube tidak berubah: HTTP ${res.status}`)
  patchTarget(targetId, { scheduled_at: at, status: at ? 'scheduled' : 'published', warning: null })
}

// ---------- queue ----------

const running = new Set<string>()
const controllers = new Map<string, AbortController>()

function cancelTarget(id: string): void {
  controllers.get(id)?.abort()
}

export function cancelQueued(id: string): void {
  const row = getTargetRow(id)
  if (!row) return
  if (row.status === 'sending') {
    cancelTarget(id)
    return
  }
  if (row.status === 'queued' || row.status === 'scheduled') patchTarget(id, { status: 'canceled', message: 'Dibatalkan' })
}

export function retryTarget(id: string): void {
  const row = getTargetRow(id)
  if (!row) return
  if (!['failed', 'canceled', 'uncertain', 'missed'].includes(row.status)) return
  patchTarget(id, { status: 'queued', error: null, progress: 0, message: 'Dalam antrean' })
  kick()
}

function kick(): void {
  if (started) void pump()
}

async function pump(): Promise<void> {
  if (pumping) return
  pumping = true
  try {
    for (;;) {
      const row = getDb()
        .prepare(
          `SELECT * FROM content_targets WHERE status = 'queued' AND (scheduled_at IS NULL OR scheduled_at <= ?)
           ORDER BY COALESCE(scheduled_at, 0), updated_at LIMIT 1`
        )
        .get(Date.now()) as Row | undefined
      if (!row) break
      if (running.has(String(row.id))) break
      running.add(String(row.id))
      try {
        await send(row)
      } catch (e) {
        const err = e as Error & { kind?: string }
        patchTarget(String(row.id), {
          status: err.kind === 'auth' ? 'failed' : err.kind === 'uncertain' ? 'uncertain' : 'failed',
          error: err.message || 'Gagal mengirim',
          message: null
        })
      } finally {
        running.delete(String(row.id))
      }
    }
  } finally {
    pumping = false
  }
}

let pumping = false
let started = false

function metadata(row: Row, post: Row): any {
  const title = String(row.title || post.title).replace(/[<>]/g, '').trim().slice(0, YT_TITLE_MAX)
  let desc = String(row.body ?? '').replace(/[<>]/g, '')
  while (Buffer.byteLength(desc, 'utf8') > YT_DESCRIPTION_BYTES) desc = desc.slice(0, -20)
  const scheduled = row.scheduled_at && row.scheduled_at > Date.now()
  const tags: string[] = JSON.parse(row.tags_json || '[]')
  return {
    snippet: { title: title || 'Video Pabrik Cerita', description: desc, categoryId: YT_CATEGORY, ...(tags.length ? { tags } : {}) },
    status: {
      privacyStatus: scheduled ? 'private' : row.privacy || 'public',
      ...(scheduled ? { publishAt: new Date(row.scheduled_at).toISOString() } : {}),
      selfDeclaredMadeForKids: !!row.made_for_kids,
      containsSyntheticMedia: row.ai_label !== 0
    }
  }
}

async function send(row: Row): Promise<void> {
  const post = getPostRow(String(row.post_id))
  if (!post) throw new Error('Postingan tidak ditemukan.')
  const filePath = String(post.file_path)
  if (!existsSync(filePath)) throw new Error('File video tidak ditemukan di komputer ini.')
  const size = statSync(filePath).size
  const id = String(row.id)
  const ctrl = new AbortController()
  controllers.set(id, ctrl)
  let lastEmit = 0
  const progress = (fraction: number, message: string): void => {
    if (Date.now() - lastEmit < 400 && fraction < 1) return
    lastEmit = Date.now()
    patchTarget(id, { progress: fraction, message })
  }
  try {
    patchTarget(id, { status: 'sending', progress: 0, message: 'Membuka sesi upload YouTube', error: null })
    const tok = await accessToken(String(row.account_id))
    const init = await fetch(`${YT_UPLOAD}/videos?uploadType=resumable&part=snippet,status`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tok}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': 'video/mp4',
        'X-Upload-Content-Length': String(size)
      },
      body: JSON.stringify(metadata(row, post))
    })
    if (init.status === 401) throw Object.assign(new Error('Akses YouTube kedaluwarsa. Hubungkan ulang channel di Konten › Akun.'), { kind: 'auth' })
    const sessionUrl = init.headers.get('location')
    if (!init.ok || !sessionUrl) {
      const body = (await init.json().catch(() => ({}))) as any
      throw new Error(`YouTube menolak upload (HTTP ${init.status}): ${body?.error?.message ?? 'tanpa pesan'}`)
    }
    const buf = readFileSync(filePath)
    let offset = 0
    let video: any = null
    while (offset < size) {
      if (ctrl.signal.aborted) throw Object.assign(new Error('Upload dihentikan.'), { kind: 'cancel' })
      const end = Math.min(offset + CHUNK, size)
      const res = await fetch(sessionUrl, {
        method: 'PUT',
        headers: {
          'Content-Type': 'video/mp4',
          'Content-Length': String(end - offset),
          'Content-Range': `bytes ${offset}-${end - 1}/${size}`
        },
        body: buf.subarray(offset, end),
        signal: ctrl.signal
      })
      if (res.status === 200 || res.status === 201) {
        video = (await res.json().catch(() => null)) as any
        break
      }
      if (res.status === 308) {
        const range = /bytes=0-(\d+)/.exec(String(res.headers.get('range') ?? ''))
        offset = range ? Number(range[1]) + 1 : end
        progress(offset / size, 'Mengunggah video ke YouTube')
        continue
      }
      const body = (await res.json().catch(() => ({}))) as any
      throw new Error(`YouTube gagal menerima video (HTTP ${res.status}): ${body?.error?.message ?? 'tanpa pesan'}`)
    }
    if (!video?.id) throw Object.assign(new Error('YouTube menerima file tetapi tidak memberi ID video. Periksa YouTube Studio.'), { kind: 'uncertain' })
    const scheduled = row.scheduled_at && row.scheduled_at > Date.now()
    const privacy = String(video.status?.privacyStatus ?? '')
    const asked = scheduled ? 'private' : row.privacy || 'public'
    const warning = privacy && privacy !== asked ? `YouTube menyimpan video ini sebagai ${privacy}, bukan ${asked}. Periksa YouTube Studio.` : null
    patchTarget(id, {
      status: scheduled ? 'scheduled' : 'published',
      progress: 1,
      message: scheduled ? 'Terjadwal di YouTube' : 'Tayang di YouTube',
      error: null,
      warning,
      remote_id: String(video.id),
      permalink: `https://www.youtube.com/watch?v=${video.id}`,
      published_at: scheduled ? null : Date.now()
    })
  } catch (e) {
    if (ctrl.signal.aborted) {
      patchTarget(id, { status: 'canceled', message: 'Dibatalkan', progress: 0 })
      return
    }
    throw e
  } finally {
    controllers.delete(id)
  }
}

/** Called once at app start: pick up targets left queued or interrupted by the last shutdown. */
export function startPublisher(): void {
  if (started) return
  started = true
  const db = getDb()
  for (const row of db.prepare("SELECT * FROM content_targets WHERE status = 'sending'").all() as Row[]) {
    patchTarget(String(row.id), { status: 'queued', progress: 0, message: 'Dilanjutkan setelah aplikasi dibuka' })
  }
  void pump()
  setInterval(() => {
    void pump()
  }, 30_000).unref()
}


// ---------- video library (local exports, no account needed) ----------

const VIDEO_FILE = /\.(mp4|mov|webm|mkv)$/i

export interface LibraryVideo {
  path: string
  name: string
  projectId: string | null
  projectTitle: string | null
  width: number
  height: number
  durationMs: number
  sizeBytes: number
  modifiedAt: number
  /** Local date of the render: export job finish time, falling back to file mtime. */
  renderedAt: number
  coverUrl: string | null
  uploaded: boolean
}

export interface Library {
  folder: string
  videos: LibraryVideo[]
}

let coversDir: string | null = null

function coverDir(): string {
  if (!coversDir) {
    coversDir = join(dataDir(), 'content-covers')
    mkdirSync(coversDir, { recursive: true })
  }
  return coversDir
}

/** Makes a 480px-wide JPG cover from the video and returns the studio:// URL. */
function makeCover(absPath: string, key: string): Promise<string | null> {
  const file = `${createHash('sha1').update(`${absPath}|${key}`).digest('hex').slice(0, 20)}.jpg`
  const out = join(coverDir(), file)
  if (existsSync(out)) return Promise.resolve(`studio://content/${file}`)
  return new Promise((resolve) => {
    execFile(
      binPath(ffmpegStatic!),
      ['-hide_banner', '-loglevel', 'error', '-y', '-ss', '1', '-i', absPath, '-frames:v', '1', '-vf', 'scale=480:-2', '-q:v', '4', out],
      { windowsHide: true },
      (err) => resolve(err ? null : `studio://content/${file}`)
    )
  })
}

export function exportFolderPath(): string {
  return getSettings().exportFolder ?? join(dataDir(), 'exports')
}

/** Reads every exported video on disk (export folder + export jobs + posts) — no account required. */
export async function library(): Promise<Library> {
  const folder = exportFolderPath()
  const paths = new Set<string>()
  try {
    for (const name of readdirSync(folder)) {
      if (!name.startsWith('.') && VIDEO_FILE.test(name)) paths.add(join(folder, name))
    }
  } catch {
    /* folder belum ada */
  }
  const db = getDb()
  const projectOf = new Map<string, { id: string; title: string }>()
  const rows = db
    .prepare("SELECT j.message, j.updated_at, p.id, p.title FROM jobs j JOIN projects p ON p.id = j.project_id WHERE j.kind = 'export' AND j.status = 'done' AND j.message IS NOT NULL")
    .all() as Row[]
  const renderedAt = new Map<string, number>()
  for (const r of rows) {
    const p = String(r.message)
    if (!VIDEO_FILE.test(p)) continue
    projectOf.set(p, { id: r.id, title: r.title })
    renderedAt.set(p, r.updated_at)
    if (existsSync(p)) paths.add(p)
  }
  for (const r of db.prepare('SELECT file_path FROM content_posts').all() as Row[]) {
    if (existsSync(String(r.file_path))) paths.add(String(r.file_path))
  }
  const marks = new Map<string, boolean>()
  for (const m of db.prepare('SELECT path, uploaded FROM content_marks').all() as Row[]) marks.set(String(m.path), !!m.uploaded)
  const published = new Set<string>()
  for (const r of db.prepare("SELECT DISTINCT p.file_path FROM content_targets t JOIN content_posts p ON p.id = t.post_id WHERE t.status IN ('published','scheduled')").all() as Row[]) published.add(String(r.file_path))

  const videos: LibraryVideo[] = []
  for (const abs of paths) {
    let st
    try {
      st = statSync(abs)
    } catch {
      continue
    }
    if (!st.isFile() || st.size < 1024) continue
    const info = await probe(abs)
    if (!info.width || !info.height || !info.durationMs) continue
    const key = `${st.size}:${Math.round(st.mtimeMs)}`
    const coverUrl = await makeCover(abs, key)
    const proj = projectOf.get(abs) ?? null
    videos.push({
      path: abs,
      name: basename(abs),
      projectId: proj?.id ?? null,
      projectTitle: proj?.title ?? null,
      width: info.width,
      height: info.height,
      durationMs: info.durationMs,
      sizeBytes: st.size,
      modifiedAt: st.mtimeMs,
      renderedAt: renderedAt.get(abs) ?? st.mtimeMs,
      coverUrl,
      uploaded: marks.get(abs) ?? published.has(abs)
    })
  }
  videos.sort((a, b) => b.renderedAt - a.renderedAt)
  return { folder, videos }
}

export function markVideo(path: string, uploaded: boolean | null): void {
  const db = getDb()
  if (uploaded === null) db.prepare('DELETE FROM content_marks WHERE path = ?').run(path)
  else
    db.prepare(
      `INSERT INTO content_marks (path, uploaded, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(path) DO UPDATE SET uploaded = excluded.uploaded, updated_at = excluded.updated_at`
    ).run(path, uploaded ? 1 : 0, Date.now())
}

export function openFolderOf(path: string): void {
  if (existsSync(path)) shell.showItemInFolder(path)
}

export function exportsFolder(): string {
  return join(dataDir(), 'exports')
}
