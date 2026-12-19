<template>
  <div ref="boxEl" class="srv" :class="{ 'srv--ready': shown }">
    <canvas
      ref="canvasEl"
      class="srv__canvas"
      tabindex="0"
      :aria-label="`${currentName}: drag to look around`"
      @pointerdown="onDown"
      @pointermove="onMove"
      @pointerup="onUp"
      @pointercancel="onUp"
      @lostpointercapture="onUp"
      @keydown="onKey"
    />

    <!-- First room still on its way -->
    <Transition name="srv-fade">
      <div v-if="!shown && !failed" class="srv__opening" aria-live="polite">
        <span class="srv__spinner" aria-hidden="true" />
        <span>Opening {{ currentName }}…</span>
      </div>
    </Transition>

    <!-- A photo that didn't come: here it really is the connection -->
    <div v-if="failed" class="srv__failed" role="alert">
      <div class="srv__card">
        <span class="srv__card-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9" /><path d="M12 8v4M12 16h.01" /></svg>
        </span>
        <b>{{ currentName }} didn't load</b>
        <span>Check your connection and try again.</span>
        <button type="button" class="srv__btn" @click="retry">Try again</button>
      </div>
    </div>

    <!-- One-time explanation (per visit): over the whole viewer, buttons included -->
    <Teleport :to="rootEl || 'body'" :disabled="!rootEl">
    <Transition name="srv-fade">
      <div v-if="noticeOpen" class="srv-notice-wrap" @pointerdown.self="closeNotice">
        <div class="srv__card srv__notice" role="dialog" aria-modal="false" aria-labelledby="srv-notice-title">
          <span class="srv__card-icon srv__card-icon--soft" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="6" width="18" height="12" rx="2.5" /><path d="M7 12h10M14 9l3 3-3 3" /></svg>
          </span>
          <b id="srv-notice-title">You're in simple view</b>
          <span>This phone can't run the full 3D tour, so we're showing a lighter version that works smoothly on it.</span>
          <ul class="srv__tips">
            <li><span aria-hidden="true">↔</span> Drag the photo to look around the room</li>
            <li><span aria-hidden="true">›</span> Use the arrows or tap a room below to move</li>
          </ul>
          <button type="button" class="srv__btn" @click="closeNotice">Got it</button>
        </div>
      </div>
    </Transition>
    </Teleport>

    <!-- Drag hint, the first time -->
    <Transition name="srv-fade">
      <div v-if="hintOn && shown && !noticeOpen" class="srv__hint" aria-hidden="true">
        <svg class="srv__hand" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11V5.5a1.5 1.5 0 0 1 3 0V10m0-.5V4.5a1.5 1.5 0 0 1 3 0V10m0-1a1.5 1.5 0 0 1 3 0v5a6 6 0 0 1-6 6h-.6a6 6 0 0 1-4.6-2.2L4.6 15a1.5 1.5 0 0 1 2.2-2L9 15" /></svg>
        <span>Drag to look around</span>
      </div>
    </Transition>

    <!-- Room bar: name, where you are, previous / next -->
    <div class="srv__bar" :style="{ bottom: `${barBottom}px` }">
      <button type="button" class="srv__nav" :disabled="!prevId" aria-label="Previous room" @click="go(prevId)">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
      </button>
      <button type="button" class="srv__room" aria-live="polite" :aria-label="`${currentName}, room ${index + 1} of ${scenes.length}. About simple view`" @click="noticeOpen = true">
        <span class="srv__name">{{ currentName }}</span>
        <span class="srv__count">
          <span v-if="switching" class="srv__dot" aria-hidden="true" />
          {{ index + 1 }} of {{ scenes.length }} · Simple view
          <svg class="srv__i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></svg>
        </span>
      </button>
      <button type="button" class="srv__nav" :disabled="!nextId" aria-label="Next room" @click="go(nextId)">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
/**
 * Drag-to-look view of each room, for phones that can't run the 3D tour
 * (no WebGL2, see shared/utils/simpleView.ts). The room's 360 photo is one
 * wide picture; the visitor slides it around (it wraps all the way round)
 * and a little up and down. Drawn on a plain 2D canvas: on a 1 GB phone that
 * is two drawImage calls a frame from a ~1-2048 px picture, nothing more.
 *
 * Feel: the photo follows the finger exactly; let go and it glides on with
 * the speed of the last ~100 ms of the drag, slowing evenly whatever the
 * frame rate. Drawing happens in animation frames only, never in the touch
 * handlers. Each room shows a quick small picture first, then a sharper one.
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

export interface SimpleScene {
  id: string
  name: string
  /** Quick, small picture (~1024 wide). */
  sd: string
  /** Sharper picture (~2048 wide), swapped in when it arrives. */
  hd: string
  /** Start view, radians (yaw 0 = middle of the photo). */
  yaw: number
  pitch: number
}

const props = defineProps<{
  scenes: SimpleScene[]
  activeId: string
  /** The viewer's root: the room bar sits above its dock. */
  rootEl?: HTMLElement | null
}>()
const emit = defineEmits<{ (e: 'select', id: string): void; (e: 'shown', id: string): void }>()

const boxEl = ref<HTMLElement | null>(null)
const canvasEl = ref<HTMLCanvasElement | null>(null)

const index = computed(() => Math.max(0, props.scenes.findIndex(s => s.id === props.activeId)))
const current = computed(() => props.scenes[index.value] ?? null)
const currentName = computed(() => current.value?.name || 'This room')
const prevId = computed(() => props.scenes[index.value - 1]?.id ?? '')
const nextId = computed(() => props.scenes[index.value + 1]?.id ?? '')

const shown = ref(false)      // a room is on screen
const failed = ref(false)
const switching = ref(false)  // next room's picture on its way
const noticeOpen = ref(false)
const hintOn = ref(false)
const barBottom = ref(24)

const NOTICE_KEY = 'vo-simple-notice'
const HINT_KEY = 'vo-simple-hint'
const VFOV = (110 * Math.PI) / 180 // height of the band shown, as an angle
const MAX_PITCH = (35 * Math.PI) / 180
const FADE_MS = 280
const GLIDE_TAU = 325 // ms: glide speed falls to 37% in this time
const MIN_GLIDE = 0.02 // px/ms

// ── View state (applied in animation frames) ──────────────────────────────
let yaw = 0
let pitch = 0
let cw = 0, ch = 0, dpr = 1
let cur: HTMLImageElement | null = null
let prev: HTMLImageElement | null = null
let fadeStart = 0
let raf = 0
let dirty = true
let loadToken = 0

// Drag
let dragId: number | null = null
let lastX = 0, lastY = 0
let pendX = 0, pendY = 0
let samples: Array<{ t: number; x: number; y: number }> = []
let vx = 0, vy = 0
let gliding = false
let lastFrameT = 0

/** Size of the whole photo as drawn (CSS px), for the current box. */
function scaled(): { W: number; H: number } {
  const W = Math.max(ch * (2 * Math.PI / VFOV), cw * 2.2)
  return { W, H: W / 2 }
}

function clampPitch(p: number): number {
  const { H } = scaled()
  const half = (ch / H) * (Math.PI / 2) // half the band shown, as an angle
  const lim = Math.max(0, Math.min(MAX_PITCH, Math.PI / 2 - half - 0.02))
  return Math.max(-lim, Math.min(lim, p))
}

function wrapYaw(y: number): number {
  const t = 2 * Math.PI
  return ((y % t) + t + Math.PI) % t - Math.PI
}

function drawImage(ctx: CanvasRenderingContext2D, im: HTMLImageElement, alpha: number) {
  const iw = im.naturalWidth, ih = im.naturalHeight
  if (!iw || !ih) return
  const { W, H } = scaled()
  const s = iw / W // photo px per CSS px
  // Middle of the view in the drawn photo, then its top-left corner.
  let left = W * (0.5 + yaw / (2 * Math.PI)) - cw / 2
  left = ((left % W) + W) % W
  const top = Math.max(0, Math.min(H - ch, H * (0.5 - pitch / Math.PI) - ch / 2))
  const sy = top * s, sh = Math.min(ih - sy, ch * s)
  const sx = left * s, sw = cw * s
  ctx.globalAlpha = alpha
  if (sx + sw <= iw) {
    ctx.drawImage(im, sx, sy, sw, sh, 0, 0, cw, ch)
  } else {
    // Wraps past the photo's right edge: the rest comes from its left edge.
    const first = iw - sx
    const firstW = first / s
    ctx.drawImage(im, sx, sy, first, sh, 0, 0, firstW, ch)
    ctx.drawImage(im, 0, sy, sw - first, sh, firstW, 0, cw - firstW, ch)
  }
  ctx.globalAlpha = 1
}

function frame(t: number) {
  raf = 0
  const dt = lastFrameT ? Math.min(64, t - lastFrameT) : 16
  lastFrameT = t
  const { W, H } = scaled()
  // Finger movement since the last frame.
  if (pendX || pendY) {
    yaw = wrapYaw(yaw - (pendX / W) * 2 * Math.PI)
    pitch = clampPitch(pitch + (pendY / H) * Math.PI)
    pendX = pendY = 0
    dirty = true
  }
  // Glide after letting go: even slowing whatever the frame rate.
  if (gliding) {
    yaw = wrapYaw(yaw - ((vx * dt) / W) * 2 * Math.PI)
    pitch = clampPitch(pitch + ((vy * dt) / H) * Math.PI)
    const k = Math.exp(-dt / GLIDE_TAU)
    vx *= k; vy *= k
    if (Math.hypot(vx, vy) < MIN_GLIDE) gliding = false
    dirty = true
  }
  const fading = !!prev && t - fadeStart < FADE_MS
  if (prev && !fading) { prev = null; dirty = true }
  if (dirty || fading) {
    const c = canvasEl.value
    const ctx = c?.getContext('2d', { alpha: false })
    if (c && ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.fillStyle = '#0b0b0f'
      ctx.fillRect(0, 0, cw, ch)
      if (prev) drawImage(ctx, prev, 1)
      if (cur) {
        const k = prev ? Math.min(1, (t - fadeStart) / FADE_MS) : 1
        drawImage(ctx, cur, k * k * (3 - 2 * k))
      }
    }
    dirty = false
  }
  if (dragId !== null || gliding || fading || pendX || pendY) kick()
  else lastFrameT = 0
}

function kick() {
  if (!raf && typeof requestAnimationFrame !== 'undefined') raf = requestAnimationFrame(frame)
}
function redraw() { dirty = true; kick() }

function resize() {
  const box = boxEl.value, c = canvasEl.value
  if (!box || !c) return
  cw = box.clientWidth
  ch = box.clientHeight
  dpr = Math.min(2, window.devicePixelRatio || 1)
  c.width = Math.max(1, Math.round(cw * dpr))
  c.height = Math.max(1, Math.round(ch * dpr))
  pitch = clampPitch(pitch)
  redraw()
}

// ── Touch / mouse ─────────────────────────────────────────────────────────
function onDown(e: PointerEvent) {
  if (dragId !== null) return // one finger drags; a second is ignored
  dragId = e.pointerId
  try { canvasEl.value?.setPointerCapture(e.pointerId) } catch { /* fine */ }
  lastX = e.clientX; lastY = e.clientY
  samples = [{ t: e.timeStamp, x: e.clientX, y: e.clientY }]
  gliding = false
  if (hintOn.value) dismissHint()
}
function onMove(e: PointerEvent) {
  if (e.pointerId !== dragId) return
  pendX += e.clientX - lastX
  pendY += e.clientY - lastY
  lastX = e.clientX; lastY = e.clientY
  samples.push({ t: e.timeStamp, x: e.clientX, y: e.clientY })
  // Keep ~100 ms of movement: the release speed comes from all of it, not the last event.
  while (samples.length > 2 && e.timeStamp - samples[0]!.t > 100) samples.shift()
  kick()
}
function onUp(e: PointerEvent) {
  if (e.pointerId !== dragId) return
  dragId = null
  const a = samples[0], b = samples[samples.length - 1]
  const span = a && b ? b.t - a.t : 0
  // Held still before letting go: no glide.
  if (a && b && span > 8 && e.timeStamp - b.t < 60) {
    vx = (b.x - a.x) / span
    vy = (b.y - a.y) / span
    gliding = Math.hypot(vx, vy) > MIN_GLIDE * 3
  }
  samples = []
  kick()
}
function onKey(e: KeyboardEvent) {
  const step = 60
  if (e.key === 'ArrowLeft') pendX += step
  else if (e.key === 'ArrowRight') pendX -= step
  else if (e.key === 'ArrowUp') pendY += step / 2
  else if (e.key === 'ArrowDown') pendY -= step / 2
  else return
  e.preventDefault()
  kick()
}

// ── Rooms ────────────────────────────────────────────────────────────────
function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    if (!url) { reject(new Error('no picture')); return }
    const im = new Image()
    im.decoding = 'async'
    im.onload = () => {
      // Decoded off the main thread where the browser can, before it's drawn.
      if (typeof im.decode === 'function') im.decode().then(() => resolve(im), () => resolve(im))
      else resolve(im)
    }
    im.onerror = () => reject(new Error('picture failed'))
    im.src = url
  })
}

function prefetch(url: string | undefined) {
  if (!url) return
  const im = new Image()
  im.decoding = 'async'
  im.src = url
}

function showImage(im: HTMLImageElement, fade: boolean) {
  if (fade && cur) { prev = cur; fadeStart = performance.now() }
  cur = im
  redraw()
}

async function openRoom(scene: SimpleScene | null) {
  if (!scene) return
  const token = ++loadToken
  failed.value = false
  switching.value = shown.value
  const first = !shown.value
  let small: HTMLImageElement | null = null
  try {
    small = await loadImage(scene.sd)
  } catch {
    try { small = await loadImage(scene.hd) } catch { /* below */ }
  }
  if (token !== loadToken) return
  switching.value = false
  if (!small) {
    // Nothing on screen yet: say so. A room already showing stays, with the card over it.
    failed.value = true
    return
  }
  yaw = wrapYaw(scene.yaw || 0)
  pitch = clampPitch(scene.pitch || 0)
  gliding = false
  showImage(small, !first)
  shown.value = true
  emit('shown', scene.id)
  if (first) startHintAndNotice()
  // The rooms either side, small pictures only (light on data).
  prefetch(props.scenes[index.value + 1]?.sd)
  prefetch(props.scenes[index.value - 1]?.sd)
  // Then the sharper picture, if it is a different one.
  if (scene.hd && scene.hd !== scene.sd) {
    try {
      const big = await loadImage(scene.hd)
      if (token === loadToken) showImage(big, true)
    } catch { /* the small one stays */ }
  }
}

function go(id: string) {
  if (!id || id === props.activeId) return
  emit('select', id)
}

function retry() {
  failed.value = false
  void openRoom(current.value)
}

watch(() => props.activeId, () => { void openRoom(current.value) })

// ── Notice and hint ──────────────────────────────────────────────────────
function seen(key: string): boolean {
  try { return sessionStorage.getItem(key) === '1' } catch { return false }
}
function remember(key: string) {
  try { sessionStorage.setItem(key, '1') } catch { /* private mode */ }
}
let hintTimer: ReturnType<typeof setTimeout> | null = null
function startHintAndNotice() {
  if (!seen(NOTICE_KEY)) noticeOpen.value = true
  if (!seen(HINT_KEY)) {
    hintOn.value = true
    // Gone after a while even without a drag (counted once the notice is closed).
    if (!noticeOpen.value) hintTimer = setTimeout(dismissHint, 5000)
  }
}
function closeNotice() {
  noticeOpen.value = false
  remember(NOTICE_KEY)
  if (hintOn.value && !hintTimer) hintTimer = setTimeout(dismissHint, 5000)
  canvasEl.value?.focus({ preventScroll: true })
}
function dismissHint() {
  hintOn.value = false
  remember(HINT_KEY)
  if (hintTimer) { clearTimeout(hintTimer); hintTimer = null }
}

// ── Room bar above the dock ──────────────────────────────────────────────
function measureBar() {
  const root = props.rootEl
  if (!root) return
  const rb = root.getBoundingClientRect()
  let top = rb.bottom
  for (const sel of ['.glass-dock-container', '.glass-dock-expand-trigger']) {
    const el = root.querySelector(sel) as HTMLElement | null
    if (!el || !el.getClientRects().length) continue
    const st = getComputedStyle(el)
    if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) === 0) continue
    top = Math.min(top, el.getBoundingClientRect().top)
  }
  const want = Math.round(rb.bottom - top + 12)
  barBottom.value = Math.max(16, want)
}

let ro: ResizeObserver | null = null
let barTimer: ReturnType<typeof setInterval> | null = null
onMounted(() => {
  resize()
  if ('ResizeObserver' in window && boxEl.value) {
    ro = new ResizeObserver(() => { resize(); measureBar() })
    ro.observe(boxEl.value)
  } else {
    window.addEventListener('resize', resize)
  }
  measureBar()
  // The dock folds and unfolds without resizing the viewer: check twice a second (cheap).
  barTimer = setInterval(measureBar, 500)
  void openRoom(current.value)
})
onBeforeUnmount(() => {
  loadToken++
  if (raf) cancelAnimationFrame(raf)
  ro?.disconnect()
  window.removeEventListener('resize', resize)
  if (barTimer) clearInterval(barTimer)
  if (hintTimer) clearTimeout(hintTimer)
  cur = prev = null
})
</script>

<style scoped>
.srv {
  position: absolute;
  inset: 0;
  z-index: 0;
  background: #0b0b0f;
  overflow: hidden;
  color: #fff;
  font-family: inherit;
}
.srv__canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
  touch-action: none;
  cursor: grab;
  outline: none;
}
.srv__canvas:active { cursor: grabbing; }

/* No frosted-glass blur in here: it is costly on the phones this view is for. */
.srv__opening {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  font-size: 14px;
  color: rgba(255, 255, 255, 0.78);
  pointer-events: none;
}
.srv__spinner {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  border: 2.5px solid rgba(255, 255, 255, 0.18);
  border-top-color: #fff;
  animation: srv-spin 0.9s linear infinite;
}
@keyframes srv-spin { to { transform: rotate(360deg); } }

.srv__failed,
.srv-notice-wrap {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  z-index: 3;
}
.srv-notice-wrap {
  /* Teleported into the viewer's root: above its buttons and dock. */
  z-index: 10000;
  padding: 16px;
  overflow-y: auto;
  background: rgba(0, 0, 0, 0.5);
}
.srv__notice { margin: auto 0; padding: 18px 16px 14px; gap: 6px; }
.srv__notice .srv__card-icon { width: 34px; height: 34px; }
.srv__notice .srv__tips li { padding: 7px 10px; }
.srv__notice .srv__btn { margin-top: 6px; min-height: 42px; }
.srv__card {
  width: min(340px, 100%);
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 8px;
  padding: 22px 20px 18px;
  border-radius: 20px;
  background: rgba(20, 20, 26, 0.94);
  border: 1px solid rgba(255, 255, 255, 0.1);
  box-shadow: 0 18px 50px rgba(0, 0, 0, 0.45);
  font-size: 14px;
  line-height: 1.45;
  color: rgba(255, 255, 255, 0.78);
}
.srv__card b { font-size: 16px; color: #fff; font-weight: 600; }
.srv__card-icon {
  width: 40px;
  height: 40px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.08);
  margin-bottom: 2px;
}
.srv__card-icon svg { width: 22px; height: 22px; }
.srv__card-icon--soft { background: rgba(124, 92, 255, 0.2); color: #c9bcff; }
.srv__tips {
  list-style: none;
  margin: 6px 0 4px;
  padding: 0;
  display: grid;
  gap: 8px;
  text-align: left;
  width: 100%;
}
.srv__tips li {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 12px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.06);
  color: rgba(255, 255, 255, 0.88);
  font-size: 13.5px;
}
.srv__tips li span {
  width: 22px;
  text-align: center;
  font-weight: 700;
  color: #c9bcff;
}
.srv__btn {
  margin-top: 8px;
  width: 100%;
  min-height: 44px;
  border: 0;
  border-radius: 12px;
  background: #fff;
  color: #111;
  font: inherit;
  font-weight: 600;
  font-size: 15px;
  cursor: pointer;
}
.srv__btn:active { transform: scale(0.98); }

.srv__hint {
  position: absolute;
  left: 50%;
  top: 46%;
  transform: translate(-50%, -50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding: 16px 20px;
  border-radius: 18px;
  background: rgba(0, 0, 0, 0.5);
  font-size: 14px;
  font-weight: 500;
  pointer-events: none;
  z-index: 2;
}
.srv__hand {
  width: 34px;
  height: 34px;
  animation: srv-sway 1.6s ease-in-out infinite;
}
@keyframes srv-sway {
  0%, 100% { transform: translateX(-16px) rotate(-8deg); }
  50% { transform: translateX(16px) rotate(8deg); }
}

.srv__bar {
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  z-index: 2;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 5px;
  width: max-content;
  max-width: min(420px, calc(100% - 24px));
  border-radius: 999px;
  background: rgba(16, 16, 22, 0.86);
  border: 1px solid rgba(255, 255, 255, 0.1);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35);
  transition: bottom 0.2s ease;
}
.srv__nav {
  flex: none;
  width: 40px;
  height: 40px;
  display: grid;
  place-items: center;
  border: 0;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.1);
  color: #fff;
  cursor: pointer;
}
.srv__nav svg { width: 20px; height: 20px; }
.srv__nav:disabled { opacity: 0.3; cursor: default; }
.srv__nav:not(:disabled):active { background: rgba(255, 255, 255, 0.22); }
.srv__room {
  flex: 1 1 auto;
  min-width: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 0 6px;
  line-height: 1.2;
}
.srv__i { width: 12px; height: 12px; opacity: 0.8; }
.srv__name {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 14px;
  font-weight: 600;
}
.srv__count {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  color: rgba(255, 255, 255, 0.6);
  white-space: nowrap;
}
.srv__dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #c9bcff;
  animation: srv-pulse 0.9s ease-in-out infinite;
}
@keyframes srv-pulse { 50% { opacity: 0.25; } }

.srv-fade-enter-active,
.srv-fade-leave-active { transition: opacity 0.22s ease; }
.srv-fade-enter-from,
.srv-fade-leave-to { opacity: 0; }

/* Phones: between the contact button (left) and the share / more buttons (right). */
@media (max-width: 640px) {
  .srv__bar { max-width: calc(100% - 136px); }
  .srv__nav { width: 36px; height: 36px; }
}

@media (prefers-reduced-motion: reduce) {
  .srv__hand, .srv__spinner, .srv__dot { animation: none; }
}
</style>
