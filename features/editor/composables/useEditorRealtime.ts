// Keeps the editor in step with changes made elsewhere (another tab, a
// teammate, the media worker) without Supabase Realtime.
//
// It used to subscribe to Postgres Changes on `scenes` and (unfiltered) on
// `hotspots`. That kept Realtime decoding the database's change log and
// re-checking row access for every open editor on every write, which drained
// the project's Disk IO budget. Instead:
//  - scenes still processing are polled by EditorShell (every 6 s), and
//  - everything is reloaded when the editor tab comes back into view after
//    being away a little while (another tab may have changed things).

/** Away at least this long before coming back reloads. */
const AWAY_MS = 10_000

type ChangePayload = { eventType?: string; new?: Record<string, any>; old?: Record<string, any> }

export function useEditorRealtime(
  _spaceId: string,
  onRefresh: () => void,
  isActive: () => boolean,
  /** Kept for the old signature (realtime echoes); unused now. */
  _isOwnEcho: (table: 'scenes' | 'hotspots', payload: ChangePayload) => boolean = () => false,
) {
  let hiddenAt: number | null = null
  let refreshTimer: ReturnType<typeof setTimeout> | null = null
  let listening = false

  function refreshSoon() {
    if (!isActive()) return
    if (refreshTimer) clearTimeout(refreshTimer)
    refreshTimer = setTimeout(() => {
      refreshTimer = null
      if (isActive()) onRefresh()
    }, 200)
  }

  function onVisibility() {
    if (document.visibilityState === 'hidden') {
      hiddenAt = Date.now()
      return
    }
    const away = hiddenAt === null ? 0 : Date.now() - hiddenAt
    hiddenAt = null
    if (away >= AWAY_MS) refreshSoon()
  }

  function start() {
    stop()
    if (typeof document === 'undefined') return
    document.addEventListener('visibilitychange', onVisibility)
    listening = true
  }

  function stop() {
    if (listening && typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility)
    listening = false
    hiddenAt = null
    if (refreshTimer) { clearTimeout(refreshTimer); refreshTimer = null }
  }

  return { start, stop }
}
