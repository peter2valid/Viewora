<template>
  <div
    class="m3e"
    :class="{ 'm3e--drop': dropActive }"
    @dragenter.prevent="onDragEnter"
    @dragover.prevent
    @dragleave="onDragLeave"
    @drop.prevent="onDrop"
  >
    <input ref="fileInput" type="file" class="m3e-hidden" accept=".glb,.gltf,.bin,.png,.jpg,.jpeg,.webp,.ktx2,model/gltf-binary,model/gltf+json" multiple @change="onPick" />

    <!-- Loading / not set up -->
    <div v-if="model.loading.value && !model.active.value && !staged" class="m3e-center" role="status"><span class="m3e-spin" /> Loading the 3D map…</div>
    <div v-else-if="model.loadError.value && !staged" class="m3e-center">
      <p class="m3e-title">The 3D map couldn't load</p>
      <p class="m3e-text">{{ model.loadError.value }} If this is new, run migration-map-models.sql in Supabase.</p>
      <button type="button" class="m3e-btn" @click="model.load()">Try again</button>
    </div>

    <!-- Empty: import -->
    <div v-else-if="!editing && !staged" class="m3e-empty">
      <div class="m3e-empty__box">
        <p class="m3e-eyebrow">3D map</p>
        <h2 class="m3e-title m3e-title--lg">Show visitors the whole place in 3D</h2>
        <p class="m3e-text">
          Import a 3D model of the building (a .glb file from Blender, SketchUp or your architect), then pin each 360° view on it.
          Visitors can turn the model and tap a room to stand in it. Your floor plans keep working as before.
        </p>
        <button type="button" class="m3e-drop" @click="fileInput?.click()">
          <strong>Drop a .glb file here, or choose one</strong>
          <span>.glb up to 80 MB · .gltf with its textures · compressed (Draco, Meshopt, KTX2) files welcome</span>
        </button>
        <p v-if="importError" class="m3e-error" role="alert">{{ importError }}</p>
        <div v-if="model.versions.value.length" class="m3e-older">
          <p class="m3e-label">Earlier versions</p>
          <div v-for="v in model.versions.value.filter(x => x.status === 'ready')" :key="v.id" class="m3e-version">
            <span>Version {{ v.version }} · {{ formatBytes(v.total_bytes) }}</span>
            <span class="m3e-row">
              <button type="button" class="m3e-btn m3e-btn--sm" :disabled="busy" @click="useVersion(v.id)">Use this version</button>
              <button type="button" class="m3e-link m3e-link--danger" :disabled="busy" @click="deleteVersion(v.id, v.version)">Delete</button>
            </span>
          </div>
        </div>
      </div>
    </div>

    <!-- Map stage (import preview, or editing) -->
    <template v-else>
      <div class="m3e-stage">
        <Map3DCanvas
          v-if="canvasSource"
          :key="canvasKey"
          ref="canvasRef"
          :source="canvasSource"
          :transform="workingDoc!.transform"
          :quality="quality"
          :markers="canvasMarkers"
          :floors="workingDoc!.floors"
          :hidden-floors="hiddenFloors"
          :mode="cameraMode"
          :initial-view="openingView"
          :editable="!staged"
          :placing="placing"
          :selected-id="selectedId"
          :show-labels="true"
          :lazy="false"
          label="3D map editor"
          @ready="onCanvasReady"
          @error="onCanvasError"
          @pick="onPick3d"
          @marker-click="select"
          @marker-move="onMarkerMove"
          @marker-drag-end="onMarkerDragEnd"
        />

        <div v-if="canvasError" class="m3e-stage__error" role="alert">
          <p class="m3e-title">{{ canvasError.fatal ? 'This model can\'t be shown' : 'The model didn\'t load' }}</p>
          <p class="m3e-text">{{ canvasError.message }}</p>
          <div class="m3e-row">
            <button v-if="!canvasError.fatal" type="button" class="m3e-btn" @click="retryCanvas">Try again</button>
            <button type="button" class="m3e-btn" @click="fileInput?.click()">Choose another file</button>
            <button v-if="staged" type="button" class="m3e-btn" @click="discardStaged">Cancel import</button>
          </div>
        </div>

        <!-- View toolbar -->
        <div class="m3e-tools" role="toolbar" aria-label="View">
          <div class="m3e-seg" role="group" aria-label="Camera">
            <button v-for="m in CAMERA_MODES" :key="m.id" type="button" :class="{ on: cameraMode === m.id }" :aria-pressed="cameraMode === m.id" @click="cameraMode = m.id">{{ m.label }}</button>
          </div>
          <button type="button" class="m3e-tool" title="Fit the model in view (F)" @click="canvasRef?.fit()">Fit</button>
          <button type="button" class="m3e-tool" title="Back to the opening view (R)" @click="resetCamera">Reset</button>
          <template v-if="!staged">
            <span class="m3e-tools__sep" aria-hidden="true" />
            <button type="button" class="m3e-tool" :class="{ 'm3e-tool--on': placing }" :aria-pressed="placing" title="Click the model to add a marker (M)" @click="togglePlacing">
              {{ placing ? 'Click the model…' : 'Add marker' }}
            </button>
            <button type="button" class="m3e-tool" :disabled="!doc.canUndo.value" :title="doc.undoLabel.value ? `Undo: ${doc.undoLabel.value} (Ctrl+Z)` : 'Undo (Ctrl+Z)'" @click="undo">Undo</button>
            <button type="button" class="m3e-tool" :disabled="!doc.canRedo.value" :title="doc.redoLabel.value ? `Redo: ${doc.redoLabel.value} (Ctrl+Shift+Z)` : 'Redo'" @click="redo">Redo</button>
            <span class="m3e-tools__sep" aria-hidden="true" />
            <button type="button" class="m3e-tool" @click="previewOpen = true">Preview</button>
          </template>
        </div>

        <p v-if="placing" class="m3e-tip" role="status">
          {{ placeScene ? `Click where “${placeScene.name}” is on the model` : 'Click the model where the marker goes' }} · Esc to stop
        </p>
      </div>

      <!-- Side panel -->
      <aside class="m3e-side" aria-label="3D map settings">
        <!-- Import preview: transform, then save -->
        <template v-if="staged">
          <div class="m3e-side__head">
            <p class="m3e-label">{{ replacingFrom ? 'Replace model' : 'New 3D map' }}</p>
            <p class="m3e-file">{{ staged.main.name }} · {{ formatBytes(staged.totalBytes) }}<template v-if="stagedInfo"> · {{ Math.round(stagedInfo.triangles / 1000) }}k triangles</template></p>
          </div>
          <p v-for="w in staged.warnings" :key="w" class="m3e-warn">{{ w }}</p>
          <p v-if="replacingFrom" class="m3e-text">Your {{ workingDoc!.markers.length }} markers are shown on the new model. If it was exported from the same file they stay in place.</p>
          <TransformControls :transform="workingDoc!.transform" :disabled="!stagedInfo" @preview="previewTransform" @commit="commitTransform" @refit="refit" />
          <div v-if="uploadActive" class="m3e-upload" role="status" aria-live="polite">
            <div class="m3e-bar"><span :style="{ width: `${uploadPct}%` }" /></div>
            <p class="m3e-text">{{ uploadText }}</p>
            <button type="button" class="m3e-btn" @click="cancelUpload">Cancel upload</button>
          </div>
          <p v-if="model.uploadError.value" class="m3e-error" role="alert">{{ model.uploadError.value }}</p>
          <div class="m3e-side__foot">
            <button v-if="!uploadActive && model.uploadError.value && model.hasPendingUpload()" type="button" class="m3e-btn m3e-btn--primary" @click="retryFinalize">Check again</button>
            <button v-else-if="!uploadActive" type="button" class="m3e-btn m3e-btn--primary" :disabled="!stagedInfo" @click="saveStaged">{{ model.uploadError.value ? 'Try the upload again' : 'Save model' }}</button>
            <button v-if="!uploadActive" type="button" class="m3e-btn" @click="discardStaged">Cancel</button>
          </div>
        </template>

        <!-- Editing -->
        <template v-else-if="workingDoc">
          <div class="m3e-side__head m3e-side__head--row">
            <span class="m3e-save" :class="`m3e-save--${doc.state.value}`" role="status" aria-live="polite">{{ saveText }}</span>
            <button v-if="doc.state.value === 'error' || doc.state.value === 'retrying' || doc.state.value === 'offline'" type="button" class="m3e-btn m3e-btn--sm" @click="doc.save()">Save now</button>
          </div>
          <div v-if="doc.conflict.value" class="m3e-warn" role="alert">
            {{ doc.lastError.value }}
            <div class="m3e-row">
              <button type="button" class="m3e-btn m3e-btn--sm" @click="doc.keepMine()">Keep my changes</button>
              <button type="button" class="m3e-btn m3e-btn--sm" @click="doc.takeTheirs()">Use the other version</button>
            </div>
          </div>
          <div v-if="doc.recoverable.value" class="m3e-warn" role="alert">
            Unsaved changes from {{ timeAgo(doc.recoverable.value.at) }} were found on this device.
            <div class="m3e-row">
              <button type="button" class="m3e-btn m3e-btn--sm" @click="doc.restoreDraft()">Restore them</button>
              <button type="button" class="m3e-btn m3e-btn--sm" @click="doc.discardDraft()">Discard</button>
            </div>
          </div>
          <p v-if="doc.unlinkedNotice.value.length" class="m3e-warn">
            {{ doc.unlinkedNotice.value.length }} marker{{ doc.unlinkedNotice.value.length > 1 ? 's were' : ' was' }} linked to a deleted 360° view and {{ doc.unlinkedNotice.value.length > 1 ? 'are' : 'is' }} now unlinked.
            <button type="button" class="m3e-link" @click="doc.unlinkedNotice.value = []">OK</button>
          </p>

          <div class="m3e-tabs" role="tablist" aria-label="3D map sections">
            <button v-for="t in TABS" :key="t.id" role="tab" type="button" :aria-selected="tab === t.id" :class="{ on: tab === t.id }" @click="tab = t.id">{{ t.label }}</button>
          </div>

          <!-- Markers -->
          <section v-if="tab === 'markers'" class="m3e-sec">
            <template v-if="selected">
              <div class="m3e-row m3e-row--between">
                <button type="button" class="m3e-link" @click="select(null)">← All markers</button>
                <span class="m3e-muted">{{ selectedIndex + 1 }} of {{ workingDoc.markers.length }}</span>
              </div>
              <div v-if="selectedScene" class="m3e-scene">
                <img v-if="selectedScene.thumb" :src="selectedScene.thumb" alt="" />
                <div><b>{{ selectedScene.name }}</b><small>360° view {{ selectedScene.index }}</small></div>
              </div>
              <p v-else-if="selected.scene_id" class="m3e-warn">The linked 360° view was deleted. Pick another one.</p>
              <label class="m3e-field">
                <span>360° view</span>
                <select :value="selected.scene_id ?? ''" @change="linkScene(($event.target as HTMLSelectElement).value || null)">
                  <option value="">Not linked</option>
                  <option v-for="s in scenes" :key="s.id" :value="s.id">{{ s.index }}. {{ s.name }}{{ linkedElsewhere(s.id) ? ' (already on map)' : '' }}</option>
                </select>
              </label>
              <label class="m3e-field">
                <span>Name on the map</span>
                <input :value="selected.label" maxlength="80" :placeholder="selectedScene?.name || 'e.g. Reception'" @input="previewMarker({ label: ($event.target as HTMLInputElement).value })" @change="doc.endGesture('Rename marker')" />
              </label>
              <label class="m3e-field">
                <span>Type</span>
                <select :value="selected.category" @change="patchMarker('Change marker type', { category: ($event.target as HTMLSelectElement).value as MarkerCategory })">
                  <option v-for="c in MARKER_CATEGORIES" :key="c.id" :value="c.id">{{ c.label }}</option>
                </select>
              </label>
              <label v-if="workingDoc.floors.length" class="m3e-field">
                <span>Floor</span>
                <select :value="selected.floor_id ?? ''" @change="patchMarker('Change marker floor', { floor_id: ($event.target as HTMLSelectElement).value || null })">
                  <option value="">No floor</option>
                  <option v-for="f in workingDoc.floors" :key="f.id" :value="f.id">{{ f.name }}</option>
                </select>
              </label>
              <p class="m3e-muted">Drag the marker on the model to move it.</p>
              <div class="m3e-row">
                <button type="button" class="m3e-btn m3e-btn--sm" @click="duplicateSelected">Duplicate</button>
                <button type="button" class="m3e-btn m3e-btn--sm" @click="patchMarker(selected.hidden ? 'Show marker' : 'Hide marker', { hidden: !selected.hidden })">{{ selected.hidden ? 'Show to visitors' : 'Hide from visitors' }}</button>
                <button type="button" class="m3e-btn m3e-btn--sm m3e-btn--danger" @click="deleteSelected">Delete</button>
              </div>
            </template>
            <template v-else>
              <p v-if="!scenes.length" class="m3e-text">Add 360° photos in the 360° Tour tab first, then pin them here.</p>
              <div v-if="unplacedScenes.length" class="m3e-unplaced">
                <p class="m3e-label">Not on the map yet ({{ unplacedScenes.length }})</p>
                <button v-for="s in unplacedScenes.slice(0, 8)" :key="s.id" type="button" class="m3e-item" :class="{ on: placeSceneId === s.id }" @click="startPlacing(s.id)">
                  <img v-if="s.thumb" :src="s.thumb" alt="" /><span v-else class="m3e-item__ph" />
                  <span><b>{{ s.index }}. {{ s.name }}</b><small>Click, then click the model</small></span>
                </button>
                <p v-if="unplacedScenes.length > 8" class="m3e-muted">and {{ unplacedScenes.length - 8 }} more</p>
              </div>
              <p class="m3e-label">On the map ({{ workingDoc.markers.length }})</p>
              <p v-if="!workingDoc.markers.length" class="m3e-muted">No markers yet. Use “Add marker”, or pick a view above.</p>
              <button v-for="(m, i) in workingDoc.markers" :key="m.id" type="button" class="m3e-item" @click="select(m.id)">
                <img v-if="sceneOf(m.scene_id)?.thumb" :src="sceneOf(m.scene_id)!.thumb!" alt="" /><span v-else class="m3e-item__ph" />
                <span>
                  <b>{{ m.label || sceneOf(m.scene_id)?.name || `Marker ${i + 1}` }}</b>
                  <small>{{ markerMeta(m) }}</small>
                </span>
              </button>
            </template>
          </section>

          <!-- Floors -->
          <section v-else-if="tab === 'floors'" class="m3e-sec">
            <p class="m3e-text">Floors split the model by height, so visitors can lift a floor off to see the one below.</p>
            <div v-for="f in sortedFloors" :key="f.id" class="m3e-floor">
              <div class="m3e-row">
                <input class="m3e-input" :value="f.name" maxlength="80" aria-label="Floor name" @input="previewFloor(f.id, { name: ($event.target as HTMLInputElement).value })" @change="doc.endGesture('Rename floor')" />
                <button type="button" class="m3e-btn m3e-btn--sm" :aria-pressed="!hiddenFloors.includes(f.id)" @click="toggleFloorVisible(f.id)">{{ hiddenFloors.includes(f.id) ? 'Show' : 'Hide' }}</button>
              </div>
              <div class="m3e-row">
                <label class="m3e-field m3e-field--inline"><span>From (m)</span><input type="number" step="0.1" :value="f.y_min ?? ''" placeholder="ground" @change="patchFloor('Change floor height', f.id, { y_min: numOrNull(($event.target as HTMLInputElement).value) })" /></label>
                <label class="m3e-field m3e-field--inline"><span>To (m)</span><input type="number" step="0.1" :value="f.y_max ?? ''" placeholder="top" @change="patchFloor('Change floor height', f.id, { y_max: numOrNull(($event.target as HTMLInputElement).value) })" /></label>
              </div>
              <div class="m3e-row">
                <label class="m3e-check"><input type="checkbox" :checked="f.visible" @change="patchFloor('Floor shown at start', f.id, { visible: ($event.target as HTMLInputElement).checked })" /> Shown when the map opens</label>
                <button type="button" class="m3e-link m3e-link--danger" @click="removeFloor(f.id)">Remove</button>
              </div>
            </div>
            <div class="m3e-row">
              <button type="button" class="m3e-btn m3e-btn--sm" :disabled="workingDoc.floors.length >= 20" @click="addFloor">Add floor</button>
              <label v-if="!workingDoc.floors.length && modelHeight > 0" class="m3e-field m3e-field--inline">
                <span>Split into</span>
                <select @change="splitInto(Number(($event.target as HTMLSelectElement).value)); ($event.target as HTMLSelectElement).value = ''">
                  <option value="">floors…</option>
                  <option v-for="n in [2, 3, 4, 5]" :key="n" :value="n">{{ n }} floors</option>
                </select>
              </label>
            </div>
            <p v-if="modelHeight > 0" class="m3e-muted">The model is {{ modelHeight.toFixed(1) }} m tall.</p>
          </section>

          <!-- Model -->
          <section v-else-if="tab === 'model'" class="m3e-sec">
            <TransformControls :transform="workingDoc.transform" @preview="previewTransform" @commit="commitTransform" @refit="refit" />
            <p class="m3e-label">Model file</p>
            <p class="m3e-muted">Version {{ editing!.version }} · {{ formatBytes(editing!.total_bytes) }}<template v-if="editing!.stats?.triangles"> · {{ Math.round(editing!.stats.triangles / 1000) }}k triangles</template></p>
            <button type="button" class="m3e-btn m3e-btn--sm" @click="startReplace">Replace model…</button>
            <p class="m3e-label">Versions</p>
            <div v-for="v in model.versions.value" :key="v.id" class="m3e-version">
              <span>Version {{ v.version }}<template v-if="v.is_active"> · live</template><template v-else-if="v.status !== 'ready'"> · {{ v.status }}</template></span>
              <span class="m3e-row">
                <button v-if="!v.is_active && v.status === 'ready'" type="button" class="m3e-btn m3e-btn--sm" :disabled="busy" @click="useVersion(v.id)">Use</button>
                <button v-if="!v.is_active" type="button" class="m3e-link m3e-link--danger" :disabled="busy" @click="deleteVersion(v.id, v.version)">Delete</button>
              </span>
            </div>
            <button type="button" class="m3e-btn m3e-btn--sm" :disabled="busy" @click="hideMap">Hide 3D map from the tour</button>
            <button type="button" class="m3e-btn m3e-btn--sm m3e-btn--danger" :disabled="busy" @click="deleteWholeMap">Delete 3D map…</button>
            <p class="m3e-muted">Hiding keeps everything so you can bring it back. Deleting removes every version, marker and view for good.</p>
          </section>

          <!-- Views -->
          <section v-else class="m3e-sec">
            <p class="m3e-text">Save a camera angle. The opening view is what visitors see first.</p>
            <form class="m3e-row" @submit.prevent="savePreset">
              <input v-model="presetName" class="m3e-input" maxlength="80" placeholder="e.g. Pool side" aria-label="View name" />
              <button type="submit" class="m3e-btn m3e-btn--sm" :disabled="workingDoc.camera.presets.length >= 12">Save view</button>
            </form>
            <div v-for="p in workingDoc.camera.presets" :key="p.id" class="m3e-version">
              <button type="button" class="m3e-link" @click="goPreset(p.id)">{{ p.name }}<template v-if="workingDoc.camera.default_preset_id === p.id"> · opening view</template></button>
              <span class="m3e-row">
                <button v-if="workingDoc.camera.default_preset_id !== p.id" type="button" class="m3e-link" @click="setOpening(p.id)">Make opening</button>
                <button type="button" class="m3e-link m3e-link--danger" @click="removePreset(p.id)">Delete</button>
              </span>
            </div>
          </section>
        </template>
      </aside>
    </template>

    <!-- Preview: the real public viewer component on this map -->
    <div v-if="previewOpen && previewModel" class="m3e-preview">
      <Map3DViewer
        :model="previewModel"
        :scenes="scenes"
        :active-scene-id="previewSceneId"
        title="this tour"
        back-label="Back to editing"
        preview
        @close="previewOpen = false"
        @open-scene="(id: string) => { previewSceneId = id; toast.message(`Visitors would now stand in “${sceneOf(id)?.name}”`) }"
      />
    </div>

    <div v-if="dropActive" class="m3e-dropzone" aria-hidden="true"><span>Drop the model to import it</span></div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import { toast } from 'vue-sonner'
import { useImage } from '#imports'
import { useApiFetch } from '~/composables/useApiFetch'
import Map3DCanvas from '~/features/map3d/Map3DCanvas.vue'
import type { CanvasMarker, MapCanvasError, MapSource } from '~/features/map3d/Map3DCanvas.vue'
import TransformControls from '~/features/map3d/TransformControls.vue'
import Map3DViewer from '~/components/viewer/Map3DViewer.vue'
import type { ModelInfo } from '~/features/map3d/engine'
import { useMap3dModel, errMessage } from '~/features/map3d/useMap3dModel'
import { useMap3dDoc } from '~/features/map3d/useMap3dDoc'
import { seedModelCache } from '~/features/map3d/modelCache'
import {
  MARKER_CATEGORIES, addMarker, duplicateMarker, emptyDoc, floorForHeight, newId, removeMarker, updateMarker,
  type CameraMode, type MapDoc, type MapFloor, type MapMarker, type MapModelRow, type MapTransform, type MarkerCategory, type PublicMapModel, type Vec3,
} from '~/shared/utils/map3d/doc'
import { autoFit, boxSize, heightAboveGround, splitFloors, worldBox, type Box3 } from '~/shared/utils/map3d/transform'
import { prepareMapFiles, missingGltfFiles, formatBytes, type MapFileSet } from '~/shared/utils/map3d/files'
import { pickMapQuality, probeWebgl } from '~/shared/utils/map3d/quality'

const props = defineProps<{ spaceId: string }>()

const CAMERA_MODES: { id: CameraMode; label: string }[] = [
  { id: 'perspective', label: '3D' },
  { id: 'top', label: 'Plan' },
  { id: 'iso', label: 'Iso' },
]
const TABS = [
  { id: 'markers', label: 'Markers' },
  { id: 'floors', label: 'Floors' },
  { id: 'model', label: 'Model' },
  { id: 'views', label: 'Views' },
] as const

const { apiFetch } = useApiFetch()
const nuxtImg = useImage()
const model = useMap3dModel(props.spaceId)
const doc = useMap3dDoc()
const webgl = probeWebgl()
const quality = pickMapQuality({ tier: 'high', maxTextureSize: webgl.maxTextureSize, devicePixelRatio: typeof window !== 'undefined' ? window.devicePixelRatio : 1 })

const canvasRef = ref<InstanceType<typeof Map3DCanvas> | null>(null)
const fileInput = ref<HTMLInputElement | null>(null)
const tab = ref<(typeof TABS)[number]['id']>('markers')
const cameraMode = ref<CameraMode>('perspective')
const placing = ref(false)
const placeSceneId = ref<string | null>(null)
const selectedId = ref<string | null>(null)
const hiddenFloors = ref<string[]>([])
const busy = ref(false)
const importError = ref('')
const canvasError = ref<MapCanvasError | null>(null)
const previewOpen = ref(false)
const previewSceneId = ref<string | null>(null)
const presetName = ref('')
const modelInfo = shallowRef<ModelInfo | null>(null)
const canvasKey = ref(0)

// ── Scenes (the tour's 360 views) ──────────────────────────
interface SceneRow { id: string; name: string; thumb: string | null; index: number }
const scenes = ref<SceneRow[]>([])
async function loadScenes() {
  try {
    const res: any = await apiFetch(`/spaces/${props.spaceId}/scenes`)
    const list: any[] = res?.scenes ?? res?.data?.scenes ?? []
    scenes.value = list
      .filter(s => s?.id)
      .sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0))
      .map((s, i) => {
        const src = s.thumbnail_url || s.raw_image_url || ''
        let thumb: string | null = src || null
        try { if (src) thumb = nuxtImg(src, { width: 240, quality: 70, format: 'webp' }) || src } catch { /* keep src */ }
        return { id: s.id, name: (s.name || '').trim() || `View ${i + 1}`, thumb, index: i + 1 }
      })
  } catch (e: any) {
    toast.error(errMessage(e, 'Could not load the 360° views'))
  }
}
const sceneById = computed(() => new Map(scenes.value.map(s => [s.id, s])))
const sceneOf = (id: string | null) => (id ? sceneById.value.get(id) ?? null : null)

// ── What's on screen: the live version being edited, or a staged import ──
const editing = computed<MapModelRow | null>(() => (model.active.value?.status === 'ready' ? model.active.value : null))
const staged = shallowRef<MapFileSet | null>(null)
const stagedInfo = shallowRef<ModelInfo | null>(null)
const stagedDoc = shallowRef<MapDoc | null>(null)
const replacingFrom = ref<string | null>(null)

const workingDoc = computed<MapDoc | null>(() => (staged.value ? stagedDoc.value : doc.doc.value))
const canvasSource = computed<MapSource | null>(() => {
  if (staged.value) return { kind: 'files', set: staged.value }
  const e = editing.value
  if (e?.model_url) return { kind: 'url', url: e.model_url, format: e.format, bytes: e.total_bytes }
  return null
})
const openingView = computed(() => {
  const c = workingDoc.value?.camera
  const p = c?.presets.find(x => x.id === c.default_preset_id)
  return p ? { position: p.position, target: p.target, aspect: p.aspect } : null
})

watch(editing, (row) => {
  if (row && row.id !== doc.modelId.value) {
    if (!row.doc) { toast.error(row.doc_error || 'This map was saved by a newer version of Viewora. Reload the page.'); return }
    doc.open(row)
    selectedId.value = null
    hiddenFloors.value = row.doc.floors.filter(f => !f.visible).map(f => f.id)
  }
  if (!row) doc.close()
})

const canvasMarkers = computed<CanvasMarker[]>(() => (workingDoc.value?.markers ?? [])
  .filter(m => !m.floor_id || !hiddenFloors.value.includes(m.floor_id))
  .map((m, i) => {
    const sc = sceneOf(m.scene_id)
    const label = m.label || sc?.name || `Marker ${i + 1}`
    return {
      id: m.id,
      position: m.position,
      label: m.hidden ? `${label} (hidden)` : label,
      ariaLabel: `${label}${sc ? `, linked to ${sc.name}` : ', not linked'}`,
      category: m.category,
      thumb: sc?.thumb ?? null,
      unlinked: !sc || m.hidden,
    }
  }))

const selected = computed<MapMarker | null>(() => workingDoc.value?.markers.find(m => m.id === selectedId.value) ?? null)
const selectedIndex = computed(() => workingDoc.value?.markers.findIndex(m => m.id === selectedId.value) ?? -1)
const selectedScene = computed(() => sceneOf(selected.value?.scene_id ?? null))
const placeScene = computed(() => sceneOf(placeSceneId.value))
const linkedIds = computed(() => new Set((workingDoc.value?.markers ?? []).map(m => m.scene_id).filter(Boolean) as string[]))
const unplacedScenes = computed(() => scenes.value.filter(s => !linkedIds.value.has(s.id)))
const linkedElsewhere = (sceneId: string) => linkedIds.value.has(sceneId) && selected.value?.scene_id !== sceneId
const sortedFloors = computed(() => [...(workingDoc.value?.floors ?? [])].sort((a, b) => a.order - b.order))
const modelHeight = computed(() => {
  const info = modelInfo.value
  const t = workingDoc.value?.transform
  if (!info || !t) return 0
  return boxSize(worldBox(info.localBox, t))[1]
})

function markerMeta(m: MapMarker): string {
  const parts = [MARKER_CATEGORIES.find(c => c.id === m.category)?.label]
  if (m.floor_id) parts.push(workingDoc.value?.floors.find(f => f.id === m.floor_id)?.name)
  if (!m.scene_id) parts.push('not linked')
  else if (!sceneOf(m.scene_id)) parts.push('linked view deleted')
  if (m.hidden) parts.push('hidden')
  return parts.filter(Boolean).join(' · ')
}

const saveText = computed(() => {
  switch (doc.state.value) {
    case 'saved': return 'All changes saved'
    case 'pending': return 'Unsaved changes…'
    case 'saving': return 'Saving…'
    case 'retrying': return doc.lastError.value || 'Could not save. Retrying…'
    case 'offline': return 'Offline. Changes are kept on this device.'
    case 'conflict': return 'Changed somewhere else'
    case 'error': return doc.lastError.value || 'Could not save'
  }
  return ''
})

// ── Doc edits ──────────────────────────────────────────────
function change(label: string, fn: (d: MapDoc) => MapDoc) {
  if (staged.value) { if (stagedDoc.value) stagedDoc.value = fn(stagedDoc.value); return }
  const d = doc.doc.value
  if (d) doc.commit(label, fn(d))
}
function previewChange(fn: (d: MapDoc) => MapDoc) {
  if (staged.value) { if (stagedDoc.value) stagedDoc.value = fn(stagedDoc.value); return }
  const d = doc.doc.value
  if (d) doc.preview(fn(d))
}

function floorAt(local: Vec3): string | null {
  const d = workingDoc.value
  if (!d?.floors.length) return null
  return floorForHeight(d.floors, heightAboveGround(d.transform, local))
}

function onPick3d(hit: { local: Vec3; normal: Vec3 | null }) {
  if (!placing.value) return
  const sc = placeScene.value
  let created: MapMarker | null = null
  change(sc ? `Place “${sc.name}”` : 'Add marker', (d) => {
    const r = addMarker(d, { position: hit.local, normal: hit.normal, scene_id: sc?.id ?? null, floor_id: floorAt(hit.local) })
    created = r.marker
    return r.doc
  })
  if (created) selectedId.value = (created as MapMarker).id
  // Keep going down the list of unplaced views.
  if (sc) {
    const next = unplacedScenes.value.find(s => s.id !== sc.id)
    placeSceneId.value = next?.id ?? null
    if (!next) placing.value = false
  } else {
    placing.value = false
  }
}
function onMarkerMove(p: { id: string; local: Vec3 }) {
  previewChange(d => updateMarker(d, p.id, { position: p.local }))
}
function onMarkerDragEnd(p: { id: string; from: Vec3; to: Vec3 }) {
  previewChange(d => updateMarker(d, p.id, { position: p.to, floor_id: floorAt(p.to) ?? d.markers.find(m => m.id === p.id)?.floor_id ?? null }))
  doc.endGesture('Move marker')
}
function select(id: string | null) {
  selectedId.value = id
  if (id) {
    tab.value = 'markers'
    placing.value = false
  }
}
function patchMarker(label: string, patch: Partial<Omit<MapMarker, 'id'>>) {
  if (selectedId.value) change(label, d => updateMarker(d, selectedId.value!, patch))
}
function previewMarker(patch: Partial<Omit<MapMarker, 'id'>>) {
  if (selectedId.value) previewChange(d => updateMarker(d, selectedId.value!, patch))
}
function linkScene(sceneId: string | null) {
  patchMarker(sceneId ? 'Link marker' : 'Unlink marker', { scene_id: sceneId })
}
function duplicateSelected() {
  const nudge = Math.max(0.3, (modelInfo.value ? Math.max(...boxSize(modelInfo.value.localBox)) : 10) / 60)
  let id: string | null = null
  change('Duplicate marker', (d) => {
    const r = duplicateMarker(d, selectedId.value!, nudge)
    if (!r) return d
    id = r.marker.id
    return r.doc
  })
  if (id) selectedId.value = id
}
function deleteSelected() {
  const id = selectedId.value
  if (!id) return
  change('Delete marker', d => removeMarker(d, id))
  selectedId.value = null
  toast.message('Marker deleted', { action: { label: 'Undo', onClick: () => undo() } })
}
function togglePlacing() {
  placing.value = !placing.value
  if (placing.value) { placeSceneId.value = null; selectedId.value = null }
}
function startPlacing(sceneId: string) {
  placeSceneId.value = sceneId
  placing.value = true
  selectedId.value = null
}

// Floors
function patchFloor(label: string, id: string, patch: Partial<MapFloor>) {
  change(label, d => ({ ...d, floors: d.floors.map(f => (f.id === id ? { ...f, ...patch } : f)) }))
}
function previewFloor(id: string, patch: Partial<MapFloor>) {
  previewChange(d => ({ ...d, floors: d.floors.map(f => (f.id === id ? { ...f, ...patch } : f)) }))
}
function addFloor() {
  change('Add floor', (d) => {
    const last = [...d.floors].sort((a, b) => a.order - b.order).pop()
    const from = last?.y_max ?? (last ? Math.round(((last.y_min ?? 0) + 3) * 10) / 10 : null)
    const floor: MapFloor = { id: newId('f'), name: d.floors.length ? `Floor ${d.floors.length}` : 'Ground floor', order: (last?.order ?? -1) + 1, y_min: from, y_max: null, visible: true }
    const floors = d.floors.map(f => (f.id === last?.id && f.y_max == null && from != null ? { ...f, y_max: from } : f))
    return reassignMarkers({ ...d, floors: [...floors, floor] })
  })
}
function splitInto(n: number) {
  if (!n) return
  const bands = splitFloors(modelHeight.value, n)
  const names = ['Ground floor', 'First floor', 'Second floor', 'Third floor', 'Fourth floor']
  change(`Split into ${n} floors`, d => reassignMarkers({
    ...d,
    floors: bands.map((b, i) => ({ id: newId('f'), name: names[i] ?? `Floor ${i}`, order: i, ...b, visible: true })),
  }))
}
function removeFloor(id: string) {
  change('Remove floor', d => ({ ...d, floors: d.floors.filter(f => f.id !== id), markers: d.markers.map(m => (m.floor_id === id ? { ...m, floor_id: null } : m)) }))
  hiddenFloors.value = hiddenFloors.value.filter(f => f !== id)
}
function reassignMarkers(d: MapDoc): MapDoc {
  return { ...d, markers: d.markers.map(m => ({ ...m, floor_id: d.floors.length ? floorForHeight(d.floors, heightAboveGround(d.transform, m.position)) : null })) }
}
function toggleFloorVisible(id: string) {
  hiddenFloors.value = hiddenFloors.value.includes(id) ? hiddenFloors.value.filter(f => f !== id) : [...hiddenFloors.value, id]
}
const numOrNull = (v: string) => (v.trim() === '' || !Number.isFinite(Number(v)) ? null : Number(v))

// Transform
function previewTransform(t: MapTransform) { previewChange(d => ({ ...d, transform: t })) }
function commitTransform(label: string, t?: MapTransform) {
  if (t) change(label, d => ({ ...d, transform: t }))
  else if (staged.value) { /* staged edits apply directly */ } else doc.endGesture(label)
}
function refit(t: MapTransform, label = 'Re-centre model') {
  const info = staged.value ? stagedInfo.value : modelInfo.value
  if (!info) return
  change(label, d => ({ ...d, transform: autoFit(info.localBox, t) }))
  requestAnimationFrame(() => canvasRef.value?.fit())
}

// Views
function savePreset() {
  const v = canvasRef.value?.getView()
  if (!v) return
  const name = presetName.value.trim() || `View ${(workingDoc.value?.camera.presets.length ?? 0) + 1}`
  change('Save view', d => ({ ...d, camera: { default_preset_id: d.camera.default_preset_id ?? null, presets: [...d.camera.presets, { id: newId('v'), name, mode: v.mode, position: v.position, target: v.target, ...(v.aspect ? { aspect: Math.min(5, Math.max(0.2, v.aspect)) } : {}) }] } }))
  presetName.value = ''
}
function goPreset(id: string) {
  const p = workingDoc.value?.camera.presets.find(x => x.id === id)
  if (!p) return
  cameraMode.value = p.mode
  requestAnimationFrame(() => canvasRef.value?.flyTo({ position: p.position, target: p.target, aspect: p.aspect }))
}
function setOpening(id: string) { change('Set opening view', d => ({ ...d, camera: { ...d.camera, default_preset_id: id } })) }
function removePreset(id: string) {
  change('Delete view', d => ({ ...d, camera: { default_preset_id: d.camera.default_preset_id === id ? null : d.camera.default_preset_id, presets: d.camera.presets.filter(p => p.id !== id) } }))
}
function resetCamera() {
  const v = openingView.value
  if (v) canvasRef.value?.flyTo(v)
  else canvasRef.value?.fit()
}

function undo() { const l = doc.undo(); if (l) toast.message(`Undone: ${l}`) }
function redo() { const l = doc.redo(); if (l) toast.message(`Redone: ${l}`) }

// ── Canvas events ──────────────────────────────────────────
function onCanvasReady(info: ModelInfo) {
  canvasError.value = null
  if (staged.value) {
    stagedInfo.value = info
    // First look: auto centre, ground and units.
    if (stagedDoc.value) {
      const fresh = autoFit(info.localBox, stagedDoc.value.transform, { detectUnits: !replacingFrom.value })
      stagedDoc.value = { ...stagedDoc.value, transform: fresh }
    }
    requestAnimationFrame(() => canvasRef.value?.fit(false))
  } else {
    modelInfo.value = info
  }
}
function onCanvasError(e: MapCanvasError) {
  canvasError.value = e
}
function retryCanvas() {
  canvasError.value = null
  canvasKey.value++
}

// ── Import / replace ───────────────────────────────────────
async function stageFiles(files: File[]) {
  importError.value = ''
  if (!webgl.ok) { importError.value = 'This browser can\'t show 3D. Use a recent Chrome, Edge, Safari or Firefox to import a model.'; return }
  if (model.phase.value === 'uploading' || model.phase.value === 'checking' || model.phase.value === 'starting') { toast.error('Wait for the current upload to finish, or cancel it.'); return }
  const set = await prepareMapFiles(files)
  if ('error' in set) { importError.value = set.error; toast.error(set.error); return }
  const refs = await missingGltfFiles(set)
  if (refs.unsafe.length) { importError.value = `This .gltf links to files outside the model (${refs.unsafe[0]}). Export it as a single .glb instead.`; toast.error(importError.value); return }
  if (refs.missing.length) { importError.value = `Add the files this .gltf needs: ${refs.missing.slice(0, 4).join(', ')}${refs.missing.length > 4 ? '…' : ''}. Or export a single .glb.`; toast.error(importError.value); return }
  model.resetUpload()
  canvasError.value = null
  stagedInfo.value = null
  // Replacing keeps the markers, floors and views; a first import starts empty.
  const base = editing.value && doc.doc.value ? doc.doc.value : emptyDoc()
  replacingFrom.value = editing.value ? editing.value.id : null
  stagedDoc.value = { ...base, transform: { ...base.transform } }
  staged.value = set
  placing.value = false
  selectedId.value = null
  canvasKey.value++
}
function onPick(e: Event) {
  const input = e.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  input.value = ''
  if (files.length) void stageFiles(files)
}
const dropActive = ref(false)
let dragDepth = 0
function onDragEnter(e: DragEvent) {
  if (!e.dataTransfer?.types.includes('Files')) return
  dragDepth++
  dropActive.value = true
}
function onDragLeave() { if (--dragDepth <= 0) { dragDepth = 0; dropActive.value = false } }
function onDrop(e: DragEvent) {
  dragDepth = 0
  dropActive.value = false
  const files = Array.from(e.dataTransfer?.files ?? [])
  if (files.length) void stageFiles(files)
}
function startReplace() { fileInput.value?.click() }

const uploadActive = computed(() => ['starting', 'uploading', 'checking'].includes(model.phase.value))
const uploadPct = computed(() => {
  if (model.phase.value === 'checking') return 100
  return model.uploadTotal.value ? Math.min(99, Math.round((model.uploadLoaded.value / model.uploadTotal.value) * 100)) : 0
})
const uploadText = computed(() => {
  if (model.phase.value === 'starting') return 'Preparing the upload…'
  if (model.phase.value === 'checking') return 'Checking the model on the server…'
  return `Uploading ${formatBytes(model.uploadLoaded.value)} of ${formatBytes(model.uploadTotal.value)}`
})

async function saveStaged() {
  const set = staged.value
  if (!set || !stagedDoc.value) return
  let preview: Blob | null = null
  try {
    canvasRef.value?.fit(false)
    await new Promise(r => requestAnimationFrame(() => r(null)))
    preview = await canvasRef.value?.snapshot('image/webp', 0.8) ?? null
    if (preview && preview.size > 2 * 1048576) preview = await canvasRef.value?.snapshot('image/jpeg', 0.6) ?? null
  } catch { preview = null }
  const finalDoc = stagedDoc.value
  try {
    const row = await model.upload(set, { copyFrom: replacingFrom.value, preview })
    await afterUploaded(row, finalDoc, set)
  } catch (e: any) {
    if (e?.cancelled) return
    toast.error(e?.message || 'The upload failed')
  }
}
async function retryFinalize() {
  try {
    const row = await model.retryFinalize()
    if (row && stagedDoc.value && staged.value) await afterUploaded(row, stagedDoc.value, staged.value)
  } catch (e: any) { toast.error(e?.message || 'The check failed') }
}
async function afterUploaded(row: MapModelRow, finalDoc: MapDoc, set: MapFileSet) {
  // The server copied the old doc (markers etc.); write the transform chosen in the preview.
  const fresh = model.active.value?.id === row.id ? model.active.value : await model.fetchVersion(row.id)
  // The file is already in this browser: no need to download it again.
  if (row.model_url && set.format === 'glb') await seedModelCache(row.model_url, await set.main.arrayBuffer()).catch(() => {})
  staged.value = null
  stagedDoc.value = null
  stagedInfo.value = null
  replacingFrom.value = null
  canvasKey.value++
  if (fresh?.doc) {
    doc.openWith(fresh, { ...fresh.doc, transform: finalDoc.transform, floors: finalDoc.floors, markers: finalDoc.markers, camera: finalDoc.camera })
    await doc.save()
  }
  toast.success(`Version ${row.version} saved. It's live on the tour.`)
}
async function cancelUpload() {
  await model.cancel()
  toast.message('Upload cancelled')
}
function discardStaged() {
  if (uploadActive.value) void model.cancel()
  staged.value = null
  stagedDoc.value = null
  stagedInfo.value = null
  replacingFrom.value = null
  canvasError.value = null
  model.resetUpload()
  canvasKey.value++
}

// Versions
async function useVersion(id: string) {
  if (doc.state.value !== 'saved') await doc.save()
  busy.value = true
  try {
    await model.activate(id)
    toast.success('That version is live on the tour now')
  } catch (e: any) { toast.error(errMessage(e, 'Could not switch versions')) } finally { busy.value = false }
}
async function deleteVersion(id: string, version: number) {
  if (!window.confirm(`Delete version ${version} and its file? This can't be undone.`)) return
  busy.value = true
  try { await model.removeVersion(id); toast.success(`Version ${version} deleted`) } catch (e: any) { toast.error(errMessage(e, 'Could not delete')) } finally { busy.value = false }
}
async function deleteWholeMap() {
  const n = model.versions.value.length
  if (!window.confirm(`Delete the 3D map? This removes ${n === 1 ? 'the model' : `all ${n} versions`}, its markers and saved views from this tour. It can't be undone.`)) return
  busy.value = true
  // Stop autosave first: nothing should be written to a map that is going away.
  doc.discardDraft()
  doc.close()
  const ids = model.versions.value.map(v => v.id)
  const failed: string[] = []
  for (const id of ids) {
    try { await apiFetch(`/map-models/${id}`, { method: 'DELETE' }) } catch { failed.push(id) }
  }
  await model.load().catch(() => {})
  busy.value = false
  if (failed.length) toast.error(`Could not delete ${failed.length === ids.length ? 'the 3D map' : `${failed.length} of ${ids.length} versions`}. Check your connection and try again.`)
  else toast.success('3D map deleted')
}

async function hideMap() {
  if (!window.confirm('Hide the 3D map from the tour? The model stays saved here, so you can bring it back.')) return
  if (doc.state.value !== 'saved') await doc.save()
  busy.value = true
  try { await model.deactivate(); toast.success('3D map hidden from the tour') } catch (e: any) { toast.error(errMessage(e, 'Could not remove it')) } finally { busy.value = false }
}

const previewModel = computed<PublicMapModel | null>(() => {
  const e = editing.value
  const d = doc.doc.value
  if (!e?.model_url || !d) return null
  const ids = new Set(scenes.value.map(s => s.id))
  return {
    id: e.id, version: e.version, format: e.format, model_url: e.model_url, preview_url: e.preview_url,
    total_bytes: e.total_bytes, triangles: e.stats?.triangles ?? 0,
    doc: { ...d, markers: d.markers.filter(m => !m.hidden && m.scene_id && ids.has(m.scene_id)) },
  }
})

function timeAgo(at: number) {
  const m = Math.round((Date.now() - at) / 60000)
  if (m < 1) return 'just now'
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  return h < 24 ? `${h} h ago` : new Date(at).toLocaleDateString()
}

// ── Keyboard ───────────────────────────────────────────────
function onKey(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return
  if (previewOpen.value) return
  const mod = e.ctrlKey || e.metaKey
  if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return }
  if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return }
  if (mod) return
  if (e.key === 'Escape') { placing.value = false; selectedId.value = null }
  else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId.value && !staged.value) { e.preventDefault(); deleteSelected() }
  else if (e.key === 'f' || e.key === 'F') canvasRef.value?.fit()
  else if (e.key === 'r' || e.key === 'R') resetCamera()
  else if ((e.key === 'm' || e.key === 'M') && !staged.value && editing.value) togglePlacing()
}

// ── Leaving ────────────────────────────────────────────────
onBeforeRouteLeave(async () => {
  if (uploadActive.value && !window.confirm('The model is still uploading. Leave and cancel it?')) return false
  if (uploadActive.value) await model.cancel()
  if (doc.state.value === 'pending' || doc.state.value === 'retrying' || doc.state.value === 'offline') await doc.save()
  if (doc.state.value !== 'saved' && doc.state.value !== 'conflict') {
    return window.confirm('Some 3D map changes are not saved yet. They are kept on this device and offered back next time. Leave anyway?')
  }
  return true
})

onMounted(async () => {
  window.addEventListener('keydown', onKey)
  await Promise.all([model.load(), loadScenes()])
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  if (uploadActive.value) void model.cancel()
})
</script>

<style scoped>
.m3e { position: fixed; inset: 0; overflow: hidden; background: #0b0d12; color: #fff; font-variant-numeric: tabular-nums; }
.m3e-hidden { display: none; }
.m3e-center { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; padding: 24px; text-align: center; color: rgba(255,255,255,0.8); }
.m3e-spin { width: 24px; height: 24px; border-radius: 50%; border: 3px solid rgba(255,255,255,0.15); border-top-color: #fff; animation: m3e-rot 0.8s linear infinite; }
@keyframes m3e-rot { to { transform: rotate(360deg); } }
.m3e-empty { position: absolute; inset: 0; overflow-y: auto; padding: clamp(110px, 16vh, 150px) 16px 120px; }
.m3e-empty__box { width: min(620px, 100%); margin: 0 auto; display: grid; gap: 12px; }
.m3e-eyebrow { margin: 0; color: #84e6b0; font-size: 11px; font-weight: 800; letter-spacing: .1em; text-transform: uppercase; }
.m3e-title { margin: 0; font-size: 16px; font-weight: 750; color: #f8fafc; }
.m3e-title--lg { font-size: clamp(22px, 4vw, 30px); letter-spacing: -0.02em; line-height: 1.1; }
.m3e-text { margin: 0; font-size: 13.5px; line-height: 1.55; color: rgba(255,255,255,0.68); }
.m3e-muted { margin: 0; font-size: 12px; line-height: 1.5; color: rgba(255,255,255,0.5); }
.m3e-label { margin: 8px 0 2px; font-size: 11px; font-weight: 750; letter-spacing: .06em; text-transform: uppercase; color: rgba(255,255,255,0.5); }
.m3e-error { margin: 0; padding: 10px 12px; border-radius: 10px; background: rgba(239,68,68,0.1); border: 1px solid rgba(239,68,68,0.35); color: #fecaca; font-size: 13px; line-height: 1.45; }
.m3e-warn { margin: 0; padding: 10px 12px; border-radius: 10px; background: rgba(250,204,21,0.08); border: 1px solid rgba(250,204,21,0.3); color: #fde68a; font-size: 12.5px; line-height: 1.45; display: grid; gap: 8px; }
.m3e-drop {
  display: grid; gap: 6px; min-height: 150px; place-content: center; padding: 20px; border-radius: 14px;
  border: 1.5px dashed rgba(255,255,255,0.25); background: rgba(255,255,255,0.03); color: #fff; font: inherit; text-align: center; cursor: pointer;
}
.m3e-drop:hover { background: rgba(255,255,255,0.06); border-color: rgba(255,255,255,0.4); }
.m3e-drop:focus-visible { outline: 2px solid #22c55e; outline-offset: 2px; }
.m3e-drop strong { font-size: 15px; }
.m3e-drop span { font-size: 12.5px; color: rgba(255,255,255,0.55); }
.m3e-older { display: grid; gap: 6px; margin-top: 8px; }

.m3e-btn { min-height: 40px; padding: 0 14px; border-radius: 10px; border: 1px solid rgba(255,255,255,0.14); background: rgba(255,255,255,0.07); color: #fff; font: inherit; font-size: 12.5px; font-weight: 700; cursor: pointer; }
.m3e-btn:hover:not(:disabled) { background: rgba(255,255,255,0.13); }
.m3e-btn:active:not(:disabled) { transform: scale(0.98); }
.m3e-btn:disabled { opacity: 0.45; cursor: not-allowed; }
.m3e-btn:focus-visible, .m3e-tool:focus-visible, .m3e-tabs button:focus-visible, .m3e-item:focus-visible, .m3e-seg button:focus-visible, .m3e-link:focus-visible { outline: 2px solid #22c55e; outline-offset: 2px; }
.m3e-btn--primary { background: #22c55e; border-color: #22c55e; color: #0b0d14; }
.m3e-btn--primary:hover:not(:disabled) { background: #4ade80; }
.m3e-btn--danger { color: #fca5a5; border-color: rgba(239,68,68,0.35); background: rgba(239,68,68,0.08); }
.m3e-btn--sm { min-height: 34px; padding: 0 10px; font-size: 12px; }
.m3e-link { border: 0; background: none; padding: 4px 0; color: #a7f3d0; font: inherit; font-size: 12.5px; font-weight: 650; cursor: pointer; text-align: left; }
.m3e-link--danger { color: #fca5a5; }
.m3e-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.m3e-row--between { justify-content: space-between; }

/* Stage: clear of the top bars and the side panel. */
.m3e-stage { position: absolute; top: 112px; left: 16px; right: 352px; bottom: 16px; border-radius: 12px; overflow: hidden; background: #efebe4; }
.m3e-stage__error { position: absolute; inset: 0; z-index: 8; display: grid; align-content: center; justify-items: start; gap: 10px; padding: 24px; max-width: 480px; margin: 0 auto; color: #111; }
.m3e-stage__error .m3e-title { color: #111; }
.m3e-stage__error .m3e-text { color: #5f5f5c; }
.m3e-stage__error .m3e-btn { color: #111; background: #fff; border-color: #dededb; }
.m3e-tools { position: absolute; z-index: 6; top: 10px; left: 10px; right: 10px; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; pointer-events: none; }
.m3e-tools > * { pointer-events: auto; }
.m3e-tools__sep { width: 1px; height: 24px; background: #dededb; margin: 0 2px; }
.m3e-tool { min-height: 36px; padding: 0 12px; border-radius: 10px; border: 1px solid #dededb; background: #fff; color: #111; font: inherit; font-size: 12.5px; font-weight: 650; cursor: pointer; }
.m3e-tool:hover:not(:disabled) { background: #f1f1f0; }
.m3e-tool:disabled { opacity: 0.4; cursor: default; }
.m3e-tool--on { background: #111; color: #fff; border-color: #111; }
.m3e-seg { display: inline-flex; padding: 3px; gap: 2px; border-radius: 11px; border: 1px solid #dededb; background: #fff; }
.m3e-seg button { min-height: 30px; padding: 0 10px; border: 0; border-radius: 8px; background: transparent; color: #5f5f5c; font: inherit; font-size: 12.5px; font-weight: 650; cursor: pointer; }
.m3e-seg button.on { background: #111; color: #fff; }
.m3e-tip { position: absolute; z-index: 6; left: 50%; bottom: 14px; transform: translateX(-50%); margin: 0; padding: 8px 14px; border-radius: 999px; background: #111; color: #fff; font-size: 12.5px; white-space: nowrap; max-width: calc(100% - 24px); overflow: hidden; text-overflow: ellipsis; }

.m3e-side { position: absolute; top: 112px; right: 16px; bottom: 16px; width: 320px; overflow-y: auto; overscroll-behavior: contain; display: flex; flex-direction: column; gap: 10px; padding: 14px; border-radius: 12px; background: #15181d; border: 1px solid rgba(255,255,255,0.08); }
.m3e-side__head { display: grid; gap: 2px; }
.m3e-side__head--row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.m3e-side__foot { display: flex; gap: 8px; margin-top: auto; padding-top: 8px; }
.m3e-file { margin: 0; font-size: 13px; color: #fff; overflow-wrap: anywhere; }
.m3e-save { font-size: 12.5px; color: rgba(255,255,255,0.6); }
.m3e-save--saved { color: #86efac; }
.m3e-save--retrying, .m3e-save--offline, .m3e-save--error, .m3e-save--conflict { color: #fde68a; }
.m3e-tabs { display: grid; grid-template-columns: repeat(4, 1fr); gap: 2px; padding: 3px; border-radius: 11px; background: rgba(255,255,255,0.05); }
.m3e-tabs button { min-height: 34px; border: 0; border-radius: 8px; background: transparent; color: rgba(255,255,255,0.6); font: inherit; font-size: 12.5px; font-weight: 700; cursor: pointer; }
.m3e-tabs button.on { background: rgba(255,255,255,0.12); color: #fff; }
.m3e-sec { display: grid; gap: 8px; }
.m3e-field { display: grid; gap: 4px; font-size: 12px; color: rgba(255,255,255,0.6); }
.m3e-field--inline { flex: 1; min-width: 90px; }
.m3e-field input, .m3e-field select, .m3e-input {
  width: 100%; min-height: 40px; padding: 0 10px; border-radius: 9px; border: 1px solid rgba(255,255,255,0.14);
  background: rgba(255,255,255,0.05); color: #fff; font: inherit; font-size: 13px;
}
.m3e-input { flex: 1; min-width: 0; width: auto; }
.m3e-field select option { color: #111; }
.m3e-field input:focus-visible, .m3e-field select:focus-visible, .m3e-input:focus-visible { outline: 2px solid #22c55e; outline-offset: 1px; }
.m3e-check { display: flex; align-items: center; gap: 6px; font-size: 12.5px; color: rgba(255,255,255,0.75); flex: 1; }
.m3e-scene { display: flex; gap: 10px; align-items: center; padding: 8px; border-radius: 10px; background: rgba(255,255,255,0.05); }
.m3e-scene img { width: 88px; height: 52px; border-radius: 6px; object-fit: cover; }
.m3e-scene b { display: block; font-size: 13.5px; }
.m3e-scene small { font-size: 12px; color: rgba(255,255,255,0.55); }
.m3e-item { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 52px; padding: 5px; border: 0; border-radius: 10px; background: transparent; color: #fff; font: inherit; text-align: left; cursor: pointer; }
.m3e-item:hover { background: rgba(255,255,255,0.06); }
.m3e-item.on { background: rgba(34,197,94,0.14); }
.m3e-item img, .m3e-item__ph { flex: none; width: 60px; height: 38px; border-radius: 6px; object-fit: cover; background: rgba(255,255,255,0.08); }
.m3e-item b { display: block; font-size: 13px; font-weight: 650; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 210px; }
.m3e-item small { font-size: 11.5px; color: rgba(255,255,255,0.5); }
.m3e-unplaced { display: grid; gap: 2px; padding-bottom: 6px; border-bottom: 1px solid rgba(255,255,255,0.08); }
.m3e-floor { display: grid; gap: 6px; padding: 10px; border-radius: 10px; background: rgba(255,255,255,0.04); }
.m3e-version { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 40px; font-size: 13px; color: rgba(255,255,255,0.8); }
.m3e-upload { display: grid; gap: 8px; }
.m3e-bar { height: 5px; border-radius: 999px; background: rgba(255,255,255,0.12); overflow: hidden; }
.m3e-bar span { display: block; height: 100%; background: #22c55e; transition: width 150ms linear; }

.m3e-preview { position: absolute; inset: 0; z-index: 30; }
.m3e-dropzone { position: absolute; inset: 0; z-index: 40; display: grid; place-items: center; background: rgba(11,13,18,0.7); border: 2px dashed #22c55e; pointer-events: none; }
.m3e-dropzone span { padding: 12px 18px; border-radius: 999px; background: #111; color: #fff; font-weight: 700; }

@media (max-width: 900px) {
  .m3e-stage { right: 16px; bottom: auto; height: 52vh; top: 104px; }
  .m3e-side { top: calc(104px + 52vh + 10px); left: 16px; right: 16px; width: auto; }
}
@media (max-width: 640px) {
  .m3e-stage { top: 100px; left: 0; right: 0; border-radius: 0; height: 50vh; }
  .m3e-side { top: calc(100px + 50vh); left: 0; right: 0; bottom: 0; border-radius: 14px 14px 0 0; padding: 12px 16px calc(16px + env(safe-area-inset-bottom, 0px)); }
  .m3e-tools { gap: 4px; }
  .m3e-tool { min-height: 40px; padding: 0 10px; }
  .m3e-seg button { min-height: 34px; }
  .m3e-btn { min-height: 44px; }
  .m3e-btn--sm { min-height: 40px; }
}
@media (prefers-reduced-motion: reduce) { .m3e-spin { animation-duration: 2s; } .m3e-bar span { transition: none; } }
</style>
