<template>
  <!-- canvas is always mounted — v-show only toggles display, never destroys PSV -->
  <div v-show="visible" class="canvas">
    <ViewerShell
      ref="viewerShellRef"
      :active-scene="activeScene"
      :photo-preview="photoPreview"
      :space-type="spaceType"
      :hotspots="hotspots"
      :is-editing="isEditing"
      no-autorotate
      :is-tracing="isTracing"
      :trace-points="tracePoints"
      :trace-closable="traceClosable"
      :trace-open="traceOpen"
      :trace-corners="traceCorners"
      @loaded="emit('loaded')"
      @error="emit('error', $event)"
      @add-hotspot="emit('add-hotspot', $event)"
      @hotspot-click="emit('hotspot-click', $event)"
      @hotspot-edit="emit('hotspot-edit', $event)"
      :can-paste-style="canPasteStyle"
      @hotspot-copy-style="emit('hotspot-copy-style', $event)"
      @hotspot-paste-style="emit('hotspot-paste-style', $event)"
      @hotspot-delete="emit('hotspot-delete', $event)"
      @hotspot-reposition="emit('hotspot-reposition', $event)"
      @hotspot-drag-drop="emit('hotspot-drag-drop', $event)"
      @update-trace="emit('update-trace', $event)"
      @close-trace="emit('close-trace')"
      @remove-trace-point="emit('remove-trace-point', $event)"
      @move-trace-point="emit('move-trace-point', $event)"
      @insert-trace-point="emit('insert-trace-point', $event)"
    />
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import type { ScenePhotoPreview } from '~/features/editor/composables/usePhotoSaves'
import type { TourScene } from '~/domain/scene'
import type { Hotspot } from '~/domain/hotspot'
import ViewerShell from '~/features/viewer/ViewerShell.vue'
import type { LiveViewerSettings } from '~/shared/utils/viewerAdapters/psvAdapter'

defineProps<{
  visible: boolean
  activeScene: TourScene | null
  /** An edit being saved, shown over the photo until the real one is ready. */
  photoPreview?: ScenePhotoPreview | null
  spaceType?: string
  hotspots?: Hotspot[]
  canPasteStyle?: boolean
  isEditing?: boolean
  isTracing?: boolean
  tracePoints?: Array<{ yaw: number; pitch: number }>
  traceClosable?: boolean
  traceOpen?: boolean
  /** A screen's 4 corners: no "+" to add points. */
  traceCorners?: boolean
}>()

const emit = defineEmits<{
  (e: 'loaded'): void
  (e: 'error', err: Error): void
  (e: 'add-hotspot', payload: { yaw: number; pitch: number; screenX: number; screenY: number }): void
  (e: 'hotspot-click', id: string): void
  (e: 'hotspot-edit', id: string): void
  (e: 'hotspot-copy-style', id: string): void
  (e: 'hotspot-paste-style', id: string): void
  (e: 'hotspot-delete', id: string): void
  (e: 'hotspot-reposition', id: string): void
  (e: 'hotspot-drag-drop', payload: { id: string; yaw: number; pitch: number }): void
  (e: 'update-trace', payload: { yaw: number; pitch: number }): void
  (e: 'close-trace'): void
  (e: 'remove-trace-point', index: number): void
  (e: 'move-trace-point', payload: { index: number; yaw: number; pitch: number }): void
  (e: 'insert-trace-point', payload: { index: number; yaw: number; pitch: number }): void
}>()

const viewerShellRef = ref<InstanceType<typeof ViewerShell> | null>(null)

function refreshSettings(settings: LiveViewerSettings, animate = true) {
  viewerShellRef.value?.refreshSettings(settings, animate)
}

function clientToSpherical(clientX: number, clientY: number) {
  return viewerShellRef.value?.clientToSpherical(clientX, clientY) ?? null
}

function currentView() {
  return viewerShellRef.value?.currentView() ?? null
}

/** Preview: keep the view inside the scene's viewing limits (null: free). */
function setSceneLimit(limit: any) {
  viewerShellRef.value?.setSceneLimit(limit)
}

defineExpose({ refreshSettings, clientToSpherical, currentView, setSceneLimit })
</script>

<style scoped>
.canvas {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
}
</style>
