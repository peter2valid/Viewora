<template>
  <div class="sl" role="status" aria-live="polite" aria-label="Preparing the 360 degree exterior">
    <span class="sl__spiral" aria-hidden="true">
      <i v-for="n in 8" :key="n" :style="{ '--i': n - 1 }" />
    </span>
    <span class="sl__sr">Preparing the 360° exterior</span>
  </div>
</template>

<style scoped>
.sl {
  position: absolute; inset: 0; z-index: 4; display: grid; place-items: center;
  color: rgba(255, 255, 255, 0.95); pointer-events: none;
}
.sl__spiral { position: relative; width: 42px; height: 42px; }
.sl__spiral i {
  --angle: calc(var(--i) * 45deg);
  position: absolute; left: 50%; top: 50%; width: 7px; height: 7px; border-radius: 999px;
  background: currentColor; transform: rotate(var(--angle)) translateY(-15px) scale(0.34);
  animation: sl-pulse 960ms ease-in-out infinite; animation-delay: calc(var(--i) * -120ms);
}
.sl__sr { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
@keyframes sl-pulse {
  0%, 100% { opacity: 0.18; transform: rotate(var(--angle)) translateY(-15px) scale(0.34); }
  45% { opacity: 1; transform: rotate(var(--angle)) translateY(-15px) scale(1); }
}
@media (prefers-reduced-motion: reduce) {
  .sl__spiral i { animation-duration: 2.4s; }
}
</style>
