// Download a 3D map model with progress, a stall timeout and a small
// Cache Storage cache. Model URLs are immutable (each version has its own
// folder), so a cached copy is always right; only the newest few are kept.

const CACHE_NAME = 'viewora-map3d-v1'
const KEEP = 3
const MAX_CACHE_BYTES = 60 * 1048576
const memory = new Map<string, ArrayBuffer>() // this page's session, for reopen without disk reads

export class MapLoadError extends Error {
  constructor(public code: 'network' | 'timeout' | 'http' | 'aborted' | 'too-large', message: string) {
    super(message)
  }
}

export interface FetchModelOptions {
  signal?: AbortSignal
  onProgress?: (loaded: number, total: number | null) => void
  /** Abort when no bytes arrive for this long. */
  stallMs?: number
  maxBytes?: number
}

async function fromCache(url: string): Promise<ArrayBuffer | null> {
  if (memory.has(url)) return memory.get(url)!
  try {
    if (typeof caches === 'undefined') return null
    const cache = await caches.open(CACHE_NAME)
    const hit = await cache.match(url)
    if (!hit) return null
    const buf = await hit.arrayBuffer()
    memory.set(url, buf)
    return buf
  } catch {
    return null
  }
}

async function toCache(url: string, buf: ArrayBuffer) {
  memory.clear() // one model in memory at a time is enough
  memory.set(url, buf)
  if (buf.byteLength > MAX_CACHE_BYTES) return
  try {
    if (typeof caches === 'undefined') return
    const cache = await caches.open(CACHE_NAME)
    await cache.put(url, new Response(buf, { headers: { 'content-type': 'model/gltf-binary', 'x-cached-at': String(Date.now()) } }))
    const keys = await cache.keys()
    if (keys.length > KEEP) {
      const dated = await Promise.all(keys.map(async k => ({ k, at: Number((await cache.match(k))?.headers.get('x-cached-at') ?? 0) })))
      dated.sort((a, b) => b.at - a.at)
      await Promise.all(dated.slice(KEEP).map(d => cache.delete(d.k)))
    }
  } catch { /* quota or private mode: fine without a cache */ }
}

export async function fetchModelBytes(url: string, opts: FetchModelOptions = {}): Promise<ArrayBuffer> {
  const cached = await fromCache(url)
  if (cached) {
    opts.onProgress?.(cached.byteLength, cached.byteLength)
    return cached
  }
  const ctrl = new AbortController()
  const onAbort = () => ctrl.abort()
  opts.signal?.addEventListener('abort', onAbort)
  let stalled = false
  let timer: ReturnType<typeof setTimeout> | null = null
  const stallMs = opts.stallMs ?? 20_000
  const arm = () => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => { stalled = true; ctrl.abort() }, stallMs)
  }
  try {
    arm()
    let res: Response
    try {
      res = await fetch(url, { signal: ctrl.signal, mode: 'cors', credentials: 'omit' })
    } catch {
      if (stalled) throw new MapLoadError('timeout', 'The map is taking too long to download.')
      if (opts.signal?.aborted) throw new MapLoadError('aborted', 'Cancelled')
      throw new MapLoadError('network', 'The map could not be downloaded. Check your connection.')
    }
    if (!res.ok) throw new MapLoadError('http', `The map file could not be loaded (error ${res.status}).`)
    const total = Number(res.headers.get('content-length')) || null
    if (total && opts.maxBytes && total > opts.maxBytes) throw new MapLoadError('too-large', 'This map is too large for this device.')
    if (!res.body) {
      const buf = await res.arrayBuffer()
      opts.onProgress?.(buf.byteLength, buf.byteLength)
      await toCache(url, buf)
      return buf
    }
    const reader = res.body.getReader()
    const chunks: Uint8Array[] = []
    let loaded = 0
    for (;;) {
      let step: ReadableStreamReadResult<Uint8Array>
      try {
        step = await reader.read()
      } catch {
        if (stalled) throw new MapLoadError('timeout', 'The download stalled. Check your connection and try again.')
        if (opts.signal?.aborted) throw new MapLoadError('aborted', 'Cancelled')
        throw new MapLoadError('network', 'The download was interrupted. Try again.')
      }
      if (step.done) break
      chunks.push(step.value)
      loaded += step.value.byteLength
      if (opts.maxBytes && loaded > opts.maxBytes) { ctrl.abort(); throw new MapLoadError('too-large', 'This map is too large for this device.') }
      arm()
      opts.onProgress?.(loaded, total)
    }
    const out = new Uint8Array(loaded)
    let o = 0
    for (const c of chunks) { out.set(c, o); o += c.byteLength }
    await toCache(url, out.buffer)
    return out.buffer
  } finally {
    if (timer) clearTimeout(timer)
    opts.signal?.removeEventListener('abort', onAbort)
  }
}

/** Forget an entry (e.g. it failed to parse, so the cached copy may be bad). */
export async function evictModel(url: string) {
  memory.delete(url)
  try { if (typeof caches !== 'undefined') await (await caches.open(CACHE_NAME)).delete(url) } catch { /* ignore */ }
}

/** Put bytes the browser already has (a model it just uploaded) in the cache. */
export async function seedModelCache(url: string, buf: ArrayBuffer) {
  await toCache(url, buf)
}
