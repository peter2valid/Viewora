<template>
  <Transition name="lt-slide">
    <aside v-if="visible" class="lt-bar" :class="{ 'lt-bar--no-scene': !hasScene }">

      <!-- Info hotspot -->
      <div class="lt-item">
        <button
          class="lt-btn"
          :class="{ 'lt-btn--on': activePlacementType === 'info' }"
          aria-label="Add info hotspot (I)"
          @click="handleInfo"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="10"/>
            <line x1="12" y1="8" x2="12" y2="12"/>
            <line x1="12" y1="16" x2="12.01" y2="16"/>
          </svg>
          <span class="lt-label">Info</span>
        </button>
        <div class="lt-tip">
          <span class="lt-tip__text">Info Hotspot</span>
          <kbd class="lt-tip__key">I</kbd>
        </div>
      </div>

      <!-- Navigation hotspot -->
      <div class="lt-item">
        <button
          class="lt-btn"
          :class="{ 'lt-btn--on': activePlacementType === 'nav' }"
          aria-label="Add navigation hotspot (N)"
          @click="handleNav"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="10"/>
            <polyline points="12 8 16 12 12 16"/>
            <line x1="8" y1="12" x2="16" y2="12"/>
          </svg>
          <span class="lt-label">Navigate</span>
        </button>
        <div class="lt-tip">
          <span class="lt-tip__text">Navigation Hotspot</span>
          <kbd class="lt-tip__key">N</kbd>
        </div>
      </div>

      <!-- Highlight: outline an object or area; it opens like a spotlight -->
      <div class="lt-item">
        <button
          class="lt-btn"
          :class="{ 'lt-btn--on': activePlacementType === 'object' }"
          aria-label="Draw a highlight around an object or area (H)"
          @click="toggle('object', 'Highlight drawing mode')"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M5 8 L10 4 L19 7 L20 16 L11 20 L4 15 Z" stroke-dasharray="3 2.5"/>
            <circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none"/>
          </svg>
          <span class="lt-label">Highlight</span>
        </button>
        <div class="lt-tip">
          <span class="lt-tip__text">Highlight an object</span>
          <kbd class="lt-tip__key">H</kbd>
        </div>
      </div>

      <!-- Screen: a picture, video or map fitted to 4 corners in the room -->
      <div class="lt-item">
        <button
          class="lt-btn"
          :class="{ 'lt-btn--on': activePlacementType === 'screen' }"
          aria-label="Put a screen on a wall: a picture, video or map (M)"
          @click="toggle('screen', 'Screen drawing mode: click its 4 corners')"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M3.5 6.5 L20.5 4.5 L20.5 17.5 L3.5 15.5 Z"/>
            <path d="M10 8.6v5l4.2-2.5z" fill="currentColor" stroke="none"/>
          </svg>
          <span class="lt-label">Screen</span>
        </button>
        <div class="lt-tip">
          <span class="lt-tip__text">Screen: picture, video or map</span>
          <kbd class="lt-tip__key">M</kbd>
        </div>
      </div>

      <!-- Land tools: only for land listings -->
      <template v-if="landTools">
        <div class="lt-divider"/>

        <div class="lt-item">
          <button
            class="lt-btn"
            :class="{ 'lt-btn--on': activePlacementType === 'plot' }"
            aria-label="Draw a plot boundary (P)"
            @click="toggle('plot', 'Plot drawing mode')"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M4 7 L11 3 L20 6 L18 18 L7 20 Z"/>
              <circle cx="4" cy="7" r="1.6" fill="currentColor"/><circle cx="11" cy="3" r="1.6" fill="currentColor"/>
              <circle cx="20" cy="6" r="1.6" fill="currentColor"/><circle cx="18" cy="18" r="1.6" fill="currentColor"/>
              <circle cx="7" cy="20" r="1.6" fill="currentColor"/>
            </svg>
            <span class="lt-label">Plot</span>
          </button>
          <div class="lt-tip">
            <span class="lt-tip__text">Draw Plot Boundary</span>
            <kbd class="lt-tip__key">P</kbd>
          </div>
        </div>

        <div class="lt-item">
          <button
            class="lt-btn"
            :class="{ 'lt-btn--on': activePlacementType === 'zone' }"
            aria-label="Outline the estate or a phase (E)"
            @click="toggle('zone', 'Estate outline drawing mode')"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M3 6l6-3 12 4-2 13-15-2z"/><path d="M9 3v16" stroke-dasharray="2 2.5" stroke-width="1.6"/><path d="M3 11h17" stroke-dasharray="2 2.5" stroke-width="1.6"/>
            </svg>
            <span class="lt-label">Estate</span>
          </button>
          <div class="lt-tip">
            <span class="lt-tip__text">Estate / Phase Outline</span>
            <kbd class="lt-tip__key">E</kbd>
          </div>
        </div>

        <div class="lt-item">
          <button
            class="lt-btn"
            :class="{ 'lt-btn--on': activePlacementType === 'beacon' }"
            aria-label="Mark a survey beacon (B)"
            @click="toggle('beacon', 'Beacon placement mode')"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M9 7h6l1.5 14h-9z"/><path d="M8 3h8v4H8z"/><path d="M8 14h8"/>
            </svg>
            <span class="lt-label">Beacon</span>
          </button>
          <div class="lt-tip">
            <span class="lt-tip__text">Survey Beacon</span>
            <kbd class="lt-tip__key">B</kbd>
          </div>
        </div>

        <div class="lt-item">
          <button
            class="lt-btn"
            :class="{ 'lt-btn--on': activePlacementType === 'road' }"
            aria-label="Draw a road arrow (R)"
            @click="toggle('road', 'Road arrow drawing mode')"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
              <path d="M4 21 L9 3"/><path d="M20 21 L15 3"/><path d="M12 5v2M12 11v2M12 17v2"/>
            </svg>
            <span class="lt-label">Road</span>
          </button>
          <div class="lt-tip">
            <span class="lt-tip__text">Road Arrow / Directions</span>
            <kbd class="lt-tip__key">R</kbd>
          </div>
        </div>
      </template>

      <div class="lt-divider"/>

      <!-- Link scenes from the floor plan (no AI) -->
      <div class="lt-item">
        <button
          class="lt-btn"
          aria-label="Link scenes from the floor plan (L)"
          @click="handleAutoLink"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="5" cy="18" r="2"/><circle cx="19" cy="6" r="2"/><circle cx="12" cy="12" r="2"/>
            <path d="M6.5 16.5l4-3M13.5 10.5l4-3"/>
          </svg>
          <span class="lt-label">Link</span>
        </button>
        <div class="lt-tip">
          <span class="lt-tip__text">Link scenes from floor plan</span>
          <kbd class="lt-tip__key">L</kbd>
        </div>
      </div>

      <!-- Retouch: erase things from the photo (our own engine, no paid AI) -->
      <div v-if="hasScene && retouchAvailable" class="lt-item">
        <button
          class="lt-btn"
          :class="{ 'lt-btn--on': retouchOpen }"
          aria-label="Retouch: erase things from this photo (T)"
          @click="emit('retouch')"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="m7 21-4.3-4.3a1 1 0 0 1 0-1.4l10-10a1 1 0 0 1 1.4 0l5.6 5.6a1 1 0 0 1 0 1.4L11 21"/>
            <path d="M22 21H7M5 11l9 9"/>
          </svg>
          <span class="lt-label">Retouch</span>
        </button>
        <div class="lt-tip">
          <span class="lt-tip__text">Erase things from this photo</span>
          <kbd class="lt-tip__key">T</kbd>
        </div>
      </div>

      <!-- Light: brighten dark photos, tone down glare (our own engine, no paid AI) -->
      <div v-if="hasScene && retouchAvailable" class="lt-item">
        <button
          class="lt-btn"
          :class="{ 'lt-btn--on': lightOpen }"
          aria-label="Light: brighten or tone down this photo (B)"
          @click="emit('light')"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>
          </svg>
          <span class="lt-label">Light</span>
        </button>
        <div class="lt-tip">
          <span class="lt-tip__text">Brighten dark areas, tone down glare</span>
          <kbd class="lt-tip__key">B</kbd>
        </div>
      </div>

      <!-- Blur faces: find and blur people's faces (and plates) before publishing -->
      <div v-if="hasScene && retouchAvailable" class="lt-item">
        <button
          class="lt-btn"
          :class="{ 'lt-btn--on': blurOpen }"
          aria-label="Blur faces in this photo (F)"
          @click="emit('blur')"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="12" cy="9" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/><path d="M3 3l18 18"/>
          </svg>
          <span class="lt-label">Blur faces</span>
        </button>
        <div class="lt-tip">
          <span class="lt-tip__text">Blur faces and number plates</span>
          <kbd class="lt-tip__key">F</kbd>
        </div>
      </div>

      <!-- AI Assistant -->
      <div class="lt-item">
        <button
          class="lt-btn"
          :class="{ 'lt-btn--on': aiAssistantOpen }"
          aria-label="AI assistant (A)"
          @click="handleAiAssistant"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
            <path d="M12 7l.9 2.1L15 10l-2.1.9L12 13l-.9-2.1L9 10l2.1-.9L12 7z"/>
          </svg>
          <span class="lt-label">Ask AI</span>
        </button>
        <div class="lt-tip">
          <span class="lt-tip__text">AI Assistant</span>
          <kbd class="lt-tip__key">A</kbd>
        </div>
      </div>

      <div class="lt-divider"/>

      <!-- Branded sidebar (phones: Tour settings has the same button) -->
      <div v-if="hasScene" class="lt-item lt-item--wide-only">
        <button
          class="lt-btn"
          :class="{ 'lt-btn--on': sidebarOpen }"
          aria-label="Branded sidebar"
          @click="emit('sidebar')"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M5.5 8h1M5.5 11.5h1M5.5 15h1"/>
          </svg>
          <span class="lt-label">Sidebar</span>
        </button>
        <div class="lt-tip">
          <span class="lt-tip__text">Branded sidebar</span>
        </div>
      </div>

      <!-- Settings -->
      <div class="lt-item">
        <button
          class="lt-btn"
          :class="{ 'lt-btn--on': settingsOpen }"
          aria-label="Tour settings (S)"
          @click="handleSettings"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <line x1="4" y1="21" x2="4" y2="14"/>
            <line x1="4" y1="10" x2="4" y2="3"/>
            <line x1="12" y1="21" x2="12" y2="12"/>
            <line x1="12" y1="8" x2="12" y2="3"/>
            <line x1="20" y1="21" x2="20" y2="16"/>
            <line x1="20" y1="12" x2="20" y2="3"/>
            <line x1="1" y1="14" x2="7" y2="14"/>
            <line x1="9" y1="8" x2="15" y2="8"/>
            <line x1="17" y1="16" x2="23" y2="16"/>
          </svg>
          <span class="lt-label">Settings</span>
        </button>
        <div class="lt-tip">
          <span class="lt-tip__text">Tour Settings</span>
          <kbd class="lt-tip__key">S</kbd>
        </div>
      </div>

      <div aria-live="polite" aria-atomic="true" class="sr-only">{{ announcement }}</div>
    </aside>
  </Transition>
</template>

<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { useRoute } from '#imports'
import { useEditorStore } from '~/features/editor/store/useEditorStore'

// Mobile-only: below 768px this bar becomes a horizontal bottom row that
// competes with SceneDock for the same strip of screen (see the .lt-bar--
// no-scene rule below) — hiding it there before a scene exists sidesteps
// colliding with the empty-state upload card (ViewerCanvas.vue), which is
// centered across the full viewport. Desktop's vertical left-edge bar never
// had that collision (plenty of horizontal room beside the centered card),
// so it stays visible there regardless of scene count — hiding it
// unconditionally here once made "editing hotspots" look like it had
// vanished entirely on desktop, which was never the intent.
type PlacementType = 'info' | 'nav' | 'plot' | 'beacon' | 'road' | 'zone' | 'object' | 'screen'

const props = withDefaults(defineProps<{
  activePlacementType?: PlacementType | null
  settingsOpen?: boolean
  sidebarOpen?: boolean
  aiAssistantOpen?: boolean
  retouchOpen?: boolean
  lightOpen?: boolean
  blurOpen?: boolean
  /** The retouch engine is configured on the server (hidden until then) */
  retouchAvailable?: boolean
  hasScene?: boolean
  landTools?: boolean
}>(), {
  hasScene: true,
  landTools: false,
})

const emit = defineEmits<{
  (e: 'place-hotspot', type: PlacementType): void
  (e: 'open-settings'): void
  (e: 'sidebar'): void
  (e: 'cancel-placement'): void
  (e: 'auto-link'): void
  (e: 'ai-assistant'): void
  (e: 'retouch'): void
  (e: 'light'): void
  (e: 'blur'): void
}>()

const route = useRoute()
const store = useEditorStore()
const visible = ref(false)
const announcement = ref('')

function handleInfo() {
  if (props.activePlacementType === 'info') {
    emit('cancel-placement')
  } else {
    emit('place-hotspot', 'info')
    announcement.value = 'Info hotspot placement mode'
  }
}

function handleNav() {
  if (props.activePlacementType === 'nav') {
    emit('cancel-placement')
  } else {
    emit('place-hotspot', 'nav')
    announcement.value = 'Navigation hotspot placement mode'
  }
}

function toggle(type: 'plot' | 'beacon' | 'road' | 'zone' | 'object' | 'screen', message: string) {
  if (props.activePlacementType === type) {
    // Drawing modes are cancelled through the same event so the parent can clear the trace.
    if (type !== 'beacon') emit('place-hotspot', type)
    else emit('cancel-placement')
    return
  }
  emit('place-hotspot', type)
  announcement.value = message
}

function handleSettings() {
  emit('open-settings')
}

function handleAutoLink() {
  emit('auto-link')
}

function handleAiAssistant() {
  emit('ai-assistant')
}

const keyMap: Record<string, () => void> = {
  i: handleInfo,
  n: handleNav,
  h: () => toggle('object', 'Highlight drawing mode'),
  m: () => toggle('screen', 'Screen drawing mode: click its 4 corners'),
  s: handleSettings,
  l: handleAutoLink,
  a: handleAiAssistant,
  t: () => { if (props.hasScene && props.retouchAvailable) emit('retouch') },
  b: () => { if (props.hasScene && props.retouchAvailable) emit('light') },
  f: () => { if (props.hasScene && props.retouchAvailable) emit('blur') },
}

function onKeydown(e: KeyboardEvent) {
  if (document.visibilityState !== 'visible') return
  if (route.name !== 'app-spaces-id') return
  if (store.isModalOpen) return
  if (e.metaKey || e.ctrlKey || e.altKey) return
  const target = e.target as HTMLElement
  if (
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT' ||
    target.isContentEditable
  ) return

  const key = e.key.toLowerCase()
  const landKeys: Record<string, () => void> = {
    p: () => toggle('plot', 'Plot drawing mode'),
    b: () => toggle('beacon', 'Beacon placement mode'),
    r: () => toggle('road', 'Road arrow drawing mode'),
    e: () => toggle('zone', 'Estate outline drawing mode'),
  }
  const fn = keyMap[key] ?? (props.landTools ? landKeys[key] : undefined)
  if (!fn) return
  e.preventDefault()
  fn()
}

onMounted(() => {
  visible.value = true
  window.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
})
</script>

<style scoped>
.lt-bar {
  position: fixed;
  left: 16px;
  top: 50%;
  transform: translateY(-50%);
  z-index: 20;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 6px;
  background: rgba(14, 14, 18, 0.88);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 14px;
  backdrop-filter: blur(20px) saturate(1.1);
  -webkit-backdrop-filter: blur(20px) saturate(1.1);
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.5), inset 0 1px 0 rgba(255, 255, 255, 0.06);
}

.lt-divider {
  height: 1px;
  background: rgba(255, 255, 255, 0.07);
  margin: 3px 4px;
}

.lt-item {
  position: relative;
}

.lt-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  width: 52px;
  height: 52px;
  border-radius: 9px;
  border: none;
  background: transparent;
  color: rgba(255, 255, 255, 0.4);
  cursor: pointer;
  transition: color 140ms, background 140ms;
  padding: 0;
}

/* A missing closing brace on .lt-btn above used to swallow these two
   @media blocks as nested rules inside it — under CSS nesting, a bare
   ".lt-bar" selector nested that way means ".lt-btn .lt-bar" (a
   descendant of the button), which .lt-bar (the button's own ancestor)
   can never match. The toolbar silently never switched to its mobile
   bottom-bar layout as a result, and stayed pinned over the main content
   on narrow phone widths instead. */
/* SceneDock (bottom-px 20) renders in the same edit mode this toolbar does
   — a populated strip with its nav-controls row can run ~180px tall from
   the viewport bottom. Both used to sit at the same ~18-20px offset on
   mobile, so this bar's row and the dock's scene strip/add button drew
   directly on top of each other. Clearing 184px keeps this bar above the
   dock's tallest realistic state instead of guessing per scene count. */
@media (max-width: 768px) {
  .lt-bar {
    left: 50%;
    top: auto;
    bottom: 184px;
    transform: translateX(-50%);
    flex-direction: row;
    align-items: stretch;
    gap: 6px;
    padding: 6px;
    border-radius: 18px;
    width: calc(100vw - 24px);
    max-width: 420px;
    justify-content: space-between;
  }

  .lt-item {
    flex: 1;
  }

  .lt-item--wide-only {
    display: none;
  }

  .lt-btn {
    width: 100%;
    height: 44px;
    border-radius: 12px;
  }

  .lt-label,
  .lt-tip,
  .lt-btn--on::after {
    display: none;
  }

  .lt-divider {
    width: 1px;
    height: auto;
    margin: 4px 0;
  }

  /* See the hasScene prop comment above — mobile-only collision with the
     centered empty-state upload card, desktop never had this problem. */
  .lt-bar--no-scene {
    display: none;
  }
}

@media (max-width: 420px) {
  .lt-bar {
    gap: 4px;
    max-width: none;
  }

  .lt-btn {
    height: 42px;
  }
}

.lt-btn:hover {
  color: rgba(255, 255, 255, 0.85);
  background: rgba(255, 255, 255, 0.07);
}

.lt-btn:active {
  transform: scale(0.95);
}

.lt-btn--on {
  background: rgba(255, 255, 255, 0.12);
  color: #ffffff;
}

.lt-btn--on::after {
  content: '';
  position: absolute;
  right: -7px;
  top: 50%;
  transform: translateY(-50%);
  width: 3px;
  height: 20px;
  background: rgba(255, 255, 255, 0.7);
  border-radius: 2px;
}

.lt-label {
  font-size: 7px;
  font-weight: 700;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  line-height: 1;
  white-space: nowrap;
}

/* Tooltip */
.lt-tip {
  position: absolute;
  left: calc(100% + 10px);
  top: 50%;
  transform: translateY(-50%) translateX(-4px);
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px 9px;
  border-radius: 7px;
  background: rgba(14, 14, 18, 0.96);
  border: 1px solid rgba(255, 255, 255, 0.1);
  white-space: nowrap;
  pointer-events: none;
  opacity: 0;
  transition: opacity 120ms ease, transform 120ms ease;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
}

.lt-item:hover .lt-tip {
  opacity: 1;
  transform: translateY(-50%) translateX(0);
}

@media (hover: none) {
  .lt-tip { display: none; }
}

.lt-tip__text {
  font-size: 11px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.85);
}

.lt-tip__key {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 18px;
  padding: 0 4px;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.07);
  border: 1px solid rgba(255, 255, 255, 0.1);
  font-size: 10px;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.4);
  font-family: ui-monospace, monospace;
}

/* Transition */
.lt-slide-enter-active { transition: opacity 180ms ease, transform 180ms ease; }
.lt-slide-enter-from   { opacity: 0; transform: translateY(-50%) translateX(-8px); }
.lt-slide-leave-active { transition: opacity 140ms ease, transform 140ms ease; }
.lt-slide-leave-to     { opacity: 0; transform: translateY(-50%) translateX(-8px); }
</style>
