// Fetches and decodes one panorama tile off the main thread.
// Firefox decodes an <img> handed to createImageBitmap, and anything uploaded to
// WebGL, on the main thread (profiled: ~1/3 of main-thread time while a room
// streamed in). A Blob decoded inside a worker never touches it.
const OPTS: ImageBitmapOptions = { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }

// A Blob may be sent instead of a URL (already downloaded on the page, panoAdapter.ts).
self.onmessage = async (e: MessageEvent<{ id: number; url?: string; blob?: Blob }>) => {
  const { id, url, blob } = e.data
  try {
    let data = blob
    if (!data) {
      const res = await fetch(url!)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      data = await res.blob()
    }
    const bitmap = await createImageBitmap(data, OPTS)
    ;(self as any).postMessage({ id, bitmap }, [bitmap])
  } catch (err) {
    ;(self as any).postMessage({ id, error: String((err as Error)?.message ?? err) })
  }
}
