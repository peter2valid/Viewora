<template>
  <Transition name="editor-panel--top">
    <header
      v-if="visible"
      class="editor-glass fixed top-3 sm:top-5 left-1/2 -translate-x-1/2 z-30 flex items-center h-12 px-2 sm:px-3 rounded-2xl w-[calc(100vw-24px)] sm:w-[calc(100vw-40px)] max-w-[1000px] pointer-events-auto"
    >
      <div class="flex items-center justify-between w-full gap-2 sm:gap-3">
        <div class="flex items-center gap-1 sm:gap-2 min-w-0 overflow-hidden">
          <NuxtLink
            to="/app/spaces"
            class="flex-shrink-0 flex items-center justify-center w-8 h-8 rounded-lg text-gray-400 hover:text-gray-100 hover:bg-white/[0.08] transition-colors"
            title="Back to spaces"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="m15 18-6-6 6-6"/>
            </svg>
          </NuxtLink>

          <SpacePill :name="spaceName" :mode="modeLabel" />

          <Transition name="dot-pop">
            <span
              v-if="editorStore.isDirty"
              class="flex-shrink-0 w-1.5 h-1.5 rounded-full bg-white/50"
              title="Unsaved changes"
            ></span>
          </Transition>
        </div>

        <div class="flex items-center gap-1 sm:gap-2 flex-shrink-0">
          <div v-if="undoable" class="flex items-center" role="group" aria-label="Undo and redo">
            <button
              type="button"
              class="flex-shrink-0 flex items-center justify-center w-8 h-12 sm:h-8 rounded-lg text-gray-400 hover:text-gray-100 hover:bg-white/[0.08] active:bg-white/[0.14] transition-colors disabled:opacity-30 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
              :disabled="!canUndo"
              :title="canUndo ? `Undo: ${undoLabel} (Ctrl+Z)` : 'Nothing to undo'"
              :aria-label="canUndo ? `Undo: ${undoLabel}` : 'Undo'"
              @click="$emit('undo')"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>
              </svg>
            </button>
            <button
              type="button"
              class="flex-shrink-0 flex items-center justify-center w-8 h-12 sm:h-8 rounded-lg text-gray-400 hover:text-gray-100 hover:bg-white/[0.08] active:bg-white/[0.14] transition-colors disabled:opacity-30 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
              :disabled="!canRedo"
              :title="canRedo ? `Redo: ${redoLabel} (Ctrl+Y)` : 'Nothing to redo'"
              :aria-label="canRedo ? `Redo: ${redoLabel}` : 'Redo'"
              @click="$emit('redo')"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>
              </svg>
            </button>
          </div>
          <button
            @click="$emit('preview')"
            class="flex-shrink-0 flex items-center justify-center gap-2 h-8 px-2 sm:px-3 rounded-lg text-gray-400 hover:text-gray-100 hover:bg-white/[0.08] transition-colors"
            title="Preview tour"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/>
              <circle cx="12" cy="12" r="3"/>
            </svg>
            <span class="hidden md:inline text-[12px] font-semibold">Preview</span>
          </button>

          <button
            v-if="hasScene"
            @click="$emit('toggle-settings')"
            class="flex-shrink-0 flex items-center justify-center w-8 h-8 rounded-lg text-gray-400 hover:text-gray-100 hover:bg-white/[0.08] transition-colors"
            title="Viewer settings"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <line x1="4" y1="6" x2="20" y2="6"/>
              <circle cx="9" cy="6" r="2.5" fill="currentColor" stroke="none"/>
              <line x1="4" y1="12" x2="20" y2="12"/>
              <circle cx="15" cy="12" r="2.5" fill="currentColor" stroke="none"/>
              <line x1="4" y1="18" x2="20" y2="18"/>
              <circle cx="10" cy="18" r="2.5" fill="currentColor" stroke="none"/>
            </svg>
          </button>

          <!-- Share button — only when tour is already published -->
          <button
            v-if="isPublished"
            @click="$emit('share')"
            class="flex-shrink-0 flex items-center justify-center gap-2 h-8 px-2 sm:px-3 rounded-lg text-gray-400 hover:text-gray-100 hover:bg-white/[0.08] transition-colors"
            title="Share tour"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M4 12v8a2 2 0 002 2h12a2 2 0 002-2v-8M16 6l-4-4-4 4M12 2v13"/>
            </svg>
            <span class="hidden md:inline text-[12px] font-semibold">Share</span>
          </button>

          <button
            @click="$emit('toggle-publish')"
            :disabled="publishing || editorStore.isSaving || hasProcessingScenes"
            class="inline-flex items-center justify-center gap-2 h-8 px-3 sm:px-4 rounded-lg text-[11px] sm:text-[12px] font-semibold transition-all duration-[160ms] disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
            :class="isPublished
              ? 'bg-white/[0.08] text-gray-200 border border-white/[0.15] hover:bg-white/[0.12]'
              : 'bg-blue-600 text-white hover:bg-blue-500'"
            :title="hasProcessingScenes ? 'Scenes are still processing…' : undefined"
          >
            <span
              v-if="publishing || editorStore.isSaving || hasProcessingScenes"
              class="w-3 h-3 rounded-full border-2 border-current border-t-transparent animate-spin"
            ></span>
            <template v-else>
              <span class="sm:hidden">{{ isPublished ? 'Unpub' : 'Publish' }}</span>
              <span class="hidden sm:inline">{{ isPublished ? 'Unpublish' : 'Publish Tour' }}</span>
            </template>
          </button>
        </div>
      </div>
    </header>
  </Transition>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useEditorStore } from '~/features/editor/store/useEditorStore'
import SpacePill from '~/features/editor/components/SpacePill.vue'

withDefaults(defineProps<{
  spaceName: string
  isPublished: boolean
  publishing: boolean
  hasProcessingScenes?: boolean
  hasScene?: boolean
  spaceId?: string
  slug?: string
  /** What is being edited, after the name ("360°"; a car shows its step: "Exterior"). */
  modeLabel?: string
  /** Show Undo / Redo. */
  undoable?: boolean
  canUndo?: boolean
  canRedo?: boolean
  undoLabel?: string
  redoLabel?: string
}>(), {
  hasScene: true,
  modeLabel: '360°',
})

defineEmits<{
  (e: 'toggle-publish'): void
  (e: 'toggle-settings'): void
  (e: 'preview'): void
  (e: 'share'): void
  (e: 'undo'): void
  (e: 'redo'): void
}>()

const editorStore = useEditorStore()

const visible = ref(false)
onMounted(() => { visible.value = true })
</script>

<style scoped>
.editor-panel--top-enter-active  { transition: opacity 180ms ease, transform 180ms ease; }
.editor-panel--top-enter-from    { opacity: 0; transform: translate(-50%, 6px); }
.editor-panel--top-leave-active  { transition: opacity 140ms ease, transform 140ms ease; }
.editor-panel--top-leave-to      { opacity: 0; transform: translate(-50%, 6px); }

.topbar-item-enter-active,
.topbar-item-leave-active { transition: opacity 150ms ease, transform 150ms ease; }
.topbar-item-enter-from,
.topbar-item-leave-to     { opacity: 0; transform: translateY(-3px); }

.dot-pop-enter-active { transition: opacity 150ms ease, transform 150ms ease; }
.dot-pop-leave-active { transition: opacity 100ms ease, transform 100ms ease; }
.dot-pop-enter-from,
.dot-pop-leave-to     { opacity: 0; transform: scale(0); }

@media (max-width: 768px) {
  header {
    top: 8px;
    height: auto;
    min-height: 48px;
    padding-top: 8px;
    padding-bottom: 8px;
  }

  .flex.items-center.gap-2.flex-shrink-0 {
    gap: 6px;
  }

  .flex.items-center.gap-2.flex-shrink-0 > button {
    height: 34px;
    padding-inline: 10px;
  }
}
</style>
