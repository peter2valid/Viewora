<template>
  <img :src="src" :alt="alt" :width="width" :height="height" :loading="loading" :decoding="decoding || 'async'" />
</template>

<script setup lang="ts">
// Self-hosted exports have no image resizer: serve the local file as it is.
defineProps<{ src?: string; alt?: string; width?: string | number; height?: string | number; loading?: 'lazy' | 'eager'; decoding?: 'async' | 'sync' | 'auto' }>()
</script>
