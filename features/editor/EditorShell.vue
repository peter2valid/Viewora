<template>
  <div class="editor-shell editor-root">

    <!-- Full-screen error overlay when initial space load fails -->
    <div v-if="spaceLoadFailed" class="fixed inset-0 z-[200] flex flex-col items-center justify-center bg-gray-950 gap-4">
      <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.3)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
      </svg>
      <p class="text-white/60 text-sm font-medium">Failed to load tour — check your connection</p>
      <button
        class="px-4 h-9 rounded-lg bg-white/10 hover:bg-white/15 text-white text-sm font-semibold transition-colors"
        @click="fetchSpace(false)"
      >Retry</button>
    </div>

    <!-- Hidden file input — triggered by ViewerCanvas "Choose File" (empty state) -->
    <input
      ref="canvasFileInput"
      type="file"
      accept="image/*"
      multiple
      class="hidden"
      @change="handlePanoramaUpload"
    />

    <!-- Hidden file input — triggered by SceneDock Add Scene -->
    <input
      ref="addSceneFileInput"
      type="file"
      accept="image/*"
      multiple
      class="hidden"
      @change="handleAddSceneFileChange"
    />

    <!-- ── Full-viewport viewer ── -->
    <ViewerCanvas
      ref="viewerCanvasRef"
      :active-scene="activeViewerScene"
      :photo-preview="activePhotoPreview"
      :hide-nav-arrows="isPreviewMode && !dockCollapsed && !savedSidebar?.enabled"
      :space-type="space?.space_type"
      :hotspots="activeSceneHotspotsWithPreview"
      :is-tracing="isTracing"
      :trace-points="tracePoints"
      :trace-mode="traceMode"
      :trace-closable="traceClosable"
      :trace-can-finish="traceCanFinish"
      :redrawing-plot="Boolean(redrawPlotId)"
      :arrival-pick="arrivalPick ? { doorName: arrivalPick.doorName, versions: arrivalPick.versions } : null"
      @use-arrival="useArrivalView"
      @cancel-arrival="cancelArrivalPick"
      @error="showToast($event.message, 'error')"
      @add-hotspot="handleViewerAddHotspot"
      @hotspot-click="handleHotspotClick"
      @hotspot-edit="handleHotspotEdit"
      :can-paste-style="!!copiedStyle"
      @hotspot-copy-style="copyStyleFrom"
      @hotspot-paste-style="pasteStyleOnto"
      @hotspot-delete="deleteHotspot"
      @hotspot-reposition="handleHotspotReposition"
      @hotspot-drag-drop="handleHotspotDragDrop"
      @request-upload="handleViewerCanvasUpload"
      @update-trace="handleUpdateTrace"
      @close-trace="finishPlotDrawing"
      @remove-trace-point="removeTracePoint"
      @move-trace-point="moveTracePoint"
      @insert-trace-point="insertTracePoint"
      @undo-trace="undoTracePoint"
      @cancel-trace="cancelTracing"
      @cancel-placement="onCancelPlacement"
    />

    <!-- ── Floating panels (position:fixed, above viewer) ── -->
    <TopBar
      v-if="editorStore.mode !== 'preview' && !hideTopBar"
      :space-name="space?.title || 'Edit Tour'"
      :is-published="Boolean(space?.is_published)"
      :publishing="publishing"
      :has-processing-scenes="hasProcessingScenes"
      :has-scene="hasPanorama"
      :space-id="space?.id"
      :slug="space?.slug"
      @toggle-publish="handleTogglePublish"
      @toggle-settings="showSettingsPanel = !showSettingsPanel"
      @preview="editorStore.setMode('preview')"
      @share="showShareModal = true"
      undoable
      :can-undo="history.canUndo.value"
      :can-redo="history.canRedo.value"
      :undo-label="history.undoLabel.value"
      :redo-label="history.redoLabel.value"
      @undo="runUndo"
      @redo="runRedo"
    />

    <HotspotPanel
      :visible="editorStore.activePanel === 'hotspots' && !isPreviewMode"
      :space-id="props.spaceId"
      :hotspots="activeSceneHotspots"
      :selected-id="editorStore.selectedHotspotId"
      :draft="editDraft"
      :other-scenes="otherScenesForHotspot"
      :room-hints="roomHints"
      :saving="savingHotspot"
      :deleting="deletingHotspot"
      @close="closeHotspotPanel"
      @select="selectHotspot"
      @update-draft="patchHotspotDraft"
      @change-type="changeHotspotType"
      @save="saveHotspotEdit"
      @delete="confirmDeleteHotspot"
      @start-tracing="startTracing"
      @redraw-plot="startPlotDrawing(editorStore.selectedHotspotId, editDraft.kind === 'zone' || editDraft.kind === 'road' || editDraft.kind === 'object' || editDraft.kind === 'area' || editDraft.kind === 'screen' ? editDraft.kind : 'plot', !!$event)"
      @use-view="useHighlightView"
      @pick-arrival="startArrivalPick"
      @reorder-highlights="reorderHighlights"
      @toggle-highlight-hidden="setHighlightHidden"
      @delete-highlight="deleteHotspot"
      @split-plot="(g) => editorStore.selectedHotspotId && splitPlotIntoGrid(editorStore.selectedHotspotId, g.rows, g.cols)"
      :copied-style="copiedStyle"
      :scene-style-count="styleTargetsInScene.length"
      @copy-style="copyHotspotStyle"
      @paste-style="pasteHotspotStyle"
      @paste-style-scene="pasteStyleToScene"
      :pasting-to-tour="pastingToTour"
      @paste-style-tour="pasteStyleToTour"
    />

    <LeftToolbar
      v-if="editorStore.mode !== 'preview'"
      class="editor-chrome"
      :has-scene="hasPanorama"
      :active-placement-type="activePlacementType"
      :settings-open="showSettingsPanel"
      :sidebar-open="sidebarPanelOpen"
      @sidebar="toggleSidebarPanel"
      :ai-assistant-open="aiAssistantOpen"
      :retouch-open="retouch.stage.value !== 'idle'"
      :retouch-available="retouch.available.value === true"
      :light-open="light.stage.value !== 'idle'"
      :blur-open="blur.stage.value !== 'idle'"
      :land-tools="isLandSpace"
      @place-hotspot="handlePlaceHotspot"
      @open-settings="showSettingsPanel = !showSettingsPanel"
      @cancel-placement="onCancelPlacement"
      @auto-link="openAutoLinkFromPlan"
      @ai-assistant="toggleAiAssistant"
      @retouch="startRetouch"
      @light="startLight"
      @blur="startBlur"
    />

    <!-- AI assistant: prompt for the tour, this scene, or a drawn area -->
    <AiAssistantPanel
      v-if="editorStore.mode !== 'preview'"
      :ai="aiAssistant"
      :scene-id="activeScene?.id ?? null"
      :scene-name="activeScene?.name || ''"
      :space-type="space?.space_type"
      :scene-has-edits="Boolean(activeScene?.original_raw_image_url)"
      :restoring="aiRestoring"
      :scenes="aiScenes"
      @close="aiAssistant.close()"
      @apply="handleAiApply"
      @quality="handleAiQuality"
      @apply-photo="handleAiApplyPhoto"
      @revert-photo="handleAiRevertPhoto"
      @go-scene="selectScene"
    />
    <AreaSelectOverlay
      v-if="aiDrawing && hasPanorama"
      :to-spherical="aiClientToSpherical"
      :panorama-url="activeScene?.thumbnail_url || null"
      :facing="aiFacing"
      @select="(corners, shape) => aiAssistant.setRegion(corners, shape)"
      @cancel="aiAssistant.setRegion(null)"
    />

    <!-- Retouch: pick an area on the 360° view, then brush on a flat copy of it -->
    <AreaSelectOverlay
      v-if="hasPanorama && (retouch.stage.value === 'picking' || retouch.stage.value === 'opening')"
      :to-spherical="aiClientToSpherical"
      :hint="retouch.stage.value === 'opening' ? 'Opening that part of the photo…' : (retouch.error.value || 'around what you want to erase, with some floor or wall around it')"
      @select="onRetouchArea"
      @cancel="retouch.cancel()"
    />
    <BlurStudio
      v-if="blur.stage.value !== 'idle'"
      :blur="blur"
      :session="blur.session.value"
      @close="blur.cancel()"
      @save="savePhotoEdit(blur)"
    />
    <LightStudio
      v-if="light.stage.value !== 'idle'"
      :light="light"
      :session="light.session.value"
      :edits-left="retouch.editsLeft.value === Infinity ? null : retouch.editsLeft.value"
      @close="light.cancel()"
      @save="savePhotoEdit(light)"
    />
    <RetouchStudio
      v-if="retouch.session.value && ['brushing', 'erasing'].includes(retouch.stage.value)"
      :retouch="retouch"
      :session="retouch.session.value"
      @close="retouch.cancel()"
      @save="savePhotoEdit(retouch)"
    />

    <!-- Branded sidebar: its settings, and the real thing over the photo -->
    <SidebarStudio
      v-if="sidebarPanelOpen && !isPreviewMode"
      :config="sidebarDraft"
      :scenes="sidebarScenes"
      :saving="sidebarSaving"
      :white-label="Boolean(space?.branding_enabled)"
      :logo-url="space?.logo_url || null"
      @update="updateSidebar"
      @close="sidebarPanelOpen = false"
    />
    <div
      v-if="shownSidebar"
      class="editor-sidebar-preview"
      :class="{ 'editor-sidebar-preview--editing': !isPreviewMode }"
    >
      <TourSidebar
        :key="isPreviewMode ? 'preview' : 'editing'"
        :space-id="props.spaceId"
        :config="shownSidebar"
        :scenes="sidebarScenes"
        :active-scene-id="selectedSceneId || null"
        :title="space?.title || null"
        :logo-url="space?.logo_url || null"
        :phone="space?.phone || null"
        :email="space?.email || null"
        :social-links="space?.social_links || null"
        :lead-form-on="Boolean(space?.lead_form_enabled)"
        :cta-enabled="Boolean(space?.cta_enabled && space?.cta_destination)"
        :cta-text="space?.cta_button_text || 'Book a Viewing'"
        cta-href="#"
        :white-label="Boolean(space?.branding_enabled)"
        :is-editor-preview="!isPreviewMode"
        @select="selectScene"
      />
    </div>

    <!-- Preview mode: identical GlassDock to what the public viewer shows -->
    <GlassDock
      v-if="isPreviewMode && scenes.length > 0 && !savedSidebar?.enabled"
      v-model:collapsed="dockCollapsed"
      :items="glassDockItems"
      :active-id="previewDock.activeItemId"
      :bottom-px="20"
      :edge-inset-px="16"
      :max-strip-vw="80"
      :max-strip-px="860"
      :max-scale="1.6"
      :sigma-px="94"
      :lift-px="14"
      @select="onPreviewDockSelect"
    />

    <!-- Editor mode: SceneDock with rename, reorder, add -->
    <SceneDock
      class="editor-chrome"
      v-else-if="!isPreviewMode"
      :scenes="sceneChips"
      :active-scene-id="selectedSceneId"
      :add-scene-pending="false"
      :show-add="!atSceneLimit"
      @select-scene="selectScene"
      @add-scene="handleAddScene"
      @reorder-scenes="handleReorderScenes"
      @rename-scene="handleRenameScene"
      @combine-scenes="handleCombineScenes"
      @rename-group="handleRenameGroup"
      @manage-scenes="manageScenesOpen = true"
    />

    <!-- Every scene in one grid: reorder a long tour without scrolling the dock. -->
    <ManageScenesSheet
      :open="manageScenesOpen && !isPreviewMode"
      :items="manageSceneItems"
      :active-id="selectedSceneId"
      :show-add="!atSceneLimit"
      @close="manageScenesOpen = false"
      @add="manageScenesOpen = false; handleAddScene()"
      @select="selectScene"
      @reorder="handleReorderScenes"
      @rename="renameSceneInline"
      @edit="handleRenameScene"
    />

    <!-- Preview Mode Overlays -->
    <Transition name="fade-smooth">
      <div
        v-if="isPreviewMode && !savedSidebar?.enabled"
        class="fixed top-5 left-5 z-30 flex flex-col gap-1 pointer-events-none"
      >
        <h1 class="text-white text-lg font-black tracking-tight drop-shadow-lg uppercase">{{ space?.title || 'Tour Preview' }}</h1>
        <p v-if="space?.location_text" class="text-white/60 text-[10px] font-bold tracking-[0.2em] drop-shadow-md uppercase">{{ space.location_text }}</p>
      </div>
    </Transition>

    <!-- Preview exit button -->
    <Transition name="fade-smooth">
      <button
        v-if="isPreviewMode"
        class="fixed top-5 right-5 z-[100] flex items-center gap-2 px-4 h-10 rounded-xl bg-black/40 hover:bg-black/60 border border-white/10 backdrop-blur-md text-white text-[12px] font-bold transition-all shadow-2xl pointer-events-auto"
        @click="editorStore.setMode('view')"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
          <path d="M18 6L6 18M6 6l12 12"/>
        </svg>
        Exit Preview
      </button>
    </Transition>

    <!-- Type picker + quick editor (floating, fixed-position) -->
    <HotspotTypePicker
      :visible="showTypePicker"
      :land-tools="isLandSpace"
      @select="onTypePicked"
      @cancel="showTypePicker = false"
    />

    <HotspotQuickEditor
      :visible="quickEditHotspotId !== null"
      :draft="editDraft"
      :other-scenes="otherScenesForHotspot"
      :room-hints="roomHints"
      :screen-x="quickEditScreenPos.x"
      :screen-y="quickEditScreenPos.y"
      :saving="addingHotspot"
      @update-draft="patchHotspotDraft"
      @change-type="changeHotspotType"
      @done="onQuickEditDone"
      @cancel="onQuickEditCancel"
      @start-tracing="startTracing"
      :can-paste-style="!!copiedStyle"
      @paste-style="pasteStyleToDraft"
    />

    <!-- Toast + Share modal teleported to body -->
    <Teleport to="body">
      <Transition name="fade-smooth">
        <div v-if="renameCandidate" class="rename-popover" role="dialog" aria-label="Rename scene">
          <span class="rename-popover__label">Scene name</span>
          <input
            ref="renameInputRef"
            v-model="renameDraft"
            class="rename-popover__input"
            type="text"
            maxlength="64"
            placeholder="Scene name"
            @keydown.enter="saveRenameScene"
            @keydown.exact.escape="renameCandidate = null"
          />
          <span class="rename-popover__label" style="margin-top: 8px">{{ pickCar ? 'Car name' : 'Category' }} <small style="opacity:0.55;text-transform:none;letter-spacing:0">— {{ pickCar ? "names this car's interior folder" : 'groups shots into a folder' }}</small></span>
          <!-- Category picker: every folder in the tour, drawn like the dock's
               folder cards; the box filters them or names a new one. -->
          <div class="cat-pick">
            <div class="cat-pick__field">
              <svg class="cat-pick__icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></svg>
              <input
                v-model="renameGroupDraft"
                class="cat-pick__input"
                type="text"
                maxlength="40"
                :placeholder="pickCar ? 'Name this car, e.g. Toyota RAV4' : 'Find or create a category'"
                :aria-label="pickCar ? 'Car name' : 'Category'"
                @keydown.enter="saveRenameScene"
                @keydown.exact.escape="renameCandidate = null"
              />
              <button v-if="renameGroupDraft" type="button" class="cat-pick__clear" aria-label="Clear category" @click="renameGroupDraft = ''">✕</button>
            </div>
            <span v-if="pickCar && categoryPickRows.length" class="cat-pick__sub">Or use another car's name</span>
            <div v-if="!pickCar || categoryPickRows.length || categoryPickNew" class="cat-pick__list" role="listbox" :aria-label="pickCar ? 'Other cars' : 'Categories'">
              <button
                v-for="c in categoryPickRows" :key="c.name" type="button" role="option"
                class="cat-pick__row" :class="{ 'cat-pick__row--on': normalizeGroup(renameGroupDraft) === c.name }"
                :aria-selected="normalizeGroup(renameGroupDraft) === c.name"
                @click="renameGroupDraft = c.name"
              >
                <span class="cat-pick__thumb">
                  <img v-if="c.imageUrl" :src="c.imageUrl" alt="" draggable="false" />
                  <svg v-else width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></svg>
                </span>
                <span class="cat-pick__name">{{ c.name }}</span>
                <span v-if="c.becomes" class="cat-pick__becomes" :title="`This car will show as ${c.becomes}`">→ {{ c.becomes }}</span>
                <span v-else-if="c.count" class="cat-pick__count">{{ c.count }}</span>
              </button>
              <button
                v-if="categoryPickNew" type="button" class="cat-pick__row cat-pick__row--new cat-pick__row--on"
                @click="saveRenameScene"
              >
                <span class="cat-pick__thumb">+</span>
                <span class="cat-pick__name">{{ pickCar ? 'Name this car' : 'Create' }} “{{ categoryPickNew }}”</span>
              </button>
              <p v-if="!categoryPickRows.length && !categoryPickNew" class="cat-pick__empty">{{ pickCar ? 'Type a name for this car above.' : 'No categories yet. Type a name to start one.' }}</p>
            </div>
            <p v-if="pickCar" class="cat-pick__note">
              Its interior views always stay together. Clear the name to use the automatic one.
            </p>
          </div>
          <!-- Long tours: jump the scene to either end without dragging. -->
          <div v-if="renameEdge && renameEdge.size > 1" class="rename-popover__moves">
            <button type="button" class="rename-popover__move" :disabled="renameEdge.first" @click="moveSceneToEdge(renameCandidate.id, 'start')">
              ⇤ Move to start<template v-if="renameEdge.group"> of {{ renameEdge.group }}</template>
            </button>
            <button type="button" class="rename-popover__move" :disabled="renameEdge.last" @click="moveSceneToEdge(renameCandidate.id, 'end')">
              Move to end ⇥
            </button>
          </div>
          <div class="rename-popover__actions">
            <button class="rename-popover__save" @click="saveRenameScene">Save</button>
            <button class="rename-popover__cancel" @click="renameCandidate = null">✕</button>
          </div>
          <div class="rename-popover__delete-row">
            <template v-if="sceneDeleteConfirm === renameCandidate.id">
              <button class="rename-popover__del-confirm" @click="confirmDeleteScene(renameCandidate.id)">Confirm delete</button>
              <button class="rename-popover__del-abort" @click="sceneDeleteConfirm = null">Cancel</button>
            </template>
            <template v-else>
              <button
                class="rename-popover__del"
                @click="sceneDeleteConfirm = renameCandidate.id"
              >Delete scene</button>
            </template>
          </div>
        </div>
      </Transition>

      <!-- Name a category made by dropping one scene on another, or rename
           one by clicking its name above the dock. -->
      <Transition name="fade-smooth">
        <div v-if="categoryNaming" class="rename-popover" role="dialog" :aria-label="categoryNaming.mode === 'new' ? 'Name the new category' : 'Rename category'">
          <span class="rename-popover__label">{{ categoryNaming.mode === 'new' ? 'Name the new category' : 'Rename category' }}</span>
          <input
            ref="categoryNameInputRef"
            v-model="categoryNameDraft"
            class="rename-popover__input"
            type="text"
            maxlength="40"
            placeholder="e.g. Kitchen"
            @keydown.enter="saveCategoryName"
            @keydown.exact.escape="cancelCategoryName"
          />
          <div v-if="categoryNaming.mode === 'new'" class="rename-popover__chips">
            <button
              v-for="c in categoryNameSuggestions" :key="c" type="button"
              class="rename-popover__chip" :class="{ 'rename-popover__chip--on': categoryNameDraft === c }"
              @click="categoryNameDraft = c"
            >{{ c }}</button>
          </div>
          <span class="rename-popover__hint">{{ categoryNaming.ids.length }} scene{{ categoryNaming.ids.length === 1 ? '' : 's' }}<template v-if="categoryNaming.mode === 'new'"> · after saving, drop more scenes onto the category's name to add them</template></span>
          <div class="rename-popover__actions">
            <button class="rename-popover__save" :disabled="!categoryNameDraft.trim()" @click="saveCategoryName">Save</button>
            <button class="rename-popover__cancel" :aria-label="categoryNaming.mode === 'new' ? 'Cancel, keep the scenes separate' : 'Cancel'" @click="cancelCategoryName">✕</button>
          </div>
        </div>
      </Transition>

      <!-- ── Viewer Settings Panel — hfov/yaw/pitch/auto-rotate only. Basic
           Info/Listing Details/Lead Capture live on their own full-page
           form now (DetailsPanel.vue, the "Details" tab) — this quick panel
           stays scoped to the one thing worth adjusting while looking at
           the live panorama, since you see the framing change immediately. -->
      <Transition name="ts-slide">
        <div v-if="showSettingsPanel" class="ts-overlay" :class="{ 'ts-overlay--peek': nadirPeek }" @click.self="showSettingsPanel = false" role="dialog" aria-modal="true" aria-label="Viewer settings">
          <div class="ts-panel">

            <!-- Header -->
            <div class="ts-header">
              <span class="ts-header__title">Viewer Settings</span>
              <button class="ts-close" @click="showSettingsPanel = false" aria-label="Close settings">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </button>
            </div>

            <!-- Scrollable body -->
            <div class="ts-body ts-scroll">

              <!-- Which scene visitors land on first (viewer_options.start_scene_id). -->
              <div v-if="activeScene && !isLocalSceneId(activeScene.id)" class="ts-section">
                <div class="ts-field__label">The tour opens on</div>
                <div class="ts-toggle-sub ts-start-sub">
                  <template v-if="activeSceneIsStart">
                    “{{ activeScene.name || 'This scene' }}” (this scene).
                    <template v-if="!chosenStartSceneId">The first scene in the list, until you choose another.</template>
                  </template>
                  <template v-else>“{{ startSceneName }}”. Visitors see that scene first.</template>
                </div>
                <div class="ts-start-row">
                  <button v-if="!activeSceneIsStart && activeAudience !== 'guided'" type="button" class="ts-start-btn" :disabled="savingStartScene" @click="setStartScene(activeScene.id)">
                    {{ savingStartScene ? 'Saving…' : 'Open the tour on this scene' }}
                  </button>
                  <button v-if="chosenStartSceneId" type="button" class="ts-start-btn ts-start-btn--ghost" :disabled="savingStartScene" @click="setStartScene(null)">Use the first scene</button>
                </div>
              </div>

              <!-- Where this scene shows (viewer_options.guided_only_scene_ids /
                   explore_only_scene_ids): both (default), guided visits only (people
                   at work, a process), or exploring only (left out of guided visits). -->
              <div v-if="activeScene && !isLocalSceneId(activeScene.id)" class="ts-section">
                <div class="ts-field__label">Where this scene shows</div>
                <div class="ts-seg ts-seg--3" role="radiogroup" aria-label="Where this scene shows">
                  <button type="button" role="radio" :aria-checked="activeAudience === 'both'" :class="{ on: activeAudience === 'both' }" :disabled="savingGuidedOnly" @click="setAudience(activeScene.id, 'both')">Both</button>
                  <button type="button" role="radio" :aria-checked="activeAudience === 'guided'" :class="{ on: activeAudience === 'guided' }" :disabled="savingGuidedOnly || (activeAudience !== 'guided' && guidedOnlyIds.size >= startCandidates.length - 1)" @click="setAudience(activeScene.id, 'guided')">Guided visit</button>
                  <button type="button" role="radio" :aria-checked="activeAudience === 'explore'" :class="{ on: activeAudience === 'explore' }" :disabled="savingGuidedOnly" @click="setAudience(activeScene.id, 'explore')">Explore</button>
                </div>
                <div class="ts-toggle-sub ts-start-sub">
                  <template v-if="activeAudience === 'guided'">
                    Only guided visits go here. Visitors exploring on their own won't see it in the scene list, on the map or as an arrow. Add it to a guided visit in Journeys so people still see it.
                  </template>
                  <template v-else-if="activeAudience === 'explore'">
                    Only visitors exploring on their own see it. Guided visits skip any step on this scene and don't walk through it.
                  </template>
                  <template v-else-if="guidedOnlyIds.size >= startCandidates.length - 1 && startCandidates.length > 1">
                    In guided visits and when exploring. (Guided visit is off: at least one scene has to stay open to explorers.)
                  </template>
                  <template v-else>In guided visits and when exploring. This is the default and suits most scenes.</template>
                  <template v-if="guidedOnlyIds.size || exploreOnlyIds.size">
                    This tour: {{ [guidedOnlyIds.size ? `${guidedOnlyIds.size} guided-only` : '', exploreOnlyIds.size ? `${exploreOnlyIds.size} explore-only` : ''].filter(Boolean).join(', ') }}.
                  </template>
                </div>
              </div>

              <!-- Viewing limits (viewer_options.scene_limits): hide part of this
                   scene from visitors, e.g. a messy corner or the tripod. -->
              <div v-if="activeScene && !isLocalSceneId(activeScene.id)" class="ts-section">
                <div class="ts-field__label">How far visitors can look</div>
                <div class="ts-toggle-sub ts-start-sub" role="status">{{ limitSummary }}</div>
                <div class="ts-start-row ts-limit-row">
                  <button type="button" class="ts-start-btn ts-start-btn--ghost" :class="{ 'ts-limit--next': limitPending?.sceneId === activeScene.id && limitPending.right !== undefined }" :disabled="savingLimit" @click="setLimitEdge('left')">Left edge here</button>
                  <button type="button" class="ts-start-btn ts-start-btn--ghost" :class="{ 'ts-limit--next': limitPending?.sceneId === activeScene.id && limitPending.left !== undefined }" :disabled="savingLimit" @click="setLimitEdge('right')">Right edge here</button>
                  <button type="button" class="ts-start-btn ts-start-btn--ghost" :disabled="savingLimit" @click="setLimitEdge('top')">Top edge here</button>
                  <button type="button" class="ts-start-btn ts-start-btn--ghost" :disabled="savingLimit" @click="setLimitEdge('bottom')">Bottom edge here</button>
                  <button v-if="activeLimit || limitPending?.sceneId === activeScene.id" type="button" class="ts-start-btn ts-start-btn--ghost" :disabled="savingLimit" @click="clearSceneLimit">Let them look everywhere</button>
                </div>
                <div class="ts-toggle-sub ts-start-sub">Turn the view so its edge is where visitors should stop, then press the button for that side. Visitors can't turn or tilt past it; the editor stays free so you can keep working.</div>
              </div>

              <!-- Replace this scene's photo: everything on it stays (hotspots,
                   navigation, spotlights, guided-visit steps, settings). -->
              <div v-if="activeScene && !isLocalSceneId(activeScene.id)" class="ts-section">
                <div class="ts-field__label">Replace photo</div>
                <input ref="replaceInput" type="file" accept="image/jpeg,image/png,image/webp" class="ts-hidden-input" @change="onReplaceFile" />
                <div class="ts-start-row">
                  <button type="button" class="ts-start-btn ts-start-btn--ghost" :disabled="!!replacing" @click="replaceInput?.click()">
                    {{ replacing ? replacingLabel : 'Choose a new 360° photo' }}
                  </button>
                </div>
                <div class="ts-toggle-sub ts-start-sub" role="status">
                  <template v-if="replaceError"><span class="ts-err">{{ replaceError }}</span></template>
                  <template v-else-if="replacing === 'building'">The new photo is being prepared (usually 1 to 3 minutes). Visitors keep seeing the old one until it's ready.</template>
                  <template v-else>Swaps the picture and keeps everything on this scene: hotspots, navigation arrows, spotlights, guided-visit steps and settings. Take the new photo from the same spot, facing the same way, so the hotspots still line up.</template>
                </div>
              </div>

              <!-- Per-scene start view: wins over the tour-wide sliders below. -->
              <div v-if="activeScene" class="ts-section">
                <div class="ts-field__label">Visitors arriving in this scene face</div>
                <div class="ts-toggle-sub ts-start-sub">
                  <template v-if="activeSceneHasStart">The direction saved for “{{ activeScene.name || 'this scene' }}”, however they get here: opening the tour, the scene list or walking in.</template>
                  <template v-else>Not set: they face the way they walked in (or the arrow to the next scene). Turn the view, then press the button.</template>
                </div>
                <div class="ts-start-row">
                  <button type="button" class="ts-start-btn" :disabled="savingStart" @click="setStartViewHere">
                    {{ savingStart ? 'Saving…' : 'Start facing here' }}
                  </button>
                  <button v-if="activeSceneHasStart" type="button" class="ts-start-btn ts-start-btn--ghost" :disabled="savingStart" @click="clearStartView">Reset</button>
                </div>
              </div>

              <div class="ts-section">
                <div class="ts-field">
                  <div class="ts-slider-header">
                    <label class="ts-field__label">Field of View</label>
                    <span class="ts-slider-val">{{ settingsDraft.hfov }}°</span>
                  </div>
                  <input type="range" class="ts-range" v-model.number="settingsDraft.hfov" min="30" max="120" step="1" />
                </div>

                <div class="ts-field">
                  <div class="ts-slider-header">
                    <label class="ts-field__label">Starting Yaw</label>
                    <span class="ts-slider-val">{{ settingsDraft.yaw }}°</span>
                  </div>
                  <input type="range" class="ts-range" v-model.number="settingsDraft.yaw" min="-180" max="180" step="1" />
                </div>

                <div class="ts-field">
                  <div class="ts-slider-header">
                    <label class="ts-field__label">Starting Pitch</label>
                    <span class="ts-slider-val">{{ settingsDraft.pitch }}°</span>
                  </div>
                  <input type="range" class="ts-range" v-model.number="settingsDraft.pitch" min="-90" max="90" step="1" />
                </div>

                <div class="ts-toggle-row">
                  <div>
                    <div class="ts-field__label">Auto-rotate</div>
                    <div class="ts-toggle-sub">Slowly pan the view on load</div>
                  </div>
                  <button
                    class="ts-toggle"
                    :class="{ 'ts-toggle--on': settingsDraft.autoRotate }"
                    role="switch"
                    :aria-checked="settingsDraft.autoRotate"
                    @click="settingsDraft.autoRotate = !settingsDraft.autoRotate"
                  >
                    <span class="ts-toggle-thumb" />
                  </button>
                </div>

                <div class="ts-toggle-row">
                  <div>
                    <div id="ts-dock-label" class="ts-field__label">Show the scene list on arrival</div>
                    <div class="ts-toggle-sub">
                      {{ dockDraft === 'open'
                        ? 'Visitors see every scene at the bottom when the tour opens.'
                        : 'The list starts folded, so the photo fills the screen. Visitors tap Scenes to open it.' }}
                    </div>
                  </div>
                  <button
                    class="ts-toggle"
                    :class="{ 'ts-toggle--on': dockDraft === 'open' }"
                    role="switch"
                    aria-labelledby="ts-dock-label"
                    :aria-checked="dockDraft === 'open'"
                    @click="dockDraft = dockDraft === 'open' ? 'closed' : 'open'"
                  >
                    <span class="ts-toggle-thumb" />
                  </button>
                </div>

                <div class="ts-toggle-row">
                  <div>
                    <div class="ts-field__label">Branded sidebar</div>
                    <div class="ts-toggle-sub">{{ savedSidebar?.enabled ? 'On: it takes the place of the scene list.' : 'A side menu with your logo, categories and contact details.' }}</div>
                  </div>
                  <button class="ts-start-btn ts-start-btn--ghost" @click="toggleSidebarPanel">{{ savedSidebar?.enabled ? 'Edit' : 'Set up' }}</button>
                </div>

                <div class="ts-toggle-row">
                  <div>
                    <div id="ts-intro-label" class="ts-field__label">Opening animation</div>
                    <div class="ts-toggle-sub">
                      {{ introDraft
                        ? 'The first photo opens as a small planet and settles into its start view (about 2 seconds). Any touch stops it.'
                        : 'The first photo opens still, facing its start view.' }}
                    </div>
                  </div>
                  <button
                    class="ts-toggle"
                    :class="{ 'ts-toggle--on': introDraft }"
                    role="switch"
                    aria-labelledby="ts-intro-label"
                    :aria-checked="introDraft"
                    @click="introDraft = !introDraft"
                  >
                    <span class="ts-toggle-thumb" />
                  </button>
                </div>
              </div>

              <div class="ts-section">
                <TripodCoverSection
                  v-model="nadirDraft"
                  :space-id="props.spaceId"
                  :brand-logo-url="space?.logo_url"
                  :active-scene-id="activeScene?.id ?? null"
                  :scenes="nadirScenes"
                  @look-down="lookAtTripod"
                  @error="showToast($event, 'error')"
                />
              </div>

              <div class="ts-section">
                <SpotlightsSection
                  :spotlights="editorSpotlights"
                  :active-scene-id="activeScene?.id ?? null"
                  :scene-name="activeScene?.name || ''"
                  @notice="showToast($event)"
                  @error="showToast($event, 'error')"
                />
              </div>

            </div><!-- end ts-body -->

            <!-- Footer -->
            <div class="ts-footer">
              <button class="ts-btn-save" @click="saveViewerSettings">Save Changes</button>
              <button class="ts-btn-cancel" @click="showSettingsPanel = false">Cancel</button>
            </div>

          </div>
        </div>
      </Transition>
    </Teleport>

    <UiShareModal
      :space="showShareModal ? (space as any) : null"
      context="tour"
      @close="showShareModal = false"
    />

    <!-- ── AI Auto-link modal ── -->
    <Teleport to="body">
      <Transition name="share-overlay">
        <div v-if="showAutoLinkModal" class="share-overlay" @click.self="closeAutoLink" role="dialog" aria-modal="true" aria-label="Auto-link scenes">
          <div class="al-modal">

            <div class="share-modal__topbar">
              <h2 class="share-modal__title">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display:inline;vertical-align:middle;margin-right:6px"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
                {{ autoLinkPlanNotes ? 'Link scenes from the floor plan' : 'AI scene linking' }}
              </h2>
              <button class="share-modal__close" @click="closeAutoLink" aria-label="Close">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
              </button>
            </div>

            <!-- Analysing state -->
            <div v-if="autoLinkAnalyzing" class="al-loading">
              <div class="al-spinner" />
              <p class="al-loading__text">{{ autoLinkProgress ?? 'Working…' }}</p>
              <div class="al-progress" role="progressbar" aria-label="Auto Link progress" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="autoLinkProgressPercent">
                <span :style="{ width: `${autoLinkProgressPercent}%` }" />
              </div>
              <p class="al-loading__hint">You can close this window. Analysis continues safely in the background.</p>
            </div>

            <!-- Error state -->
            <div v-else-if="autoLinkError && !autoLinkSuggestions.length && !autoLinkInfoHotspots.length && !autoLinkRenames.length && !autoLinkDeletions.length && !autoLinkFixes.length && !autoLinkSceneSettings.length" class="al-error">
              <p>{{ autoLinkError }}</p>
              <button class="al-btn al-btn--secondary" @click="closeAutoLink">Close</button>
            </div>

            <!-- Results -->
            <div v-else>
              <div v-if="autoLinkError" class="al-notes al-notes--warning">
                <p>{{ autoLinkError }}</p>
              </div>
              <div v-if="autoLinkFailedScenes.length" class="al-notes al-notes--warning">
                <p><strong>{{ autoLinkFailedScenes.length }} scene{{ autoLinkFailedScenes.length === 1 ? '' : 's' }} need another try.</strong> Completed scenes and suggestions are saved.</p>
                <p class="al-notes__sub">{{ autoLinkFailedScenes.map(scene => scene.sceneName).join(', ') }}</p>
                <button class="al-btn al-btn--secondary" @click="retryAutoLinkFailed">Retry failed scenes</button>
              </div>
              <!-- Rename scenes -->
              <template v-if="autoLinkRenames.length">
                <p class="al-section-label">Rename scenes</p>
                <ul class="al-list">
                  <li v-for="r in autoLinkRenames" :key="r._id" class="al-item">
                    <label class="al-item__label">
                      <input type="checkbox" class="al-checkbox" :checked="autoLinkSelectedRenames.has(r._id)" @change="toggleAutoLinkRename(r._id)" />
                      <span class="al-item__text">
                        <span class="al-item__from">{{ r.currentName }}</span>
                        <span class="al-item__arrow">→</span>
                        <strong>{{ r.suggestedName }}</strong>
                      </span>
                    </label>
                  </li>
                </ul>
              </template>

              <!-- Remove bad hotspots -->
              <template v-if="autoLinkDeletions.length">
                <p class="al-section-label">Remove incorrect hotspots</p>
                <ul class="al-list">
                  <li v-for="d in autoLinkDeletions" :key="d._id" class="al-item al-item--danger">
                    <label class="al-item__label">
                      <input type="checkbox" class="al-checkbox" :checked="autoLinkSelectedDeletions.has(d._id)" @change="toggleAutoLinkDeletion(d._id)" />
                      <span class="al-item__text">
                        <span class="al-item__from">{{ d.sceneName }}</span>
                        <span class="al-item__arrow">·</span>
                        <span>{{ d.label }}</span>
                        <span class="al-item__badge al-item__badge--remove">{{ d.type === 'scene_link' ? 'nav' : d.type }}</span>
                      </span>
                    </label>
                  </li>
                </ul>
              </template>

              <!-- Fix existing hotspots -->
              <template v-if="autoLinkFixes.length">
                <p class="al-section-label">Fix existing hotspots</p>
                <ul class="al-list">
                  <li v-for="f in autoLinkFixes" :key="f._id" class="al-item">
                    <label class="al-item__label">
                      <input type="checkbox" class="al-checkbox" :checked="autoLinkSelectedFixes.has(f._id)" @change="toggleAutoLinkFix(f._id)" />
                      <span class="al-item__text">
                        <span class="al-item__from">{{ f.sceneName }}</span>
                        <span class="al-item__arrow">·</span>
                        <span>{{ f.label }}</span>
                        <template v-if="f.newLabel">
                          <span class="al-item__arrow">→</span>
                          <strong>{{ f.newLabel }}</strong>
                        </template>
                        <span v-if="f.moveDeg" class="al-item__detail">Re-centre ({{ f.moveDeg }}° off)</span>
                      </span>
                    </label>
                  </li>
                </ul>
              </template>

              <!-- Scene settings -->
              <template v-if="autoLinkSceneSettings.length">
                <p class="al-section-label">Scene settings</p>
                <ul class="al-list">
                  <li v-for="c in autoLinkSceneSettings" :key="c._id" class="al-item">
                    <label class="al-item__label">
                      <input type="checkbox" class="al-checkbox" :checked="autoLinkSelectedSettings.has(c._id)" @change="toggleAutoLinkSetting(c._id)" />
                      <span class="al-item__text">
                        <strong>{{ c.sceneName }}</strong>
                        <span v-if="c.initialYawDeg != null" class="al-item__detail">Opens facing its best side ({{ c.initialYawDeg > 0 ? '+' : '' }}{{ c.initialYawDeg }}°)</span>
                        <span v-if="c.group" class="al-item__detail">Category: {{ c.group }}</span>
                      </span>
                    </label>
                  </li>
                </ul>
              </template>

              <!-- Floor plan: what could not be linked, and how to fix it -->
              <div v-if="autoLinkPlanNotes && (autoLinkPlanNotes.unpinned.length || autoLinkPlanNotes.noDirection.length || autoLinkPlanNotes.loneFloors.length)" class="al-notes">
                <p v-if="autoLinkPlanNotes.noDirection.length">
                  <strong>Set the facing direction</strong> on the floor plan for:
                  {{ autoLinkPlanNotes.noDirection.map(s => s.name).join(', ') }}.
                  Their arrows need it; other scenes can still link to them.
                </p>
                <p v-if="autoLinkPlanNotes.unpinned.length">
                  <strong>Not on the floor plan:</strong>
                  {{ autoLinkPlanNotes.unpinned.map(s => s.name).join(', ') }}.
                  Pin them in the Floor plan panel, or link them by hand.
                </p>
                <p v-if="autoLinkPlanNotes.loneFloors.length">
                  <strong>Only one scene on</strong> {{ autoLinkPlanNotes.loneFloors.join(', ') }} — pin at least two to link them.
                </p>
                <p class="al-notes__sub">Stairs, lifts and car interiors are not linked from the plan. Use a Move hotspot (Floor up / Floor down) or a "See interior" badge.</p>
              </div>

              <!-- Navigation hotspots -->
              <template v-if="autoLinkSuggestions.length">
                <p class="al-section-label">Add navigation hotspots</p>
                <p class="al-review-note">
                  Strong links are selected. Review uncertain links before applying. Manual rows need placement in the panorama and cannot be applied here.
                </p>
                <ul class="al-list">
                  <li v-for="s in autoLinkSuggestions" :key="s._id" class="al-item">
                    <label class="al-item__label">
                      <input
                        type="checkbox"
                        class="al-checkbox"
                        :checked="autoLinkSelected.has(s._id)"
                        :disabled="s.reviewLevel === 'manual'"
                        @change="toggleAutoLinkSuggestion(s._id)"
                      />
                      <span class="al-item__text">
                        <span class="al-item__from">{{ s.fromSceneName }}</span>
                        <span class="al-item__arrow">→</span>
                        <strong>{{ s.toSceneName }}</strong>
                        <span
                          class="al-item__badge"
                          :class="`al-item__badge--${s.reviewLevel || 'review'}`"
                        >
                          {{ s.reviewLevel === 'ready' ? `Ready ${Math.round((s.confidence || 0) * 100)}%` : s.reviewLevel === 'manual' ? 'Place manually' : s.confidence != null ? `Review ${Math.round(s.confidence * 100)}%` : 'Review' }}
                        </span>
                        <span class="al-item__detail">{{ s.doorwayDescription }}<template v-if="s.scale && s.scale !== 1"> · size ×{{ s.scale }}</template></span>
                      </span>
                    </label>
                  </li>
                </ul>
              </template>

              <!-- Info hotspots -->
              <template v-if="autoLinkInfoHotspots.length">
                <p class="al-section-label">Add info labels</p>
                <ul class="al-list">
                  <li v-for="h in autoLinkInfoHotspots" :key="h._id" class="al-item">
                    <label class="al-item__label">
                      <input type="checkbox" class="al-checkbox" :checked="autoLinkSelectedInfo.has(h._id)" @change="toggleAutoLinkInfo(h._id)" />
                      <span class="al-item__text">
                        <span class="al-item__from">{{ h.sceneName }}</span>
                        <span class="al-item__arrow">·</span>
                        <strong>{{ h.label }}</strong>
                        <span class="al-item__badge">{{ h.category }}</span>
                        <span class="al-item__detail">{{ h.description }}</span>
                      </span>
                    </label>
                  </li>
                </ul>
              </template>

              <p v-if="!autoLinkRenames.length && !autoLinkDeletions.length && !autoLinkFixes.length && !autoLinkSceneSettings.length && !autoLinkSuggestions.length && !autoLinkInfoHotspots.length" class="al-empty">
                {{ autoLinkPlanNotes ? 'Nothing new to link — every pinned scene already points at its neighbours.' : 'Everything looks good — no changes needed.' }}
              </p>

              <div class="al-actions">
                <button class="al-btn al-btn--secondary" @click="closeAutoLink">Close</button>
                <button
                  class="al-btn al-btn--primary"
                  :disabled="autoLinkApplying || !autoLinkHasSelections()"
                  @click="handleAutoLinkApply"
                >
                  <span v-if="autoLinkApplying" class="al-spinner al-spinner--sm" />
                  <template v-else>Apply selected</template>
                </button>
              </div>
            </div>

          </div>
        </div>
      </Transition>
    </Teleport>

  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount, watch, nextTick, reactive, markRaw } from 'vue'
import { navigateTo } from '#imports'
import { usePlanStore } from '~/stores/plan'
import { useApiFetch } from '~/composables/useApiFetch'
import { type EditorHotspot, mapDbHotspot, mapDbHotspots } from '~/features/editor/mappers'
import { draftProblem } from '~/features/editor/hotspotTypeSwitch'
import { createSerialWrites, createWriteTracker, mergeById } from '~/shared/utils/editorWrites'
import { resolveStartView } from '~/domain/scene'
import {
  BACK_ITEM_ID, CATEGORY_SUGGESTIONS, GROUP_ITEM_PREFIX, buildDockEntries, groupOf, inDockOrder, normalizeGroup,
  type GroupableScene,
} from '~/shared/utils/sceneGroups'
import { useEditorStore } from '~/features/editor/store/useEditorStore'
import ViewerCanvas from '~/features/editor/components/ViewerCanvas.vue'
import TripodCoverSection from '~/features/editor/components/TripodCoverSection.vue'
import { createEditorHistory } from '~/features/editor/history/editorHistory'
import { setSpotlightHighlights } from '~/shared/spotlight'
import { highlightsByScene } from '~/shared/spotlight/fromHotspot'
import { insideLimit, sceneLimitOf, yawWidth, type SceneLimit } from '~/shared/focus/sceneLimits'
import { useEditorUndo } from '~/features/editor/composables/useEditorUndo'
import { hasOwnStartView, dockStartsOpen, introStyle, exploreOnlySceneIds, guidedOnlySceneIds, sceneAudience, startSceneId, withSceneAudience, type DockStart, type SceneAudience, viewerOptionsOf } from '~/shared/utils/viewerOptions'
import SidebarStudio from '~/features/editor/components/SidebarStudio.vue'
import TourSidebar from '~/components/viewer/TourSidebar.vue'
import { cloneDefaultSidebar, normalizeSidebarConfig, sidebarConfigOf, type SidebarConfig, type SidebarSceneInput } from '~/shared/utils/sidebarConfig'
import SpotlightsSection from '~/features/editor/components/SpotlightsSection.vue'
import { useEditorSpotlights } from '~/features/editor/composables/useEditorSpotlights'
import { resolveNadirCover, type NadirCoverSettings } from '~/shared/utils/viewerAdapters/nadirCover'
import TopBar from '~/features/editor/components/TopBar.vue'
import LeftToolbar from '~/features/editor/components/LeftToolbar.vue'
import SceneDock from '~/features/editor/components/SceneDock.vue'
import ManageScenesSheet from '~/features/editor/components/ManageScenesSheet.vue'
import { edgeState, orderWithEdge } from '~/features/editor/dockOrder'
import { interiorScenes, sceneFolders } from '~/shared/utils/interiorLinks'
import GlassDock from '~/components/ui/GlassDock.vue'
import { useSceneUpload } from '~/features/editor/composables/useSceneUpload'
import { useEditorRealtime } from '~/features/editor/composables/useEditorRealtime'
import { useEditorUpload, isLocalSceneId, type SceneUploadState } from '~/features/editor/composables/useEditorUpload'
import { useHotspotEditor } from '~/features/editor/composables/useHotspotEditor'
import { useEditorPublish } from '~/features/editor/composables/useEditorPublish'
import { useAutoLink } from '~/features/editor/composables/useAutoLink'
import { useAiAssistant, type AiProposal, type PanoramaQualityLook } from '~/features/editor/composables/useAiAssistant'
import AiAssistantPanel from '~/features/editor/components/AiAssistantPanel.vue'
import AreaSelectOverlay from '~/features/editor/components/AreaSelectOverlay.vue'
import RetouchStudio from '~/features/editor/components/RetouchStudio.vue'
import LightStudio from '~/features/editor/components/LightStudio.vue'
import { useLight } from '~/features/editor/composables/useLight'
import BlurStudio from '~/features/editor/components/BlurStudio.vue'
import { useBlur } from '~/features/editor/composables/useBlur'
import { usePhotoSaves, type PhotoSave } from '~/features/editor/composables/usePhotoSaves'
import { useRetouch } from '~/features/editor/composables/useRetouch'
import HotspotPanel from '~/features/editor/components/HotspotPanel.vue'
import HotspotTypePicker from '~/features/editor/components/HotspotTypePicker.vue'
import HotspotQuickEditor from '~/features/editor/components/HotspotQuickEditor.vue'
import { toast } from 'vue-sonner'
import SceneProgressToast, { type SceneProgressState } from '~/features/editor/components/SceneProgressToast.vue'

const editorStore = useEditorStore()
const analytics = useAnalytics()

const props = defineProps<{
  spaceId: string
  /** A car's interior step: the car editor page shows one top bar for all its steps. */
  hideTopBar?: boolean
}>()

const { apiFetch } = useApiFetch()
const planStore = usePlanStore()

const {
  localUploads,
  uploadFile,
} = useSceneUpload(props.spaceId)

const space = ref<any>(null)
const placeholderPanoramaUrl = 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="800" viewBox="0 0 1600 800"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="%23111627"/><stop offset="55%" stop-color="%231f2a44"/><stop offset="100%" stop-color="%232a4365"/></linearGradient></defs><rect width="1600" height="800" fill="url(%23g)"/><circle cx="1220" cy="230" r="180" fill="rgba(255,255,255,0.08)"/><circle cx="360" cy="600" r="260" fill="rgba(255,255,255,0.06)"/><g fill="none" stroke="rgba(255,255,255,0.35)"><path d="M0 540h1600"/><path d="M0 480h1600"/></g><text x="120" y="170" fill="rgba(255,255,255,0.88)" font-family="Arial" font-size="48" font-weight="700">Viewora 360 Tour Preview</text><text x="120" y="235" fill="rgba(255,255,255,0.7)" font-family="Arial" font-size="28">Upload your panorama to replace this placeholder instantly.</text></svg>'
const scenes = ref<any[]>([])
const selectedSceneId = ref('')
const dockCollapsed = ref(false)
const hotspotsByScene = ref<Record<string, EditorHotspot[]>>({})
// Saves still in flight (and just landed): reloads keep the on-screen copy of
// those items, and realtime echoes of them don't trigger a reload at all.
const writes = createWriteTracker()
// One request at a time per item, so quick successive saves land in order.
const serial = createSerialWrites()
// Scene fields the editor writes. A reload that raced one of those writes keeps
// these from the local copy and takes everything else (status, tiles…) from the server.
const SCENE_EDIT_FIELDS = ['name', 'group_name', 'order_index', 'initial_yaw', 'initial_pitch', 'position_x', 'position_y', 'floor_plan_id', 'plan_x', 'plan_y', 'north_offset'] as const
function keepLocalSceneEdits(server: any, local: any) {
  const out = { ...server }
  for (const f of SCENE_EDIT_FIELDS) if (f in local) out[f] = local[f]
  return out
}
// Scenes removed on screen whose DELETE hasn't been confirmed yet.
const deletingSceneIds = ref(new Set<string>())
const inlineEditMode = computed({
  get: () => editorStore.mode === 'hotspot',
  set: (val: boolean) => editorStore.setMode(val ? 'hotspot' : 'view'),
})

const {
  pendingScenePreviewById,
  localPanoramaUrlById,
  sceneUploadStateById,
  canvasFileInput,
  addSceneFileInput,
  backendSceneStatusToUploadState,
  sceneHasRenderableImage,
  scenePreviewUrl,
  replacePendingScenePreviewMap,
  deleteLocalPanoramaUrl,
  revokeAllLocalPanoramaUrls,
  createOptimisticLocalScene,
  removeOptimisticLocalScene,
  setSceneUploadState,
  removeSceneUploadState,
  mapSceneLinkTargets,
  createSceneWithPanorama,
  handlePanoramaUpload,
  handleViewerCanvasUpload,
  handleAddSceneFileChange,
  enqueuePanoramaFiles,
  hydrateRecoverySnapshot,
} = useEditorUpload(
  props.spaceId,
  uploadFile,
  scenes,
  selectedSceneId,
  hotspotsByScene,
  showToast,
  fetchScenes,
  inlineEditMode,
)

// Car interiors (scenes behind a "See interior" badge): one folder per car,
// named from its badge — the same rule the public viewer's dock uses
// (PsvViewer.vue), so the editor shows what visitors will see. A category set
// by hand still wins.
const interiorHome = computed(() => interiorScenes(hotspotsByScene.value))
// Each car is its own folder: two cars both named "Toyota RAV4" show as
// "Toyota RAV4" and "Toyota RAV4 (2)" (sceneFolders, shared with the viewer).
const sceneFolderOf = computed(() => sceneFolders(
  scenes.value.slice().sort((a, b) => Number(a.order_index || 0) - Number(b.order_index || 0)) as any[],
  interiorHome.value,
))

/** The folder a scene shows under, as the dock and the viewer show it ('' = none). */
function effectiveGroup(s: { id: string } | null | undefined): string {
  return (s && sceneFolderOf.value[s.id]) || ''
}

/** The interior views of the car `id` is in (tour order); [] when it isn't inside a car. */
function carSceneIds(id: string): string[] {
  const entry = interiorHome.value[id]?.entrySceneId
  return entry ? orderedSceneIds().filter(x => interiorHome.value[x]?.entrySceneId === entry) : []
}

const sceneChips = computed(() => {
  if (!scenes.value.length) return []

  const sorted = scenes.value
    .slice()
    .sort((a, b) => {
      const orderDiff = Number(a.order_index || 0) - Number(b.order_index || 0)
      if (orderDiff !== 0) return orderDiff
      return String(a.id || '').localeCompare(String(b.id || ''))
    })

  // BFS reachability: find ready scenes unreachable via nav arrows from the first ready scene.
  const readyIds = sorted
    .filter(s => (sceneUploadStateById.value[s.id] || backendSceneStatusToUploadState(s.status)) === 'ready')
    .map(s => s.id)

  const isolatedIds = new Set<string>()
  if (readyIds.length >= 2) {
    const reachable = new Set<string>([readyIds[0]])
    const queue = [readyIds[0]]
    while (queue.length) {
      const cur = queue.shift()!
      for (const h of (hotspotsByScene.value[cur] ?? [])) {
        if (h.type === 'scene_link' && h.targetSceneId && !reachable.has(h.targetSceneId)) {
          reachable.add(h.targetSceneId)
          queue.push(h.targetSceneId)
        }
      }
    }
    for (const id of readyIds) {
      if (!reachable.has(id)) isolatedIds.add(id)
    }
  }

  // Dead-end scenes: ready, but no scene-link hotspot to leave from — mirrors
  // the "no way to leave" publish warning in useEditorPublish.ts.
  const deadEndIds = new Set<string>()
  if (readyIds.length >= 2) {
    for (const id of readyIds) {
      if (!(hotspotsByScene.value[id] ?? []).some(h => h.type === 'scene_link')) deadEndIds.add(id)
    }
  }

  return sorted.map((s, idx) => {
    const state: SceneUploadState = sceneUploadStateById.value[s.id] || backendSceneStatusToUploadState(s.status)
    let badge: 'loading' | 'failed' | 'warn' | null = state === 'failed' ? 'failed' : state === 'ready' ? null : 'loading'
    let warnReason: string | null = null
    if (isolatedIds.has(s.id)) {
      badge = 'warn'
      warnReason = 'Unreachable from the start — add a link to this room'
    } else if (deadEndIds.has(s.id)) {
      badge = 'warn'
      warnReason = 'No way to leave this room — add an arrow to another scene'
    }
    const group = effectiveGroup(s as any) || null
    return {
      id: s.id,
      label: group ? `${group} · ${s.name || `Scene ${idx + 1}`}` : (s.name || `Scene ${idx + 1}`),
      group,
      name: s.name || `Scene ${idx + 1}`,
      ready: state === 'ready',
      badge,
      warnReason,
      imageUrl: scenePreviewUrl(s),
      guidedOnly: guidedOnlyIds.value.has(s.id),
      exploreOnly: exploreOnlyIds.value.has(s.id),
    }
  })
})

// ── Undo / Redo (features/editor/history) ──
const history = createEditorHistory()
let liveHotspotIdFn = (id: string) => id
let isDraftHotspotFn = (_h: EditorHotspot) => false
const undo = useEditorUndo({
  history, apiFetch, spaceId: props.spaceId, hotspotsByScene, scenes, writes, serial,
  liveHotspotId: id => liveHotspotIdFn(id),
  isDraftHotspot: h => isDraftHotspotFn(h),
  viewerOptions: () => viewerOptionsOf(space.value),
  setViewerOptionsLocal: (o) => {
    if (!space.value) return
    const s0 = space.value.property_360_settings?.[0] ?? {}
    space.value = { ...space.value, property_360_settings: [{ ...s0, viewer_options: o }] }
  },
  reorderScenes: ids => handleReorderScenesRaw(ids),
})

const {
  setDoorArrival,
  editDraft,
  savingHotspot,
  addingHotspot,
  deletingHotspot,
  quickEditHotspotId,
  quickEditScreenPos,
  repositioningHotspotId,
  hotspotDraftType,
  showTypePicker,
  isTracing,
  traceMode,
  tracePoints,
  traceClosable,
  traceCanFinish,
  redrawPlotId,
  splitPlotIntoGrid,
  hotspotDraftKind,
  deleteCandidate,
  activeSceneHotspots,
  hotspotCount,
  activeSceneHotspotsWithPreview,
  otherScenesForHotspot,
  startTracing,
  startPlotDrawing,
  cancelTracing,
  undoTracePoint,
  removeTracePoint,
  moveTracePoint,
  insertTracePoint,
  reorderHighlights,
  setHighlightHidden,
  finishPlotDrawing,
  handleUpdateTrace,
  placeHotspotDirect,
  placeLandMarker,
  onOpenTypePicker,
  onTypePicked,
  onCancelPlacement,
  onQuickEditCancel,
  handleViewerAddHotspot,
  onQuickEditDone,
  onQuickEditMore,
  handleHotspotEdit,
  deleteHotspot,
  handleHotspotReposition,
  handleHotspotDragDrop,
  selectHotspot,
  patchHotspotDraft,
  changeHotspotType,
  closeHotspotPanel,
  confirmDeleteHotspot,
  saveHotspotEdit,
  copiedStyle,
  styleTargetsInScene,
  copyHotspotStyle,
  pasteHotspotStyle,
  pasteStyleToScene,
  pasteStyleToDraft,
  copyStyleFrom,
  pasteStyleOnto,
  pasteStyleToTour,
  pastingToTour,
  liveId: liveHotspotId,
  isDraftHotspot,
  roomHints,
} = useHotspotEditor(
  apiFetch,
  editorStore,
  inlineEditMode,
  selectedSceneId,
  hotspotsByScene,
  sceneChips,
  showToast,
  fetchHotspots,
  writes,
  serial,
  undo.capture,
  () => ({ scenes: scenes.value as any[], plans: editorFloorPlans.value }),
)
liveHotspotIdFn = liveHotspotId
isDraftHotspotFn = isDraftHotspot

// Floor plans' sizes, so an automatic arrow back can aim from pin to pin.
// Optional: a tour without plans (or a failed load) falls back to other cues.
const editorFloorPlans = ref<{ id: string; width?: number | null; height?: number | null }[]>([])
onMounted(async () => {
  try {
    const res: any = await apiFetch(`/spaces/${props.spaceId}/floor-plans`)
    const list: any[] = res?.floor_plans ?? res?.data?.floor_plans ?? []
    editorFloorPlans.value = list.filter(f => f?.id).map(f => ({ id: f.id, width: f.width ?? null, height: f.height ?? null }))
  } catch { /* no plans */ }
})

// Scene and tour actions that can be undone (hotspot ones are wrapped in useHotspotEditor).
const saveStartView = undo.capture('Start view', saveStartViewRaw)
const setAudience = undo.capture('Where the scene shows', setAudienceRaw)
const setStartScene = undo.capture('Start scene', setStartSceneRaw)
const saveDockSetting = undo.capture('Arrival settings', saveDockSettingRaw)
const saveSidebar = undo.capture('Sidebar', saveSidebarRaw)
const saveRenameScene = undo.capture('Rename scene', saveRenameSceneRaw)
const patchCategory = undo.capture('Category', patchCategoryRaw)
const handleCombineScenes = undo.capture('Category', handleCombineScenesRaw)
const saveCategoryName = undo.capture('Category name', saveCategoryNameRaw)
const handleReorderScenes = undo.capture('Scene order', handleReorderScenesRaw)
const handleAutoLinkApply = undo.capture('AI edits', handleAutoLinkApplyRaw)

async function runUndo() {
  await settleSidebar()
  if (!history.canUndo.value) return
  const label = history.undoLabel.value
  try {
    await history.undo()
    showToast(`Undone: ${label}`)
  } catch (e: any) {
    showToast(e?.data?.statusMessage || e?.message || `Could not undo: ${label}`, 'error')
    void fetchScenes()
  }
}
async function runRedo() {
  await settleSidebar()
  if (!history.canRedo.value) return
  const label = history.redoLabel.value
  try {
    await history.redo()
    showToast(`Redone: ${label}`)
  } catch (e: any) {
    showToast(e?.data?.statusMessage || e?.message || `Could not redo: ${label}`, 'error')
    void fetchScenes()
  }
}

// Highlights (object / area hotspots) open as spotlights when not editing, as visitors see them.
watch(hotspotsByScene, (v) => setSpotlightHighlights(highlightsByScene(v)), { immediate: true, deep: true })
onBeforeUnmount(() => setSpotlightHighlights({}))

const viewerCanvasRef = ref<InstanceType<typeof ViewerCanvas> | null>(null)

const {
  publishing,
  showSettingsPanel,
  settingsDraft,
  settingsSaving,
  showShareModal,
  handleTogglePublish,
  saveSettings,
} = useEditorPublish(
  props.spaceId,
  apiFetch,
  space,
  scenes,
  hotspotsByScene,
  sceneUploadStateById,
  backendSceneStatusToUploadState,
  fetchHotspots,
  showToast,
  editorStore,
  // Apply settings to the live viewer immediately after a successful save
  (settings) => viewerCanvasRef.value?.refreshSettings(settings),
)

// ── Tripod cover (logo under the camera, every scene) ─────────────────────────
// Edited as a draft in the settings panel: the viewer previews the draft while
// the panel is open, and Save keeps it. Its own request, so the view settings
// still save on a database where migration-nadir-cover.sql hasn't run yet.
const savedNadirCover = computed<NadirCoverSettings | null>(() => space.value?.property_360_settings?.[0]?.nadir_cover ?? null)
const nadirDraft = ref<NadirCoverSettings | null>(null)
/** The panel steps aside (no dimming, panel on the right) so the floor can be seen. */
const nadirPeek = ref(false)
/** Scenes the cover can be placed on: saved ones (an uploading scene has no id the server knows yet), dock order. */
// Object Spotlights: loaded with the tour so the viewer shows them; listed in the settings panel.
const editorSpotlights = useEditorSpotlights(() => props.spaceId, { rings: true })

const nadirScenes = computed(() => scenes.value
  .filter((sc: any) => sc?.id && !isLocalSceneId(sc.id))
  .slice()
  .sort((a: any, b: any) => (a.order_index ?? 0) - (b.order_index ?? 0))
  .map((sc: any) => ({ id: sc.id as string, name: (sc.name as string) || 'Untitled scene', thumb: (sc.thumbnail_url as string) || null })))
const liveNadirCover = computed(() => (showSettingsPanel.value ? nadirDraft.value : savedNadirCover.value))

watch(showSettingsPanel, (open) => {
  nadirPeek.value = false
  if (open) nadirDraft.value = savedNadirCover.value ? JSON.parse(JSON.stringify(savedNadirCover.value)) : null
})

function lookAtTripod() {
  nadirPeek.value = true
  viewerCanvasRef.value?.refreshSettings({ pitch: -90 })
}

let nadirSaveQueue: Promise<unknown> = Promise.resolve()
function saveNadirCover() {
  const next = nadirDraft.value ? JSON.parse(JSON.stringify(nadirDraft.value)) as NadirCoverSettings : null
  if (next) {
    // Only ids of scenes that still exist (and are saved): deleted or uploading ones are dropped.
    const known = new Set(nadirScenes.value.map(sc => sc.id))
    next.scene_ids = (next.scene_ids ?? []).filter(id => known.has(id))
    next.hidden_scene_ids = next.hidden_scene_ids.filter(id => known.has(id))
    next.mode = next.mode === 'some' ? 'some' : 'all'
  }
  const prev = savedNadirCover.value
  if (JSON.stringify(next) === JSON.stringify(prev)) return
  const setLocal = (v: NadirCoverSettings | null) => {
    if (!space.value) return
    const s0 = space.value.property_360_settings?.[0] ?? {}
    space.value = { ...space.value, property_360_settings: [{ ...s0, nadir_cover: v }] }
  }
  setLocal(next)
  const request = nadirSaveQueue.then(() => apiFetch(`/spaces/${props.spaceId}/settings`, { method: 'PATCH', body: { nadir_cover: next } }))
  nadirSaveQueue = request.catch(() => {})
  request.catch((e: any) => {
    // Only roll back if nothing newer was saved meanwhile.
    if (JSON.stringify(savedNadirCover.value) === JSON.stringify(next)) setLocal(prev)
    showToast(e?.data?.statusMessage || 'Failed to save the tripod cover', 'error')
  })
}

// ── Scene dock on arrival (viewer_options.dock) ──────────────────────────────
// Own request too: on a database without migration-viewer-options.sql only this fails.
const savedDock = computed<DockStart>(() => dockStartsOpen(space.value) ? 'open' : 'closed')
const dockDraft = ref<DockStart>('closed')
// Opening animation (viewer_options.intro): off unless the owner turns it on.
const savedIntro = computed(() => introStyle(space.value) === 'planet')
const introDraft = ref(false)
watch(showSettingsPanel, (open) => { if (open) { dockDraft.value = savedDock.value; introDraft.value = savedIntro.value } })

// Dock and opening animation go in one request, so two saves can't overwrite each other.
function saveDockSettingRaw() {
  const next = { dock: dockDraft.value, intro: introDraft.value ? 'planet' as const : undefined }
  const prev = { dock: savedDock.value, intro: savedIntro.value ? 'planet' as const : undefined }
  if (next.dock === prev.dock && next.intro === prev.intro) return
  const setLocal = (o: { dock: DockStart; intro: 'planet' | undefined }) => {
    if (!space.value) return
    const s0 = space.value.property_360_settings?.[0] ?? {}
    const vo = { ...(s0.viewer_options ?? {}), dock: o.dock, intro: o.intro }
    if (!o.intro) delete vo.intro
    space.value = { ...space.value, property_360_settings: [{ ...s0, viewer_options: vo }] }
  }
  setLocal(next)
  apiFetch(`/spaces/${props.spaceId}/settings`, { method: 'PATCH', body: { viewer_options: viewerOptionsOf(space.value) } })
    .catch((e: any) => {
      if (savedDock.value === next.dock && (introStyle(space.value) === 'planet') === !!next.intro) setLocal(prev)
      showToast(e?.data?.statusMessage || 'Failed to save the arrival settings', 'error')
    })
}

// ── Branded sidebar (viewer_options.sidebar) ─────────────────────────────────
// Saves by itself shortly after the last change, so a drag along a slider is
// one save and one undo step.
const SIDEBAR_SAVE_MS = 700
const sidebarPanelOpen = ref(false)
const savedSidebar = computed(() => sidebarConfigOf(space.value))
const sidebarDraft = ref<SidebarConfig>(cloneDefaultSidebar())
const sidebarSaving = ref(false)
let sidebarTimer: ReturnType<typeof setTimeout> | null = null
let sidebarQueue: Promise<void> = Promise.resolve()

/** Scenes as an exploring visitor's sidebar lists them (PsvViewer's sidebarScenes). */
const sidebarScenes = computed<SidebarSceneInput[]>(() => scenes.value
  .filter((sc: any) => sc?.id && !isLocalSceneId(sc.id) && !guidedOnlyIds.value.has(sc.id))
  .slice()
  .sort((a: any, b: any) => Number(a.order_index || 0) - Number(b.order_index || 0) || String(a.id).localeCompare(String(b.id)))
  .map((sc: any, i: number) => ({
    id: sc.id, name: (sc.name || '').trim() || `View ${i + 1}`, group: (sc.group_name || '').trim() || null,
    thumb: sc.thumbnail_url || null, floorId: sc.floor_plan_id || null,
  })))
const shownSidebar = computed(() => {
  const c = isPreviewMode.value ? savedSidebar.value : sidebarPanelOpen.value ? sidebarDraft.value : null
  return c?.enabled ? c : null
})

// Undo, or a reload: show what's saved. Not while the owner is changing it.
watch(() => JSON.stringify(savedSidebar.value), (saved) => {
  if (sidebarTimer || JSON.stringify(normalizeSidebarConfig(sidebarDraft.value)) === saved) return
  sidebarDraft.value = savedSidebar.value ?? cloneDefaultSidebar()
}, { immediate: true })

function toggleSidebarPanel() {
  if (sidebarPanelOpen.value) { sidebarPanelOpen.value = false; return }
  closeHotspotPanel()
  showSettingsPanel.value = false
  aiAssistant.close()
  sidebarPanelOpen.value = true
}
function updateSidebar(next: SidebarConfig) {
  sidebarDraft.value = next
  if (sidebarTimer) clearTimeout(sidebarTimer)
  sidebarTimer = setTimeout(flushSidebar, SIDEBAR_SAVE_MS)
}
function flushSidebar() {
  if (!sidebarTimer) return
  clearTimeout(sidebarTimer)
  sidebarTimer = null
  saveSidebar(normalizeSidebarConfig(sidebarDraft.value))
}
/** Before undo / redo: the last change is saved and recorded first. */
async function settleSidebar() {
  flushSidebar()
  await sidebarQueue
  await nextTick()
}
function saveSidebarRaw(next: SidebarConfig) {
  const prev = savedSidebar.value
  if (JSON.stringify(prev) === JSON.stringify(next)) return
  const setLocal = (sidebar: SidebarConfig | null) => {
    if (!space.value) return
    const s0 = space.value.property_360_settings?.[0] ?? {}
    const vo = { ...(s0.viewer_options ?? {}), sidebar }
    if (!sidebar) delete vo.sidebar
    space.value = { ...space.value, property_360_settings: [{ ...s0, viewer_options: vo }] }
  }
  setLocal(next)
  sidebarSaving.value = true
  // One at a time, each sending the options as they are by then.
  const mine: Promise<void> = sidebarQueue
    .then(() => apiFetch(`/spaces/${props.spaceId}/settings`, { method: 'PATCH', body: { viewer_options: viewerOptionsOf(space.value) } }))
    .then(() => {}, (e: any) => {
      // Only roll back if nothing newer was changed meanwhile.
      if (!sidebarTimer && JSON.stringify(savedSidebar.value) === JSON.stringify(next)) setLocal(prev)
      showToast(e?.data?.statusMessage || 'Failed to save the sidebar', 'error')
    })
    .finally(() => { if (sidebarQueue === mine) sidebarSaving.value = false })
  sidebarQueue = mine
}
onBeforeUnmount(() => flushSidebar())

function saveViewerSettings() {
  // Before saveSettings(): it closes the panel and keeps the settings row as it is then.
  saveNadirCover()
  saveDockSetting()
  void saveSettings()
}

// ── AI Auto-link ──────────────────────────────────────────────────────────────
const {
  showModal: showAutoLinkModal,
  isAnalyzing: autoLinkAnalyzing,
  isApplying: autoLinkApplying,
  errorMsg: autoLinkError,
  progress: autoLinkProgress,
  suggestions: autoLinkSuggestions,
  infoHotspots: autoLinkInfoHotspots,
  hotspotDeletions: autoLinkDeletions,
  sceneRenames: autoLinkRenames,
  hotspotFixes: autoLinkFixes,
  sceneSettings: autoLinkSceneSettings,
  selectedSuggestions: autoLinkSelected,
  selectedInfoHotspots: autoLinkSelectedInfo,
  selectedDeletions: autoLinkSelectedDeletions,
  selectedRenames: autoLinkSelectedRenames,
  selectedFixes: autoLinkSelectedFixes,
  selectedSettings: autoLinkSelectedSettings,
  hasSelections: autoLinkHasSelections,
  progressPercent: autoLinkProgressPercent,
  failedScenes: autoLinkFailedScenes,
  open: openAutoLink,
  retryFailed: retryAutoLinkFailed,
  openFromFloorPlan: openAutoLinkFromPlan,
  floorPlanNotes: autoLinkPlanNotes,
  close: closeAutoLink,
  toggleSuggestion: toggleAutoLinkSuggestion,
  toggleInfoHotspot: toggleAutoLinkInfo,
  toggleDeletion: toggleAutoLinkDeletion,
  toggleRename: toggleAutoLinkRename,
  toggleFix: toggleAutoLinkFix,
  toggleSetting: toggleAutoLinkSetting,
  apply: applyAutoLink,
} = useAutoLink(props.spaceId)

// ── Shared AI write helpers (auto-link + assistant) ───────────────────────────
// Each one saves through the normal API, then patches local state so the
// viewer and panels update without a full reload.
async function aiCreateHotspot(sceneId: string, payload: object) {
  const data = await writes.track(`create:${sceneId}`, apiFetch(`/scenes/${sceneId}/hotspots`, { method: 'POST', body: payload })) as any
  if (data?.hotspot) {
    const mapped = mapDbHotspot(data.hotspot)
    writes.touch(mapped.id)
    hotspotsByScene.value = {
      ...hotspotsByScene.value,
      [sceneId]: (hotspotsByScene.value[sceneId] ?? []).some(h => h.id === mapped.id)
        ? (hotspotsByScene.value[sceneId] ?? []).map(h => h.id === mapped.id ? mapped : h)
        : [...(hotspotsByScene.value[sceneId] ?? []), mapped],
    }
  }
}

async function aiDeleteHotspot(hotspotId: string) {
  await writes.track(hotspotId, serial.run(hotspotId, () => apiFetch(`/hotspots/${hotspotId}`, { method: 'DELETE' })))
  for (const sceneId of Object.keys(hotspotsByScene.value)) {
    hotspotsByScene.value = {
      ...hotspotsByScene.value,
      [sceneId]: (hotspotsByScene.value[sceneId] ?? []).filter(h => h.id !== hotspotId),
    }
  }
}

async function aiUpdateHotspot(hotspotId: string, sceneId: string, body: object) {
  const data = await writes.track(hotspotId, serial.patch(hotspotId, body as Record<string, any>, b => apiFetch(`/hotspots/${hotspotId}`, { method: 'PATCH', body: b }))) as any
  if (data?.hotspot) {
    const mapped = mapDbHotspot(data.hotspot)
    hotspotsByScene.value = {
      ...hotspotsByScene.value,
      [sceneId]: (hotspotsByScene.value[sceneId] ?? []).map(h => h.id === hotspotId ? mapped : h),
    }
  }
}

// ── Per-scene start view ("Start facing here") ─────────────
// Saved in DEGREES on scenes.initial_yaw/pitch (domain/scene resolveStartView).
const savingStart = ref(false)
const activeSceneHasStart = computed(() =>
  Number(activeScene.value?.initial_yaw || 0) !== 0 || Number(activeScene.value?.initial_pitch || 0) !== 0)

async function saveStartViewRaw(sceneId: string, yawDeg: number, pitchDeg: number, okMsg: string) {
  const before = scenes.value.find(s => s.id === sceneId)
  const prev = { initial_yaw: before?.initial_yaw ?? 0, initial_pitch: before?.initial_pitch ?? 0 }
  const body = { initial_yaw: yawDeg, initial_pitch: pitchDeg }
  savingStart.value = true
  scenes.value = scenes.value.map(s => s.id === sceneId ? { ...s, ...body } : s)
  try {
    await writes.track(sceneId, serial.patch(`scene:${sceneId}`, body, b => apiFetch(`/scenes/${sceneId}`, { method: 'PATCH', body: b })))
    showToast(okMsg)
  } catch (e: any) {
    writes.forget(sceneId)
    scenes.value = scenes.value.map(s => s.id === sceneId ? { ...s, ...prev } : s)
    showToast(e?.data?.statusMessage || 'Could not save the start view', 'error')
  } finally {
    savingStart.value = false
  }
}

/** Highlight: where the camera lands when it opens (saved with the hotspot). */
function useHighlightView() {
  const v = viewerCanvasRef.value?.currentView() as { yaw: number; pitch: number; zoom?: number } | null
  if (!v) { showToast('Open a scene first', 'error'); return }
  patchHotspotDraft({ view: { yaw: v.yaw, pitch: v.pitch, zoom: Math.round(v.zoom ?? 50) } })
  showToast('View set. Save the highlight to keep it.')
}

// ── Door portal: which way visitors face once through ────────────────────────
// The door is saved, the editor opens the room it leads to, the owner turns to
// face the way visitors should arrive, and "Use this view" saves it on the door.
const arrivalPick = ref<{ sceneId: string; hotspotId: string; doorName: string; versions: boolean } | null>(null)

async function startArrivalPick() {
  const id = editorStore.selectedHotspotId
  const d = editDraft.value
  if (!id || d.type !== 'scene_link' || !d.targetSceneId) return
  const problem = draftProblem(d)
  if (problem) { showToast(problem, 'error'); return }
  saveHotspotEdit({ addBack: false })
  const doorName = scenes.value.find(s => s.id === d.targetSceneId)?.title || 'the next room'
  arrivalPick.value = { sceneId: selectedSceneId.value, hotspotId: id, doorName, versions: d.linkStyle === 'versions' }
  closeHotspotPanel()
  await selectScene(d.targetSceneId)
}

async function endArrivalPick() {
  const pick = arrivalPick.value
  arrivalPick.value = null
  if (!pick) return
  await selectScene(pick.sceneId)
  editorStore.setPanel('hotspots')
  selectHotspot(pick.hotspotId)
}

async function useArrivalView() {
  const pick = arrivalPick.value
  const v = viewerCanvasRef.value?.currentView() as { yaw: number; pitch: number; zoom?: number } | null
  if (!pick || !v) return
  const saved = setDoorArrival(pick.sceneId, pick.hotspotId, { yaw: v.yaw, pitch: v.pitch, zoom: Math.round(v.zoom ?? 50) })
  await endArrivalPick()
  const done = pick.versions ? 'Saved: visitors keep facing the same way when they switch' : 'Saved: visitors arrive through this door facing that way'
  showToast(saved ? done : 'That hotspot was removed, so nothing was saved', saved ? 'success' : 'error')
}

function cancelArrivalPick() {
  void endArrivalPick()
}

function setStartViewHere() {
  const id = activeScene.value?.id
  const view = viewerCanvasRef.value?.currentView()
  if (!id || !view) { showToast('Open a scene first', 'error'); return }
  const deg = (r: number) => Math.round((r * 180) / Math.PI)
  let yaw = deg(view.yaw)
  if (yaw > 180) yaw -= 360
  if (yaw < -180) yaw += 360
  let pitch = Math.max(-90, Math.min(90, deg(view.pitch)))
  // 0°/0° reads as "never set"; a 1° nudge keeps an exact straight-ahead choice saved.
  if (yaw === 0 && pitch === 0) pitch = -1
  void saveStartView(id, yaw, pitch, 'Saved: visitors face this way whenever they arrive in this scene')
}

// ── Which scene the tour opens on (viewer_options.start_scene_id) ─────────────
const savingStartScene = ref(false)
// Same order as the public viewer (order_index), so "the first scene" means the same thing there.
const startCandidates = computed(() => nadirScenes.value.map(sc => sc.id))
/** The owner's choice, if that scene still exists. */
const chosenStartSceneId = computed(() => {
  const id = viewerOptionsOf(space.value).start_scene_id
  return id && startCandidates.value.includes(id) ? id : null
})
const startSceneIdNow = computed(() => startSceneId(space.value, startCandidates.value.filter(id => !guidedOnlyIds.value.has(id))))
const activeSceneIsStart = computed(() => !!activeScene.value && activeScene.value.id === startSceneIdNow.value)
const startSceneName = computed(() =>
  (scenes.value.find((sc: any) => sc.id === startSceneIdNow.value) as any)?.name || 'the first scene')

// ── Guided visits only (viewer_options.guided_only_scene_ids) ───────────────
const savingGuidedOnly = ref(false)
const guidedOnlyIds = computed(() => guidedOnlySceneIds(space.value, startCandidates.value))
const exploreOnlyIds = computed(() => exploreOnlySceneIds(space.value, startCandidates.value))
const activeAudience = computed<SceneAudience>(() => activeScene.value ? sceneAudience(space.value, startCandidates.value, activeScene.value.id) : 'both')

const AUDIENCE_SAVED: Record<SceneAudience, string> = {
  both: 'Shows in guided visits and when exploring',
  guided: 'Guided visits only: hidden when visitors explore on their own',
  explore: 'Explore only: guided visits skip this scene',
}

async function setAudienceRaw(id: string, audience: SceneAudience) {
  if (savingGuidedOnly.value || sceneAudience(space.value, startCandidates.value, id) === audience) return
  const prev = viewerOptionsOf(space.value)
  const next: any = withSceneAudience(prev, id, audience)
  const setLocal = (o: any) => {
    if (!space.value) return
    const s0 = space.value.property_360_settings?.[0] ?? {}
    space.value = { ...space.value, property_360_settings: [{ ...s0, viewer_options: o }] }
  }
  setLocal(next)
  savingGuidedOnly.value = true
  try {
    await apiFetch(`/spaces/${props.spaceId}/settings`, { method: 'PATCH', body: { viewer_options: next } })
    showToast(AUDIENCE_SAVED[audience])
  } catch (e: any) {
    setLocal(prev)
    showToast(e?.data?.statusMessage || 'Failed to save who sees this scene', 'error')
  } finally {
    savingGuidedOnly.value = false
  }
}

// ── Viewing limits ──
const savingLimit = ref(false)
/** One side of a left/right pair set, waiting for the other. */
const limitPending = ref<{ sceneId: string; left?: number; right?: number } | null>(null)
const activeLimit = computed(() => sceneLimitOf(viewerOptionsOf(space.value), activeScene.value?.id))
const deg = (r: number) => Math.round((r * 180) / Math.PI)
const limitSummary = computed(() => {
  const id = activeScene.value?.id
  const p = limitPending.value?.sceneId === id ? limitPending.value : null
  if (p && (p.left === undefined) !== (p.right === undefined)) return p.left !== undefined ? 'Left edge set. Now turn to where the right edge goes and press "Right edge here".' : 'Right edge set. Now turn to where the left edge goes and press "Left edge here".'
  const l = activeLimit.value
  if (!l) return 'Visitors can look all the way round, up and down.'
  const parts: string[] = []
  if (l.yaw) parts.push(`${deg(yawWidth(l.yaw))}° of 360° side to side`)
  if (l.pitch) parts.push(`from ${deg(l.pitch[0])}° to ${deg(l.pitch[1])}° up and down`)
  const s = activeScene.value
  const startOut = s && hasOwnStartView(s) && !insideLimit({ yaw: Number(s.initial_yaw), pitch: Number(s.initial_pitch) }, l)
  return `Visitors can look ${parts.join(', ')}.${startOut ? ' The saved start view is outside this: they arrive at the nearest edge.' : ''}`
})

async function saveSceneLimitRaw(sceneId: string, limit: SceneLimit | null) {
  if (savingLimit.value) return
  const prev = viewerOptionsOf(space.value)
  const limits = { ...(prev.scene_limits ?? {}) }
  if (limit) limits[sceneId] = limit
  else delete limits[sceneId]
  const next: any = { ...prev, scene_limits: Object.keys(limits).length ? limits : undefined }
  if (!next.scene_limits) delete next.scene_limits
  const setLocal = (o: any) => {
    if (!space.value) return
    const s0 = space.value.property_360_settings?.[0] ?? {}
    space.value = { ...space.value, property_360_settings: [{ ...s0, viewer_options: o }] }
  }
  setLocal(next)
  savingLimit.value = true
  try {
    await apiFetch(`/spaces/${props.spaceId}/settings`, { method: 'PATCH', body: { viewer_options: next } })
    showToast(limit ? 'Saved. Check it with Preview.' : 'Visitors can look everywhere in this scene again')
  } catch (e: any) {
    setLocal(prev)
    showToast(e?.data?.statusMessage || 'Failed to save the viewing limits', 'error')
  } finally {
    savingLimit.value = false
  }
}
const saveSceneLimit = (sceneId: string, limit: SceneLimit | null) => undo.capture('Viewing limits', saveSceneLimitRaw)(sceneId, limit)

function setLimitEdge(edge: 'left' | 'right' | 'top' | 'bottom') {
  const scene = activeScene.value
  const v = viewerCanvasRef.value?.currentView() as null | { yaw: number; pitch: number; hFov?: number; vFov?: number }
  if (!scene || !v) { showToast('Open a scene first', 'error'); return }
  const h = v.hFov ?? Math.PI / 2, vf = v.vFov ?? Math.PI / 3
  const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
  const cur: SceneLimit = { ...(activeLimit.value ?? {}) }
  if (edge === 'top' || edge === 'bottom') {
    const lo = edge === 'bottom' ? Math.max(-Math.PI / 2, v.pitch - vf / 2) : (cur.pitch?.[0] ?? -Math.PI / 2)
    const hi = edge === 'top' ? Math.min(Math.PI / 2, v.pitch + vf / 2) : (cur.pitch?.[1] ?? Math.PI / 2)
    if (hi - lo < (15 * Math.PI) / 180) { showToast('That leaves almost nothing to look at. Tilt further, then try again.', 'error'); return }
    void saveSceneLimit(scene.id, { ...cur, pitch: [lo, hi] })
    return
  }
  const at = wrap(edge === 'left' ? v.yaw - h / 2 : v.yaw + h / 2)
  const p = limitPending.value?.sceneId === scene.id ? { ...limitPending.value } : { sceneId: scene.id, left: cur.yaw?.[0], right: cur.yaw?.[1] }
  p[edge] = at
  // A fresh pair starts when the other side was never set on this scene.
  if (p.left === undefined || p.right === undefined) { limitPending.value = p; return }
  if (yawWidth([p.left, p.right]) < (20 * Math.PI) / 180) { showToast('The left edge is right of the right edge, or too close. Turn and try again.', 'error'); limitPending.value = { sceneId: scene.id, [edge]: at }; return }
  limitPending.value = null
  void saveSceneLimit(scene.id, { ...cur, yaw: [p.left, p.right] })
}

function clearSceneLimit() {
  const scene = activeScene.value
  if (!scene) return
  limitPending.value = null
  if (activeLimit.value) void saveSceneLimit(scene.id, null)
}

async function setStartSceneRaw(id: string | null) {
  if (savingStartScene.value) return
  const prev = viewerOptionsOf(space.value)
  const next = { ...prev, start_scene_id: id }
  const setLocal = (o: any) => {
    if (!space.value) return
    const s0 = space.value.property_360_settings?.[0] ?? {}
    space.value = { ...space.value, property_360_settings: [{ ...s0, viewer_options: o }] }
  }
  setLocal(next)
  savingStartScene.value = true
  try {
    await apiFetch(`/spaces/${props.spaceId}/settings`, { method: 'PATCH', body: { viewer_options: next } })
    showToast(id ? 'Saved: the tour now opens on this scene' : 'The tour opens on the first scene again')
  } catch (e: any) {
    setLocal(prev)
    showToast(e?.data?.statusMessage || 'Failed to save the start scene', 'error')
  } finally {
    savingStartScene.value = false
  }
}

function clearStartView() {
  const id = activeScene.value?.id
  if (id) void saveStartView(id, 0, 0, 'Start view reset')
}

async function aiUpdateScene(sceneId: string, body: object) {
  await writes.track(sceneId, serial.patch(`scene:${sceneId}`, body as Record<string, any>, b => apiFetch(`/scenes/${sceneId}`, { method: 'PATCH', body: b })))
  scenes.value = scenes.value.map(s => s.id === sceneId ? { ...s, ...body } : s)
}

async function aiUpdateListing(body: object) {
  await apiFetch(`/spaces/${props.spaceId}`, { method: 'PATCH', body })
  space.value = { ...space.value, ...body }
}

async function handleAutoLinkApplyRaw() {
  const completed = await applyAutoLink(
    // rename callback
    async (sceneId, name) => {
      const prev = scenes.value.slice()
      scenes.value = scenes.value.map(s => s.id === sceneId ? { ...s, name } : s)
      try {
        await writes.track(sceneId, serial.patch(`scene:${sceneId}`, { name }, b => apiFetch(`/scenes/${sceneId}`, { method: 'PATCH', body: b })))
      } catch {
        writes.forget(sceneId)
        const before = prev.find(s => s.id === sceneId)
        if (before) scenes.value = scenes.value.map(s => s.id === sceneId ? { ...s, name: before.name } : s)
        throw new Error('Could not rename scene')
      }
    },
    aiCreateHotspot,
    aiDeleteHotspot,
    aiUpdateHotspot,
    aiUpdateScene,
  )
  showToast(
    completed ? 'Tour edited by AI!' : 'Some changes were applied. Review the remaining items and try again.',
    completed ? 'success' : 'error',
  )
}

// ── AI assistant ──────────────────────────────────────────────────────────────
const aiAssistant = useAiAssistant(props.spaceId)
const { isOpen: aiAssistantOpen, isDrawing: aiDrawing } = aiAssistant
// Scenes for "Match the look from…": which ones already have applied AI edits
const aiScenes = computed(() => scenes.value.map((s: any) => ({
  id: s.id as string, name: (s.name || '') as string, hasEdits: Boolean(s.original_raw_image_url),
})))

// ── Retouch (erase objects; our own engine) ─────────────────────────────────
const retouch = useRetouch()
// Show the Retouch button only once the server has the engine configured
onMounted(() => { retouch.loadStatus() })

async function startRetouch() {
  if (retouch.stage.value !== 'idle') { retouch.cancel(); return }
  if (!activeScene.value?.id || photoStillSaving(activeScene.value.id)) return
  if (light.stage.value !== 'idle') light.cancel()
  if (blur.stage.value !== 'idle') blur.cancel()
  aiAssistant.close()
  closeHotspotPanel()
  const reason = await retouch.start()
  if (reason) showToast(reason, 'error')
}

async function onRetouchArea(corners: { yaw: number; pitch: number }[]) {
  const sceneId = activeScene.value?.id
  if (!sceneId || retouch.stage.value !== 'picking') return
  await retouch.open(sceneId, corners)
}

// Light, Retouch and Blur faces save in the background; the edit shows at once.
const photoSaves = usePhotoSaves({
  waitForVariant: (sceneId, variant) => waitForSceneVariant(sceneId, variant),
  toast: (message, type) => showToast(message, type),
  canReopen: sceneId => activeScene.value?.id === sceneId && !editorStore.isModalOpen
    && [light, retouch, blur].every(t => t.stage.value === 'idle'),
  sceneName: sceneId => scenes.value.find((s: any) => s.id === sceneId)?.name || 'this scene',
})
const activePhotoPreview = computed(() => photoSaves.previews.value[activeScene.value?.id ?? ''] ?? null)

/** One photo change at a time per scene: the next one must start from the saved photo. */
function photoStillSaving(sceneId: string | null | undefined): boolean {
  if (!sceneId || !photoSaves.saving.value[sceneId]) return false
  showToast('Your last edit to this photo is still being prepared. You can change it again in about a minute; other scenes are free to edit now.', 'error')
  return true
}

// Only until the server has the edit (a second or two); after that it's safe to leave.
const warnUnsentEdit = (e: BeforeUnloadEvent) => { e.preventDefault() }
watch(photoSaves.sending, (on) => {
  if (on) window.addEventListener('beforeunload', warnUnsentEdit)
  else window.removeEventListener('beforeunload', warnUnsentEdit)
})
onBeforeUnmount(() => window.removeEventListener('beforeunload', warnUnsentEdit))

function countPhotoEdit(usage: any) {
  if (usage?.imageEdits && retouch.allowance.value) retouch.allowance.value = { ...retouch.allowance.value, ...usage.imageEdits }
}

function savePhotoEdit(tool: { takeSave: () => PhotoSave | null }) {
  const save = tool.takeSave()
  if (save) void photoSaves.run(save, countPhotoEdit)
}

// ── Light (brighten / tone down the whole photo; same engine as Retouch) ────
const light = useLight()

async function startLight() {
  if (light.stage.value !== 'idle') { light.cancel(); return }
  const sceneId = activeScene.value?.id
  if (!sceneId || photoStillSaving(sceneId)) return
  aiAssistant.close()
  closeHotspotPanel()
  if (retouch.stage.value !== 'idle') retouch.cancel()
  if (blur.stage.value !== 'idle') blur.cancel()
  await retouch.loadStatus()   // same switch and allowance as Retouch
  if (retouch.available.value === false) { showToast('Light isn’t switched on yet.', 'error'); return }
  const a = retouch.allowance.value
  if (a && retouch.editsLeft.value === 0) {
    showToast(a.limit === 0 ? `Light isn’t included in the ${a.planName} plan.` : `You’ve used all ${a.limit} photo edits for this month.`, 'error')
    return
  }
  const reason = await light.open(sceneId)
  if (reason) showToast(reason, 'error')
}

// ── Blur faces (free on every plan; same engine as Retouch) ────────────────
const blur = useBlur()

async function startBlur() {
  if (blur.stage.value !== 'idle') { blur.cancel(); return }
  const sceneId = activeScene.value?.id
  if (!sceneId || photoStillSaving(sceneId)) return
  aiAssistant.close()
  closeHotspotPanel()
  if (retouch.stage.value !== 'idle') retouch.cancel()
  if (light.stage.value !== 'idle') light.cancel()
  await retouch.loadStatus()
  if (retouch.available.value === false) { showToast('Blur faces isn’t switched on yet.', 'error'); return }
  const reason = await blur.open(sceneId)
  if (reason) showToast(reason, 'error')
}

watch(() => blur.stage.value, (now, before) => {
  const open = now !== 'idle', was = before !== 'idle'
  if (open && !was) editorStore.openModal()
  if (!open && was) editorStore.closeModal()
})

watch(() => light.stage.value, (now, before) => {
  const open = now !== 'idle', was = before !== 'idle'
  if (open && !was) editorStore.openModal()
  if (!open && was) editorStore.closeModal()
})

// Keep the editor's own shortcuts quiet while the studio is open
watch(() => retouch.stage.value, (now, before) => {
  const open = now !== 'idle', was = before !== 'idle'
  if (open && !was) editorStore.openModal()
  if (!open && was) editorStore.closeModal()
})
// ── Replace a scene's photo (POST /scenes/:id/replace-image) ──
const replaceInput = ref<HTMLInputElement | null>(null)
const replacing = ref<'' | 'uploading' | 'building'>('')
const replaceError = ref('')
const replacingLabel = computed(() => replacing.value === 'uploading' ? 'Uploading…' : 'Preparing the new photo…')

/** A 360° photo is twice as wide as it is tall, and big enough to look sharp. */
function panoramaSize(file: File): Promise<{ w: number; h: number } | null> {
  return new Promise(resolve => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => { URL.revokeObjectURL(url); resolve({ w: img.naturalWidth, h: img.naturalHeight }) }
    img.onerror = () => { URL.revokeObjectURL(url); resolve(null) }
    img.src = url
  })
}

async function onReplaceFile(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  const scene = activeScene.value
  if (!file || !scene || replacing.value || photoStillSaving(scene.id)) return
  replaceError.value = ''
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { replaceError.value = 'Use a JPG, PNG or WebP photo.'; return }
  const size = await panoramaSize(file)
  if (!size) { replaceError.value = 'That file could not be read as a photo.'; return }
  if (Math.abs(size.w / size.h - 2) > 0.05) { replaceError.value = `That photo is ${size.w}×${size.h}. A 360° photo is twice as wide as it is tall (for example 6000×3000).`; return }
  if (size.w < 2000) { replaceError.value = 'That photo is too small to look sharp in 360°. Use one at least 2000 pixels wide.'; return }
  replacing.value = 'uploading'
  try {
    const { uploadUrl, key } = await apiFetch<any>(`/scenes/${scene.id}/replace-image/upload-url`, {
      method: 'POST', body: { contentType: file.type, fileSize: file.size },
    })
    const put = await fetch(uploadUrl, { method: 'PUT', body: file, headers: { 'Content-Type': file.type } })
    if (!put.ok) throw new Error('The photo could not be uploaded. Check your connection and try again.')
    const old = { raw: scene.raw_image_url as string | null, original: (scene.original_raw_image_url ?? null) as string | null }
    const { variant } = await apiFetch<any>(`/scenes/${scene.id}/replace-image`, { method: 'POST', body: { key } })
    replacing.value = 'building'
    const ok = await waitForSceneVariant(scene.id, variant)
    if (ok) showToast(`New photo in place for ${scene.name || 'this scene'}. Hotspots kept.`)
    const now = scenes.value.find((s: any) => s.id === scene.id)
    if (ok && old.raw && now?.raw_image_url) {
      const next = { raw: now.raw_image_url as string, original: (now.original_raw_image_url ?? null) as string | null }
      const sceneId = scene.id
      // Back and forth between the two photos; each switch re-prepares the photo (1 to 3 minutes).
      const switchTo = async (to: { raw: string; original: string | null }) => {
        showToast('Switching the photo. This takes 1 to 3 minutes…')
        const res = await apiFetch<any>(`/scenes/${sceneId}/replace-image`, { method: 'POST', body: { restore: to } })
        if (!(await waitForSceneVariant(sceneId, res.variant))) throw new Error('Still preparing the photo. It will switch over by itself in a few minutes.')
      }
      history.push({ label: `Replace photo of "${scene.name || 'scene'}"`, undo: () => switchTo(old as any), redo: () => switchTo(next) })
    }
    else showToast('Still preparing the new photo. It will switch over by itself in a few minutes.', 'error')
  } catch (err: any) {
    replaceError.value = err?.data?.statusMessage || err?.message || 'The photo could not be replaced. Try again.'
  } finally {
    replacing.value = ''
  }
}

const aiRestoring = ref(false)

function toggleAiAssistant() {
  if (aiAssistantOpen.value) {
    aiAssistant.close()
    return
  }
  // Both panels sit on the right edge
  closeHotspotPanel()
  showSettingsPanel.value = false
  aiAssistant.open(activeScene.value?.id ? 'scene' : 'tour')
}

// Where the camera pointed when the area tool opened: the whole-photo view is centred on it
const aiFacing = ref<{ yaw: number; pitch: number } | null>(null)
watch(aiDrawing, (on) => {
  if (!on) return
  const v = viewerCanvasRef.value?.currentView() as { yaw: number; pitch: number } | null
  aiFacing.value = v ? { yaw: v.yaw, pitch: v.pitch } : null
})

function aiClientToSpherical(clientX: number, clientY: number) {
  return viewerCanvasRef.value?.clientToSpherical(clientX, clientY) ?? null
}

async function handleAiApply() {
  const applied = await aiAssistant.applySelected({
    createHotspot: aiCreateHotspot,
    updateHotspot: aiUpdateHotspot,
    deleteHotspot: aiDeleteHotspot,
    updateScene:   aiUpdateScene,
    updateListing: aiUpdateListing,
  })
  if (applied) showToast(`${applied} AI change${applied === 1 ? '' : 's'} applied`)
}

async function handleAiQuality(look: PanoramaQualityLook) {
  const ids = aiAssistant.scope.value === 'tour' ? scenes.value.map((s: any) => s.id as string) : [activeScene.value?.id]
  if (photoStillSaving(ids.find(id => id && photoSaves.saving.value[id]))) return
  const applied = await aiAssistant.applyQuality(
    look,
    activeScene.value?.id ?? null,
    waitForSceneVariant,
  )
  if (!applied) return
  showToast(aiAssistant.scope.value === 'tour'
    ? 'Panorama finish applied to the whole tour'
    : 'Panorama finish applied')
}

/**
 * Photo edits / restores re-tile the scene in the background into a new tile
 * folder. Polls until the scene points at it, then reloads scenes so the viewer
 * swaps to the new photo.
 */
async function waitForSceneVariant(sceneId: string, variant: string): Promise<boolean> {
  const deadline = Date.now() + 6 * 60_000
  while (Date.now() < deadline && isMounted) {
    await new Promise(r => setTimeout(r, 4000))
    try {
      const res = await apiFetch<any>(`/scenes/${sceneId}`)
      const scene = res?.scene
      if (scene?.tile_manifest_url?.includes(variant)) {
        // The reload would turn back to the start view: keep looking where you were
        // (an applied AI edit has already chosen to face its area)
        if (sceneId === activeScene.value?.id && faceAfterReload.value?.sceneId !== sceneId) {
          const v = viewerCanvasRef.value?.currentView() as { yaw: number; pitch: number } | null
          if (v) faceAfterReload.value = { sceneId, yaw: v.yaw, pitch: v.pitch }
        }
        await fetchScenes()
        return true
      }
      if (scene?.status === 'failed') return false
    } catch { /* keep polling */ }
  }
  return false
}

// Where the viewer faces when a scene reloads after its photo changed (see activeViewerScene)
const faceAfterReload = ref<{ sceneId: string; yaw: number; pitch: number } | null>(null)

/** Middle of an edit area, as seen from the camera (average of its corner directions). */
function areaCentre(corners: Array<{ yaw: number; pitch: number }>) {
  let x = 0, y = 0, z = 0
  for (const c of corners) {
    x += Math.cos(c.pitch) * Math.sin(c.yaw); y += Math.sin(c.pitch); z += Math.cos(c.pitch) * Math.cos(c.yaw)
  }
  const len = Math.hypot(x, y, z) || 1
  return { yaw: Math.atan2(x, z), pitch: Math.asin(Math.max(-1, Math.min(1, y / len))) }
}

async function handleAiApplyPhoto(p: AiProposal) {
  if (photoStillSaving(p.sceneId)) return
  // When the new photo loads, look at what was changed
  if (p.sceneId && p.corners?.length === 4) faceAfterReload.value = { sceneId: p.sceneId, ...areaCentre(p.corners) }
  await aiAssistant.applyPhotoEdit(p, waitForSceneVariant)
  if (aiAssistant.photoEdits[p.id]?.status === 'applied') showToast('Photo updated')
}

async function handleAiRevertPhoto() {
  const sceneId = activeScene.value?.id
  if (!sceneId || aiRestoring.value || photoStillSaving(sceneId)) return
  aiRestoring.value = true
  try {
    const ok = await aiAssistant.revertPhoto(sceneId, waitForSceneVariant)
    showToast(ok ? 'Original photo restored' : 'Still restoring — check back in a few minutes', ok ? 'success' : 'error')
  } catch (err: any) {
    showToast(err?.data?.statusMessage || 'Could not restore the original photo', 'error')
  } finally {
    aiRestoring.value = false
  }
}

let isMounted = false
let fetchScenesVersion = 0
let fetchScenesController: AbortController | null = null
const spaceLoadFailed = ref(false)

const renameCandidate = ref<{ id: string; name: string } | null>(null)
const renameDraft = ref('')
const renameGroupDraft = ref('')
// Existing categories first (so new shots join them), then common suggestions.
// The scene popover's category list: every folder in the tour (hand-set and
// automatic car folders) in dock order, with its first shot and size; common
// names follow only when the tour has none yet or the typed text matches.
type CategoryPickRow = { name: string; count: number; imageUrl: string | null; auto: boolean; becomes?: string }

/** The scene being edited in the popover, when it's inside a car (else null). */
const pickCar = computed(() => interiorHome.value[renameCandidate.value?.id ?? '']?.entrySceneId ?? null)

/** What this car's folder would be called if named `name` (e.g. "Toyota RAV4 (2)"). */
function carNameIfNamed(id: string, name: string): string {
  const ids = new Set(carSceneIds(id))
  const sorted = scenes.value.slice().sort((a, b) => Number(a.order_index || 0) - Number(b.order_index || 0))
  return sceneFolders(sorted.map((s: any) => (ids.has(s.id) ? { ...s, group_name: name } : s)), interiorHome.value)[id] || name
}

// The scene popover's list.
//  • An ordinary scene: every category in the tour (dock order, first shot,
//    size); common names follow when the tour has none yet or the text matches.
//    Car folders aren't offered — a scene can't join a car.
//  • A car's interior view: the other cars' names, to reuse one for this car
//    ("Toyota RAV4" → shows as "Toyota RAV4 (2)"). Its own name is in the box.
const categoryPickRows = computed<CategoryPickRow[]>(() => {
  const editing = renameCandidate.value?.id ?? ''
  const myCar = pickCar.value
  const rows = new Map<string, CategoryPickRow>()
  for (const c of inDockOrder(sceneChips.value)) {
    if (!c.group) continue
    const car = interiorHome.value[c.id]?.entrySceneId ?? null
    if (myCar ? (!car || car === myCar) : !!car) continue
    // Another car's name without its "(2)": the name to reuse.
    const name = myCar ? c.group.replace(/\s\(\d+\)$/, '') : c.group
    const key = name.toLowerCase()
    const row = rows.get(key) ?? { name, count: 0, imageUrl: null, auto: !!car }
    row.count++
    row.imageUrl ??= c.imageUrl || null
    rows.set(key, row)
  }
  const q = normalizeGroup(renameGroupDraft.value).toLowerCase()
  const used = [...rows.values()]
  const matches = (n: string) => !q || n.toLowerCase().includes(q)
  // A picked name (or the scene's own) shows the whole list; typing narrows it.
  const own = effectiveGroup({ id: editing }).toLowerCase()
  const picked = q === own || used.some(r => r.name.toLowerCase() === q)
  const list = picked ? used : used.filter(r => matches(r.name))
  const extra = (myCar ? [] : CATEGORY_SUGGESTIONS)
    .filter(n => !rows.has(n.toLowerCase()) && (q ? matches(n) && !picked : !used.length))
    .map(name => ({ name, count: 0, imageUrl: null, auto: false }))
  const out = [...list, ...extra]
  if (!myCar) return out
  // Skip names that would leave this car as it is (no dead clicks).
  for (const r of out) r.becomes = carNameIfNamed(editing, r.name)
  return out.filter(r => r.becomes!.toLowerCase() !== own)
})
// Opening a scene: bring its category into view in the list.
watch(() => renameCandidate.value?.id, async (id) => {
  if (!id) return
  await nextTick()
  document.querySelector('.cat-pick__row--on')?.scrollIntoView({ block: 'nearest' })
})
/** The typed name when it isn't a category yet (offered as "Create …"). */
const categoryPickNew = computed(() => {
  const q = normalizeGroup(renameGroupDraft.value).slice(0, 40)
  if (!q) return ''
  // Not when it's already the scene's own folder, or a name in the list.
  if (q.toLowerCase() === effectiveGroup({ id: renameCandidate.value?.id ?? '' }).toLowerCase()) return ''
  return categoryPickRows.value.some(r => r.name.toLowerCase() === q.toLowerCase()) ? '' : q
})

const renameInputRef = ref<HTMLInputElement | null>(null)
const sceneDeleteConfirm = ref<string | null>(null)

const isPreviewMode = computed(() => editorStore.mode === 'preview')


const previewOpenGroup = ref<string | null>(null)
const previewGroupable = computed<GroupableScene[]>(() =>
  sceneChips.value.map((s: any) => ({ id: s.id, label: s.name ?? s.label, group: s.group ?? null, imageUrl: s.imageUrl || null, badge: s.badge }))
)
const previewDock = computed(() => buildDockEntries(previewGroupable.value, previewOpenGroup.value, selectedSceneId.value))
const glassDockItems = computed(() => previewDock.value.items as any[])
watch(selectedSceneId, (id) => {
  const g = groupOf(previewGroupable.value, id)
  if (g) previewOpenGroup.value = g
})
function onPreviewDockSelect(itemId: string) {
  if (itemId === BACK_ITEM_ID) { previewOpenGroup.value = null; return }
  if (itemId.startsWith(GROUP_ITEM_PREFIX)) {
    const g = itemId.slice(GROUP_ITEM_PREFIX.length)
    // Same as the viewer: opening a category only shows its shots.
    previewOpenGroup.value = g
    return
  }
  selectScene(itemId)
}

function showToast(message: string, type: 'success' | 'error' = 'success') {
  if (type === 'error') {
    toast.error(message)
  } else {
    toast.success(message)
  }
}

const hasPanorama = computed(() => Boolean(scenes.value.length || Object.keys(pendingScenePreviewById.value).length))

// Mirrors the atSpaceLimit pattern used for tours (pages/app/spaces/index.vue,
// pages/app/create/index.vue), scoped to the current tour's scene count.
const atSceneLimit = computed(() => {
  const max = planStore.plan?.max_scenes_per_tour ?? Infinity
  return scenes.value.length >= max
})

// One-time upgrade nudge the moment the tour crosses into the scene limit
// (the Add Scene control itself is hidden via SceneDock's show-add prop below).
watch(atSceneLimit, (isAtLimit, wasAtLimit) => {
  if (isAtLimit && !wasAtLimit) {
    toast.error(
      `Scene limit reached (${planStore.plan?.max_scenes_per_tour} on ${planStore.plan?.name || 'Free'} plan). Upgrade to add more scenes.`,
      { action: { label: 'Upgrade', onClick: () => navigateTo('/app/billing') } }
    )
  }
})

const selectedScene = computed(() =>
  scenes.value.find((s) => s.id === selectedSceneId.value) || scenes.value[0] || null
)

const activeScene = computed(() => selectedScene.value)

// A different scene: forget where the last photo edit wanted to face.
// (Here, after activeScene: a watch reads its source as soon as it is made.)
watch(() => activeScene.value?.id, (id) => {
  if (faceAfterReload.value && faceAfterReload.value.sceneId !== id) faceAfterReload.value = null
})

// Preview shows the limits as visitors get them; editing stays free.
watch([isPreviewMode, activeLimit, () => activeScene.value?.id], ([preview, limit]) => {
  viewerCanvasRef.value?.setSceneLimit(preview ? limit : null)
}, { flush: 'post' })


// A drawn area belongs to the scene it was drawn on. While matching another
// scene's edit, arriving in a different scene goes straight to drawing the box.
watch(() => activeScene.value?.id, (id) => {
  if (aiAssistant.region.value || aiDrawing.value) aiAssistant.setRegion(null)
  const match = aiAssistant.matchSceneId.value
  if (id && match && id !== match && aiAssistantOpen.value) aiAssistant.startDrawing()
})

// The hotspot and settings panels share the AI panel's spot on the right edge
watch(() => editorStore.activePanel === 'hotspots' || showSettingsPanel.value, (other) => {
  if (other && aiAssistantOpen.value) aiAssistant.close()
})
// The sidebar settings give way to them too, and save before stepping aside.
// (Down here: these watchers read isPreviewMode and aiAssistantOpen at once.)
watch([sidebarPanelOpen, isPreviewMode], () => flushSidebar())
watch(() => editorStore.activePanel === 'hotspots' || showSettingsPanel.value || aiAssistantOpen.value, (other) => {
  if (other) sidebarPanelOpen.value = false
})


const activePanoramaSrc = computed(() => {
  const sceneId = activeScene.value?.id
  if (!sceneId) return placeholderPanoramaUrl

  // Instant preview: full-resolution blob URL kept alive while the file is uploading.
  // PSV's default equirectangular adapter loads via <img>, which supports blob: URLs.
  const localBlob = localPanoramaUrlById.value[sceneId]
  if (localBlob) return localBlob

  // Pending https URL pushed by the upload flow before the realtime sync arrives.
  const pending = pendingScenePreviewById.value[sceneId]
  if (pending && pending.startsWith('https://')) return pending

  // Prefer thumbnail (2048×1024) — fits WebGL limits on all devices.
  // raw_image_url is kept as fallback for scenes that haven't been processed yet.
  if (activeScene.value?.thumbnail_url) return activeScene.value.thumbnail_url
  if (activeScene.value?.raw_image_url) return activeScene.value.raw_image_url
  return placeholderPanoramaUrl
})

const activeViewerScene = computed(() => {
  const url = activePanoramaSrc.value
  if (!url || url === placeholderPanoramaUrl) return null
  const s = space.value?.property_360_settings?.[0]
  // Same fallback as the public viewer: unset → face the arrow to the next scene.
  const ordered = [...scenes.value].sort((a: any, b: any) => (a.order_index ?? 0) - (b.order_index ?? 0))
  const idx = ordered.findIndex((x: any) => x.id === activeScene.value?.id)
  const resolved = resolveStartView(activeScene.value, s, {
    arrows: hotspotsByScene.value[activeScene.value?.id ?? ''] ?? [],
    nextSceneId: idx >= 0 ? ordered[idx + 1]?.id ?? null : null,
  })
  // After the photo is re-tiled the scene reloads: face the edit, not the start view
  const face = faceAfterReload.value?.sceneId === activeScene.value?.id ? faceAfterReload.value : null
  const startView = face ?? resolved
  return {
    id: activeScene.value?.id ?? 'editor-scene',
    imageUrl: url,
    rawImageUrl: activeScene.value?.raw_image_url ?? undefined,
    tileManifestUrl: activeScene.value?.tile_manifest_url ?? undefined,
    tileCols: activeScene.value?.tile_cols ?? undefined,
    tileRows: activeScene.value?.tile_rows ?? undefined,
    tilesReady: activeScene.value?.tiles_ready ?? false,
    tileMediumManifestUrl: activeScene.value?.tile_medium_manifest_url ?? undefined,
    tileMediumCols: activeScene.value?.tile_medium_cols ?? undefined,
    tileMediumRows: activeScene.value?.tile_medium_rows ?? undefined,
    tileMediumKtx2ManifestUrl: activeScene.value?.tile_medium_ktx2_manifest_url ?? undefined,
    width: activeScene.value?.width,
    height: activeScene.value?.height,
    hotspots: activeSceneHotspots.value ?? [],
    settings: {
      hfov_default: s?.hfov_default ?? 90,
      pitch_default: startView.pitch,
      yaw_default: startView.yaw,
      auto_rotate_enabled: s?.auto_rotate_enabled ?? false,
    },
    nadirCover: resolveNadirCover(liveNadirCover.value, activeScene.value?.id ?? ''),
  }
})


const hasProcessingScenes = computed(() =>
  scenes.value.some((s: any) => {
    const state = sceneUploadStateById.value[s.id] || backendSceneStatusToUploadState(s.status)
    return state !== 'ready' && state !== 'failed'
  }) || localUploads.value.length > 0
)

// Progress toast while scenes upload/process: "12 / 30" bar plus a time-left
// estimate from how fast scenes have been finishing since the batch began.
// Sits in the same bottom-right toast stack as the hotspot hint.
const SCENE_PROGRESS_TOAST_ID = 'scene-progress'
const sceneProgress = reactive<SceneProgressState>({ ready: 0, total: 0, failed: 0, etaMs: null })
let progressBatch: { startedAt: number; readyAtStart: number; lastDoneAt: number } | null = null
let progressTicker: ReturnType<typeof setInterval> | null = null

const sceneProgressCounts = computed(() => {
  let ready = 0
  let failed = 0
  for (const s of scenes.value) {
    const state = sceneUploadStateById.value[s.id] || backendSceneStatusToUploadState(s.status)
    if (state === 'ready') ready++
    else if (state === 'failed') failed++
  }
  return { ready, failed, total: scenes.value.length }
})

function updateSceneEta() {
  if (!progressBatch) { sceneProgress.etaMs = null; return }
  const done = sceneProgress.ready - progressBatch.readyAtStart
  const remaining = sceneProgress.total - sceneProgress.ready - sceneProgress.failed
  if (done <= 0 || remaining <= 0) { sceneProgress.etaMs = null; return }
  const perScene = (progressBatch.lastDoneAt - progressBatch.startedAt) / done
  const sinceLast = Date.now() - progressBatch.lastDoneAt
  sceneProgress.etaMs = Math.max(0, remaining * perScene - sinceLast)
}

function stopSceneProgress(showDone: boolean) {
  if (progressTicker) { clearInterval(progressTicker); progressTicker = null }
  toast.dismiss(SCENE_PROGRESS_TOAST_ID)
  if (showDone && progressBatch && sceneProgress.ready > progressBatch.readyAtStart) {
    const n = sceneProgress.ready - progressBatch.readyAtStart
    if (sceneProgress.failed) toast.warning(`${n} scene${n === 1 ? '' : 's'} ready, ${sceneProgress.failed} failed`)
    else toast.success(n === 1 ? 'Scene ready' : `All ${n} scenes ready`)
  }
  progressBatch = null
}

watch([hasProcessingScenes, sceneProgressCounts], ([processing, counts]) => {
  if (!import.meta.client) return
  const prevReady = sceneProgress.ready
  sceneProgress.ready = counts.ready
  sceneProgress.failed = counts.failed
  sceneProgress.total = counts.total

  if (!processing) {
    if (progressBatch) stopSceneProgress(true)
    return
  }
  if (!progressBatch) {
    const now = Date.now()
    progressBatch = { startedAt: now, readyAtStart: counts.ready, lastDoneAt: now }
    toast.custom(markRaw(SceneProgressToast), {
      id: SCENE_PROGRESS_TOAST_ID,
      duration: Number.POSITIVE_INFINITY,
      dismissible: false,
      unstyled: true,
      componentProps: { progress: sceneProgress },
    })
    progressTicker = setInterval(updateSceneEta, 1000)
  } else if (counts.ready > prevReady) {
    progressBatch.lastDoneAt = Date.now()
  } else if (counts.ready < progressBatch.readyAtStart) {
    // A ready scene was deleted mid-batch; keep "done" counting from here.
    progressBatch.readyAtStart = counts.ready
  }
  updateSceneEta()
}, { immediate: true })

onBeforeUnmount(() => stopSceneProgress(false))

function unwrapApiData<T = any>(value: any): T {
  if (value && typeof value === 'object' && 'data' in value && value.data !== undefined) return value.data as T
  if (value && typeof value === 'object' && 'result' in value && value.result !== undefined) return value.result as T
  return value as T
}

function toArrayPayload<T = any>(value: any, key: string): T[] {
  if (Array.isArray(value)) return value as T[]
  if (value && typeof value === 'object' && Array.isArray((value as any)[key])) return (value as any)[key] as T[]
  return []
}

// Poll fetchScenes while scenes are still processing so a missed realtime event
// never leaves the editor permanently stuck with a "processing" badge.
// Every few minutes it also asks the server to re-queue scenes whose job was
// cut short (the server only touches ones stuck for 10+ minutes).
let processingPollTimer: ReturnType<typeof setInterval> | null = null
const REPAIR_EVERY_MS = 3 * 60 * 1000
let lastRepairAt = 0
watch(hasProcessingScenes, (isProcessing) => {
  if (isProcessing && !processingPollTimer) {
    processingPollTimer = setInterval(() => {
      if (!isMounted) return
      if (Date.now() - lastRepairAt > REPAIR_EVERY_MS) void repairTour()
      else void fetchScenes()
    }, 6000)
  } else if (!isProcessing && processingPollTimer) {
    clearInterval(processingPollTimer)
    processingPollTimer = null
  }
}, { immediate: true })

// Track processing completion
watch(hasProcessingScenes, (sceneProcessing) => {
  if (sceneProcessing) {
    window.onbeforeunload = () => 'Uploads are still processing. Are you sure you want to leave?'
  } else {
    window.onbeforeunload = null
  }
}, { immediate: true })

watch(renameCandidate, async (val) => {
  if (!val) { sceneDeleteConfirm.value = null; return }
  await nextTick()
  renameInputRef.value?.focus()
  renameInputRef.value?.select()
})

// ── Manage scenes sheet + move to start / end ───────────────────────────────
const manageScenesOpen = ref(false)
const manageSceneItems = computed(() =>
  sceneChips.value.map((s: any) => ({
    id: s.id,
    label: s.name ?? s.label,
    group: s.group ?? null,
    imageUrl: s.imageUrl || null,
    badge: s.badge ?? (s.ready ? null : 'loading'),
    tag: s.guidedOnly ? 'Guided' : s.exploreOnly ? 'Explore' : null,
  }))
)

/** The open popover's scene: is it already first / last in its category? */
const renameEdge = computed(() => (renameCandidate.value ? edgeState(sceneChips.value as any[], renameCandidate.value.id) : null))

/** To the start or end of the scene's category (of the tour, when there are none). */
function moveSceneToEdge(id: string, edge: 'start' | 'end') {
  const order = orderWithEdge(sceneChips.value as any[], id, edge)
  if (order) handleReorderScenes(order)
}

/** A name typed on a card in the Manage scenes sheet; the category stays. */
function renameSceneInline({ id, name }: { id: string; name: string }) {
  const scene = scenes.value.find((s) => s.id === id)
  if (!scene) return
  renameDraft.value = name
  renameGroupDraft.value = effectiveGroup(scene as any)
  renameCandidate.value = { id, name: scene.name || '' }
  // Clears renameCandidate before its first await, so the popover never shows.
  void saveRenameScene()
}

function handleRenameScene(id: string) {
  const scene = scenes.value.find((s) => s.id === id)
  if (!scene) return
  deleteCandidate.value = null
  renameDraft.value = scene.name || ''
  renameGroupDraft.value = effectiveGroup(scene as any)
  renameCandidate.value = { id, name: scene.name || '' }
}

// Latest write per scene field-set, so a slow failure can't roll back a newer edit.
const sceneEditSeq = new Map<string, number>()
function nextSceneSeq(key: string) {
  const n = (sceneEditSeq.get(key) ?? 0) + 1
  sceneEditSeq.set(key, n)
  return n
}

/**
 * Optimistic: the popover closes and the dock updates at once; the save runs
 * in the background (one at a time per scene), so the next scene can be
 * renamed straight away.
 */
async function saveRenameSceneRaw() {
  if (!renameCandidate.value) return
  const name = renameDraft.value.trim()
  if (!name) return
  const { id } = renameCandidate.value
  const current = scenes.value.find((s) => s.id === id) as any
  const group = renameGroupDraft.value.trim().slice(0, 40)
  const body: Record<string, any> = {}
  if (name !== (current?.name ?? '')) body.name = name
  // Unchanged from what the dock shows: nothing to save.
  const car = carSceneIds(id)
  const groupChanged = group !== effectiveGroup(current)
  if (groupChanged && !car.length) body.group_name = group || null
  renameCandidate.value = null
  // Inside a car, the category is the car's name: it goes on all its views
  // (empty = back to the automatic name). It can't join another car.
  if (groupChanged && car.length) void nameCar(car, group || null)
  if (!Object.keys(body).length) return
  const before: Record<string, any> = Object.fromEntries(Object.keys(body).map(k => [k, current?.[k] ?? null]))
  const seqs = Object.fromEntries(Object.keys(body).map(k => [k, nextSceneSeq(`${id}:${k}`)]))
  scenes.value = scenes.value.map((s) => s.id === id ? { ...s, ...body } : s)
  showToast(body.group_name !== undefined && body.name === undefined
    ? (body.group_name ? `Added to ${body.group_name}` : 'Removed from category')
    : 'Scene updated')
  try {
    await writes.track(id, serial.patch(`scene:${id}`, body, b => apiFetch(`/scenes/${id}`, { method: 'PATCH', body: b })))
  } catch (e: any) {
    // Roll back only the fields no newer edit has touched since.
    const revert = Object.fromEntries(Object.entries(before).filter(([k]) => sceneEditSeq.get(`${id}:${k}`) === seqs[k]))
    writes.forget(id)
    if (Object.keys(revert).length) scenes.value = scenes.value.map((s) => s.id === id ? { ...s, ...revert } : s)
    showToast(
      body.group_name !== undefined
        ? 'Could not save the category. If this is new, run VIEWORA_CATEGORIES_MIGRATION.sql in Supabase.'
        : (e?.data?.statusMessage || 'Failed to rename scene'),
      'error',
    )
  }
}

async function nameCar(ids: string[], name: string | null) {
  const prev = Object.fromEntries(ids.map(x => [x, (scenes.value.find(s => s.id === x) as any)?.group_name ?? null]))
  setLocalGroups(Object.fromEntries(ids.map(x => [x, name])))
  const shown = effectiveGroup({ id: ids[0] })
  showToast(name ? `Car named ${shown}` : `Car back to its automatic name (${shown})`)
  await patchCategory(ids, name, prev)
}

// ── Categories from the dock (drag one scene onto another) ──────────────────
type CategoryNaming = {
  mode: 'new' | 'rename'
  ids: string[]
  /** The name shown while naming (new) or the current name (rename). */
  from: string
  /** Categories to restore if a new category is cancelled. */
  prev: Record<string, string | null>
  /** New category: the scene dropped on, and the one dragged onto it. */
  anchorId?: string
  dragId?: string
}
const categoryNaming = ref<CategoryNaming | null>(null)
const categoryNameDraft = ref('')
const categoryNameInputRef = ref<HTMLInputElement | null>(null)
const categoryNameSuggestions = computed(() => {
  const used = new Set(scenes.value.map((s: any) => normalizeGroup(s.group_name)))
  return CATEGORY_SUGGESTIONS.filter(c => !used.has(c)).slice(0, 8)
})

watch(categoryNaming, async (val) => {
  if (!val) return
  await nextTick()
  categoryNameInputRef.value?.focus()
  categoryNameInputRef.value?.select()
})

function orderedSceneIds(): string[] {
  return scenes.value.slice()
    .sort((a, b) => Number(a.order_index || 0) - Number(b.order_index || 0))
    .map((s) => s.id)
}

function setLocalGroups(map: Record<string, string | null>) {
  scenes.value = scenes.value.map((s) => (s.id in map ? { ...s, group_name: map[s.id] } : s))
}

/** Last scene (in tour order) whose category is `group` ('' = none), skipping `exclude`. */
function lastSceneOfGroup(group: string, exclude: string): string | null {
  const byId = new Map(scenes.value.map((s) => [s.id, s]))
  const ids = orderedSceneIds().filter((id) => id !== exclude && effectiveGroup(byId.get(id) as any) === group)
  return ids[ids.length - 1] ?? null
}

/** Tour order with `moveId` placed straight after `afterId`. */
function orderWithAfter(moveId: string, afterId: string): string[] | null {
  const ids = orderedSceneIds().filter((id) => id !== moveId)
  const at = ids.indexOf(afterId)
  if (at < 0) return null
  ids.splice(at + 1, 0, moveId)
  return ids
}

function uniqueCategoryName(base: string): string {
  const used = new Set(scenes.value.map((s: any) => normalizeGroup(s.group_name)))
  if (!used.has(base)) return base
  let n = 2
  while (used.has(`${base} ${n}`)) n++
  return `${base} ${n}`
}

/**
 * Saves categories in the background. Category writes go out one at a time
 * (in order) so quick successive drags can't land out of order. Returns
 * false on failure, after rolling back the scenes no newer category edit has
 * touched in the meantime.
 */
async function patchCategoryRaw(ids: string[], group: string | null, prev: Record<string, string | null>): Promise<boolean> {
  const seqs = Object.fromEntries(ids.map(id => [id, nextSceneSeq(`${id}:group_name`)]))
  try {
    await writes.track(ids, serial.run(`scene-categories:${props.spaceId}`, () =>
      apiFetch(`/spaces/${props.spaceId}/scenes/category`, { method: 'PATCH', body: { scene_ids: ids, group_name: group } })))
    return true
  } catch (e: any) {
    ids.forEach(id => writes.forget(id))
    const revert = Object.fromEntries(ids.filter(id => sceneEditSeq.get(`${id}:group_name`) === seqs[id] && id in prev).map(id => [id, prev[id]]))
    if (Object.keys(revert).length) setLocalGroups(revert)
    showToast(e?.data?.statusMessage || 'Could not save the category', 'error')
    return false
  }
}

/**
 * A scene card was dropped onto another card or onto a category name.
 *  • onto a loose scene: the two start a new category, named straight away;
 *  • onto a scene that has a category, or onto a category name: it joins it;
 *  • onto "No category": it leaves its category.
 * The moved scene goes to the end of its new category in the tour order.
 */
async function handleCombineScenesRaw(p: { dragId: string; targetId?: string; group?: string | null }) {
  if (categoryNaming.value) return
  if (isLocalSceneId(p.dragId) || (p.targetId && isLocalSceneId(p.targetId))) {
    showToast('Wait for all scenes to finish uploading before grouping them.', 'error')
    return
  }
  const drag = scenes.value.find((s) => s.id === p.dragId)
  if (!drag) return
  const carFolders = new Set(Object.keys(interiorHome.value).map(x => effectiveGroup({ id: x })))
  if (interiorHome.value[p.dragId] || (p.targetId && interiorHome.value[p.targetId]) || (p.group && carFolders.has(normalizeGroup(p.group)))) {
    showToast('Interior views stay with their own car. To rename a car, click its folder name.', 'error')
    return
  }
  let dest: string | null
  if (p.targetId) {
    const target = scenes.value.find((s) => s.id === p.targetId)
    if (!target) return
    const tg = effectiveGroup(target as any)
    if (!tg) {
      const name = uniqueCategoryName('New category')
      const prev = { [p.dragId]: drag.group_name ?? null, [p.targetId]: target.group_name ?? null }
      renameCandidate.value = null
      setLocalGroups({ [p.dragId]: name, [p.targetId]: name })
      categoryNameDraft.value = name
      categoryNaming.value = { mode: 'new', ids: [p.targetId, p.dragId], from: name, prev, anchorId: p.targetId, dragId: p.dragId }
      return
    }
    dest = tg
  } else {
    dest = p.group ? normalizeGroup(p.group) || null : null
  }
  if (effectiveGroup(drag as any) === (dest ?? '')) return
  const prevGroup = drag.group_name ?? null
  const anchor = lastSceneOfGroup(dest ?? '', p.dragId)
  // Everything on screen changes now; the save follows in the background.
  setLocalGroups({ [p.dragId]: dest })
  const prevOrder = orderedSceneIds()
  const order = anchor ? orderWithAfter(p.dragId, anchor) : null
  if (order) handleReorderScenes(order)
  showToast(dest ? `Added to ${dest}` : 'Removed from category')
  if (!(await patchCategory([p.dragId], dest, { [p.dragId]: prevGroup })) && order) {
    // Put it back where it was, unless it has been moved again since.
    const now = orderedSceneIds()
    if (now.join() === order.join()) handleReorderScenes(prevOrder)
  }
}

function handleRenameGroup(group: string) {
  const g = normalizeGroup(group)
  const ids = orderedSceneIds().filter((id) => effectiveGroup(scenes.value.find((s) => s.id === id) as any) === g)
  if (!g || !ids.length) return
  if (categoryNaming.value) cancelCategoryName()
  renameCandidate.value = null
  categoryNameDraft.value = g
  // prev = what's stored (a car shown as "RAV4 (2)" may store "RAV4", or nothing).
  const prev = Object.fromEntries(ids.map((id) => [id, (scenes.value.find((s) => s.id === id) as any)?.group_name ?? null]))
  categoryNaming.value = { mode: 'rename', ids, from: g, prev }
}

/** Optimistic: the box closes and the dock updates at once; on failure the old names come back. */
async function saveCategoryNameRaw() {
  const c = categoryNaming.value
  if (!c) return
  const name = categoryNameDraft.value.trim().slice(0, 40)
  if (!name) return
  if (c.mode === 'rename' && name === c.from) { categoryNaming.value = null; return }
  categoryNaming.value = null
  setLocalGroups(Object.fromEntries(c.ids.map((id) => [id, name])))
  showToast(c.mode === 'new' ? `Category "${name}" created` : `Renamed to "${name}"`)
  if (c.mode === 'new' && c.anchorId && c.dragId) {
    const order = orderWithAfter(c.dragId, c.anchorId)
    if (order) handleReorderScenes(order)
  }
  await patchCategory(c.ids, name, c.prev)
}

function cancelCategoryName() {
  const c = categoryNaming.value
  if (!c) return
  if (c.mode === 'new') setLocalGroups(c.prev)
  categoryNaming.value = null
}

/**
 * Removes the scene (and nav arrows pointing at it) from the screen at once and
 * deletes it in the background. Nothing waits on the request, so scenes can be
 * deleted back to back; a reload while a delete is settling won't bring it back.
 */
async function confirmDeleteScene(id: string) {
  const deletedName = scenes.value.find((s: any) => s.id === id)?.name as string | undefined
  if (deletingSceneIds.value.has(id)) return
  deletingSceneIds.value = new Set(deletingSceneIds.value).add(id)
  renameCandidate.value = null
  sceneDeleteConfirm.value = null
  // Its own hotspots and arrows into it go with it (DB cascade); track them too
  // so their realtime DELETE events are recognised as ours.
  const ownHotspotIds = (hotspotsByScene.value[id] ?? []).map(h => h.id)
  const arrowIds: string[] = []
  const { [id]: _removed, ...remainingHotspots } = hotspotsByScene.value
  const prunedHotspots = Object.fromEntries(
    Object.entries(remainingHotspots).map(([sid, hs]) => [
      sid,
      hs.filter(h => {
        const pointsHere = h.type === 'scene_link' && h.targetSceneId === id
        if (pointsHere) arrowIds.push(h.id)
        return !pointsHere
      }),
    ])
  )
  const wasSelected = selectedSceneId.value === id
  const order = sceneChips.value.map(s => s.id)
  scenes.value = scenes.value.filter((s) => s.id !== id)
  hotspotsByScene.value = prunedHotspots
  if (wasSelected) {
    // Land on the neighbour in dock order, so deleting down a row keeps your place.
    const at = order.indexOf(id)
    const next = order.slice(at + 1).find(sid => sid !== id && scenes.value.some(s => s.id === sid))
      ?? order.slice(0, at).reverse().find(sid => scenes.value.some(s => s.id === sid))
    if (next) void selectScene(next)
    else selectedSceneId.value = scenes.value[0]?.id || ''
  }
  const tracked = [id, ...ownHotspotIds, ...arrowIds]
  try {
    const result = await writes.track(tracked, serial.run(`scene:${id}`, () => apiFetch(`/scenes/${id}`, { method: 'DELETE' }))) as any
    const removedLinks: number = result?.removedLinks ?? 0
    showToast(removedLinks > 0 ? `Scene deleted (removed ${removedLinks} nav arrow${removedLinks === 1 ? '' : 's'})` : 'Scene deleted')
    // The server keeps it for a while (result.undoMinutes): Undo brings it back
    // with its hotspots, the arrows that led to it and its highlights.
    if (result?.undoable) {
      const name = deletedName || 'scene'
      history.push({
        label: `Delete "${name}"`,
        undo: async () => {
          await apiFetch(`/scenes/${id}/restore`, { method: 'POST' })
          await fetchScenes()
        },
        redo: () => confirmDeleteScene(id),
      })
    }
  } catch (e: any) {
    if (e?.status === 404 || e?.statusCode === 404) return // already gone
    // Other deletes may be in flight, so don't restore a snapshot — resync this
    // scene from the server instead.
    tracked.forEach(t => writes.forget(t))
    showToast(e?.data?.statusMessage || 'Failed to delete scene', 'error')
    void fetchScenes()
  } finally {
    const next = new Set(deletingSceneIds.value)
    next.delete(id)
    deletingSceneIds.value = next
  }
}

function handleKeydown(e: KeyboardEvent) {
  if (isTracing.value) {
    const t = e.target as HTMLElement
    const typing = t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement
    if (e.key === 'Escape') { e.preventDefault(); cancelTracing(); return }
    if (!typing && traceMode.value !== 'surface') {
      if (e.key === 'Enter') { e.preventDefault(); finishPlotDrawing(); return }
      if (e.key === 'Backspace' || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z')) { e.preventDefault(); undoTracePoint(); return }
    }
  }
  if (e.key === 'Escape') {
    if (deleteCandidate.value) { e.preventDefault(); deleteCandidate.value = null; return }
    if (renameCandidate.value) { e.preventDefault(); renameCandidate.value = null; return }
    if (categoryNaming.value) { e.preventDefault(); cancelCategoryName(); return }
    if (showSettingsPanel.value) { showSettingsPanel.value = false; return }
    if (sidebarPanelOpen.value) { sidebarPanelOpen.value = false; return }
    if (showShareModal.value) { showShareModal.value = false; return }
    if (inlineEditMode.value) { e.preventDefault(); inlineEditMode.value = false }
    return
  }
  const target = e.target as HTMLElement
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return
  if (editorStore.isModalOpen) return
  // Undo / Redo: Ctrl+Z, and Ctrl+Y or Ctrl+Shift+Z (Cmd on a Mac).
  if ((e.ctrlKey || e.metaKey) && !e.altKey && !isPreviewMode.value) {
    const k = e.key.toLowerCase()
    if (k === 'z' && !e.shiftKey) { e.preventDefault(); void runUndo(); return }
    if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); void runRedo(); return }
  }
  // Copy / paste a hotspot's look: Ctrl+Alt+C / Ctrl+Alt+V (Canva's keys). e.code, since
  // Alt changes the character typed on some layouts.
  if ((e.ctrlKey || e.metaKey) && e.altKey && editorStore.selectedHotspotId && !isPreviewMode.value && quickEditHotspotId.value === null) {
    if (e.code === 'KeyC') { e.preventDefault(); copyHotspotStyle(); return }
    if (e.code === 'KeyV' && copiedStyle.value) { e.preventDefault(); pasteHotspotStyle(); return }
  }
  // Del removes the selected hotspot (Ctrl+Z brings it back).
  if (e.key === 'Delete' && !e.ctrlKey && !e.metaKey && !e.altKey && editorStore.selectedHotspotId && !isPreviewMode.value && quickEditHotspotId.value === null) {
    e.preventDefault()
    deleteHotspot(editorStore.selectedHotspotId)
  }
}

function handlePlaceHotspot(type: 'info' | 'nav' | 'plot' | 'beacon' | 'road' | 'zone' | 'object' | 'screen') {
  if (type === 'plot' || type === 'zone' || type === 'road' || type === 'object' || type === 'screen') {
    if (isTracing.value && traceMode.value === type) cancelTracing()
    else startPlotDrawing(null, type)
    return
  }
  if (type === 'beacon') { if (isTracing.value) cancelTracing(); placeLandMarker(type); return }
  if (isTracing.value) cancelTracing()
  placeHotspotDirect(type)
}

const isLandSpace = computed(() => space.value?.space_type === 'land')

const activePlacementType = computed<'info' | 'nav' | 'plot' | 'beacon' | 'road' | 'zone' | 'object' | 'screen' | null>(() => {
  if (isTracing.value && traceMode.value !== 'surface') return traceMode.value === 'area' ? 'object' : traceMode.value
  if (editorStore.mode !== 'hotspot') return null
  if (hotspotDraftKind.value) return hotspotDraftKind.value
  if (hotspotDraftType.value === 'scene_link') return 'nav'
  return 'info'
})

async function handleReorderScenesRaw(orderedIds: string[]) {
  if (orderedIds.some(isLocalSceneId)) {
    showToast('Wait for all scenes to finish uploading before reordering.', 'error')
    return
  }
  // What to fall back to if saving fails: the order the server last confirmed,
  // not the one on screen (an earlier drop may still be saving).
  savedSceneOrder ??= scenes.value.map((s) => s.id)
  const idToScene = new Map(scenes.value.map((s) => [s.id, s]))
  const reordered = orderedIds.map((id, idx) => {
    const scene = idToScene.get(id)
    if (scene) {
      return { ...scene, order_index: idx }
    }
    return null
  }).filter(Boolean) as any[]
  // Preserve any scenes not present in orderedIds (e.g. added by a concurrent realtime update).
  const orderedSet = new Set(orderedIds)
  const extra = scenes.value.filter((s) => !orderedSet.has(s.id))
  scenes.value = [...reordered, ...extra]
  // Drops made while a save is running wait for it; only the latest order is sent.
  queuedSceneOrder = orderedIds.slice()
  if (!sceneOrderSaving) void saveSceneOrder()
}

/** Order the server has confirmed (null until the first reorder of this session). */
let savedSceneOrder: string[] | null = null
let queuedSceneOrder: string[] | null = null
let sceneOrderSaving = false

/**
 * One request for the whole order (PUT /spaces/:id/scenes/order). It used to
 * be one PATCH per scene per drop: on a large tour a few drags went over the
 * API's 100-requests-a-minute limit, one rejected PATCH reverted the dock,
 * and parallel PATCHes could clash on the unique order_index while swapping.
 */
async function saveSceneOrder() {
  sceneOrderSaving = true
  try {
    while (queuedSceneOrder) {
      const ids = queuedSceneOrder
      queuedSceneOrder = null
      try {
        await writes.track(ids, apiFetch(`/spaces/${props.spaceId}/scenes/order`, { method: 'PUT', body: { scene_ids: ids } }))
        savedSceneOrder = ids
      } catch (e: any) {
        if (queuedSceneOrder) continue // a newer order is about to be sent anyway
        ids.forEach(id => writes.forget(id))
        const back = new Map(scenes.value.map((s) => [s.id, s]))
        const restored = (savedSceneOrder ?? []).map((id, idx) => {
          const s = back.get(id)
          return s ? { ...s, order_index: idx } : null
        }).filter(Boolean) as any[]
        const restoredSet = new Set(savedSceneOrder ?? [])
        scenes.value = [...restored, ...scenes.value.filter((s) => !restoredSet.has(s.id))]
        showToast(e?.data?.statusMessage || 'Failed to save scene order', 'error')
      }
    }
  } finally {
    sceneOrderSaving = false
  }
}

/** Orphaned nav arrows, order gaps, and scenes whose processing was cut short (re-queued). */
async function repairTour() {
  lastRepairAt = Date.now()
  try {
    const repair = await apiFetch(`/spaces/${props.spaceId}/repair`, { method: 'POST', timeout: 45_000 }) as any
    const fixed = (repair?.orphansRemoved ?? 0) + (repair?.stuckReset ?? 0)
    if (fixed > 0) {
      const requeued = repair?.stuckRequeued ?? 0
      const gaveUp = repair?.stuckFailed ?? 0
      if (gaveUp > 0) showToast(`${gaveUp} scene${gaveUp === 1 ? '' : 's'} couldn't be processed. Delete and upload ${gaveUp === 1 ? 'it' : 'them'} again.`, 'error')
      else if (requeued > 0) showToast(`Restarted processing for ${requeued} stuck scene${requeued === 1 ? '' : 's'}`)
      else showToast('Tour cleaned up automatically')
      await fetchScenes()
    }
  } catch { /* ignore — repair is best-effort */ }
}

onMounted(async () => {
  isMounted = true
  window.addEventListener('keydown', handleKeydown)
  hydrateRecoverySnapshot()
  if (!planStore.plan) await planStore.fetchSubscriptionStatus()
  await fetchSpace(true)

  // Silently clean up orphaned nav arrows, order gaps, and stuck scenes on every mount.
  await repairTour()

  startSceneRealtime()
})

onBeforeUnmount(() => {
  isMounted = false
  window.removeEventListener('keydown', handleKeydown)
  window.onbeforeunload = null
  fetchScenesController?.abort()
  fetchScenesController = null
  stopSceneRealtime()
  replacePendingScenePreviewMap({})
  revokeAllLocalPanoramaUrls()
  if (processingPollTimer) { clearInterval(processingPollTimer); processingPollTimer = null }
})

/**
 * A hotspot list a reload brought back, merged with the one on screen: hotspots
 * with a save in flight (or that landed after the reload left) keep their local
 * copy, unsaved drafts stay, and arrows into a scene being deleted stay hidden.
 */
function mergeSceneHotspots(sceneId: string, server: EditorHotspot[], since: number): EditorHotspot[] {
  const merged = mergeById(server, hotspotsByScene.value[sceneId], id => writes.isNewerThan(id, since), h => h._pending === true)
  if (!deletingSceneIds.value.size) return merged
  return merged.filter(h => !(h.type === 'scene_link' && h.targetSceneId && deletingSceneIds.value.has(h.targetSceneId)))
}

async function fetchScenes() {
  const version = ++fetchScenesVersion
  fetchScenesController?.abort()
  fetchScenesController = new AbortController()
  const { signal } = fetchScenesController
  // Anything saved from here on is newer than what this request brings back.
  const since = writes.mark()

  try {
    const result = await apiFetch<any>(`/spaces/${props.spaceId}/scenes`, { signal })
    if (version !== fetchScenesVersion) return

    // Re-read local scenes AFTER the fetch resolves so any scenes removed by a
    // concurrent upload-failure handler are not re-inserted here.
    const optimisticLocalScenes = scenes.value.filter((s) => isLocalSceneId(s?.id))
    // Scenes edited or deleted while this request was out keep their local state.
    const loadedScenes = mergeById(
      toArrayPayload<any>(unwrapApiData<any>(result), 'scenes'),
      scenes.value.filter((s) => !isLocalSceneId(s?.id)),
      id => writes.isNewerThan(id, since) || deletingSceneIds.value.has(id),
      () => false,
      keepLocalSceneEdits,
    )
    const mergedScenes = [...loadedScenes]
    for (const localScene of optimisticLocalScenes) {
      if (!mergedScenes.some((s: any) => s.id === localScene.id)) {
        mergedScenes.push(localScene)
      }
    }
    scenes.value = mergedScenes

    const nextSceneUploadState = { ...sceneUploadStateById.value }
    const mergedSceneIds = new Set(mergedScenes.map((s: any) => s.id))
    for (const scene of loadedScenes) {
      const mapped = backendSceneStatusToUploadState(scene.status)
      if (mapped === 'ready') {
        delete nextSceneUploadState[scene.id]
      } else if ((mapped === 'processing' || mapped === 'failed') && (scene.thumbnail_url || scene.tiles_ready)) {
        // Status field is missing or stale but thumbnail confirms processing is done or tiles are usable.
        // Store 'ready' explicitly so sceneChips and hasProcessingScenes see the
        // correct state — deleting the entry would cause them to fall back to the
        // raw status string which still says 'processing' or 'failed'.
        nextSceneUploadState[scene.id] = 'ready'
      } else {
        nextSceneUploadState[scene.id] = mapped
      }
    }
    for (const id of Object.keys(nextSceneUploadState)) {
      if (!mergedSceneIds.has(id)) delete nextSceneUploadState[id]
    }
    sceneUploadStateById.value = nextSceneUploadState

    const newMap: Record<string, EditorHotspot[]> = {}
    const pendingPreviewNext = { ...pendingScenePreviewById.value }

    const hotspotTasks = loadedScenes.map(async (scene: any) => {
      // Release the local blob URL held for the PSV viewer once the server has a real URL.
      if (localPanoramaUrlById.value[scene.id] && scene?.raw_image_url) {
        deleteLocalPanoramaUrl(scene.id)
      }

      // Clear dock thumbnail blob:/data: previews once the server provides an HTTPS URL.
      const localPreview = pendingPreviewNext[scene.id]
      const isLocalPreview = localPreview?.startsWith('blob:') || localPreview?.startsWith('data:')
      if (isLocalPreview && (scene?.raw_image_url || scene?.thumbnail_url)) {
        delete pendingPreviewNext[scene.id]
      } else if (!isLocalPreview && scene?.thumbnail_url && backendSceneStatusToUploadState(scene.status) === 'ready') {
        delete pendingPreviewNext[scene.id]
      }

      // Server lists are merged with what's on screen only once every request
      // has landed (below) — merging here would miss edits made meanwhile.
      if (Array.isArray(scene.hotspots)) {
        return { sceneId: scene.id, server: mapDbHotspots(scene.hotspots) }
      }

      if (hotspotsByScene.value[scene.id] !== undefined) {
        return { sceneId: scene.id, server: null }
      }

      // Only eager-load hotspots for the active scene; all others load on-demand via selectScene()
      const activeId = selectedSceneId.value || loadedScenes[0]?.id
      if (scene.id !== activeId) return null

      try {
        const hRes = await apiFetch<any>(`/scenes/${scene.id}/hotspots`, { signal })
        if (version !== fetchScenesVersion) return null
        return {
          sceneId: scene.id,
          server: mapDbHotspots(toArrayPayload<any>(unwrapApiData<any>(hRes), 'hotspots')),
        }
      } catch (err: any) {
        if (isAbortError(err)) return null
        return { sceneId: scene.id, server: null }
      }
    })

    const hotspotResults = await Promise.all(hotspotTasks)
    if (version !== fetchScenesVersion) return
    for (const result of hotspotResults) {
      if (!result) continue
      newMap[result.sceneId] = result.server
        ? mergeSceneHotspots(result.sceneId, result.server, since)
        : (hotspotsByScene.value[result.sceneId] ?? [])
    }
    // Preserve cached hotspot data for scenes deferred this cycle
    for (const scene of mergedScenes) {
      if (!(scene.id in newMap) && hotspotsByScene.value[scene.id] !== undefined) {
        newMap[scene.id] = hotspotsByScene.value[scene.id]
      }
    }

    hotspotsByScene.value = newMap
    replacePendingScenePreviewMap(pendingPreviewNext)
    fetchScenesController = null

    if (mergedScenes.length) {
      if (!selectedSceneId.value || !mergedScenes.some((s: any) => s.id === selectedSceneId.value)) {
        // Restore last-visited scene for this space; fall back to first scene
        let restoredId = ''
        if (typeof window !== 'undefined' && props.spaceId) {
          try { restoredId = window.localStorage.getItem(`viewora_editor_scene_${props.spaceId}`) ?? '' } catch { /* noop */ }
        }
        const isValid = restoredId && mergedScenes.some((s: any) => s.id === restoredId)
        selectedSceneId.value = isValid ? restoredId : mergedScenes[0].id
      }
    } else {
      selectedSceneId.value = ''
    }
  } catch (err: any) {
    if (isAbortError(err)) return
    fetchScenesController = null
    showToast('Could not refresh scenes — showing last known state', 'error')
  }
}

function isAbortError(err: any): boolean {
  return err?.name === 'AbortError' || err?.cause?.name === 'AbortError' || err?.type === 'aborted'
}

const { start: startSceneRealtime, stop: stopSceneRealtime } = useEditorRealtime(
  props.spaceId,
  () => { if (isMounted) void fetchScenes() },
  () => isMounted,
  // Our own saves come back as realtime events. The save's response already
  // updated the screen, so reloading everything for them only wasted a request
  // and could put back a copy older than an edit made since.
  (table, payload) => {
    const row = payload?.new && Object.keys(payload.new).length ? payload.new : payload?.old
    if (table === 'hotspots' && payload?.eventType === 'INSERT') {
      return writes.isOwnEcho(row?.id) || writes.isOwnEcho(`create:${row?.scene_id}`)
    }
    return writes.isOwnEcho(row?.id)
  },
)

async function fetchHotspots(sceneId: string) {
  if (isLocalSceneId(sceneId)) return
  const since = writes.mark()
  try {
    const result = await apiFetch<any>(`/scenes/${sceneId}/hotspots`)
    if (!scenes.value.some(s => s.id === sceneId)) return // deleted while loading
    const list = mapDbHotspots(toArrayPayload<any>(unwrapApiData<any>(result), 'hotspots'))
    hotspotsByScene.value = { ...hotspotsByScene.value, [sceneId]: mergeSceneHotspots(sceneId, list, since) }
  } catch {
    if (!scenes.value.some(s => s.id === sceneId)) return
    hotspotsByScene.value = { ...hotspotsByScene.value, [sceneId]: hotspotsByScene.value[sceneId] || [] }
  }
}

async function selectScene(sceneId: string) {
  if (sceneId === selectedSceneId.value) return
  selectedSceneId.value = sceneId

  // Persist so refresh restores this scene instead of always going to scene 0
  if (typeof window !== 'undefined' && props.spaceId) {
    try { window.localStorage.setItem(`viewora_editor_scene_${props.spaceId}`, sceneId) } catch { /* noop */ }
  }

  const selected = scenes.value.find((s) => s.id === sceneId)
  if (selected && !sceneHasRenderableImage(selected) && selected.status !== 'ready') {
    showToast('Scene is still preparing. Showing latest ready view.', 'error')
  }
  if (!hotspotsByScene.value[sceneId]) await fetchHotspots(sceneId)
}

function handleHotspotClick(id: string) {
  const hotspot = activeSceneHotspots.value.find(h => h.id === id)
  if (!hotspot) return

  // Scene-link hotspots always navigate — exactly like tapping a chip in the dock.
  // No preview-mode gate: if you can see a nav arrow, clicking it should move you there.
  if (hotspot.type === 'scene_link' && hotspot.targetSceneId) {
    // Following a link ends "click anywhere to place hotspot" — the click was for navigating.
    if (editorStore.mode === 'hotspot') onCancelPlacement()
    void selectScene(hotspot.targetSceneId)
    return
  }

  // URL / info / media hotspots only act in preview mode so editing clicks don't
  // accidentally open browser tabs or trigger content panels.
  if (!isPreviewMode.value) return
  if (hotspot.type === 'url' && hotspot.url) {
    window.open(hotspot.url, '_blank', 'noopener,noreferrer')
  }
}

async function handleAddScene() {
  if (atSceneLimit.value) {
    toast.error(
      `Scene limit reached (${planStore.plan?.max_scenes_per_tour} on ${planStore.plan?.name || 'Free'} plan). Upgrade to add more scenes.`,
      { action: { label: 'Upgrade', onClick: () => navigateTo('/app/billing') } }
    )
    return
  }
  addSceneFileInput.value?.click()
}

function statusLabel(status?: string) {
  if (status === 'pending') return 'Queued'
  if (status === 'processing') return 'Processing'
  if (status === 'complete') return 'Complete'
  if (status === 'failed') return 'Failed'
  return 'Unknown'
}

function statusBadgeClass(status?: string) {
  if (status === 'pending') return 'canvas-badge--amber'
  if (status === 'processing') return 'canvas-badge--sky'
  if (status === 'failed') return 'canvas-badge--rose'
  return 'canvas-badge--emerald'
}

async function fetchSpace(silent = false) {
  try {
    const data = await apiFetch<any>(`/spaces/${props.spaceId}`)
    spaceLoadFailed.value = false
    space.value = data

    await fetchScenes()

    if (!selectedSceneId.value && scenes.value.length) selectedSceneId.value = scenes.value[0].id
  } catch (e: any) {
    if (!space.value) spaceLoadFailed.value = true
    if (!silent) showToast('Failed to load space data', 'error')
  }
}

// Expose for new UI components that need to read/drive editor state
defineExpose({
  space,
  scenes,
  sceneChips,
  selectedSceneId,
  activeScene,
  activeSceneHotspots,
  hotspotCount,
  publishing,
  inlineEditMode,
  hotspotDraftType,
  localUploads,
  selectScene,
  handleAddScene,
  handleTogglePublish,
  showToast,
  statusLabel,
  statusBadgeClass,
  // Lets the host page (pages/app/spaces/[id]/index.vue) silently refresh
  // this component's own space/title state after the Details tab saves
  // changes elsewhere — otherwise TopBar's pill would show a stale title
  // until a full reload.
  fetchSpace,
})
</script>

<style scoped>
.editor-shell {
  position: fixed;
  inset: 0;
  overflow: hidden;
  /* Pin the editor subtree to deep black regardless of the global app theme. */
  --bg: #000000;
  background: #000000;
}

/* ── Toast ─────────────────────────────────────────────────── */

/* ── Animations ────────────────────────────────────────────── */
.fade-smooth-enter-active, .fade-smooth-leave-active { transition: all 0.25s ease; }
.fade-smooth-enter-from, .fade-smooth-leave-to { opacity: 0; transform: translateY(6px); }

/* ── Share modal ───────────────────────────────────────────── */
.share-overlay {
  position: fixed;
  inset: 0;
  z-index: 200;
  background: rgba(60, 64, 67, 0.32);
  backdrop-filter: blur(10px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 18px;
}
/* ── Hotspot edit panel ──────────────────────────────────── */
.hs-edit-panel {
  position: fixed;
  bottom: 104px;
  left: 50%;
  transform: translateX(-50%);
  width: 308px;
  background: rgba(10, 12, 20, 0.96);
  border: 1px solid rgba(255, 255, 255, 0.10);
  border-radius: 16px;
  padding: 14px;
  z-index: 400;
  backdrop-filter: blur(12px);
}
.hs-edit-panel__header {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
}
.hs-edit-panel__dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
}
.hs-edit-panel__dot--info { background: rgba(255, 255, 255, 0.85); }
.hs-edit-panel__dot--url { background: #3B82F6; }
.hs-edit-panel__dot--scene_link { background: #3B82F6; }
.hs-edit-panel__title {
  font-size: 12px;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.85);
  flex: 1;
}
.hs-edit-panel__type-badge {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: rgba(255, 255, 255, 0.35);
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 5px;
  padding: 2px 7px;
}
.hs-edit-panel__close {
  width: 26px;
  height: 26px;
  border-radius: 7px;
  background: transparent;
  border: none;
  color: rgba(255, 255, 255, 0.3);
  font-size: 12px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background 120ms, color 120ms;
}
.hs-edit-panel__close:hover { background: rgba(255, 255, 255, 0.06); color: rgba(255, 255, 255, 0.6); }
.hs-edit-panel__type-tabs {
  display: flex;
  gap: 3px;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.07);
  border-radius: 8px;
  padding: 3px;
  margin-bottom: 12px;
}
.hs-edit-panel__type-tab {
  flex: 1;
  height: 24px;
  border-radius: 6px;
  background: transparent;
  border: none;
  color: rgba(255, 255, 255, 0.38);
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
  transition: background 120ms, color 120ms;
}
.hs-edit-panel__type-tab--active {
  background: rgba(255, 255, 255, 0.10);
  color: rgba(255, 255, 255, 0.85);
}
.hs-edit-panel__fields { display: flex; flex-direction: column; gap: 8px; margin-bottom: 12px; }
.hs-edit-panel__field { display: flex; flex-direction: column; gap: 4px; }
.hs-edit-panel__label-text {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: rgba(255, 255, 255, 0.35);
}
.hs-edit-panel__input {
  height: 32px;
  padding: 0 10px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.10);
  color: rgba(255, 255, 255, 0.85);
  font-size: 12px;
  font-weight: 500;
  outline: none;
  transition: border-color 120ms;
  width: 100%;
  box-sizing: border-box;
}
.hs-edit-panel__input:focus { border-color: rgba(59, 130, 246, 0.5); }
.hs-edit-panel__input::placeholder { color: rgba(255, 255, 255, 0.2); }
.hs-edit-panel__select { cursor: pointer; appearance: none; }
.hs-edit-panel__actions { display: flex; gap: 8px; }
.hs-edit-panel__save {
  flex: 1;
  height: 32px;
  border-radius: 8px;
  background: #3B82F6;
  border: none;
  color: #fff;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  transition: background 120ms;
  display: flex;
  align-items: center;
  justify-content: center;
}
.hs-edit-panel__save:hover { background: #2563EB; }
.hs-edit-panel__save:disabled { opacity: 0.5; cursor: not-allowed; }
.hs-edit-panel__del {
  height: 32px;
  padding: 0 12px;
  border-radius: 8px;
  background: transparent;
  border: 1px solid rgba(239, 68, 68, 0.28);
  color: #f87171;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  transition: background 120ms;
}
.hs-edit-panel__del:hover { background: rgba(239, 68, 68, 0.10); }
.hs-edit-panel__del:disabled { opacity: 0.5; cursor: not-allowed; }
.hs-edit-panel__spin {
  display: inline-block;
  width: 11px;
  height: 11px;
  border: 1.5px solid rgba(255,255,255,0.4);
  border-top-color: #fff;
  border-radius: 50%;
  animation: hs-spin 0.6s linear infinite;
}
@keyframes hs-spin { to { transform: rotate(360deg); } }

/* ── Scene rename popover ───────────────────────────────── */
.rename-popover {
  position: fixed;
  /* Above the dock (its folder names and cards), not on top of it. */
  bottom: 232px;
  left: 50%;
  transform: translateX(-50%);
  width: 300px;
  max-height: calc(100vh - 248px);
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: none;
  /* The dock's glass, a shade darker: this panel is text and must read over bright rooms. */
  background:
    linear-gradient(180deg, rgba(255,255,255,0.08) 0%, rgba(255,255,255,0.03) 26%, rgba(0,0,0,0.14) 100%),
    rgba(10, 12, 20, 0.66);
  backdrop-filter: blur(30px) saturate(1.1) brightness(1.02);
  -webkit-backdrop-filter: blur(30px) saturate(1.1) brightness(1.02);
  border: 1px solid rgba(255, 255, 255, 0.14);
  border-radius: 14px;
  padding: 14px;
  z-index: 400;
  box-shadow:
    inset 0 1px 0 rgba(255,255,255,0.12),
    0 24px 60px rgba(0,0,0,0.40);
}
.rename-popover__label {
  display: block;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: rgba(255, 255, 255, 0.35);
  margin-bottom: 8px;
}
.cat-pick { margin-bottom: 12px; }
.cat-pick__field { position: relative; display: flex; align-items: center; }
.cat-pick__icon { position: absolute; left: 10px; color: rgba(255,255,255,0.35); pointer-events: none; }
.cat-pick__input {
  width: 100%; height: 34px; padding: 0 30px 0 30px; box-sizing: border-box;
  border-radius: 10px; background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.10);
  color: rgba(255,255,255,0.9); font-size: 12px; font-weight: 600; outline: none; transition: border-color 120ms;
}
.cat-pick__input:focus { border-color: rgba(59,130,246,0.5); }
.cat-pick__input::placeholder { color: rgba(255,255,255,0.25); font-weight: 500; }
.cat-pick__clear {
  position: absolute; right: 6px; width: 22px; height: 22px; border-radius: 6px; border: none;
  background: transparent; color: rgba(255,255,255,0.4); font-size: 11px; cursor: pointer;
}
.cat-pick__clear:hover { background: rgba(255,255,255,0.08); color: #fff; }
.cat-pick__list {
  display: flex; flex-direction: column; gap: 4px; margin-top: 6px; padding: 4px;
  max-height: 188px; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin;
  border-radius: 12px; background: rgba(0,0,0,0.18); border: 1px solid rgba(255,255,255,0.06);
}
@media (max-height: 820px) {
  .cat-pick__list { max-height: 152px; }
}
.cat-pick__row {
  display: flex; align-items: center; gap: 9px; width: 100%; min-height: 36px; padding: 4px 8px 4px 4px;
  border-radius: 9px; border: 1px solid transparent; background: transparent; text-align: left;
  color: rgba(255,255,255,0.78); font-size: 12px; font-weight: 600; cursor: pointer;
  transition: background 120ms, border-color 120ms, color 120ms;
}
.cat-pick__row:hover { background: rgba(255,255,255,0.06); color: #fff; }
/* Selected: the dock's active card — a lifted glass tile with a bright edge. */
.cat-pick__row--on {
  background: rgba(255,255,255,0.12); border-color: rgba(255,255,255,0.35); color: #fff;
  box-shadow: inset 0 1px 0 rgba(255,255,255,0.12);
}
.cat-pick__thumb {
  flex-shrink: 0; width: 44px; height: 26px; border-radius: 6px; overflow: hidden;
  display: flex; align-items: center; justify-content: center;
  background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.10);
  color: rgba(255,255,255,0.45); font-size: 14px; font-weight: 600;
}
.cat-pick__thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
.cat-pick__name { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
/* Count: the dock folder-label's number. */
.cat-pick__count {
  flex-shrink: 0; min-width: 18px; text-align: right;
  font-size: 10.5px; font-weight: 700; color: rgba(255,255,255,0.5); font-variant-numeric: tabular-nums;
}
.cat-pick__row--new .cat-pick__thumb { color: #93c5fd; border-style: dashed; }
.cat-pick__sub { display: block; margin: 8px 2px -2px; font-size: 10.5px; font-weight: 600; color: rgba(255,255,255,0.45); }
.cat-pick__becomes {
  flex-shrink: 0; max-width: 46%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  font-size: 10.5px; font-weight: 600; color: rgba(147,197,253,0.85);
}
.cat-pick__empty { margin: 0; padding: 10px 8px; font-size: 11px; color: rgba(255,255,255,0.45); }
.cat-pick__note { margin: 6px 2px 0; font-size: 10.5px; line-height: 1.35; color: rgba(255,255,255,0.45); }
.rename-popover__chips { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 6px; max-width: 260px; }
.rename-popover__chip {
  padding: 3px 8px; border-radius: 999px; border: 1px solid rgba(255,255,255,0.12);
  background: rgba(255,255,255,0.05); color: rgba(255,255,255,0.7); font-size: 10.5px; font-weight: 700; cursor: pointer;
}
.rename-popover__chip:hover { background: rgba(255,255,255,0.1); }
.rename-popover__chip--on { background: #2563eb; border-color: #2563eb; color: #fff; }
.rename-popover__input {
  width: 100%;
  height: 32px;
  padding: 0 10px;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.10);
  color: rgba(255, 255, 255, 0.85);
  font-size: 12px;
  font-weight: 500;
  outline: none;
  transition: border-color 120ms;
  box-sizing: border-box;
  margin-bottom: 10px;
}
.rename-popover__input:focus { border-color: rgba(59, 130, 246, 0.5); }
.rename-popover__input::placeholder { color: rgba(255, 255, 255, 0.2); }
.rename-popover__actions { display: flex; gap: 8px; }
.rename-popover__moves { display: flex; gap: 6px; margin: 10px 0 8px; }
.rename-popover__move {
  flex: 1;
  min-width: 0;
  height: 28px;
  padding: 0 8px;
  border-radius: 7px;
  border: 1px solid rgba(255, 255, 255, 0.10);
  background: rgba(255, 255, 255, 0.04);
  color: rgba(255, 255, 255, 0.75);
  font-size: 11px;
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  cursor: pointer;
}
.rename-popover__move:hover:not(:disabled) { background: rgba(255, 255, 255, 0.09); color: #fff; }
.rename-popover__move:disabled { opacity: 0.3; cursor: default; }
.rename-popover__hint { display: block; margin: 8px 0 10px; font-size: 11px; line-height: 1.35; color: rgba(255, 255, 255, 0.5); }
.rename-popover__save {
  flex: 1;
  height: 30px;
  border-radius: 8px;
  background: #3B82F6;
  border: none;
  color: #fff;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  transition: background 120ms;
}
.rename-popover__save:hover { background: #2563EB; }
.rename-popover__save:disabled { opacity: 0.5; cursor: not-allowed; }
.rename-popover__cancel {
  width: 30px;
  height: 30px;
  border-radius: 8px;
  background: transparent;
  border: 1px solid rgba(255, 255, 255, 0.08);
  color: rgba(255, 255, 255, 0.35);
  font-size: 13px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background 120ms, color 120ms;
}
.rename-popover__cancel:hover { background: rgba(255, 255, 255, 0.06); color: rgba(255, 255, 255, 0.6); }

/* ── Settings modal (legacy — replaced by ts-* below) ───── */
.settings-modal {
  width: 100%;
  max-width: 380px;
  background:
    linear-gradient(180deg, rgba(255,255,255,0.08) 0%, rgba(255,255,255,0.03) 26%, rgba(0,0,0,0.14) 100%),
    rgba(10,12,20,0.42);
  backdrop-filter: blur(30px) saturate(1.1) brightness(1.02);
  -webkit-backdrop-filter: blur(30px) saturate(1.1) brightness(1.02);
  border: 1px solid rgba(255,255,255,0.14);
  border-radius: 20px;
  padding: 24px;
  box-shadow:
    inset 0 1px 0 rgba(255,255,255,0.12),
    0 28px 72px rgba(0,0,0,0.42);
}
.settings-modal__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 22px;
}
.settings-modal__title {
  font-size: 16px;
  font-weight: 800;
  color: rgba(255,255,255,0.9);
}
.settings-modal__field {
  margin-bottom: 18px;
}
.settings-modal__field-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}
.settings-modal__label {
  font-size: 12px;
  font-weight: 700;
  color: rgba(255,255,255,0.65);
}
.settings-modal__sublabel {
  font-size: 11px;
  color: rgba(255,255,255,0.35);
  margin-top: 2px;
}
.settings-modal__value {
  font-size: 12px;
  font-weight: 700;
  color: rgba(255,255,255,0.45);
  font-family: monospace;
  min-width: 40px;
  text-align: right;
}
.settings-modal__range {
  width: 100%;
  accent-color: #3B82F6;
  cursor: pointer;
}
.settings-modal__toggle-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 14px 0;
  border-top: 1px solid rgba(255,255,255,0.05);
  border-bottom: 1px solid rgba(255,255,255,0.05);
  margin-bottom: 22px;
}
.settings-modal__toggle {
  width: 40px;
  height: 24px;
  border-radius: 12px;
  background: rgba(255,255,255,0.10);
  border: 1px solid rgba(255,255,255,0.12);
  padding: 2px;
  cursor: pointer;
  transition: background 180ms, border-color 180ms;
  display: flex;
  align-items: center;
  flex-shrink: 0;
}
.settings-modal__toggle--on {
  background: #3B82F6;
  border-color: #3B82F6;
  justify-content: flex-end;
}
.settings-modal__toggle-thumb {
  width: 18px;
  height: 18px;
  border-radius: 9px;
  background: rgba(255,255,255,0.9);
  box-shadow: 0 1px 3px rgba(0,0,0,0.3);
  transition: background 180ms;
}
.settings-modal__actions {
  display: flex;
  gap: 8px;
}
.settings-modal__save {
  flex: 1;
  height: 40px;
  border-radius: 10px;
  background: #3B82F6;
  border: none;
  color: #fff;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  transition: background 120ms;
  display: flex;
  align-items: center;
  justify-content: center;
}
.settings-modal__save:hover { background: #2563EB; }
.settings-modal__save:disabled { opacity: 0.5; cursor: not-allowed; }
.settings-modal__cancel {
  height: 40px;
  padding: 0 18px;
  border-radius: 10px;
  background: transparent;
  border: 1px solid rgba(255,255,255,0.08);
  color: rgba(255,255,255,0.4);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: background 120ms, color 120ms;
}
.settings-modal__cancel:hover { background: rgba(255,255,255,0.05); color: rgba(255,255,255,0.7); }

/* ── Rename popover delete section ──────────────────────── */
.rename-popover__delete-row {
  display: flex;
  gap: 6px;
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px solid rgba(255,255,255,0.05);
}
.rename-popover__del {
  flex: 1;
  height: 28px;
  border-radius: 7px;
  background: transparent;
  border: 1px solid rgba(239,68,68,0.22);
  color: rgba(248,113,113,0.7);
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
  transition: background 120ms, color 120ms, border-color 120ms;
}
.rename-popover__del:hover:not(:disabled) { background: rgba(239,68,68,0.10); color: #f87171; border-color: rgba(239,68,68,0.40); }
.rename-popover__del:disabled { opacity: 0.35; cursor: not-allowed; }
.rename-popover__del-confirm {
  flex: 1;
  height: 28px;
  border-radius: 7px;
  background: rgba(239,68,68,0.15);
  border: 1px solid rgba(239,68,68,0.40);
  color: #f87171;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
  transition: background 120ms;
  display: flex;
  align-items: center;
  justify-content: center;
}
.rename-popover__del-confirm:hover:not(:disabled) { background: rgba(239,68,68,0.25); }
.rename-popover__del-confirm:disabled { opacity: 0.5; cursor: not-allowed; }
.rename-popover__del-abort {
  height: 28px;
  padding: 0 10px;
  border-radius: 7px;
  background: transparent;
  border: 1px solid rgba(255,255,255,0.08);
  color: rgba(255,255,255,0.35);
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  transition: background 120ms, color 120ms;
}
.rename-popover__del-abort:hover { background: rgba(255,255,255,0.06); color: rgba(255,255,255,0.6); }

/* ── Tour Settings Panel (ts-*) ─────────────────────────── */
/* As wide as the screen: the sidebar measures its parent to pick its phone layout. */
.editor-sidebar-preview { position: fixed; inset: 0; z-index: 40; pointer-events: none; }
@media (max-width: 900px), (max-height: 520px) { .editor-sidebar-preview--editing { display: none; } }

.ts-overlay {
  position: fixed; inset: 0; z-index: 200;
  background: rgba(0,0,0,0.5);
  backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px);
  display: flex; align-items: center; justify-content: center; padding: 20px;
}
.ts-overlay--peek { background: transparent; backdrop-filter: none; -webkit-backdrop-filter: none; justify-content: flex-end; pointer-events: none; }
.ts-overlay--peek .ts-panel { pointer-events: auto; }
.ts-panel {
  width: 100%; max-width: 480px; max-height: 88vh;
  background: #0e0e12;
  border: 1px solid rgba(255,255,255,0.1);
  border-radius: 12px;
  display: flex; flex-direction: column; overflow: hidden;
  box-shadow: 0 40px 100px rgba(0,0,0,0.7);
}
.ts-header {
  display: flex; align-items: center; justify-content: space-between;
  padding: 16px 20px;
  border-bottom: 1px solid rgba(255,255,255,0.06);
  flex-shrink: 0;
}
.ts-header__title { font-size: 14px; font-weight: 700; color: rgba(255,255,255,0.9); letter-spacing: -0.01em; }
.ts-close {
  width: 28px; height: 28px; border-radius: 6px;
  background: transparent; border: none; color: rgba(255,255,255,0.3);
  cursor: pointer; display: flex; align-items: center; justify-content: center;
  transition: color 120ms, background 120ms;
}
.ts-close:hover { color: rgba(255,255,255,0.8); background: rgba(255,255,255,0.07); }
.ts-body { flex: 1; overflow-y: auto; min-height: 0; }
.ts-scroll::-webkit-scrollbar { width: 3px; }
.ts-scroll::-webkit-scrollbar-track { background: transparent; }
.ts-scroll::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.1); border-radius: 2px; }
.ts-section { padding: 20px; border-bottom: 1px solid rgba(255,255,255,0.05); }
.ts-section:last-child { border-bottom: none; }
.ts-start-sub { margin: 4px 0 10px; line-height: 1.45; }
.ts-start-row { display: flex; gap: 8px; }
.ts-seg { display: grid; grid-template-columns: 1fr 1fr; gap: 2px; padding: 2px; margin: 8px 0 6px; border-radius: 9px; background: rgba(255,255,255,0.06); }
.ts-seg--3 { grid-template-columns: 1fr 1fr 1fr; }
.ts-seg button { height: 32px; border: 0; border-radius: 7px; background: transparent; color: rgba(255,255,255,0.55); font: inherit; font-size: 12px; font-weight: 600; cursor: pointer; transition: background 120ms ease, color 120ms ease; }
.ts-seg button:hover:not(:disabled):not(.on) { color: rgba(255,255,255,0.85); }
.ts-seg button.on { background: rgba(255,255,255,0.14); color: #fff; }
.ts-seg button:disabled:not(.on) { opacity: 0.4; cursor: default; }
.ts-seg button:focus-visible { outline: 2px solid #60a5fa; outline-offset: 1px; }
.ts-start-btn { height: 32px; padding: 0 14px; border-radius: 8px; border: 1px solid rgba(34,197,94,0.5); background: rgba(34,197,94,0.14); color: #86efac; font-size: 12px; font-weight: 700; cursor: pointer; }
.ts-start-btn:hover:not(:disabled) { background: rgba(34,197,94,0.24); }
.ts-start-btn:disabled { opacity: 0.5; cursor: default; }
.ts-limit-row { flex-wrap: wrap; }
.ts-limit--next { border-color: #60a5fa !important; color: #fff !important; }
.ts-hidden-input { display: none; }
.ts-err { color: #f87171; }
.ts-start-btn--ghost { border-color: rgba(255,255,255,0.14); background: rgba(255,255,255,0.06); color: rgba(255,255,255,0.75); }
.ts-field { margin-bottom: 16px; }
.ts-field:last-child { margin-bottom: 0; }
.ts-field__label {
  display: block; font-size: 11px; font-weight: 600;
  color: rgba(255,255,255,0.55); margin-bottom: 7px; letter-spacing: 0.01em;
}
.ts-slider-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 7px; }
.ts-slider-val { font-size: 11px; font-weight: 700; color: rgba(255,255,255,0.5); font-family: ui-monospace, monospace; }
.ts-range {
  width: 100%; height: 3px; appearance: none;
  background: rgba(255,255,255,0.12); border-radius: 2px; cursor: pointer; outline: none;
}
.ts-range::-webkit-slider-thumb {
  appearance: none; width: 14px; height: 14px; border-radius: 50%;
  background: #fff; border: 2px solid rgba(0,0,0,0.4);
  box-shadow: 0 2px 6px rgba(0,0,0,0.5); cursor: pointer;
}
.ts-toggle-row {
  display: flex; align-items: center; justify-content: space-between; gap: 16px;
  padding-top: 14px; border-top: 1px solid rgba(255,255,255,0.05);
}
.ts-toggle-sub { font-size: 10px; color: rgba(255,255,255,0.28); font-weight: 500; margin-top: 2px; }
.ts-toggle {
  width: 38px; height: 22px; border-radius: 11px;
  background: rgba(255,255,255,0.1); border: 1px solid rgba(255,255,255,0.1);
  padding: 2px; cursor: pointer; display: flex; align-items: center;
  justify-content: flex-start; flex-shrink: 0;
  transition: background 200ms, border-color 200ms;
}
.ts-toggle--on { background: rgba(255,255,255,0.9); border-color: transparent; justify-content: flex-end; }
.ts-toggle-thumb {
  width: 16px; height: 16px; border-radius: 50%;
  background: rgba(255,255,255,0.6); box-shadow: 0 1px 4px rgba(0,0,0,0.4);
  transition: background 200ms;
}
.ts-toggle--on .ts-toggle-thumb { background: #111; }
.ts-footer {
  display: flex; gap: 8px; padding: 14px 20px;
  border-top: 1px solid rgba(255,255,255,0.06); flex-shrink: 0;
}
.ts-btn-save {
  flex: 1; height: 38px; border-radius: 7px;
  background: #ffffff; border: none; color: #0e0e12;
  font-size: 12px; font-weight: 800; cursor: pointer;
  display: flex; align-items: center; justify-content: center; gap: 6px;
  letter-spacing: 0.02em; transition: background 130ms; font-family: inherit;
}
.ts-btn-save:hover { background: rgba(255,255,255,0.88); }
.ts-btn-save:active { transform: scale(0.98); }
.ts-btn-save:disabled { opacity: 0.4; cursor: not-allowed; transform: none; }
.ts-btn-cancel {
  height: 38px; padding: 0 16px; border-radius: 7px;
  background: transparent; border: 1px solid rgba(255,255,255,0.1);
  color: rgba(255,255,255,0.45); font-size: 12px; font-weight: 600;
  cursor: pointer; transition: border-color 130ms, color 130ms; font-family: inherit;
}
.ts-btn-cancel:hover { border-color: rgba(255,255,255,0.2); color: rgba(255,255,255,0.75); }
.ts-spin {
  display: inline-block; width: 12px; height: 12px;
  border: 1.5px solid rgba(0,0,0,0.3); border-top-color: #000;
  border-radius: 50%; animation: ts-spin-anim 0.6s linear infinite;
}
@keyframes ts-spin-anim { to { transform: rotate(360deg); } }
.ts-slide-enter-active { animation: ts-panel-in 220ms cubic-bezier(0.34,1.4,0.64,1) forwards; }
.ts-slide-leave-active { animation: ts-panel-out 160ms ease-in forwards; }
@keyframes ts-panel-in  { from { opacity:0; transform:scale(0.94) translateY(8px); } to { opacity:1; transform:scale(1) translateY(0); } }
@keyframes ts-panel-out { from { opacity:1; transform:scale(1); } to { opacity:0; transform:scale(0.96); } }

@media (max-width: 768px) {
  .editor-shell {
    overflow: hidden;
  }

  .ts-overlay,
  .share-overlay {
    padding: 12px;
  }

  .ts-panel,
  .share-modal,
  .hs-edit-panel,
  .rename-popover {
    width: calc(100vw - 24px);
    max-width: none;
  }

  .ts-panel {
    max-height: calc(100vh - 24px);
  }

  .ts-body,
  .ts-scroll {
    -webkit-overflow-scrolling: touch;
    overscroll-behavior: contain;
    touch-action: pan-y;
  }

  .hs-edit-panel,
  .rename-popover {
    left: 12px;
    right: 12px;
    bottom: 12px;
    transform: none;
  }

  .rename-popover {
    max-height: calc(100vh - 24px);
  }

  .share-modal {
    border-radius: 16px;
  }

  .share-modal__topbar,
  .share-modal__tabs,
  .share-modal__body {
    padding-left: 16px;
    padding-right: 16px;
  }

  .share-modal__share-row {
    gap: 10px;
  }

  .share-modal__preview-frame {
    height: 220px;
  }
}

@media (max-width: 640px) {
  .ts-header,
  .ts-section,
  .ts-footer {
    padding-left: 14px;
    padding-right: 14px;
  }

  .ts-panel {
    border-radius: 18px;
  }
}

/* ── AI Auto-link modal ─────────────────────────────────────── */
.al-modal {
  background: #fff;
  border-radius: 16px;
  width: min(540px, calc(100vw - 32px));
  max-height: 80vh;
  overflow-y: auto;
  padding: 20px;
  box-shadow: 0 24px 80px rgba(0,0,0,0.22);
}

.al-loading {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding: 32px 0;
}
.al-loading__text { font-size: 14px; font-weight: 600; color: #111; }
.al-loading__sub  { font-size: 12px; color: #888; }
.al-loading__hint { max-width: 360px; text-align: center; font-size: 12px; line-height: 1.45; color: #777; }
.al-progress { width: min(360px, 100%); height: 6px; overflow: hidden; border-radius: 999px; background: #e7e9ed; }
.al-progress span { display: block; height: 100%; border-radius: inherit; background: #3b82f6; transition: width 160ms ease; }

.al-error {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 20px 0;
  color: #c0392b;
  font-size: 13px;
}

.al-section-label {
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #888;
  margin: 18px 0 8px;
}
.al-section-label:first-child { margin-top: 4px; }

.al-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.al-item {
  border-radius: 8px;
  overflow: hidden;
}
.al-item__label {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 9px 10px;
  cursor: pointer;
  border-radius: 8px;
  transition: background 120ms;
}
.al-item__label:hover { background: #f5f5f5; }

.al-checkbox {
  margin-top: 2px;
  width: 15px;
  height: 15px;
  accent-color: #3b82f6;
  flex-shrink: 0;
}
.al-checkbox:disabled { opacity: 0.45; cursor: not-allowed; }

.al-item__text {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
  font-size: 13px;
  color: #222;
  line-height: 1.4;
}
.al-item__from   { color: #666; }
.al-item__arrow  { color: #999; font-size: 12px; }
.al-item__detail {
  display: block;
  width: 100%;
  font-size: 11px;
  color: #999;
  margin-top: 1px;
}

.al-item--danger .al-item__label:hover { background: #fff5f5; }

.al-item__badge {
  display: inline-flex;
  align-items: center;
  padding: 1px 6px;
  border-radius: 4px;
  font-size: 10px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.al-item__badge--remove {
  background: #fee2e2;
  color: #dc2626;
}
.al-item__badge--ready {
  background: var(--success-bg);
  color: var(--success);
}
.al-item__badge--review {
  background: var(--warning-bg);
  color: var(--warning);
}
.al-item__badge--manual {
  background: var(--surface-alt);
  color: var(--text-muted);
}

.al-review-note {
  margin: -2px 0 9px;
  font-size: 12px;
  line-height: 1.45;
  color: var(--text-muted);
}

.al-notes {
  margin: 0 0 14px;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid #f0d27a;
  background: #fffaeb;
  font-size: 13px;
  line-height: 1.45;
  color: #3d3418;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.al-notes p { margin: 0; }
.al-notes strong { color: #1f1a0b; }
.al-notes__sub { color: #6b5e35; font-size: 12px; }
.al-notes--warning .al-btn { align-self: flex-start; margin-top: 2px; }
/* The topbar classes are styled inside ShareModal.vue (scoped), so this window needs its own. */
.al-modal .share-modal__topbar { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin: -4px 0 12px; }
.al-modal .share-modal__title { margin: 0; font-size: 17px; font-weight: 700; color: #202124; }
.al-modal .share-modal__close { flex: none; width: 36px; height: 36px; border-radius: 50%; border: none; background: transparent; color: #5f6368; display: flex; align-items: center; justify-content: center; cursor: pointer; }
.al-modal .share-modal__close:hover { background: rgba(60, 64, 67, 0.08); color: #202124; }
.al-modal .share-modal__close:focus-visible { outline: 2px solid #1a73e8; outline-offset: 2px; }
.al-empty {
  padding: 24px 0;
  text-align: center;
  font-size: 13px;
  color: #888;
}

.al-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 20px;
  padding-top: 16px;
  border-top: 1px solid #f0f0f0;
}

.al-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 36px;
  padding: 0 16px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  border: none;
  transition: background 120ms, opacity 120ms;
}
.al-btn:disabled { opacity: 0.45; cursor: not-allowed; }
.al-btn--secondary { background: #f0f0f0; color: #333; }
.al-btn--secondary:hover:not(:disabled) { background: #e5e5e5; }
.al-btn--primary { background: #3b82f6; color: #fff; }
.al-btn--primary:hover:not(:disabled) { background: #2563eb; }

@media (prefers-reduced-motion: reduce) {
  .al-progress span { transition: none; }
}

.al-spinner {
  width: 22px;
  height: 22px;
  border: 2px solid rgba(0,0,0,0.1);
  border-top-color: #3b82f6;
  border-radius: 50%;
  animation: spin 0.7s linear infinite;
}
.al-spinner--sm {
  width: 14px;
  height: 14px;
  border-color: rgba(255,255,255,0.3);
  border-top-color: #fff;
}

/* ── Mobile: strip backdrop-filter from the entire editor ── */
@media (hover: none) and (pointer: coarse) {
  * { backdrop-filter: none !important; -webkit-backdrop-filter: none !important; }
}
</style>
