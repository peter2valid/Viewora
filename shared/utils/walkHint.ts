// "Tap the arrows to move around": when a first-time visitor sees it.
// It follows "Swipe to explore": 2 s after they've done that first swipe,
// whether or not they go on swiping (waiting for a pause made it come ~15 s
// late for people who kept looking around).

/** After the first swipe ends. */
export const WALK_HINT_DELAY_MS = 2000
/** One long first drag: don't wait for the finger to lift any longer than this. */
export const WALK_HINT_LONG_DRAG_MS = 4000
/** On screen: two turns of its 2.4 s animation, then it leaves by itself. */
export const WALK_HINT_SHOW_MS = 4800
/** Long enough to have read it: from here a touch sends it away. Sooner, it stays through the swipe. */
export const WALK_HINT_READ_MS = 2000
/** Something is over the arrows (a card, a map, a guided visit): look again this often. */
const RETRY_MS = 250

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
  /** When it is due: set by the first touch, brought forward by its end, then fixed. */
  let due: number | null = null
  let swiped = false
  let shownAt: number | null = null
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
    shownAt = now()
    setVisible(true)
    after(WALK_HINT_SHOW_MS, finish)
  }

  return {
    /** A finger or the mouse button went down on the picture. */
    down() {
      if (done) return
      if (due === null) {
        due = now() + WALK_HINT_LONG_DRAG_MS
        after(WALK_HINT_LONG_DRAG_MS, tryShow)
      } else if (shownAt !== null && now() - shownAt >= WALK_HINT_READ_MS) finish()
    },
    /** ...and came off again. Only the first time counts. */
    up() {
      if (done || due === null || swiped) return
      swiped = true
      const wait = Math.min(due, now() + WALK_HINT_DELAY_MS) - now()
      if (wait > 0) after(wait, tryShow)
    },
    /** Something took over the picture (a card, a visit, VR): step aside, and come back after it. */
    interrupt() {
      if (done || shownAt === null) return
      hide()
      after(WALK_HINT_DELAY_MS, tryShow)
    },
    /** They walked by an arrow, a pin or the floor: they know. */
    walked: finish,
    destroy() { done = true; clear(); hide() },
  }
}
export type WalkHint = ReturnType<typeof createWalkHint>
