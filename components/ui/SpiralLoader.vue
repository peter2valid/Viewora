<template>
  <span
    class="spiral-loader"
    role="status"
    aria-live="polite"
    :aria-label="label"
  >
    <span
      v-for="point in points"
      :key="point.index"
      class="spiral-loader__dot"
      aria-hidden="true"
      :style="{
        left: point.x,
        top: point.y,
        width: point.size,
        height: point.size,
        animationDelay: point.delay,
      }"
    />
    <span class="spiral-loader__label">{{ label }}</span>
  </span>
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(defineProps<{
  dots?: number
  radius?: number
  label?: string
}>(), {
  dots: 8,
  radius: 31.25,
  label: 'Opening scene',
})

const points = computed(() => {
  const count = Math.max(3, props.dots)
  const size = `${150 / count}%`
  return Array.from({ length: count }, (_, index) => {
    const angle = (index / count) * (2 * Math.PI)
    return {
      index,
      x: `${50 + props.radius * Math.cos(angle)}%`,
      y: `${50 + props.radius * Math.sin(angle)}%`,
      size,
      delay: `${(index / count) * 1.5}s`,
    }
  })
})
</script>

<style scoped>
.spiral-loader {
  position: relative;
  display: inline-block;
  width: 2.5rem;
  height: 2.5rem;
  color: currentColor;
}

.spiral-loader__dot {
  position: absolute;
  display: block;
  border-radius: 999px;
  background: currentColor;
  translate: -50% -50%;
  animation: spiral-pulse 1.5s ease-in-out infinite;
}

.spiral-loader__label {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

@keyframes spiral-pulse {
  0%, 100% {
    opacity: 0;
    scale: 0;
  }
  50% {
    opacity: 1;
    scale: 1;
  }
}

@media (prefers-reduced-motion: reduce) {
  .spiral-loader__dot {
    animation: none;
    opacity: 0.72;
    scale: 0.72;
  }
}
</style>
