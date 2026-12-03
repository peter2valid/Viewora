// Keeps the phone's screen on while something plays that nobody is touching
// (a guided visit narrating on its own), so the phone's own 30 s – 5 min
// screen timeout doesn't dim and lock it mid-visit.
//
// Uses the Screen Wake Lock API (Chrome / Samsung Internet on Android, Safari
// 16.4+). Best effort: it needs https, an iframe host must allow
// "screen-wake-lock" (our embed code does), and the browser can refuse
// (battery saver). The browser drops the lock whenever the tab is hidden, so
// it is taken again when the tab comes back while still wanted.

export interface ScreenWake {
  /** true: keep the screen on; false: let the phone's timeout apply again. */
  set(on: boolean): void
  dispose(): void
}

export function screenWake(): ScreenWake {
  let wanted = false
  let lock: any = null
  let asking = false

  async function take() {
    const wl = typeof navigator !== 'undefined' ? (navigator as any).wakeLock : null
    if (!wl || lock || asking || document.visibilityState !== 'visible') return
    asking = true
    try {
      const l = await wl.request('screen')
      if (!wanted) { l.release?.().catch?.(() => {}); return }
      lock = l
      l.addEventListener?.('release', () => { if (lock === l) lock = null })
    } catch { /* unsupported, blocked or battery saver: carry on without it */ }
    finally { asking = false }
  }
  function drop() {
    const l = lock
    lock = null
    try { l?.release?.().catch?.(() => {}) } catch { /* noop */ }
  }
  const onVisibility = () => { if (wanted && document.visibilityState === 'visible') void take() }
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility)

  return {
    set(on) {
      if (on === wanted) return
      wanted = on
      if (on) void take()
      else drop()
    },
    dispose() {
      wanted = false
      drop()
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility)
    },
  }
}
