<template>
  <!-- "Tap the arrows to move around", after the visitor has looked around (shared/utils/walkHint.ts).
       Shows the same white arrow that lies on the floor below it, stepping forward.
       pointer-events:none: a tap goes to the real arrow or the picture. Screen readers
       already hear every arrow by name ("Walk to Kitchen"). -->
  <Transition name="walk-hint-fade">
    <div v-if="show" class="walk-hint" :style="{ height: `${Math.round(above)}px` }" aria-hidden="true">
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
  /** The top of the real arrows, px from the top of the view. */
  above: number
}>()
</script>

<style scoped>
/* Ends just above the real arrows, never over them. */
.walk-hint {
  position: absolute;
  inset: 0 0 auto;
  z-index: 50;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  box-sizing: border-box;
  padding: 0 16px 16px;
  pointer-events: none;
  user-select: none;
}
/* Dark only behind the words: a veil over everything would dim the arrows too. */
.walk-hint__content::before {
  content: '';
  position: absolute;
  z-index: -1;
  inset: -46px -80px -14px;
  background: radial-gradient(closest-side, rgba(0, 0, 0, 0.62), rgba(0, 0, 0, 0.4) 55%, transparent);
}
.walk-hint__content { position: relative; z-index: 0; display: flex; flex-direction: column; align-items: center; gap: 18px; }
.walk-hint__icon { overflow: visible; filter: drop-shadow(0 4px 10px rgba(0, 0, 0, 0.5)); animation: walk-hint-step 2.4s ease-in-out infinite; }
/* The floor arrows' own colours (groundArrows.ts). */
.walk-hint__top { fill: #f3f4f6; }
.walk-hint__side { fill: #4b5563; stroke: #4b5563; }
.walk-hint__text {
  margin: 0;
  max-width: 290px;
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
/* Steps forward (up and away, a touch smaller), then back: the walk a tap makes. */
@keyframes walk-hint-step {
  0%, 100% { transform: translateY(9px) scale(1.06); }
  50%      { transform: translateY(-11px) scale(0.92); }
}
@media (prefers-reduced-motion: reduce) { .walk-hint__icon { animation: none; } }

.walk-hint-fade-enter-active, .walk-hint-fade-leave-active { transition: opacity 0.4s ease; }
.walk-hint-fade-enter-from, .walk-hint-fade-leave-to { opacity: 0; }
</style>
