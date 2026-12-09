// Packages an export plan into a zip in the visitor's browser: player files (checked against
// the release's SHA-256), every media file from the CDN, the page, tour, license, settings
// and a manifest with each file's checksum. Same layout as viewora-sync.mjs makes.
// Viewora's servers only hand out the plan; the files come from the media CDN.


export interface PlanFile { path: string; url: string }
export interface ReleaseFile { path: string; size: number; sha256: string }
export interface ExportPlan {
  format: 'viewora-export-plan'
  v: 1
  export: { id: string; number: number; created_at: string; license: string; space_id: string; slug: string; title: string }
  player: { version: string; built_on: string; base_url: string; files: ReleaseFile[]; covered: boolean }
  tour: any
  tour_sha256: string
  license: unknown
  config: { leads: { mode: string; endpoint: string; email: string }; shareUrl: string }
  media: PlanFile[]
  external: string[]
}

export interface Progress { phase: 'player' | 'media' | 'finishing'; done: number; total: number; bytes: number }

export interface PackageResult { blob: Blob; fileName: string; files: number; bytes: number }

export interface PackagerOptions {
  onProgress?: (p: Progress) => void
  signal?: AbortSignal
  concurrency?: number
  /** Injected in tests */
  fetchImpl?: typeof fetch
}

const SAFE = /^[A-Za-z0-9._~%+=@,-]+$/
export function safePath(p: string): boolean {
  return typeof p === 'string' && !!p && !p.startsWith('/') && p.split('/').every(s => !!s && s !== '.' && s !== '..' && SAFE.test(s))
}

async function sha256Hex(data: Uint8Array): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', data as BufferSource)
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('')
}

const escapeHtml = (s: string) => s.replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]!))
export const exportSlug = (slug: string) => slug.replace(/[^a-z0-9-]/gi, '-').slice(0, 80) || 'tour'

/** A rough size before downloading: player files are known; media is estimated per file. */
export function estimateBytes(plan: ExportPlan): number {
  const player = plan.player.files.reduce((n, f) => n + f.size, 0)
  return player + plan.media.length * 60_000
}

export async function packagePlan(plan: ExportPlan, opts: PackagerOptions = {}): Promise<PackageResult> {
  if (plan?.format !== 'viewora-export-plan' || plan.v !== 1) throw new Error('This export plan is from a newer version. Reload the page and try again.')
  const doFetch = opts.fetchImpl ?? fetch
  const concurrency = opts.concurrency ?? 6
  const slug = exportSlug(plan.export.slug)
  const playerFiles = plan.player.files.filter(f => !f.path.startsWith('template.') && f.path !== 'release.json')
  const total = playerFiles.length + plan.media.length + 6
  if (!canZip(total + 6, estimateBytes(plan))) throw new Error('This tour is too big for a browser download. Use the sync script, or ask Viewora support for the files.')
  for (const f of [...playerFiles.map(x => `player/${x.path}`), ...plan.media.map(m => m.path)]) {
    if (!safePath(f)) throw new Error(`Unsafe file name in the export plan: ${f}`)
  }

  const zip = new ZipWriter()
  const manifestFiles: ReleaseFile[] = []
  let done = 0
  let bytes = 0
  const report = (phase: Progress['phase']) => opts.onProgress?.({ phase, done, total, bytes })

  async function get(url: string, attempts = 4): Promise<Uint8Array> {
    let last: unknown
    for (let i = 0; i < attempts; i++) {
      if (opts.signal?.aborted) throw new DOMException('Cancelled', 'AbortError')
      try {
        const res = await doFetch(url, { signal: opts.signal, cache: 'no-store', referrerPolicy: 'no-referrer' })
        if (res.ok) return new Uint8Array(await res.arrayBuffer())
        last = new Error(`${res.status} for ${url.split('?')[0]}`)
        if (res.status === 404 || res.status === 403) break
      } catch (err: any) {
        if (err?.name === 'AbortError') throw err
        last = err
      }
      await new Promise(r => setTimeout(r, 400 * 2 ** i))
    }
    throw last instanceof Error ? last : new Error(`Could not download ${url}`)
  }

  async function add(path: string, data: Uint8Array) {
    zip.add(`${slug}/${path}`, data)
    manifestFiles.push({ path, size: data.length, sha256: await sha256Hex(data) })
    done++
    bytes += data.length
  }

  async function runPool<T>(items: T[], phase: Progress['phase'], fn: (item: T) => Promise<void>) {
    let next = 0
    report(phase)
    await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => {
      while (next < items.length) {
        const item = items[next++]!
        await fn(item)
        report(phase)
      }
    }))
  }

  const base = plan.player.base_url
  await runPool(playerFiles, 'player', async (f) => {
    const data = await get(new URL(f.path, base).toString())
    if ((await sha256Hex(data)) !== f.sha256) throw new Error(`Player file ${f.path} did not match its checksum. Try again; if it keeps happening, tell Viewora support.`)
    await add(`player/${f.path}`, data)
  })

  await runPool(plan.media, 'media', async (m) => {
    await add(m.path, await get(m.url))
  })

  report('finishing')
  const template = async (name: string) => {
    const f = plan.player.files.find(x => x.path === `template.${name}`)
    if (!f) throw new Error(`The player release has no ${name}`)
    const data = await get(new URL(f.path, base).toString())
    if ((await sha256Hex(data)) !== f.sha256) throw new Error(`${name} did not match its checksum`)
    return data
  }
  const enc = new TextEncoder()
  const title = escapeHtml(String(plan.tour?.space?.title || 'Virtual tour'))
  const indexHtml = new TextDecoder().decode(await template('index.html')).replace('<title></title>', `<title>${title}</title>`)
  await add('index.html', enc.encode(indexHtml))
  await add('tour.json', enc.encode(JSON.stringify({ tour: plan.tour })))
  await add('license.json', enc.encode(JSON.stringify(plan.license, null, 2) + '\n'))
  await add('viewora.config.json', enc.encode(JSON.stringify(plan.config, null, 2) + '\n'))
  await add('README.md', await template('README.md'))
  await add('viewora-sync.mjs', await template('viewora-sync.mjs'))

  const manifest = {
    format: 'viewora-export',
    v: 1,
    export: plan.export,
    player: { version: plan.player.version, built_on: plan.player.built_on },
    tour_sha256: plan.tour_sha256,
    external: plan.external,
    made_by: 'viewora-dashboard',
    made_at: new Date().toISOString(),
    files: manifestFiles.sort((a, b) => a.path.localeCompare(b.path)),
  }
  zip.add(`${slug}/manifest.json`, enc.encode(JSON.stringify(manifest, null, 2) + '\n'))

  return {
    blob: zip.finish(),
    fileName: `${slug}-export-${plan.export.number}.zip`,
    files: manifestFiles.length + 1,
    bytes: zip.byteLength,
  }
}

// ── ZIP writer ──────────────────────────────────────────────────────────────────
// Minimal ZIP writer for self-hosted tour downloads, built in the browser.
// "Stored" entries only: tiles, images and audio are already compressed, so deflate would
// cost time for almost nothing. Classic ZIP (no ZIP64): up to 65,535 files and 4 GB;
// bigger tours use the sync script instead (canZip says so before downloading).

const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()

export function crc32(data: Uint8Array): number {
  let c = 0xffffffff
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]!) & 0xff]! ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

export const ZIP_MAX_FILES = 65_535
export const ZIP_MAX_BYTES = 0xffffffff - 1024 * 1024 // headroom for headers

export function canZip(fileCount: number, totalBytes: number): boolean {
  return fileCount <= ZIP_MAX_FILES && totalBytes <= ZIP_MAX_BYTES
}

function dosDateTime(d: Date): { time: number; date: number } {
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2),
    date: (Math.max(d.getFullYear() - 1980, 0) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  }
}

interface Entry { name: Uint8Array; crc: number; size: number; offset: number }

/** Collects files as Blob parts (the browser may keep large ones on disk) and builds the zip. */
export class ZipWriter {
  private parts: BlobPart[] = []
  private entries: Entry[] = []
  private offset = 0
  private readonly stamp: { time: number; date: number }

  constructor(now = new Date()) {
    this.stamp = dosDateTime(now)
  }

  get fileCount() { return this.entries.length }
  get byteLength() { return this.offset }

  add(path: string, data: Uint8Array) {
    if (this.entries.length >= ZIP_MAX_FILES) throw new Error('Too many files for one zip download')
    if (this.offset + data.length > ZIP_MAX_BYTES) throw new Error('Too large for one zip download')
    const name = new TextEncoder().encode(path)
    const crc = crc32(data)
    const h = new DataView(new ArrayBuffer(30))
    h.setUint32(0, 0x04034b50, true)
    h.setUint16(4, 20, true)          // version needed
    h.setUint16(6, 0x0800, true)      // UTF-8 names
    h.setUint16(8, 0, true)           // stored
    h.setUint16(10, this.stamp.time, true)
    h.setUint16(12, this.stamp.date, true)
    h.setUint32(14, crc, true)
    h.setUint32(18, data.length, true)
    h.setUint32(22, data.length, true)
    h.setUint16(26, name.length, true)
    h.setUint16(28, 0, true)
    this.parts.push(h.buffer, name as BlobPart, data as BlobPart)
    this.entries.push({ name, crc, size: data.length, offset: this.offset })
    this.offset += 30 + name.length + data.length
  }

  finish(type = 'application/zip'): Blob {
    const start = this.offset
    let size = 0
    for (const e of this.entries) {
      const c = new DataView(new ArrayBuffer(46))
      c.setUint32(0, 0x02014b50, true)
      c.setUint16(4, 0x0314, true)    // made by: unix, 2.0
      c.setUint16(6, 20, true)
      c.setUint16(8, 0x0800, true)
      c.setUint16(10, 0, true)
      c.setUint16(12, this.stamp.time, true)
      c.setUint16(14, this.stamp.date, true)
      c.setUint32(16, e.crc, true)
      c.setUint32(20, e.size, true)
      c.setUint32(24, e.size, true)
      c.setUint16(28, e.name.length, true)
      c.setUint32(38, (0o100644 << 16) >>> 0, true) // regular file, rw-r--r--
      c.setUint32(42, e.offset, true)
      this.parts.push(c.buffer, e.name as BlobPart)
      size += 46 + e.name.length
    }
    const end = new DataView(new ArrayBuffer(22))
    end.setUint32(0, 0x06054b50, true)
    end.setUint16(8, this.entries.length, true)
    end.setUint16(10, this.entries.length, true)
    end.setUint32(12, size, true)
    end.setUint32(16, start, true)
    this.parts.push(end.buffer)
    return new Blob(this.parts, { type })
  }
}
