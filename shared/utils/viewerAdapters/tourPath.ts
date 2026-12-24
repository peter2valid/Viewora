// Which pages draw tours the light way (panoAdapter.ts). Its own file so the
// server-rendered page can ask without loading three.js.

export function isEmbedPath(path: string): boolean { return /^\/(embed|spin)\//.test(path) }

/** Every page a visitor (or the owner previewing) sees a tour on; not the editor. */
export function isTourPath(path: string): boolean { return isEmbedPath(path) || /^\/(p|view\/p)\//.test(path) }

/** `?pano=0` = the tiled viewer, `1` = light, `force` = light without the device checks. */
export function panoModeFor(path: string, query: unknown): 'off' | 'on' | 'force' {
  if (query === 'force') return 'force'
  if (query === '1') return 'on'
  return query !== '0' && isTourPath(path) ? 'on' : 'off'
}
