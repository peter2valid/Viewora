<template>
  <!-- Viewora's mark as the tour loader: the logo's globe, spinning like the
       Earth, the wordmark, and a turning ring. Everything that moves is a CSS
       transform, which the browser animates apart from the page's scripts, so it
       stays smooth while the tour starts up and moves before any script has run.
       The globe is a strip of pictures (shared/utils/spinGlobe.ts); the logo
       drawn below stands in until it has loaded. Its first picture is that
       same logo, so the change can't be seen. -->
  <span ref="root" class="vbl" role="status">
    <span class="vbl__globe" aria-hidden="true">
    <!-- Written by scripts/build-globe-strip.ts -->
    <svg class="vbl__static" viewBox="0 0 1000 1000" focusable="false"><circle cx="500" cy="500" r="480"/><path opacity="0.16" d="M251,884l31 4 28-4 25-12 20-20 13-27 8-34 1-37-5-42-12-42-17-43-23-41-27-38-30-34-33-27-33-20-33-13-31-4-29 4-24 12-20 20-14 27-3 11M539,958l37-31 27-43 17-54 6-63-5-70-17-73-27-75-36-72-45-68-51-61-55-51-58-40-57-26-56-12-51 2-45 17M814,831l20-63 7-73-6-80-20-85-31-86-42-84-51-78-59-70-64-59-67-46-66-30-64-15M959,502l-17-74-27-74-36-73-45-67-51-61-55-51"/><path opacity="0.27" d="M103,765l28 37 32 31 32 26 34 17 22 8M43,524l-6 35 1 39 8 42 13 43 13 28M478,977l47-12 14-7M123,238l-37 30-10 13M770,894l35-45 9-18M371,62l-59 3-18 5M958,635l6-64-5-69M728,102l-58-40-57-26"/><path opacity="0.58" d="M72,711l22 41 9 13M387,964l56 12 35 1M76,281l-24 47-10 37M706,930l49-24 15-12M294,70l-49 24-15 12M924,719l24-47 10-37M613,36l-56-12-35-1M928,289l-22-41-9-13"/><path opacity="0.89" d="M272,898l58 40 57 26M42,365l-6 64 5 69M629,938l59-3 18-5M230,106l-35 45-9 18M877,762l37-30 10-13M522,23l-47 12-14 7M957,476l6-35-1-39-8-42-13-43-13-28M897,235l-28-37-32-31-32-26-34-17-22-8"/><path d="M41,498l17 74 27 74 36 73 45 67 51 61 55 51M186,169l-20 63-7 73 6 80 20 85 31 86 42 84 51 78 59 70 64 59 67 46 66 30 64 15M461,42l-37 31-27 43-17 54-6 63 5 70 17 73 27 75 36 72 45 68 51 61 55 51 58 40 57 26 56 12 51-2 45-17M749,116l-31-4-28 4-25 12-20 20-13 27-8 34-1 37 5 42 12 42 17 43 23 41 27 38 30 34 33 27 33 20 33 13 31 4 29-4 24-12 20-20 14-27 3-11"/><path opacity="0.16" d="M827,185l-43 11-54 22-63 34-69 43-73 50-74 57-72 60-67 62-60 61-51 58-39 52-26 45-10 25M626,60l-64 14-66 30-66 46-63 59-58 70-51 79-41 84-31 87-18 85-6 81 7 74 20 63M264,109l-54 62-42 74-30 84-16 90-1 94 14 93 27 89 40 82 52 71 62 57 44 30M50,408l9 80 25 81 42 77 56 72 68 64 78 53 85 40 88 25 87 11 85-6 77-21M57,608l45 47 60 40 73 33 83 25 90 14 94 5 94-6 90-17 82-26 73-34 59-42 44-47M86,696l41 2 55-6 67-12 78-20 83-26 88-31 87-35 84-38 78-38 68-39 56-37 41-33 26-29"/><path opacity="0.27" d="M864,190l-26-6-11 1M126,765l-2 28M703,67l-57-8-20 1M189,832l32 50 13 14M395,33l-69 30-62 46M360,935l72 31 50 10M74,284l-20 73-4 51M750,884l69-36 38-32M944,600l27-51 5-18M24,540l22 51 11 17M938,354l9-23M61,686l25 10"/><path opacity="0.58" d="M876,207l-12-17M124,793l12 17M766,104l-46-30-17-7M234,896l46 30 17 7M518,24l-74-1-49 10M482,976l74 1 49-10M857,816l47-57 22-43M143,184l-47 57-22 43M976,531l3-53-3-18M24,469l-3 53 3 18M947,331l-8-17M53,669l8 17"/><path opacity="0.89" d="M874,235l2-28M136,810l26 6 11-1M811,168l-32-50-13-14M297,933l57 8 20-1M640,65l-72-31-50-10M605,967l69-30 62-46M926,716l20-73 4-51M250,116l-69 36-38 32M976,460l-22-51-11-17M56,400l-27 51-5 18M939,314l-25-10M62,646l-9 23"/><path d="M173,815l43-11 54-22 63-34 69-43 73-50 74-57 72-60 67-62 60-61 51-58 39-52 26-45 10-25M374,940l64-14 66-30 66-46 63-59 58-70 51-79 41-84 31-87 18-85 6-81-7-74-20-63M736,891l54-62 42-74 30-84 16-90 1-94-14-93-27-89-40-82-52-71-62-57-44-30M950,592l-9-80-25-81-42-77-56-72-68-64-78-53-85-40-88-25-87-11-85 6-77 21M943,392l-45-47-60-40-73-33-83-25-90-14-94-5-94 6-90 17-82 26-73 34-59 42-44 47M914,304l-41-2-55 6-67 12-78 20-83 26-88 31-87 35-84 38-78 38-68 39-56 37-41 33-26 29"/></svg>
    <span class="vbl__window"><img class="vbl__strip" onload="this.parentNode.parentNode.classList.add('vbl__globe--live')" src="/globe-spin-v1.svg" alt="" width="100" height="6000" decoding="async" /></span>
    </span>
    <span class="vbl__word" aria-hidden="true">
      <svg viewBox="47 -1586 7683 1607" focusable="false"><path d="M559 0 47 -1490H444L651 -839Q700 -677 745 -499Q791 -321 837 -124H760Q805 -322 848 -500Q891 -677 938 -839L1137 -1490H1529L1031 0ZM1599 0V-1118H1948V0ZM1773 -1249Q1699 -1249 1646 -1298Q1593 -1348 1593 -1417Q1593 -1487 1646 -1536Q1699 -1585 1773 -1585Q1848 -1585 1901 -1537Q1954 -1488 1954 -1417Q1954 -1347 1901 -1298Q1848 -1249 1773 -1249ZM2607 21Q2432 21 2306 -48Q2179 -118 2111 -247Q2044 -376 2044 -555Q2044 -727 2111 -857Q2179 -987 2303 -1060Q2427 -1132 2595 -1132Q2713 -1132 2811 -1095Q2910 -1058 2982 -985Q3055 -913 3094 -807Q3134 -701 3134 -562V-474H2167V-677H2968L2805 -629Q2805 -707 2781 -763Q2758 -819 2712 -849Q2666 -879 2598 -879Q2529 -879 2482 -849Q2436 -818 2411 -764Q2387 -709 2387 -636V-490Q2387 -404 2415 -346Q2443 -289 2495 -260Q2546 -232 2614 -232Q2661 -232 2699 -245Q2737 -258 2765 -284Q2793 -310 2807 -347L3118 -296Q3090 -200 3021 -128Q2952 -57 2848 -18Q2744 21 2607 21ZM3427 0 3101 -1118H3466L3547 -735Q3571 -620 3598 -487Q3626 -355 3648 -198H3613Q3637 -354 3668 -486Q3699 -619 3725 -735L3814 -1118H4125L4211 -735Q4235 -619 4267 -487Q4298 -355 4323 -198H4288Q4310 -354 4336 -486Q4361 -618 4385 -735L4466 -1118H4837L4508 0H4152L4037 -401Q4020 -460 4003 -538Q3987 -616 3971 -697Q3955 -777 3938 -841H3997Q3981 -777 3965 -697Q3949 -616 3932 -538Q3916 -459 3898 -401L3783 0ZM5371 21Q5196 21 5070 -51Q4943 -124 4876 -253Q4808 -383 4808 -555Q4808 -728 4876 -858Q4943 -987 5070 -1060Q5196 -1132 5371 -1132Q5546 -1132 5671 -1060Q5797 -987 5864 -858Q5932 -728 5932 -555Q5932 -383 5864 -253Q5797 -124 5671 -51Q5546 21 5371 21ZM5371 -246Q5437 -246 5483 -285Q5529 -324 5553 -394Q5577 -464 5577 -557Q5577 -650 5553 -719Q5529 -789 5483 -827Q5437 -865 5371 -865Q5303 -865 5257 -827Q5211 -789 5188 -719Q5164 -650 5164 -557Q5164 -464 5188 -394Q5211 -324 5257 -285Q5303 -246 5371 -246ZM6028 0V-1118H6366V-914H6378Q6408 -1025 6478 -1079Q6547 -1132 6639 -1132Q6663 -1132 6690 -1129Q6716 -1126 6738 -1120V-816Q6714 -825 6673 -829Q6632 -834 6600 -834Q6536 -834 6485 -806Q6434 -777 6405 -727Q6376 -677 6376 -610V0ZM7068 20Q6961 20 6877 -17Q6794 -53 6747 -126Q6700 -200 6700 -310Q6700 -403 6732 -467Q6765 -531 6823 -571Q6881 -611 6956 -632Q7031 -653 7116 -660Q7211 -668 7269 -678Q7327 -687 7354 -706Q7381 -725 7381 -759V-763Q7381 -802 7363 -829Q7345 -856 7311 -870Q7277 -884 7229 -884Q7181 -884 7143 -870Q7106 -856 7082 -830Q7058 -804 7048 -769L6732 -810Q6754 -906 6819 -978Q6883 -1051 6988 -1091Q7092 -1132 7232 -1132Q7336 -1132 7426 -1107Q7517 -1083 7585 -1035Q7653 -988 7691 -918Q7729 -849 7729 -759V0H7401V-157H7392Q7362 -99 7316 -60Q7269 -21 7208 0Q7146 20 7068 20ZM7174 -211Q7233 -211 7280 -235Q7328 -259 7356 -301Q7384 -343 7384 -398V-505Q7369 -497 7346 -490Q7324 -483 7297 -477Q7270 -472 7243 -467Q7216 -463 7191 -459Q7140 -452 7104 -435Q7068 -418 7049 -391Q7030 -364 7030 -326Q7030 -289 7049 -263Q7068 -238 7100 -224Q7132 -211 7174 -211Z" /></svg>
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
import { onMounted, ref } from 'vue'

withDefaults(defineProps<{ label?: string; text?: string }>(), { label: 'Loading virtual tour', text: 'Loading' })

const root = ref<HTMLElement | null>(null)

// One loading moment can pass through two loaders (the page's, then the
// viewer's opening screen). The second takes over the first one's start times,
// so globe and ring carry on from the same turn and the hand-over can't be seen.
onMounted(() => {
  const el = root.value
  if (!el || typeof el.getAnimations !== 'function') return
  const w = window as any
  const continuing = Date.now() - (w.__vblShownAt ?? 0) < 8000
  if (continuing) el.classList.add('vbl--instant')
  else w.__vblStart = {}
  w.__vblShownAt = Date.now()
  const starts: Record<string, number> = (w.__vblStart ??= {})
  const sync = () => {
    for (const a of el.getAnimations({ subtree: true }) as CSSAnimation[]) {
      const turn = /vbl-(spin|turn)/.exec(a.animationName ?? '')?.[1]
      if (!turn) continue
      if (typeof starts[turn] === 'number') { if (a.startTime !== starts[turn]) a.startTime = starts[turn]! }
      else void a.ready.then(() => { if (typeof a.startTime === 'number') starts[turn] ??= a.startTime }).catch(() => {})
    }
  }
  sync()
  el.addEventListener('animationstart', sync) // the globe starts once its strip has loaded
})
</script>

<style scoped>
/* Size with --vbl-size (the globe's diameter); everything else follows it,
   in the nav logo's proportions (gap ≈ 0.3, wordmark height ≈ 0.52). */
.vbl {
  --vbl-size: 34px;
  position: relative; display: inline-flex; align-items: center;
  gap: calc(var(--vbl-size) * 0.3);
  color: #fff; line-height: 0;
}
/* Same lift as the Powered by badge, so white reads on bright rooms. */
.vbl__globe, .vbl__word { filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.5)); }
.vbl__globe { position: relative; display: block; width: var(--vbl-size); height: var(--vbl-size); flex-shrink: 0; }

/* The logo, drawn: there from the first paint, until the strip has loaded. */
.vbl__static { position: absolute; inset: 0; width: 100%; height: 100%; }
.vbl__static { fill: none; stroke: currentColor; stroke-width: 26; stroke-linecap: round; stroke-linejoin: round; }

/* The spinning globe: 60 pictures, one under the other, behind a window one picture tall. */
.vbl__window { position: absolute; inset: 0; overflow: hidden; visibility: hidden; }
.vbl__strip { display: block; width: 100%; height: 6000%; max-width: none; }
.vbl__globe--live .vbl__window { visibility: visible; }
.vbl__globe--live .vbl__static { visibility: hidden; }
.vbl__globe--live .vbl__strip { will-change: transform; animation: vbl-spin 2s steps(60) infinite; }
@keyframes vbl-spin { to { transform: translateY(-100%); } }

.vbl__word { display: block; height: calc(var(--vbl-size) * 0.52); animation: vbl-fade 0.3s ease-out both; }
.vbl__word svg { display: block; height: 100%; width: auto; fill: currentColor; }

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
  animation: vbl-fade 0.3s ease-out 0.2s both;
}
.vbl__ring svg {
  position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible;
  will-change: transform; animation: vbl-turn 1.4s linear infinite;
}
.vbl__ring-track { fill: none; stroke: currentColor; stroke-opacity: 0.2; stroke-width: 1.4; }
.vbl__ring-arc {
  fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round;
  stroke-dasharray: 28 100; /* a fixed length: only the turn moves, stretching it would need the page's scripts' thread */
}
.vbl__ring-text {
  font-family: Inter, var(--font-sans, system-ui), -apple-system, 'Segoe UI', sans-serif;
  font-size: clamp(7.5px, calc(var(--vbl-ring) * 0.13), 9.5px); font-weight: 600;
  letter-spacing: 0.18em; padding-left: 0.18em; text-transform: uppercase; opacity: 0.9;
  white-space: nowrap;
}
@keyframes vbl-turn { to { transform: rotate(360deg); } }

.vbl__sr {
  position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden;
  clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0;
}

/* Picking up from an earlier loader: everything is already there. */
.vbl--instant .vbl__word, .vbl--instant .vbl__ring { animation: none; }

/* Reduced motion: the logo holds still, the ring turns slowly. */
@media (prefers-reduced-motion: reduce) {
  .vbl__word, .vbl__ring, .vbl__globe--live .vbl__strip { animation: none; }
  .vbl__ring svg { animation-duration: 3.6s; }
}
@keyframes vbl-fade { from { opacity: 0; } }
</style>
