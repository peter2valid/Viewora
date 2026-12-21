// Re-uploading a folder: which picked photos are already scenes in the tour.
//
// Each scene made since source hashes existed carries the SHA-256 of the file
// it came from. Older scenes don't, so they match by exact byte size instead
// (two different multi-megabyte panoramas of exactly the same size is very
// unlikely). A scene whose processing failed doesn't count: that photo goes up again.

export interface KnownScene {
  source_hash: string | null
  file_size: number | null
  status?: string | null
}

export interface PickedFile {
  /** SHA-256 hex of the file, or null when the browser couldn't work it out. */
  hash: string | null
  size: number
}

/** For each picked file, true when it is already in the tour or earlier in this same pick. */
export function alreadyUploaded(files: PickedFile[], known: KnownScene[]): boolean[] {
  const live = known.filter(k => k.status !== 'failed')
  const hashes = new Set(live.map(k => k.source_hash).filter((h): h is string => !!h))
  // Only scenes without a hash match by size: one with a hash has its own exact match.
  const legacySizes = new Set(live.filter(k => !k.source_hash && Number(k.file_size) > 0).map(k => Number(k.file_size)))
  const seen = new Set<string>()
  return files.map((f) => {
    if (f.hash) {
      if (hashes.has(f.hash) || seen.has(f.hash)) return true
      seen.add(f.hash)
    }
    return f.size > 0 && legacySizes.has(f.size)
  })
}

/** SHA-256 hex of a file, or null where the browser can't (no secure context). */
export async function fingerprintFile(file: Blob): Promise<string | null> {
  const subtle = globalThis.crypto?.subtle
  if (!subtle) return null
  try {
    const digest = await subtle.digest('SHA-256', await file.arrayBuffer())
    return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('')
  } catch {
    return null
  }
}
