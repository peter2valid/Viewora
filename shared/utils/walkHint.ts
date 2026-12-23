// "Tap the arrows to move around": when a first-time visitor sees it.
// It comes after they have looked around (the "Swipe to explore" hint's job),
// once their finger has been off the picture for a moment, never mid-swipe.

/** Finger off the picture this long: they have stopped to look. */
export const WALK_HINT_QUIET_MS = 2500
/** Someone who keeps swiping never stops that long: after this much looking around… */
export const WALK_HINT_LATE_MS = 8000
/** …a shorter pause will do. */
export const WALK_HINT_LATE_QUIET_MS = 1000
/** On screen: two turns of its 2.4 s animation, then it leaves by itself. */
export const WALK_HINT_SHOW_MS = 4800
/** Touched away sooner than this, it wasn't read: it may come back at the next pause. */
export const WALK_HINT_READ_MS = 1200
export const WALK_HINT_MAX_SHOWS = 3
/** Something is over the arrows (a card, a map, a guided visit): look again this often. */
const RETRY_MS = 500

/** How long to wait from the last lift of the finger. `sinceFirst`: from the first touch to that lift. */
export function walkHintDelay(sinceFirst: number): number {
  return sinceFirst >= WALK_HINT_LATE_MS ? WALK_HINT_LATE_QUIET_MS : WALK_HINT_QUIET_MS
}

export interface WalkHintDeps {
  /** Are the arrows on screen, with nothing else asking for attention? */
  canShow: () => boolean
  setVisible: (on: boolean) => void
  /** Read, or no longer needed: never again in this browser. */
  onDone: () => void
  now?: () => number
}

/** Tell it about touches on the picture and about walks; it decides when to show. */
export function createWalkHint({ canShow, setVisible, onDone, now = () => performance.now() }: WalkHintDeps) {
  let timer: ReturnType<typeof setTimeout> | null = null
  let firstTouch: number | null = null
  let shownAt: number | null = null
  let shows = 0
  let done = false

  const clear = () => { if (timer) clearTimeout(timer); timer = null }
  const after = (ms: number, fn: () => void) => { clear(); timer = setTimeout(fn, ms) }
  function finish() {
    if (done) return
    done = true
    clear()
    hide()
    onDone()
  }
  function hide() {
    if (shownAt === null) return
    shownAt = null
    setVisible(false)
  }
  function tryShow() {
    if (!canShow()) { after(RETRY_MS, tryShow); return }
    shows++
    shownAt = now()
    setVisible(true)
    after(WALK_HINT_SHOW_MS, finish)
  }

  return {
    /** A finger or the mouse button went down on the picture. */
    down() {
      if (done) return
      firstTouch ??= now()
      const read = shownAt !== null && now() - shownAt >= WALK_HINT_READ_MS
      if (read || (shownAt !== null && shows >= WALK_HINT_MAX_SHOWS)) { finish(); return }
      clear()
      hide()
    },
    /** …and came off again. */
    up() {
      if (done || firstTouch === null) return
      after(walkHintDelay(now() - firstTouch), tryShow)
    },
    /** Something took over the picture (a card, a visit, VR): step aside, and come back after it. */
    interrupt() {
      if (done || shownAt === null) return
      hide()
      if (shows >= WALK_HINT_MAX_SHOWS) finish()
      else after(WALK_HINT_QUIET_MS, tryShow)
    },
    /** They walked by an arrow, a pin or the floor: they know. */
    walked: finish,
    destroy() { done = true; clear(); hide() },
  }
}
export type WalkHint = ReturnType<typeof createWalkHint>
