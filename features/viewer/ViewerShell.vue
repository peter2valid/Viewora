<template>
  <div class="viewer-shell">
    <ClientOnly>
      <!-- Panorama viewer (all non-automotive spaces) — always mounted to preserve WebGL context -->
      <div v-if="viewerType !== 'car'" class="h-full">
        <PsvViewer
          ref="psvViewerRef"
          :scene="activeScene"
          :photo-preview="photoPreview"
          :hotspots="normalizedHotspots"
          :is-editing="isEditing"
          :no-autorotate="noAutorotate"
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

      <!-- Car spin viewer (automotive space type — stub until integrated) -->
      <div v-else-if="viewerType === 'car'" class="viewer-car-stub">
        <p class="viewer-car-stub__label">Car viewer — integration pending</p>
      </div>

      <template #fallback>
        <div class="viewer-loading">
          <div class="viewer-loading__spinner" />
        </div>
      </template>
    </ClientOnly>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import type { ScenePhotoPreview } from '~/features/editor/composables/usePhotoSaves'
import type { TourScene } from '~/domain/scene'
import type { Hotspot } from '~/domain/hotspot'
import { safeHotspots } from '~/shared/utils/guards'
import PsvViewer from '~/features/viewer/panorama/PsvViewer.vue'
import type { LiveViewerSettings } from '~/shared/utils/viewerAdapters/psvAdapter'

const props = defineProps<{
  // Active scene to render
  activeScene: TourScene | null
  /** Editor: an edit being saved, shown over the photo until the real one is ready. */
  photoPreview?: ScenePhotoPreview | null
  // Space type determines which viewer engine to use
  spaceType?: string
  // Hotspots for the current scene
  hotspots?: Hotspot[]
  // True when the editor is placing hotspots
  isEditing?: boolean
  /** The editor: no autorotate, on load or idle (see psvAdapter initViewer). */
  noAutorotate?: boolean
  isTracing?: boolean
  tracePoints?: Array<{ yaw: number; pitch: number }>
  traceClosable?: boolean
  traceOpen?: boolean
  traceCorners?: boolean
}>()

const emit = defineEmits<{
  (e: 'loaded'): void
  (e: 'error', err: Error): void
  (e: 'add-hotspot', payload: { yaw: number; pitch: number; screenX: number; screenY: number }): void
  (e: 'hotspot-click', id: string): void
  (e: 'hotspot-edit', id: string): void
  (e: 'hotspot-delete', id: string): void
  (e: 'hotspot-reposition', id: string): void
  (e: 'hotspot-drag-drop', payload: { id: string; yaw: number; pitch: number }): void
  (e: 'update-trace', payload: { yaw: number; pitch: number }): void
  (e: 'close-trace'): void
  (e: 'remove-trace-point', index: number): void
  (e: 'move-trace-point', payload: { index: number; yaw: number; pitch: number }): void
  (e: 'insert-trace-point', payload: { index: number; yaw: number; pitch: number }): void
}>()

// Computed (not inline in the template) so PsvViewer's deep hotspot watcher
// only fires when the hotspots actually change, not on every parent render.
const normalizedHotspots = computed(() => safeHotspots(props.hotspots ?? []))

// Route to the right viewer based on space type
const viewerType = computed((): 'panorama' | 'car' | 'empty' => {
  if (!props.activeScene?.imageUrl) return 'empty'
  // A car's interior is an ordinary 360 panorama. The exterior (drag-to-rotate
  // photos) lives in its own Car Exterior editor tab and on the public page.
  return 'panorama'
})

const psvViewerRef = ref<InstanceType<typeof PsvViewer> | null>(null)

/** Proxy refreshSettings to the inner PsvViewer — called by the editor after saving settings */
function refreshSettings(settings: LiveViewerSettings, animate = true) {
  psvViewerRef.value?.refreshSettings(settings, animate)
}

function toggleSettings() {
  psvViewerRef.value?.toggleViewerSettings()
}

function toggleAutorotate() {
  psvViewerRef.value?.toggleViewerAutorotate()
}

function toggleStereo() {
  psvViewerRef.value?.toggleViewerStereo()
}

function clientToSpherical(clientX: number, clientY: number) {
  return psvViewerRef.value?.clientToSpherical(clientX, clientY) ?? null
}

function currentView() {
  return psvViewerRef.value?.currentView() ?? null
}

/** Preview: keep the view inside the scene's viewing limits (null: free). */
function setSceneLimit(limit: any) {
  psvViewerRef.value?.setSceneLimit(limit)
}

defineExpose({ refreshSettings, toggleSettings, toggleAutorotate, toggleStereo, clientToSpherical, currentView, setSceneLimit })
</script>

<style scoped>
.viewer-shell {
  position: relative;
  width: 100%;
  height: 100%;
  background: var(--bg, #000000);
  overflow: hidden;
  overscroll-behavior: none;
}

.viewer-car-stub,
.viewer-loading {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
}

.viewer-car-stub__label {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.25);
  font-weight: 500;
}

.viewer-loading__spinner {
  width: 28px;
  height: 28px;
  border: 2px solid rgba(255, 255, 255, 0.1);
  border-top-color: rgba(255, 255, 255, 0.5);
  border-radius: 50%;
  animation: spin 0.7s linear infinite;
}

@keyframes spin { to { transform: rotate(360deg); } }
</style>
