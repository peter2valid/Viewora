<template>
  <!-- Hairline ring: a faint full circle and a thin arc that turns while it
       grows and shrinks, with a small spaced word inside. Size it with
       width/height on the root; colour follows `color`. -->
  <span class="ring-loader" role="status">
    <svg viewBox="0 0 80 80" aria-hidden="true">
      <circle class="ring-loader__track" cx="40" cy="40" r="38" />
      <circle class="ring-loader__arc" cx="40" cy="40" r="38" pathLength="100" />
    </svg>
    <span v-if="text" class="ring-loader__text" aria-hidden="true">{{ text }}</span>
    <span class="ring-loader__sr">{{ label }}</span>
  </span>
</template>

<script setup lang="ts">
withDefaults(defineProps<{ label?: string; text?: string }>(), {
  label: 'Loading',
  text: 'Loading',
})
</script>

<style scoped>
.ring-loader {
  position: relative; display: inline-flex; align-items: center; justify-content: center;
  width: 72px; height: 72px; color: #fff;
}
.ring-loader svg {
  position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible;
  animation: ring-loader-turn 1.8s linear infinite;
}
.ring-loader__track { fill: none; stroke: currentColor; stroke-opacity: 0.22; stroke-width: 1.5; }
.ring-loader__arc {
  fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round;
  stroke-dasharray: 30 100; transform-origin: 40px 40px; transform: rotate(-90deg);
  animation: ring-loader-arc 1.8s ease-in-out infinite;
}
.ring-loader__text {
  font-family: var(--font-sans); font-size: 8.5px; font-weight: 600; line-height: 1;
  letter-spacing: 0.16em; padding-left: 0.16em; text-transform: uppercase; opacity: 0.92;
}
.ring-loader__sr {
  position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden;
  clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0;
}
@keyframes ring-loader-turn { to { transform: rotate(360deg); } }
@keyframes ring-loader-arc {
  0%   { stroke-dasharray: 6 100;  stroke-dashoffset: 0; }
  50%  { stroke-dasharray: 46 100; stroke-dashoffset: -14; }
  100% { stroke-dasharray: 6 100;  stroke-dashoffset: -94; }
}
@media (prefers-reduced-motion: reduce) {
  .ring-loader svg { animation-duration: 3.6s; }
  .ring-loader__arc { animation: none; }
}
</style>
