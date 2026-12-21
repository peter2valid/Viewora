// Client-side checks for a 3D map import, run before anything is uploaded.
// The server repeats the important ones (viewora-backend gltfCheck.ts); these
// exist so a wrong file is caught in a second, with a clear message, instead
// of after a long upload on mobile data.
//
// Formats are a registry so another one (USDZ) can be added later: give it a
// detector, a loader in features/map3d/engine.ts and a server check.

export const MAP_MODEL_MAX_BYTES = 80 * 1048576
export const MAP_MODEL_MAX_TOTAL_BYTES = 120 * 1048576
export const MAP_MODEL_WARN_BYTES = 25 * 1048576
export const MAP_MODEL_MAX_FILES = 64

export type MapModelFormat = 'glb' | 'gltf'

export interface MapFileSet {
  format: MapModelFormat
  main: File
  /** .bin and textures of a .gltf, keyed by their clean relative name. */
  assets: Map<string, File>
  totalBytes: number
  warnings: string[]
}

const GLB_MAGIC = [0x67, 0x6c, 0x54, 0x46] // "glTF"
const ASSET_RE = /\.(bin|png|jpe?g|webp|ktx2|avif)$/i
// Browsers report these for .glb / .gltf (often nothing at all).
const OK_MIME: Record<MapModelFormat, string[]> = {
  glb: ['', 'model/gltf-binary', 'application/octet-stream', 'model/gltf.binary', 'application/x-glb'],
  gltf: ['', 'model/gltf+json', 'application/json', 'application/octet-stream', 'text/plain'],
}
const ASSET_MIME = ['', 'application/octet-stream', 'image/png', 'image/jpeg', 'image/webp', 'image/ktx2', 'image/avif']

/** Same rule as the server: simple names, at most one folder. */
export function cleanBundlePath(name: string): string | null {
  const n = name.trim().replace(/^\.\//, '')
  if (!n || n.length > 160) return null
  if (n.includes('\\') || n.includes('..') || n.startsWith('/')) return null
  const parts = n.split('/')
  if (parts.length > 2) return null
  if (!parts.every(p => /^[\w][\w.-]*$/.test(p))) return null
  return n
}

export function formatOf(name: string): MapModelFormat | null {
  const n = name.toLowerCase()
  if (n.endsWith('.glb')) return 'glb'
  if (n.endsWith('.gltf')) return 'gltf'
  return null
}

export function isGlbMagic(head: Uint8Array): boolean {
  return head.length >= 4 && GLB_MAGIC.every((b, i) => head[i] === b)
}

async function readHead(file: Blob, n: number): Promise<Uint8Array> {
  return new Uint8Array(await file.slice(0, n).arrayBuffer())
}

export function formatBytes(n: number): string {
  if (n >= 1048576) return `${(n / 1048576).toFixed(n >= 10 * 1048576 ? 0 : 1)} MB`
  if (n >= 1024) return `${Math.round(n / 1024)} KB`
  return `${n} B`
}

/** Path inside a dropped folder, when the browser gives one. */
function relName(f: File): string {
  const rel = (f as any).webkitRelativePath as string | undefined
  if (rel && rel.includes('/')) {
    // "lodge/textures/a.png" → "textures/a.png" (drop the top folder)
    return rel.split('/').slice(1).join('/')
  }
  return f.name
}

/**
 * Sort a drop or pick into one importable model, or a user-facing error.
 * Accepts one .glb, or one .gltf with its .bin and texture files.
 */
export async function prepareMapFiles(files: File[] | FileList): Promise<MapFileSet | { error: string }> {
  const list = Array.from(files)
  if (!list.length) return { error: 'Choose a .glb file to import.' }
  if (list.length > MAP_MODEL_MAX_FILES) return { error: `That's ${list.length} files; a model can have at most ${MAP_MODEL_MAX_FILES}.` }

  const mains = list.filter(f => formatOf(f.name))
  const imageOnly = list.every(f => /\.(png|jpe?g|svg)$/i.test(f.name))
  if (!mains.length) {
    if (imageOnly) return { error: 'That\'s a picture. Flat PNG, JPG and SVG floor plans go in the Floor Plan tab; this tab is for 3D models (.glb).' }
    if (list.some(f => /\.usdz$/i.test(f.name))) return { error: 'USDZ isn\'t supported yet. Export the model as .glb (in Blender: File → Export → glTF 2.0, format "glTF Binary").' }
    if (list.some(f => /\.(fbx|obj|dae|3ds|blend|skp|max|stl)$/i.test(f.name))) return { error: 'This format can\'t be shown on the web directly. Export it as .glb (glTF Binary) first.' }
    return { error: 'Choose a .glb file (or a .gltf with its textures).' }
  }
  if (mains.length > 1) return { error: 'Import one model at a time.' }
  const main = mains[0]
  const format = formatOf(main.name)!
  if (!OK_MIME[format].includes(main.type)) return { error: `${main.name} doesn't look like a ${format.toUpperCase()} file (${main.type}).` }
  if (main.size === 0) return { error: `${main.name} is empty.` }
  if (main.size > MAP_MODEL_MAX_BYTES) return { error: `${main.name} is ${formatBytes(main.size)}; the limit is ${formatBytes(MAP_MODEL_MAX_BYTES)}. Compress it with gltf-transform (Draco or Meshopt) first.` }

  const head = await readHead(main, 64)
  if (format === 'glb') {
    if (!isGlbMagic(head)) return { error: `${main.name} isn't a real GLB file (its first bytes are wrong). Re-export it as glTF Binary.` }
    const version = new DataView(head.buffer, head.byteOffset, head.byteLength).getUint32(4, true)
    if (version !== 2) return { error: 'Only glTF 2.0 models are supported. Re-export it as glTF 2.0.' }
    if (list.length > 1) return { error: 'A .glb file already holds its textures. Import just the .glb.' }
  } else {
    const text = new TextDecoder().decode(head).trimStart()
    if (!text.startsWith('{')) return { error: `${main.name} isn't a valid .gltf file.` }
  }

  const assets = new Map<string, File>()
  for (const f of list) {
    if (f === main) continue
    const name = cleanBundlePath(relName(f))
    if (!name) return { error: `${f.name} has a name the web can't use safely. Rename it with letters, digits, dashes or underscores only, and update the .gltf.` }
    if (!ASSET_RE.test(name)) return { error: `${f.name} isn't part of a glTF model (.bin or texture). Remove it and try again.` }
    if (!ASSET_MIME.includes(f.type)) return { error: `${f.name} has an unexpected type (${f.type}).` }
    if (f.size > MAP_MODEL_MAX_BYTES) return { error: `${f.name} is larger than ${formatBytes(MAP_MODEL_MAX_BYTES)}.` }
    if (assets.has(name.toLowerCase())) return { error: `${name} is included twice.` }
    assets.set(name, f)
  }
  const totalBytes = list.reduce((s, f) => s + f.size, 0)
  if (totalBytes > MAP_MODEL_MAX_TOTAL_BYTES) return { error: `These files add up to ${formatBytes(totalBytes)}; the limit is ${formatBytes(MAP_MODEL_MAX_TOTAL_BYTES)}.` }

  const warnings: string[] = []
  if (totalBytes > MAP_MODEL_WARN_BYTES) {
    warnings.push(`This model is ${formatBytes(totalBytes)}. Visitors on mobile data will wait for it; compressing it with gltf-transform (Draco/Meshopt + KTX2 textures) usually makes it 5–10× smaller.`)
  }
  return { format, main, assets, totalBytes, warnings }
}

/** Every URI a parsed .gltf references that isn't inline (for "missing file" checks). */
export function gltfReferences(json: any): string[] {
  const out: string[] = []
  for (const k of ['buffers', 'images']) {
    for (const item of Array.isArray(json?.[k]) ? json[k] : []) {
      const uri = item?.uri
      if (typeof uri === 'string' && uri && !uri.startsWith('data:')) {
        try { out.push(decodeURIComponent(uri).replace(/^\.\//, '')) } catch { out.push(uri) }
      }
    }
  }
  return [...new Set(out)]
}

/** For a .gltf: the referenced files that weren't included, or an unsafe reference. */
export async function missingGltfFiles(set: MapFileSet): Promise<{ missing: string[]; unsafe: string[] }> {
  if (set.format !== 'gltf') return { missing: [], unsafe: [] }
  let json: any
  try { json = JSON.parse(await set.main.text()) } catch { return { missing: [], unsafe: ['(the .gltf file is not valid JSON)'] } }
  const refs = gltfReferences(json)
  const have = new Set([...set.assets.keys()].map(k => k.toLowerCase()))
  const unsafe = refs.filter(r => /^[a-z][a-z0-9+.-]*:/i.test(r) || !cleanBundlePath(r))
  const missing = refs.filter(r => !unsafe.includes(r) && !have.has(r.toLowerCase()))
  return { missing, unsafe }
}
