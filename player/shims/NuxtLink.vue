<template>
  <a :href="href" :target="external ? '_blank' : target" :rel="external ? 'noopener' : rel"><slot /></a>
</template>

<script setup lang="ts">
import { computed } from 'vue'
const props = defineProps<{ to?: string; href?: string; target?: string; rel?: string; external?: boolean }>()
const href = computed(() => props.href || props.to || '#')
</script>
