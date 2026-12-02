// A new version went live while this page was loading or open: the app files it
// asks for (/_nuxt/<hash>.js) no longer exist, so it hangs half-loaded or a
// page won't open. Reload once to pick up the new version. Never twice within
// a minute, so a real outage can't cause a reload loop.

const KEY = 'vo-stale-build-reload'
const WINDOW_MS = 60_000

function reloadOnce(reason: string) {
  try {
    const last = Number(sessionStorage.getItem(KEY) || 0)
    if (Date.now() - last < WINDOW_MS) return
    sessionStorage.setItem(KEY, String(Date.now()))
  } catch {
    return // no storage: don't risk a loop
  }
  console.warn(`[Viewora] Reloading for the new version (${reason})`)
  window.location.reload()
}

export default defineNuxtPlugin((nuxtApp) => {
  // Vite: a dynamic import's preload failed (the file was replaced).
  window.addEventListener('vite:preloadError', (e) => {
    e.preventDefault()
    reloadOnce('preload')
  })
  // A route's code failed to load.
  nuxtApp.hook('app:chunkError', () => reloadOnce('chunk'))
  // A <script>/<link> for an app file failed (404 after a deploy).
  window.addEventListener('error', (e) => {
    const el = e.target as HTMLScriptElement | HTMLLinkElement | null
    const url = (el && ('src' in el ? el.src : (el as HTMLLinkElement).href)) || ''
    if (url.includes('/_nuxt/')) reloadOnce('asset')
  }, true)
})
