<template>
  <!-- "Tap the arrows to move around", after the visitor has looked around (shared/utils/walkHint.ts).
       Shows the same white arrow that lies on the floor below it, stepping forward,
       in the spot where "Swipe to explore" had its finger.
       pointer-events:none: a tap goes to the real arrow or the picture. Screen readers
       already hear every arrow by name ("Walk to Kitchen"). -->
  <Transition name="walk-hint-fade">
    <div v-if="show" class="walk-hint" :class="{ 'walk-hint--words-above': wordsAbove }" aria-hidden="true">
      <div class="walk-hint__content">
        <svg class="walk-hint__icon" viewBox="0 0 100 74" width="84" height="62">
          <path class="walk-hint__side" :d="GROUND_ARROW_CHEVRON" transform="translate(0 9)" />
          <path class="walk-hint__side" d="M8 40V49M92 40V49M8 62V71M92 62V71M50 26V35" />
          <path class="walk-hint__top" :d="GROUND_ARROW_CHEVRON" />
        </svg>
        <p class="walk-hint__text">{{ touch ? 'Tap' : 'Click' }} the arrows to move around</p>
      </div>
    </div>
  </Transition>
</template>

<script setup lang="ts">
import { GROUND_ARROW_CHEVRON } from '~/shared/utils/viewerAdapters/groundArrowLayout'

defineProps<{
  show: boolean
  /** Touch screen: "Tap". Otherwise "Click". */
  touch: boolean
  /** The real arrows are close below: words over the arrow instead of under it. */
  wordsAbove: boolean
}>()
</script>

<style scoped>
/* The arrow's centre is where DragHint has its finger: 23px above the middle. */
.walk-hint {
  position: absolute;
  inset: 0;
  z-index: 50;
  overflow: hidden;
  pointer-events: none;
  user-select: none;
}
.walk-hint__content { position: absolute; left: 50%; top: calc(50% - 23px); width: 0; height: 0; }
/* Dark only behind the hint: a veil over everything would dim the real arrows. */
.walk-hint__content::before {
  content: '';
  position: absolute;
  inset: -76px -200px -150px;
  background: radial-gradient(closest-side, rgba(0, 0, 0, 0.62), rgba(0, 0, 0, 0.4) 55%, transparent);
}
.walk-hint--words-above .walk-hint__content::before { inset: -140px -200px -64px; }
.walk-hint__icon { position: absolute; left: -42px; top: -31px; }
.walk-hint__icon { overflow: visible; filter: drop-shadow(0 4px 10px rgba(0, 0, 0, 0.5)); animation: walk-hint-step 2.4s ease-in-out infinite; }
/* The floor arrows' own colours (groundArrows.ts). */
.walk-hint__top { fill: #f3f4f6; }
.walk-hint__side { fill: #4b5563; stroke: #4b5563; }
.walk-hint__text {
  position: absolute;
  left: 0;
  top: 64px;
  transform: translateX(-50%);
  width: max-content;
  margin: 0;
  max-width: 230px;
  color: #fff;
  text-align: center;
  text-wrap: balance;
  font-family: var(--font-outfit, sans-serif);
  font-size: 17px;
  font-weight: 600;
  line-height: 1.35;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  text-shadow: 0 2px 8px rgba(0, 0, 0, 0.55);
}
.walk-hint--words-above .walk-hint__text { top: auto; bottom: 48px; }
/* Steps forward (up and away, a touch smaller), then back: the walk a tap makes. */
@keyframes walk-hint-step {
  0%, 100% { transform: translateY(9px) scale(1.06); }
  50%      { transform: translateY(-11px) scale(0.92); }
}
@media (prefers-reduced-motion: reduce) { .walk-hint__icon { animation: none; } }

.walk-hint-fade-enter-active, .walk-hint-fade-leave-active { transition: opacity 0.4s ease; }
.walk-hint-fade-enter-from, .walk-hint-fade-leave-to { opacity: 0; }
</style>
