<template>
  <!-- Viewora's mark as the tour loader. The globe spins like the Earth, in
       true 3D (shared/utils/spinGlobe.ts), in the logo's plain white: the far side
       dimmed, a few brighter streaks, an orbit ring and drifting dots. Until the
       page's script runs, the static logo (SVG below) stands in; the spinning
       globe starts from the exact same pose and fades over it. The wordmark is
       revealed left to right. -->
  <span ref="root" class="vbl" role="status">
    <span class="vbl__globe" :class="{ 'vbl__globe--live': live }" aria-hidden="true">
    <svg class="vbl__static" viewBox="0 0 100 100" focusable="false">
      <defs>
          <path id="vbl-l0" pathLength="1" d="M2.00 50.00a48.00 48.00 0 1 0 96.00 0a48.00 48.00 0 1 0 -96.00 0" />
          <path id="vbl-l1" pathLength="1" d="M12.15 50.06a37.88 48.13 0 1 0 75.76 0a37.88 48.13 0 1 0 -75.76 0" transform="rotate(124 50.03 50.06)" />
          <path id="vbl-l2" pathLength="1" d="M22.54 50.07a27.48 48.13 0 1 0 54.96 0a27.48 48.13 0 1 0 -54.96 0" transform="rotate(89.1 50.02 50.07)" />
          <path id="vbl-l3" pathLength="1" d="M11.86 50.05a38.17 48.09 0 1 0 76.34 0a38.17 48.09 0 1 0 -76.34 0" transform="rotate(173.1 50.03 50.05)" />
          <path id="vbl-l4" pathLength="1" d="M2.09 50.00a47.91 10.45 0 1 0 95.82 0a47.91 10.45 0 1 0 -95.82 0" transform="rotate(140.5 50 50)" />
          <path id="vbl-l5" pathLength="1" d="M22.03 50.03a27.97 48.10 0 1 0 55.94 0a27.97 48.10 0 1 0 -55.94 0" transform="rotate(150 50 50.03)" />
          <path id="vbl-l6" pathLength="1" d="M21.93 50.08a28.12 48.06 0 1 0 56.24 0a28.12 48.06 0 1 0 -56.24 0" transform="rotate(29 50.05 50.08)" />
          <path id="vbl-l7" pathLength="1" d="M40.60 50.10a9.51 48.18 0 1 0 19.02 0a9.51 48.18 0 1 0 -19.02 0" transform="rotate(68 50.11 50.1)" />
          <path id="vbl-l8" pathLength="1" d="M42.99 40.13a24.14 41.66 0 1 0 48.28 0a24.14 41.66 0 1 0 -48.28 0" transform="rotate(150 67.13 40.13)" />
          <path id="vbl-l9" pathLength="1" d="M8.71 60.00a24.08 41.67 0 1 0 48.16 0a24.08 41.67 0 1 0 -48.16 0" transform="rotate(150 32.79 60)" />
          <path id="vbl-l10" pathLength="1" d="M65.18 33.04a14.23 24.30 0 1 0 28.46 0a14.23 24.30 0 1 0 -28.46 0" transform="rotate(150 79.41 33.04)" />
          <path id="vbl-l11" pathLength="1" d="M6.41 67.12a14.20 24.31 0 1 0 28.40 0a14.20 24.31 0 1 0 -28.40 0" transform="rotate(149.9 20.61 67.12)" />
      </defs>
      <g class="vbl__lines">
          <use href="#vbl-l0" class="vbl__line" style="--i: 0" />
          <use href="#vbl-l1" class="vbl__line" style="--i: 1" />
          <use href="#vbl-l2" class="vbl__line" style="--i: 2" />
          <use href="#vbl-l3" class="vbl__line" style="--i: 3" />
          <use href="#vbl-l4" class="vbl__line" style="--i: 4" />
          <use href="#vbl-l5" class="vbl__line" style="--i: 5" />
          <use href="#vbl-l6" class="vbl__line" style="--i: 6" />
          <use href="#vbl-l7" class="vbl__line" style="--i: 7" />
          <use href="#vbl-l8" class="vbl__line" style="--i: 8" />
          <use href="#vbl-l9" class="vbl__line" style="--i: 9" />
          <use href="#vbl-l10" class="vbl__line" style="--i: 10" />
          <use href="#vbl-l11" class="vbl__line" style="--i: 11" />
      </g>
    </svg>
    <canvas ref="canvas" class="vbl__canvas" />
    </span>
    <span class="vbl__word" aria-hidden="true">
      <svg viewBox="47 -1586 7683 1607" focusable="false"><path d="M559 0 47 -1490H444L651 -839Q700 -677 745 -499Q791 -321 837 -124H760Q805 -322 848 -500Q891 -677 938 -839L1137 -1490H1529L1031 0ZM1599 0V-1118H1948V0ZM1773 -1249Q1699 -1249 1646 -1298Q1593 -1348 1593 -1417Q1593 -1487 1646 -1536Q1699 -1585 1773 -1585Q1848 -1585 1901 -1537Q1954 -1488 1954 -1417Q1954 -1347 1901 -1298Q1848 -1249 1773 -1249ZM2607 21Q2432 21 2306 -48Q2179 -118 2111 -247Q2044 -376 2044 -555Q2044 -727 2111 -857Q2179 -987 2303 -1060Q2427 -1132 2595 -1132Q2713 -1132 2811 -1095Q2910 -1058 2982 -985Q3055 -913 3094 -807Q3134 -701 3134 -562V-474H2167V-677H2968L2805 -629Q2805 -707 2781 -763Q2758 -819 2712 -849Q2666 -879 2598 -879Q2529 -879 2482 -849Q2436 -818 2411 -764Q2387 -709 2387 -636V-490Q2387 -404 2415 -346Q2443 -289 2495 -260Q2546 -232 2614 -232Q2661 -232 2699 -245Q2737 -258 2765 -284Q2793 -310 2807 -347L3118 -296Q3090 -200 3021 -128Q2952 -57 2848 -18Q2744 21 2607 21ZM3427 0 3101 -1118H3466L3547 -735Q3571 -620 3598 -487Q3626 -355 3648 -198H3613Q3637 -354 3668 -486Q3699 -619 3725 -735L3814 -1118H4125L4211 -735Q4235 -619 4267 -487Q4298 -355 4323 -198H4288Q4310 -354 4336 -486Q4361 -618 4385 -735L4466 -1118H4837L4508 0H4152L4037 -401Q4020 -460 4003 -538Q3987 -616 3971 -697Q3955 -777 3938 -841H3997Q3981 -777 3965 -697Q3949 -616 3932 -538Q3916 -459 3898 -401L3783 0ZM5371 21Q5196 21 5070 -51Q4943 -124 4876 -253Q4808 -383 4808 -555Q4808 -728 4876 -858Q4943 -987 5070 -1060Q5196 -1132 5371 -1132Q5546 -1132 5671 -1060Q5797 -987 5864 -858Q5932 -728 5932 -555Q5932 -383 5864 -253Q5797 -124 5671 -51Q5546 21 5371 21ZM5371 -246Q5437 -246 5483 -285Q5529 -324 5553 -394Q5577 -464 5577 -557Q5577 -650 5553 -719Q5529 -789 5483 -827Q5437 -865 5371 -865Q5303 -865 5257 -827Q5211 -789 5188 -719Q5164 -650 5164 -557Q5164 -464 5188 -394Q5211 -324 5257 -285Q5303 -246 5371 -246ZM6028 0V-1118H6366V-914H6378Q6408 -1025 6478 -1079Q6547 -1132 6639 -1132Q6663 -1132 6690 -1129Q6716 -1126 6738 -1120V-816Q6714 -825 6673 -829Q6632 -834 6600 -834Q6536 -834 6485 -806Q6434 -777 6405 -727Q6376 -677 6376 -610V0ZM7068 20Q6961 20 6877 -17Q6794 -53 6747 -126Q6700 -200 6700 -310Q6700 -403 6732 -467Q6765 -531 6823 -571Q6881 -611 6956 -632Q7031 -653 7116 -660Q7211 -668 7269 -678Q7327 -687 7354 -706Q7381 -725 7381 -759V-763Q7381 -802 7363 -829Q7345 -856 7311 -870Q7277 -884 7229 -884Q7181 -884 7143 -870Q7106 -856 7082 -830Q7058 -804 7048 -769L6732 -810Q6754 -906 6819 -978Q6883 -1051 6988 -1091Q7092 -1132 7232 -1132Q7336 -1132 7426 -1107Q7517 -1083 7585 -1035Q7653 -988 7691 -918Q7729 -849 7729 -759V0H7401V-157H7392Q7362 -99 7316 -60Q7269 -21 7208 0Q7146 20 7068 20ZM7174 -211Q7233 -211 7280 -235Q7328 -259 7356 -301Q7384 -343 7384 -398V-505Q7369 -497 7346 -490Q7324 -483 7297 -477Q7270 -472 7243 -467Q7216 -463 7191 -459Q7140 -452 7104 -435Q7068 -418 7049 -391Q7030 -364 7030 -326Q7030 -289 7049 -263Q7068 -238 7100 -224Q7132 -211 7174 -211Z" /></svg>
      <span class="vbl__wipe" />
    </span>
    <!-- Under the mark: a hairline ring that keeps turning, with a small
         spaced word inside, so it reads as loading, not as a logo. -->
    <span v-if="text" class="vbl__ring" aria-hidden="true">
      <svg viewBox="0 0 80 80" focusable="false">
        <circle class="vbl__ring-track" cx="40" cy="40" r="38" />
        <circle class="vbl__ring-arc" cx="40" cy="40" r="38" pathLength="100" />
      </svg>
      <span class="vbl__ring-text">{{ text }}</span>
    </span>
    <span class="vbl__sr">{{ label }}</span>
  </span>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { createSpinGlobe, REDUCED_MOTION_SPEED } from '~/shared/utils/spinGlobe'

withDefaults(defineProps<{ label?: string; text?: string }>(), { label: 'Loading virtual tour', text: 'Loading' })

const root = ref<HTMLElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)
/** The spinning globe has drawn its first frame: the static logo fades out under it. */
const live = ref(false)

let raf = 0
let ro: ResizeObserver | null = null
let motionQuery: MediaQueryList | null = null
let onMotionChange: (() => void) | null = null

onMounted(() => {
  // One loading moment can pass through two loaders (the page's, then the
  // viewer's opening screen). The second carries on from the first: the
  // wordmark already shown, and the globe at the same turn (one shared clock),
  // so the hand-over can't be seen. Set before the browser paints.
  const w = window as any
  const now = performance.now()
  const continuing = Date.now() - (w.__vblShownAt ?? 0) < 8000 && typeof w.__vblSpinT0 === 'number'
  if (continuing) root.value?.classList.add('vbl--instant')
  else w.__vblSpinT0 = now
  w.__vblShownAt = Date.now()

  const el = canvas.value
  if (!el) return
  motionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)') ?? null
  const reduced = () => !!motionQuery?.matches
  const opts = { motion: reduced() ? REDUCED_MOTION_SPEED : 1 }
  const globe = createSpinGlobe(el, opts)
  if (!globe) return // no 2D canvas: the static logo stays

  const t0 = w.__vblSpinT0 as number
  const frame = () => {
    raf = 0
    globe.draw((performance.now() - t0) / 1000)
    live.value = true
    // Paused (reduced motion): one still frame, redrawn only on resize.
    if (opts.motion > 0) raf = requestAnimationFrame(frame)
  }
  frame()
  ro = new ResizeObserver(() => {
    globe.resize()
    if (!raf) frame()
  })
  ro.observe(el)
  onMotionChange = () => {
    opts.motion = reduced() ? REDUCED_MOTION_SPEED : 1
    if (!raf) frame()
  }
  motionQuery?.addEventListener?.('change', onMotionChange)
})

onBeforeUnmount(() => {
  if (raf) cancelAnimationFrame(raf)
  raf = 0
  ro?.disconnect()
  if (onMotionChange) motionQuery?.removeEventListener?.('change', onMotionChange)
})
</script>

<style scoped>
/* Size with --vbl-size (the globe's diameter); everything else follows it,
   in the nav logo's proportions (gap ≈ 0.3, wordmark height ≈ 0.52). */
.vbl {
  --vbl-size: 34px;
  --vbl-green: #00dc82;
  position: relative; display: inline-flex; align-items: center;
  gap: calc(var(--vbl-size) * 0.3);
  color: #fff; line-height: 0;
}
/* Same lift as the Powered by badge, so white reads on bright rooms. */
.vbl__static, .vbl__canvas, .vbl__word { filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.5)); }
.vbl__globe { position: relative; display: block; width: var(--vbl-size); height: var(--vbl-size); flex-shrink: 0; }

/* Before the script runs: the static logo (the same curves, flat white). */
.vbl__static { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; transition: opacity 0.35s ease; animation: vbl-fade 0.3s ease-out both; }
.vbl__static use { fill: none; stroke: currentColor; stroke-width: 2.6; stroke-linecap: round; }

/* The spinning globe: a canvas larger than the globe (orbit ring, dots), centred on it. */
.vbl__canvas {
  position: absolute; left: 50%; top: 50%;
  width: calc(var(--vbl-size) * 1.7); height: calc(var(--vbl-size) * 1.7);
  transform: translate(-50%, -50%);
  opacity: 0; transition: opacity 0.35s ease;
  pointer-events: none;
}
.vbl__globe--live .vbl__canvas { opacity: 1; }
.vbl__globe--live .vbl__static { opacity: 0; }

/* The wordmark is revealed left to right behind a thin green line. */
.vbl__word { position: relative; display: block; height: calc(var(--vbl-size) * 0.52); overflow: hidden; }
.vbl__word svg {
  display: block; height: 100%; width: auto; fill: currentColor;
  -webkit-clip-path: inset(0 0 0 0); clip-path: inset(0 0 0 0);
  animation: vbl-reveal 0.55s cubic-bezier(0.3, 0, 0.2, 1) 0.95s both;
}
@keyframes vbl-reveal {
  from { -webkit-clip-path: inset(0 100% 0 0); clip-path: inset(0 100% 0 0); }
  to { -webkit-clip-path: inset(0 0 0 0); clip-path: inset(0 0 0 0); }
}
.vbl__wipe {
  position: absolute; inset: 0; transform: translateX(100%); opacity: 0;
  animation: vbl-wipe 0.55s cubic-bezier(0.3, 0, 0.2, 1) 0.95s both;
}
.vbl__wipe::after {
  content: ''; position: absolute; top: -10%; bottom: -10%; left: 0; width: 1.5px;
  background: var(--vbl-green);
}
@keyframes vbl-wipe {
  0% { transform: translateX(0); opacity: 0; }
  1%, 92% { opacity: 1; }
  100% { transform: translateX(100%); opacity: 0; }
}

/* The loading ring: below the mark, centred on it, sized from the globe. It
   sits outside the layout, so the mark stays exactly where it was. */
.vbl__ring {
  --vbl-ring: max(54px, calc(var(--vbl-size) * 1.35));
  position: absolute; left: 50%; top: 100%;
  margin-top: max(18px, calc(var(--vbl-size) * 0.55));
  width: var(--vbl-ring); height: var(--vbl-ring);
  transform: translateX(-50%);
  display: flex; align-items: center; justify-content: center;
  line-height: 1;
  filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.45));
  animation: vbl-ring-in 0.5s ease-out 1.35s both;
}
.vbl__ring svg {
  position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible;
  animation: vbl-ring-turn 1.8s linear infinite;
}
.vbl__ring-track { fill: none; stroke: currentColor; stroke-opacity: 0.2; stroke-width: 1.4; }
.vbl__ring-arc {
  fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round;
  stroke-dasharray: 30 100; transform-origin: 40px 40px; transform: rotate(-90deg);
  animation: vbl-ring-arc 1.8s ease-in-out infinite;
}
.vbl__ring-text {
  font-family: Inter, var(--font-sans, system-ui), -apple-system, 'Segoe UI', sans-serif;
  font-size: clamp(7.5px, calc(var(--vbl-ring) * 0.13), 9.5px); font-weight: 600;
  letter-spacing: 0.18em; padding-left: 0.18em; text-transform: uppercase; opacity: 0.9;
  white-space: nowrap;
}
@keyframes vbl-ring-in { from { opacity: 0; transform: translateX(-50%) translateY(4px); } }
@keyframes vbl-ring-turn { to { transform: rotate(360deg); } }
@keyframes vbl-ring-arc {
  0%   { stroke-dasharray: 6 100;  stroke-dashoffset: 0; }
  50%  { stroke-dasharray: 46 100; stroke-dashoffset: -14; }
  100% { stroke-dasharray: 6 100;  stroke-dashoffset: -94; }
}

.vbl__sr {
  position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden;
  clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0;
}

/* Picking up from an earlier loader: the wordmark is already there. */
.vbl--instant .vbl__word svg, .vbl--instant .vbl__static { animation: none; }
.vbl--instant .vbl__wipe { display: none; }
.vbl--instant .vbl__ring { animation: none; }

/* Reduced motion: the globe holds still (REDUCED_MOTION_SPEED), the wordmark just appears. */
@media (prefers-reduced-motion: reduce) {
  .vbl__word svg { animation: none; }
  .vbl__wipe { display: none; }
  .vbl__static, .vbl__canvas { transition: none; }
  .vbl__ring { animation: none; }
  .vbl__ring svg { animation-duration: 3.6s; }
  .vbl__ring-arc { animation: none; }
}
@keyframes vbl-fade { from { opacity: 0; } }
</style>
