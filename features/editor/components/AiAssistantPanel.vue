<template>
  <Transition name="panel-slide">
    <aside
      v-if="isOpen"
      class="ai-panel editor-glass fixed z-40 flex flex-col pointer-events-auto shadow-2xl overflow-hidden
             inset-x-4 bottom-24 max-h-[78vh] rounded-[2rem]
             sm:inset-auto sm:right-5 sm:top-1/2 sm:-translate-y-1/2 sm:w-[380px] sm:max-h-[88vh] sm:rounded-3xl"
      aria-label="AI assistant"
    >
      <!-- Header -->
      <div class="ai-header">
        <div>
          <p class="ai-title">AI Assistant</p>
          <p v-if="usage" class="ai-meter">
            {{ meter(usage.prompts) }} requests · {{ usage.imageEdits.limit === 0 ? 'no photo edits on ' + usage.planName : meter(usage.imageEdits) + ' photo edits' }} this month
          </p>
        </div>
        <div class="ai-header__actions">
          <button v-if="messages.length" class="ai-icon-btn" aria-label="New conversation" title="New conversation" @click="clearConversation">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>
          </button>
          <button class="ai-icon-btn" aria-label="Close AI assistant" @click="emit('close')">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
          </button>
        </div>
      </div>

      <!-- Scope -->
      <div class="ai-scope" role="tablist" aria-label="What should the AI work on?">
        <button
          v-for="opt in scopeOptions"
          :key="opt.value"
          role="tab"
          :aria-selected="scope === opt.value"
          class="ai-scope__btn"
          :class="{ 'ai-scope__btn--on': scope === opt.value }"
          :disabled="opt.value !== 'tour' && !sceneId"
          @click="setScope(opt.value)"
        >
          {{ opt.label }}
        </button>
      </div>
      <p class="ai-scope__hint">
        <template v-if="scope === 'tour'">Works across every scene and your listing text.</template>
        <template v-else-if="scope === 'scene'">Works on <strong>{{ sceneName || 'this scene' }}</strong>.</template>
        <template v-else>
          <template v-if="region">Area selected on <strong>{{ sceneName || 'this scene' }}</strong> · <button class="ai-link" @click="startDrawing">Redraw</button></template>
          <template v-else-if="isDrawing">Drag a box on the photo…</template>
          <template v-else><button class="ai-link" @click="startDrawing">Draw an area</button> on the photo first.</template>
        </template>
      </p>
      <!-- The drawn area, shown in the normal view, so a pick on the flat whole photo can be checked -->
      <div v-if="scope === 'region' && region && regionArea" class="ai-region">
        <img v-if="regionArea.previewUrl" :src="regionArea.previewUrl" alt="Your selected area, outlined in red" class="ai-region__img" :class="{ 'ai-area__img--busy': regionArea.status === 'checking' }" />
        <div class="ai-region__text">
          <p v-if="regionArea.status === 'checking' && !regionArea.previewUrl" class="ai-status"><span class="ai-spinner" /> Showing your area…</p>
          <p v-else-if="regionArea.tooLarge" class="ai-error">Too big for one edit: it would take {{ regionArea.parts }} parts (12 at most). Do it in two goes: edit and apply the left half, then the right half. The second edit sees the first, so they match.</p>
          <p v-else-if="(regionArea.parts ?? 1) > 1" class="ai-note">Big area: it will be edited in {{ regionArea.parts }} overlapping parts ({{ regionArea.parts }} photo edits).</p>
          <p v-else-if="regionArea.status === 'ready'" class="ai-note">Red outline = what will change.</p>
          <p v-if="regionArea.status === 'error'" class="ai-error">{{ regionArea.error }}</p>
        </div>
      </div>

      <!-- Body -->
      <div ref="bodyEl" class="ai-body">
        <!-- Matching another scene: three steps, the current one highlighted -->
        <section v-if="matchSceneId && scope !== 'tour'" class="ai-match" aria-live="polite" aria-labelledby="ai-match-title">
          <div class="ai-match__head">
            <p id="ai-match-title" class="ai-section">Matching “{{ matchName }}”</p>
            <button class="ai-link ai-match__stop" @click="setMatchScene(null)">Stop matching</button>
          </div>
          <ol class="ai-match__steps">
            <li :class="stepClass(1)"><span class="ai-match__num">1</span>Open a scene that sees the same spot</li>
            <li :class="stepClass(2)"><span class="ai-match__num">2</span>Draw a box over that spot</li>
            <li :class="stepClass(3)"><span class="ai-match__num">3</span>Press 🖌️ Edit photo, check it, then Apply</li>
          </ol>

          <div v-if="matchStep === 1" class="ai-match__scenes">
            <button v-for="s in otherScenes" :key="s.id" class="ai-chip" @click="emit('go-scene', s.id)">{{ s.name || 'Untitled scene' }}</button>
          </div>
          <button v-else-if="matchStep === 2 && !isDrawing" class="ai-btn ai-btn--primary ai-btn--block" @click="startDrawing">Draw the box</button>
          <p v-else-if="matchStep === 2" class="ai-status">Drag a box on the photo over the same spot…</p>

          <p v-if="matchLoading" class="ai-status"><span class="ai-spinner" /> Loading what to match…</p>
          <p v-else-if="matchError" class="ai-error">{{ matchError }}</p>
          <template v-else-if="matchEdits.length">
            <div class="ai-match__refs">
              <img v-for="e in matchEdits.slice(0, 3)" :key="e.editId" :src="e.afterUrl" :alt="`Edit in ${matchName}: ${e.instruction}`" :title="e.instruction" />
            </div>
            <p class="ai-note">The AI copies what was added in “{{ matchName }}” (the same trees, plants and ground), seen from this scene’s angle. Your instruction says what to do here.</p>
          </template>
        </section>

        <section v-if="scope !== 'region'" class="ai-quality" aria-labelledby="ai-quality-title">
          <p id="ai-quality-title" class="ai-section ai-quality__title">Panorama finish</p>
          <p class="ai-quality__copy">
            {{ scope === 'tour' ? 'Give every scene consistent lighting and crisp 360° detail.' : 'Balance lighting and rebuild this 360° photo with crisp full-resolution detail.' }} No paid photo edit is used.
          </p>
          <div class="ai-quality__options">
            <button
              v-for="opt in qualityOptions"
              :key="opt.value"
              class="ai-quality__btn"
              :disabled="quality.status === 'working'"
              :aria-pressed="quality.look === opt.value && quality.status !== 'idle'"
              @click="requestQuality(opt.value)"
            >
              <strong>{{ qualityButtonLabel(opt.value, opt.label) }}</strong>
              <span>{{ opt.detail }}</span>
            </button>
          </div>
          <div v-if="quality.previewUrl" class="ai-quality__preview">
            <img
              :src="qualityShowBefore && quality.beforeUrl ? quality.beforeUrl : quality.previewUrl"
              :alt="qualityShowBefore ? 'Panorama before enhancement' : 'Enhanced panorama preview'"
              class="ai-quality__preview-img"
            />
            <button
              v-if="quality.beforeUrl"
              class="ai-compare__toggle"
              @pointerdown="qualityShowBefore = true"
              @pointerup="qualityShowBefore = false"
              @pointercancel="qualityShowBefore = false"
              @pointerleave="qualityShowBefore = false"
            >
              Hold to see before
            </button>
          </div>
          <div
            v-if="quality.status === 'working'"
            class="ai-quality__progress"
            role="progressbar"
            aria-label="Panorama enhancement progress"
            aria-valuemin="0"
            aria-valuemax="100"
            :aria-valuenow="quality.progress ?? 0"
          >
            <span :style="{ width: `${quality.progress ?? 0}%` }" />
          </div>
          <p v-if="quality.status !== 'idle'" class="ai-status" :class="{ 'ai-status--ok': quality.status === 'done', 'ai-error': quality.status === 'error' }">
            <span v-if="quality.status === 'working'" class="ai-spinner" />{{ quality.message }}
          </p>
          <button
            v-if="quality.status === 'error' && quality.look"
            class="ai-quality__retry"
            @click="requestQuality(quality.look)"
          >
            Try this finish again
          </button>
        </section>

        <div v-if="!messages.length" class="ai-empty">
          <p class="ai-empty__title">What would you like to change?</p>
          <div class="ai-chips">
            <button v-for="s in suggestions" :key="s" class="ai-chip" @click="prompt = s">{{ s }}</button>
          </div>
        </div>

        <div v-for="(m, i) in messages" :key="i" class="ai-msg" :class="`ai-msg--${m.role}`">{{ m.text }}</div>
        <div v-if="isSending" class="ai-msg ai-msg--ai ai-msg--typing"><span /><span /><span /></div>

        <!-- Proposed edits -->
        <template v-if="applicable.length">
          <p class="ai-section">Proposed changes</p>
          <ul class="ai-list">
            <li v-for="p in applicable" :key="p.id" class="ai-item" :class="{ 'ai-item--danger': p.kind === 'delete_hotspot' }">
              <label class="ai-item__label">
                <input type="checkbox" class="ai-check" :checked="selected.has(p.id)" @change="toggle(p.id)" />
                <span>
                  <span class="ai-item__summary">{{ p.summary }}</span>
                  <span v-if="p.payload?.content?.text" class="ai-item__detail">“{{ p.payload.content.text }}”</span>
                  <span v-if="p.kind === 'update_listing' && p.payload?.description" class="ai-item__detail ai-item__detail--long">{{ p.payload.description }}</span>
                  <span v-if="p.why" class="ai-item__why">{{ p.why }}</span>
                </span>
              </label>
            </li>
          </ul>
          <button class="ai-btn ai-btn--primary ai-btn--block" :disabled="isApplying || !selectedCount" @click="emit('apply')">
            <span v-if="isApplying" class="ai-spinner" />
            <template v-else>Apply {{ selectedCount }} change{{ selectedCount === 1 ? '' : 's' }}</template>
          </button>
        </template>

        <!-- Photo edits -->
        <template v-if="photoProposals.length">
          <p class="ai-section">Photo edits</p>
          <div v-for="p in photoProposals" :key="p.id" class="ai-photo">
            <p class="ai-item__summary">{{ p.instruction }}</p>
            <p v-if="p.why && p.why !== 'Your instruction'" class="ai-item__why">{{ p.why }}</p>
            <p v-if="photoEdits[p.id]?.matchSceneId" class="ai-tag">Matching “{{ nameOf(photoEdits[p.id].matchSceneId) }}”</p>

            <!-- Before anything is spent: where the edit lands, and how -->
            <template v-if="photoEdits[p.id]?.status === 'idle'">
              <div v-if="areas[p.id]?.previewUrl" class="ai-area">
                <img
                  :src="areas[p.id].previewUrl"
                  alt="The area this edit will change, outlined in red"
                  class="ai-area__img"
                  :class="{ 'ai-area__img--busy': areas[p.id].status === 'checking' }"
                />
                <span class="ai-area__tag">{{ p.why === 'Your instruction' ? 'Your area' : 'AI picked this area' }}</span>
                <span v-if="areas[p.id].status === 'checking'" class="ai-area__busy"><span class="ai-spinner" /></span>
              </div>
              <p v-else-if="areas[p.id]?.status === 'checking'" class="ai-status"><span class="ai-spinner" /> Showing the area…</p>

              <p v-if="areas[p.id]?.status === 'error'" class="ai-error">{{ areas[p.id].error }}</p>
              <p v-else-if="areas[p.id]?.tooLarge" class="ai-error">Too big for one edit: it would take {{ areas[p.id]?.parts }} parts (12 at most). Make it smaller, or do it in two goes.</p>
              <p v-else-if="partsOf(p.id) > 1" class="ai-note">
                This area is big, so it will be edited in {{ partsOf(p.id) }} overlapping parts, one after another (the white lines). Each part uses 1 photo edit.
              </p>
              <p v-else-if="areas[p.id]?.status === 'ready'" class="ai-note">Red outline = what will change. Not quite right? Adjust it first, it’s free.</p>

              <div v-if="p.corners" class="ai-area__tools">
                <button class="ai-btn ai-btn--secondary" :disabled="areas[p.id]?.status === 'checking'" @click="resizeArea(p.id, 0.8)">Smaller</button>
                <button class="ai-btn ai-btn--secondary" :disabled="areas[p.id]?.status === 'checking'" @click="resizeArea(p.id, 1.25)">Bigger</button>
                <button class="ai-btn ai-btn--secondary" @click="drawAreaFor(p)">{{ redrawFor === p.id ? 'Drag on the photo…' : 'Draw it' }}</button>
              </div>

              <button
                class="ai-btn ai-btn--primary ai-btn--block"
                :disabled="!canEditPhotos || areas[p.id]?.status === 'checking' || !!areas[p.id]?.tooLarge || notEnoughEdits(p.id)"
                @click="previewPhotoEdit(p as any, { confirmed: true })"
              >
                {{ areas[p.id] ? 'Looks right · ' : '' }}{{ partsOf(p.id) > 1 ? `Edit in ${partsOf(p.id)} parts` : 'Preview edit' }}
                · uses {{ partsOf(p.id) }} photo edit{{ partsOf(p.id) === 1 ? '' : 's' }}{{ editsLeft !== null ? ` (${editsLeft} left)` : '' }}
              </button>
              <p v-if="notEnoughEdits(p.id)" class="ai-error">You have {{ editsLeft }} photo edits left this month — make the area smaller.</p>
            </template>

            <template v-else-if="photoEdits[p.id]?.status === 'generating'">
              <template v-if="photoEdits[p.id].progress">
                <p class="ai-status"><span class="ai-spinner" /> Editing part {{ Math.min(photoEdits[p.id].progress!.done + 1, photoEdits[p.id].progress!.parts) }} of {{ photoEdits[p.id].progress!.parts }} — about 30 seconds each…</p>
                <div class="ai-quality__progress" role="progressbar" aria-label="Photo edit progress" aria-valuemin="0" :aria-valuemax="photoEdits[p.id].progress!.parts" :aria-valuenow="photoEdits[p.id].progress!.done">
                  <span :style="{ width: `${Math.round(100 * photoEdits[p.id].progress!.done / photoEdits[p.id].progress!.parts)}%` }" />
                </div>
              </template>
              <p v-else class="ai-status"><span class="ai-spinner" /> Editing the photo — about 20 seconds…</p>
            </template>

            <template v-else-if="photoEdits[p.id]?.status === 'ready' || photoEdits[p.id]?.status === 'applying' || photoEdits[p.id]?.status === 'applied'">
              <div class="ai-compare">
                <img :src="showBefore[p.id] ? photoEdits[p.id].beforeUrl : photoEdits[p.id].afterUrl" alt="Edited area preview" class="ai-compare__img" />
                <button class="ai-compare__toggle" @pointerdown="showBefore[p.id] = true" @pointerup="showBefore[p.id] = false" @pointerleave="showBefore[p.id] = false">
                  Hold to see before
                </button>
              </div>
              <div v-if="photoEdits[p.id].status === 'ready'" class="ai-row">
                <button class="ai-btn ai-btn--secondary" @click="discardPhotoEdit(p.id)">Discard</button>
                <button class="ai-btn ai-btn--primary" @click="emit('apply-photo', p)">Apply to photo</button>
              </div>
              <p v-else-if="photoEdits[p.id].status === 'applying'" class="ai-status"><span class="ai-spinner" /> Applying to the full photo — about a minute…</p>
              <template v-else>
                <p class="ai-status ai-status--ok">✓ Applied. You can restore the original photo any time.</p>
                <p v-if="photoEdits[p.id].matchSceneId" class="ai-note">
                  Check that both views agree: open Preview and walk between “{{ nameOf(photoEdits[p.id].matchSceneId) }}” and “{{ nameOf(p.sceneId) }}”.
                </p>
                <div v-if="scenes.length > 1 && p.sceneId && matchSceneId !== (photoEdits[p.id].matchSceneId ?? p.sceneId)" class="ai-match-cta">
                  <p class="ai-note">Can this spot be seen from another scene? Make it look the same there.</p>
                  <button class="ai-btn ai-btn--secondary ai-btn--block" @click="startMatching(photoEdits[p.id].matchSceneId ?? p.sceneId!)">
                    Match this in another scene →
                  </button>
                </div>
              </template>
            </template>

            <template v-else-if="photoEdits[p.id]?.status === 'error'">
              <p class="ai-error">{{ photoEdits[p.id].error }}</p>
              <div class="ai-row">
                <button class="ai-btn ai-btn--secondary" @click="discardPhotoEdit(p.id)">Dismiss</button>
                <button v-if="!photoEdits[p.id].editId" class="ai-btn ai-btn--primary" :disabled="!canEditPhotos" @click="previewPhotoEdit(p as any, { confirmed: true })">
                  {{ groups[p.id] ? `Continue from part ${groups[p.id].done + 1}` : 'Try again' }}
                </button>
              </div>
            </template>
          </div>
        </template>

        <p v-if="usage && usage.imageEdits.limit === 0 && scope !== 'tour'" class="ai-note">
          Removing or adding objects in photos is available on paid plans.
        </p>
      </div>

      <!-- Composer -->
      <div class="ai-composer">
        <p v-if="error" class="ai-error">{{ error }}</p>
        <label v-if="scope === 'region' && matchStep !== 1 && matchOptions.length" class="ai-match-pick">
          <span>Match the look from</span>
          <select
            class="ai-match-pick__select"
            :value="matchSceneId ?? ''"
            @change="setMatchScene(($event.target as HTMLSelectElement).value || null)"
          >
            <option value="">Don’t match</option>
            <option v-for="s in matchOptions" :key="s.id" :value="s.id">{{ s.name || 'Untitled scene' }}</option>
          </select>
        </label>
        <textarea
          v-model="prompt"
          class="ai-input"
          rows="2"
          maxlength="1000"
          :placeholder="placeholder"
          :disabled="isSending"
          @keydown.enter.exact.prevent="send(sceneId)"
        />
        <div class="ai-row">
          <button
            v-if="scope === 'region'"
            class="ai-btn ai-btn--secondary"
            :disabled="!region || prompt.trim().length < 3 || !canEditPhotos || isSending"
            :title="canEditPhotos ? 'Send straight to the photo editor (uses 1 photo edit, no AI request)' : 'No photo edits left on your plan'"
            @click="sceneId && editDrawnArea(sceneId)"
          >
            🖌️ {{ matching ? 'Edit & match' : 'Edit photo' }}
          </button>
          <button class="ai-btn ai-btn--primary" :disabled="isSending || prompt.trim().length < 2 || promptsLeft === 0" @click="send(sceneId)">
            <span v-if="isSending" class="ai-spinner" />
            <template v-else>Ask AI</template>
          </button>
        </div>
        <button v-if="sceneHasEdits && scope !== 'tour'" class="ai-link ai-restore" :disabled="restoring" @click="emit('revert-photo')">
          {{ restoring ? 'Restoring original photo…' : '↺ Restore this scene’s original photo' }}
        </button>
      </div>
    </aside>
  </Transition>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue'
import type { AiAllowance, AiProposal, AiScope, PanoramaQualityLook, useAiAssistant } from '~/features/editor/composables/useAiAssistant'

const props = defineProps<{
  ai: ReturnType<typeof useAiAssistant>
  sceneId: string | null
  sceneName: string
  spaceType?: string | null
  sceneHasEdits?: boolean
  restoring?: boolean
  /** Every scene of the tour; hasEdits = its photo has applied AI edits */
  scenes?: Array<{ id: string; name: string; hasEdits: boolean }>
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'apply'): void
  (e: 'apply-photo', p: AiProposal): void
  (e: 'revert-photo'): void
  (e: 'quality', look: PanoramaQualityLook): void
  (e: 'go-scene', sceneId: string): void
}>()

// Top-level bindings so the template unwraps the composable's refs
const {
  isOpen, scope, prompt, isSending, isApplying, error, messages, selected, usage,
  isDrawing, region, photoEdits, quality, canEditPhotos, promptsLeft, editsLeft, applicable, photoProposals,
  setScope, startDrawing, send, toggle, previewPhotoEdit, editDrawnArea, discardPhotoEdit, clearConversation,
  matchSceneId, matchEdits, matchLoading, matchError, setMatchScene, startMatching,
  areas, groups, redrawFor, resizeArea, redrawArea, regionArea, checkRegion, regionShape,
} = props.ai

// Preview the composer's area whenever a new one is drawn
watch([region, regionShape, () => props.sceneId], () => {
  if (region.value && props.sceneId) void checkRegion(props.sceneId)
  else regionArea.value = null
})

// ── Area check before a photo edit ──
function partsOf(id: string): number {
  return groups[id]?.parts ?? areas[id]?.parts ?? 1
}
function notEnoughEdits(id: string): boolean {
  return editsLeft.value !== null && editsLeft.value < partsOf(id) - (groups[id]?.done ?? 0)
}
/** Redraw an edit's area — on its own scene, which may not be the one showing */
async function drawAreaFor(p: AiProposal) {
  if (p.sceneId && p.sceneId !== props.sceneId) {
    emit('go-scene', p.sceneId)
    await nextTick()
  }
  redrawArea(p.id)
}

// ── Matching another scene ──
const scenes = computed(() => props.scenes ?? [])
function nameOf(id: string | null | undefined): string {
  return scenes.value.find(s => s.id === id)?.name || 'the other scene'
}
const matchName    = computed(() => nameOf(matchSceneId.value))
const otherScenes  = computed(() => scenes.value.filter(s => s.id !== matchSceneId.value))
const matchOptions = computed(() => scenes.value.filter(s => s.hasEdits && s.id !== props.sceneId))
/** 1 = go to another scene, 2 = draw the box, 3 = edit (only meaningful while matching) */
const matchStep = computed<1 | 2 | 3 | 0>(() => {
  if (!matchSceneId.value) return 0
  if (!props.sceneId || props.sceneId === matchSceneId.value) return 1
  return region.value ? 3 : 2
})
const matching = computed(() => matchStep.value >= 2 && matchEdits.value.length > 0)
function stepClass(n: number) {
  return { 'ai-match__step--on': matchStep.value === n, 'ai-match__step--done': matchStep.value > n }
}

const showBefore = reactive<Record<string, boolean>>({})
const qualityShowBefore = ref(false)
const bodyEl = ref<HTMLElement | null>(null)

const scopeOptions: Array<{ value: AiScope; label: string }> = [
  { value: 'tour',   label: 'Whole tour' },
  { value: 'scene',  label: 'This scene' },
  { value: 'region', label: 'An area' },
]

const selectedCount = computed(() => applicable.value.filter(p => selected.value.has(p.id)).length)

const qualityOptions: Array<{ value: PanoramaQualityLook; label: string; detail: string }> = [
  { value: 'balanced', label: 'Enhanced', detail: 'Recommended' },
  { value: 'bright', label: 'Bright + crisp', detail: 'For dark captures' },
  { value: 'original', label: 'Camera colour', detail: 'Crisp, original tone' },
]
const confirmQuality = ref<PanoramaQualityLook | null>(null)
let confirmTimer: ReturnType<typeof setTimeout> | undefined

function requestQuality(look: PanoramaQualityLook) {
  if (scope.value === 'tour' && confirmQuality.value !== look) {
    confirmQuality.value = look
    if (confirmTimer) clearTimeout(confirmTimer)
    confirmTimer = setTimeout(() => { confirmQuality.value = null }, 4000)
    return
  }
  confirmQuality.value = null
  emit('quality', look)
}

function clearQualityConfirmation() {
  confirmQuality.value = null
  if (confirmTimer) clearTimeout(confirmTimer)
  confirmTimer = undefined
}

function qualityButtonLabel(look: PanoramaQualityLook, label: string) {
  return scope.value === 'tour' && confirmQuality.value === look ? 'Click again: all scenes' : label
}

function meter(a: AiAllowance): string {
  return a.limit === null ? `${a.used} used` : `${a.used}/${a.limit}`
}

// What owners in each industry typically ask for
const INDUSTRY_TOUR: Record<string, string[]> = {
  residential: ['Add info hotspots for the best features in every room', 'Write a warmer listing description'],
  commercial:  ['Point out meeting rooms, reception and facilities', 'Write a listing description for businesses'],
  hospitality: ['Point out what guests will love in each room', 'Write a description that makes people want to stay'],
  education:   ['Show parents the key facilities in every scene', 'Write a description for parents'],
  automotive:  ['Highlight the interior and exterior features', 'Write a description for car buyers'],
  land:        ['Mark the access road, beacons and views', 'Write a description for land buyers'],
  other:       ['Point out what visitors should notice in each scene', 'Write a better listing description'],
}

const suggestions = computed(() => {
  const ind = INDUSTRY_TOUR[props.spaceType || 'other'] || INDUSTRY_TOUR.other
  if (scope.value === 'tour') return [...ind, 'Make all labels friendlier and consistent', 'Put every scene in the right category']
  if (scope.value === 'scene') return ['Point out the key features here', 'Fix any hotspots that look wrong', 'Choose the best opening view', 'Remove clutter from this scene']
  return ['Remove this', 'Add a hotspot explaining this', 'Add a potted plant here', 'Replace this with a neat bookshelf']
})

const placeholder = computed(() =>
  scope.value === 'tour'  ? 'e.g. “Add a hotspot on every kitchen appliance”'
  : scope.value === 'scene' ? 'e.g. “Remove the bucket by the door and label the fireplace”'
  : 'e.g. “Remove this chair” or “Put a stack of books here”',
)

// Keep the newest message in view
watch(() => [messages.value.length, isSending.value], async () => {
  await nextTick()
  bodyEl.value?.scrollTo({ top: bodyEl.value.scrollHeight, behavior: 'smooth' })
})

watch(scope, clearQualityConfirmation)
onBeforeUnmount(clearQualityConfirmation)
</script>

<style scoped>
.ai-panel {
  display: flex;
  flex-direction: column;
  background:
    linear-gradient(180deg, rgba(255,255,255,0.08) 0%, rgba(255,255,255,0.03) 26%, rgba(0,0,0,0.14) 100%),
    rgba(10, 12, 20, 0.42);
  backdrop-filter: blur(30px) saturate(1.1) brightness(1.02);
  -webkit-backdrop-filter: blur(30px) saturate(1.1) brightness(1.02);
  border: 1px solid rgba(255,255,255,0.14);
  box-shadow: inset 0 1px 0 rgba(255,255,255,0.12), 0 28px 72px rgba(0, 0, 0, 0.42);
  color: #fff;
}

.ai-header {
  display: flex; align-items: flex-start; justify-content: space-between; gap: 10px;
  padding: 18px 18px 12px;
  border-bottom: 1px solid rgba(255,255,255,0.06);
}
.ai-title { font-size: 13px; font-weight: 800; letter-spacing: 0.02em; }
.ai-meter { margin-top: 3px; font-size: 10.5px; color: rgba(255,255,255,0.45); }
.ai-header__actions { display: flex; gap: 6px; }
.ai-icon-btn {
  width: 28px; height: 28px; border-radius: 9px; display: grid; place-items: center;
  background: rgba(255,255,255,0.06); color: rgba(255,255,255,0.7);
}
.ai-icon-btn:hover { background: rgba(255,255,255,0.12); color: #fff; }

.ai-scope { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; margin: 12px 18px 0; padding: 3px; border-radius: 11px; background: rgba(255,255,255,0.05); }
.ai-scope__btn { height: 28px; border-radius: 8px; font-size: 11.5px; font-weight: 700; color: rgba(255,255,255,0.55); }
.ai-scope__btn--on { background: rgba(255,255,255,0.14); color: #fff; }
.ai-scope__btn:disabled { opacity: 0.35; cursor: not-allowed; }
.ai-scope__hint { margin: 8px 18px 0; font-size: 11px; color: rgba(255,255,255,0.5); }
.ai-link { color: #93c5fd; font-weight: 700; text-decoration: underline; text-underline-offset: 2px; }
.ai-link:disabled { opacity: 0.5; }

.ai-body { flex: 1; min-height: 120px; overflow-y: auto; padding: 12px 18px; display: flex; flex-direction: column; gap: 8px; }
.ai-empty__title { font-size: 12px; font-weight: 700; color: rgba(255,255,255,0.6); margin-bottom: 8px; }
.ai-quality { padding-bottom: 12px; border-bottom: 1px solid rgba(255,255,255,0.08); }
.ai-quality__title { margin-top: 0; }
.ai-quality__copy { margin: 5px 0 9px; font-size: 11.5px; line-height: 1.45; color: rgba(255,255,255,0.65); }
.ai-quality__options { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
.ai-quality__btn {
  min-height: 48px; padding: 7px 6px; border: 1px solid rgba(255,255,255,0.1); border-radius: 9px;
  color: rgba(255,255,255,0.82); background: rgba(255,255,255,0.05); text-align: left;
}
.ai-quality__btn:hover:not(:disabled), .ai-quality__btn[aria-pressed="true"] { background: rgba(255,255,255,0.12); border-color: rgba(255,255,255,0.2); }
.ai-quality__btn:focus-visible { outline: 2px solid #93c5fd; outline-offset: 2px; }
.ai-quality__btn:disabled { opacity: 0.45; cursor: not-allowed; }
.ai-quality__btn strong, .ai-quality__btn span { display: block; }
.ai-quality__btn strong { font-size: 11px; line-height: 1.25; }
.ai-quality__btn span { margin-top: 2px; font-size: 9.5px; line-height: 1.2; color: rgba(255,255,255,0.48); }
.ai-quality__preview { position: relative; margin-top: 9px; overflow: hidden; border-radius: 10px; background: #111827; }
.ai-quality__preview-img { display: block; width: 100%; aspect-ratio: 2 / 1; object-fit: cover; }
.ai-quality__progress { height: 5px; margin-top: 9px; overflow: hidden; border-radius: 999px; background: rgba(255,255,255,0.1); }
.ai-quality__progress span { display: block; height: 100%; border-radius: inherit; background: #60a5fa; transition: width 160ms ease; }
.ai-quality__retry { min-height: 32px; margin-top: 6px; padding: 0 10px; border-radius: 8px; color: #bfdbfe; background: rgba(59,130,246,0.14); font-size: 11px; font-weight: 800; }
.ai-quality__retry:hover { background: rgba(59,130,246,0.22); }
.ai-quality__retry:focus-visible { outline: 2px solid #93c5fd; outline-offset: 2px; }
.ai-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.ai-chip {
  padding: 6px 10px; border-radius: 999px; font-size: 11.5px; text-align: left;
  background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.09); color: rgba(255,255,255,0.8);
}
.ai-chip:hover { background: rgba(255,255,255,0.12); }

.ai-msg { max-width: 88%; padding: 8px 12px; border-radius: 14px; font-size: 12.5px; line-height: 1.45; white-space: pre-wrap; }
.ai-msg--user { align-self: flex-end; background: #3b82f6; border-bottom-right-radius: 4px; }
.ai-msg--ai { align-self: flex-start; background: rgba(255,255,255,0.08); border-bottom-left-radius: 4px; }
.ai-msg--typing { display: flex; gap: 4px; padding: 12px 14px; }
.ai-msg--typing span { width: 6px; height: 6px; border-radius: 50%; background: rgba(255,255,255,0.6); animation: ai-dot 1s infinite ease-in-out; }
.ai-msg--typing span:nth-child(2) { animation-delay: 0.15s; }
.ai-msg--typing span:nth-child(3) { animation-delay: 0.3s; }
@keyframes ai-dot { 0%, 80%, 100% { opacity: 0.25; transform: translateY(0); } 40% { opacity: 1; transform: translateY(-2px); } }

.ai-section { margin-top: 6px; font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.08em; color: rgba(255,255,255,0.4); }
.ai-list { display: flex; flex-direction: column; gap: 6px; }
.ai-item { padding: 9px 10px; border-radius: 12px; background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.07); }
.ai-item--danger { border-color: rgba(248,113,113,0.3); }
.ai-item__label { display: flex; gap: 9px; align-items: flex-start; cursor: pointer; }
.ai-check { margin-top: 2px; accent-color: #3b82f6; flex-shrink: 0; }
.ai-item__summary { display: block; font-size: 12px; font-weight: 600; line-height: 1.4; }
.ai-item__detail { display: block; margin-top: 3px; font-size: 11.5px; color: rgba(255,255,255,0.65); line-height: 1.4; }
.ai-item__detail--long { max-height: 120px; overflow-y: auto; white-space: pre-wrap; }
.ai-item__why { display: block; margin-top: 3px; font-size: 10.5px; color: rgba(255,255,255,0.4); }

.ai-photo { padding: 10px; border-radius: 12px; background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.07); display: flex; flex-direction: column; gap: 8px; }
.ai-compare { position: relative; border-radius: 10px; overflow: hidden; }
.ai-compare__img { display: block; width: 100%; aspect-ratio: 1; object-fit: cover; }
.ai-compare__toggle {
  position: absolute; left: 8px; bottom: 8px; padding: 5px 9px; border-radius: 999px;
  background: rgba(0,0,0,0.6); font-size: 10.5px; font-weight: 700; user-select: none; touch-action: none;
}

.ai-status { display: flex; align-items: center; gap: 8px; font-size: 11.5px; color: rgba(255,255,255,0.65); }
.ai-status--ok { color: #4ade80; }
.ai-error { font-size: 11.5px; color: #f87171; }
.ai-note { font-size: 11px; color: rgba(255,255,255,0.45); }
.ai-region { display: flex; gap: 10px; align-items: center; margin: 8px 18px 0; }
.ai-region__img { width: 72px; height: 72px; flex: none; border-radius: 8px; object-fit: cover; }
.ai-region__text { min-width: 0; }
.ai-area { position: relative; border-radius: 10px; overflow: hidden; background: rgba(0,0,0,0.3); }
.ai-area__img { display: block; width: 100%; aspect-ratio: 1; object-fit: cover; transition: opacity 0.2s; }
.ai-area__img--busy { opacity: 0.5; }
.ai-area__tag { position: absolute; top: 8px; left: 8px; padding: 3px 8px; border-radius: 999px; font-size: 10.5px; font-weight: 700; color: #fff; background: rgba(0,0,0,0.6); }
.ai-area__busy { position: absolute; inset: 0; display: grid; place-items: center; }
.ai-area__tools { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
.ai-area__tools .ai-btn { padding-left: 4px; padding-right: 4px; }
.ai-tag { align-self: flex-start; font-size: 10.5px; font-weight: 700; padding: 2px 8px; border-radius: 999px; background: rgba(59,130,246,0.18); color: #93c5fd; }
.ai-match { display: flex; flex-direction: column; gap: 8px; padding: 10px; border-radius: 12px; background: rgba(59,130,246,0.08); border: 1px solid rgba(59,130,246,0.28); }
.ai-match__head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.ai-match__head .ai-section { margin-top: 0; color: #93c5fd; }
.ai-match__stop { font-size: 11px; }
.ai-match__steps { display: flex; flex-direction: column; gap: 4px; margin: 0; padding: 0; list-style: none; }
.ai-match__steps li { display: flex; align-items: center; gap: 8px; font-size: 11.5px; color: rgba(255,255,255,0.45); }
.ai-match__num { display: inline-grid; place-items: center; width: 18px; height: 18px; flex: none; border-radius: 999px; font-size: 10px; font-weight: 800; background: rgba(255,255,255,0.08); }
.ai-match__step--on { color: #fff !important; font-weight: 700; }
.ai-match__step--on .ai-match__num { background: #3b82f6; color: #fff; }
.ai-match__step--done { text-decoration: line-through; }
.ai-match__step--done .ai-match__num { background: rgba(74,222,128,0.25); color: #4ade80; }
.ai-match__scenes { display: flex; flex-wrap: wrap; gap: 6px; max-height: 120px; overflow-y: auto; }
.ai-match__refs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
.ai-match__refs img { width: 100%; aspect-ratio: 1; object-fit: cover; border-radius: 8px; }
.ai-match-cta { display: flex; flex-direction: column; gap: 6px; padding-top: 4px; border-top: 1px solid rgba(255,255,255,0.07); }
.ai-match-pick { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 11px; color: rgba(255,255,255,0.6); }
.ai-match-pick__select { flex: 1; min-width: 0; max-width: 60%; height: 28px; padding: 0 8px; border-radius: 8px; font-size: 11.5px; color: #fff; background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.12); }
.ai-match-pick__select option { color: #111; }

.ai-composer { padding: 12px 18px 16px; border-top: 1px solid rgba(255,255,255,0.06); display: flex; flex-direction: column; gap: 8px; }
.ai-input {
  width: 100%; resize: none; padding: 10px 12px; border-radius: 12px;
  background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.1);
  color: #fff; font-size: 12.5px; line-height: 1.45;
}
.ai-input:focus { outline: none; border-color: #3b82f6; }
.ai-row { display: flex; gap: 8px; justify-content: flex-end; }
.ai-row .ai-btn { flex: 1; }
.ai-restore { align-self: center; font-size: 11px; }

.ai-btn {
  height: 34px; padding: 0 14px; border-radius: 10px; display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  font-size: 11.5px; font-weight: 800; transition: background 140ms, opacity 140ms;
}
.ai-btn--primary { background: #3b82f6; color: #fff; }
.ai-btn--primary:hover:not(:disabled) { background: #2563eb; }
.ai-btn--secondary { background: rgba(255,255,255,0.08); color: rgba(255,255,255,0.85); }
.ai-btn--secondary:hover:not(:disabled) { background: rgba(255,255,255,0.14); }
.ai-btn--block { width: 100%; }
.ai-btn:disabled { opacity: 0.45; cursor: not-allowed; }

.ai-spinner {
  width: 13px; height: 13px; border-radius: 50%; flex-shrink: 0;
  border: 2px solid rgba(255,255,255,0.25); border-top-color: #fff;
  animation: ai-spin 0.8s linear infinite;
}
@keyframes ai-spin { to { transform: rotate(360deg); } }

.panel-slide-enter-active, .panel-slide-leave-active { transition: opacity 220ms ease, transform 220ms ease; }
.panel-slide-enter-from, .panel-slide-leave-to { opacity: 0; transform: translateY(16px); }
@media (min-width: 640px) {
  .panel-slide-enter-from, .panel-slide-leave-to { opacity: 0; transform: translate(28px, -50%); }
}

@media (prefers-reduced-motion: reduce) {
  .ai-msg--typing span, .ai-spinner { animation: none; }
  .ai-quality__progress span { transition: none; }
}
</style>
