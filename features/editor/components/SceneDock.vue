<template>
  <GlassDock
    v-if="visible"
    :items="dockItems"
    :active-id="activeSceneId"
    :show-add="showAdd"
    :add-disabled="addScenePending"
    glass-class="dock-glass"
    :bottom-px="20"
    :edge-inset-px="20"
    :max-strip-vw="74"
    :max-strip-px="840"
    :max-scale="1.62"
    :sigma-px="92"
    :lift-px="14"
    branches
    combinable
    :manageable="(scenes?.length ?? 0) > 1"
    @manage="$emit('manage-scenes')"
    @select="onSelect"
    @add="$emit('add-scene')"
    @reorder="$emit('reorder-scenes', $event)"
    @context="$emit('rename-scene', $event)"
    @combine="$emit('combine-scenes', $event)"
    @rename-group="$emit('rename-group', $event)"
  />
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import GlassDock from '~/components/ui/GlassDock.vue'

const props = withDefaults(defineProps<{
  scenes: { id: string; label: string; name?: string; group?: string | null; ready: boolean; imageUrl: string | null; badge?: 'loading' | 'failed' | 'warn' | null; warnReason?: string | null; guidedOnly?: boolean; exploreOnly?: boolean }[]
  activeSceneId: string
  addScenePending: boolean
  showAdd?: boolean
}>(), {
  showAdd: true
})

const emit = defineEmits<{
  (e: 'select-scene', id: string): void
  (e: 'add-scene'): void
  (e: 'reorder-scenes', ids: string[]): void
  (e: 'rename-scene', id: string): void
  (e: 'combine-scenes', payload: { dragId: string; targetId?: string; group?: string | null }): void
  (e: 'rename-group', group: string): void
  (e: 'manage-scenes'): void
}>()

// Tapping the scene you're already on opens its name/category editor — the
// right-click menu alone was undiscoverable and doesn't exist on iPhone.
function onSelect(id: string) {
  if (id === props.activeSceneId) emit('rename-scene', id)
  else emit('select-scene', id)
}

const visible = ref(false)
onMounted(() => { visible.value = true })

const dockItems = computed(() =>
  (props.scenes ?? []).map((s) => ({
    id: s.id,
    // The category is the branch above the card, so the card shows the bare name.
    label: s.name ?? s.label,
    group: s.group ?? null,
    imageUrl: s.imageUrl,
    // A ready scene can still carry a 'warn' badge (unreachable / dead-end) —
    // only fall back to the 'loading' spinner when there's no explicit badge.
    badge: s.badge ?? (s.ready ? null : 'loading'),
    // Guided visits only (Tour Settings → Who sees this scene): hidden from explorers.
    tag: s.guidedOnly ? 'Guided' : s.exploreOnly ? 'Explore' : null,
    tooltip: s.badge === 'warn' ? s.warnReason
      : s.id === props.activeSceneId ? 'Tap again to rename or set a category'
      : s.guidedOnly ? 'Guided visits only: hidden when visitors explore on their own'
      : s.exploreOnly ? 'Explore only: guided visits skip this scene'
      : null,
  }))
)
</script>

<style scoped></style>
