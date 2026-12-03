// A scene's first name, from its photo's file name. Owners rename scenes, but
// many never do, so the name visitors see in the scene list often comes from
// here: "03_Interior_equirectangular.jpg" used to show as "03 Interior
// equirectangular", and a camera's random file name as itself.

// Words cameras and stitchers add that say nothing about the place.
const CAMERA_WORDS = new Set([
  'equirectangular', 'equirect', 'equi', 'pano', 'panorama', 'stitched', 'stitch', 'merged',
  'img', 'dsc', 'dscf', 'dji', 'pxl', 'vid', 'photo', 'image', 'insta360', 'ricoh', 'theta',
  'gopro', 'hdr', 'final', 'edited', 'edit', 'copy', 'export', 'web', 'hq', 'lowres', 'highres',
  '360', '360x180', 'sphere', 'spherical', 'er',
])

function looksRandom(s: string): boolean {
  const letters = s.replace(/[^a-z]/gi, '')
  if (letters.length < 6) return false
  const vowels = letters.replace(/[^aeiouy]/gi, '').length
  return vowels / letters.length < 0.2
}

export function sceneNameFromFile(fileName: string, sceneNumber: number): string {
  const fallback = `Scene ${sceneNumber}`
  const base = fileName.replace(/\.[^/.]+$/, '').replace(/[_\-.]+/g, ' ').trim()
  const words = base.split(/\s+/).filter(Boolean)
    .filter(w => !CAMERA_WORDS.has(w.toLowerCase()))
    // Dates, times and counters: 20240101, 123456, 0001
    .filter(w => !/^\d{4,}$/.test(w))
  // A leading sort number ("03 Interior") orders files; it isn't part of the name.
  while (words.length > 1 && /^\d{1,3}$/.test(words[0]!)) words.shift()
  const name = words.join(' ').trim()
  if (!name || /^\d+$/.test(name) || looksRandom(name)) return fallback
  return (name[0]!.toUpperCase() + name.slice(1)).slice(0, 64)
}
