import { blurEllipse, type BlurArea } from '~/features/editor/composables/useBlur'

// Pictures for the instant preview (shared/utils/viewerAdapters/photoPreview.ts).

let last: { url: string; image: Promise<HTMLImageElement> } | null = null

/**
 * An image the 3D view may use. Fetched under its own address: the studios show
 * the same file in a plain <img>, and a browser can hand that cached copy back
 * without the permission WebGL needs. Call it early; the last one is kept.
 */
export function previewImage(url: string): Promise<HTMLImageElement> {
  if (last?.url === url) return last.image
  const image = load(url)
  last = { url, image }
  image.catch(() => { if (last?.image === image) last = null })
  return image
}

/** Lets the kept picture go (a 360° photo is large). */
export function forgetPreviewImage() { last = null }

async function load(url: string): Promise<HTMLImageElement> {
  const image = new Image()
  if (url.startsWith('data:')) {
    image.src = url
    await image.decode()
    return image
  }
  const res = await fetch(`${url}${url.includes('?') ? '&' : '?'}preview=1`)
  if (!res.ok) throw new Error(`preview image ${res.status}`)
  const blobUrl = URL.createObjectURL(await res.blob())
  try {
    image.src = blobUrl
    await image.decode()
    return image
  } finally {
    URL.revokeObjectURL(blobUrl)
  }
}

/** The whole photo with these areas blurred past recognition, as the server will. */
export function paintBlur(photo: HTMLImageElement, areas: BlurArea[]): HTMLCanvasElement {
  const W = photo.naturalWidth, H = photo.naturalHeight
  const out = document.createElement('canvas')
  out.width = W
  out.height = H
  const c = out.getContext('2d')!
  c.drawImage(photo, 0, 0)
  // Shrunk to a few pixels and stretched back: works in every browser, unlike canvas filters.
  const tiny = document.createElement('canvas')
  tiny.width = tiny.height = 6
  const t = tiny.getContext('2d')!
  for (const area of areas) {
    const e = blurEllipse(area)
    const w = e.width * W, h = e.height * H, x = e.left * W, y = e.top * H
    // The photo's left and right edges meet: an area across them is drawn on both sides.
    t.clearRect(0, 0, 6, 6)
    for (const shift of [-W, 0, W]) t.drawImage(photo, ((shift - x) / w) * 6, (-y / h) * 6, (W / w) * 6, (H / h) * 6)
    for (const shift of [-W, 0, W]) {
      if (x + shift > W || x + shift + w < 0) continue
      c.save()
      c.beginPath()
      c.ellipse(x + shift + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2)
      c.clip()
      c.imageSmoothingQuality = 'high'
      c.drawImage(tiny, x + shift, y, w, h)
      c.restore()
    }
  }
  return out
}
