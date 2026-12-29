<template>
  <div ref="viewerRootEl" class="public-viewer" :class="{ 'public-viewer--chrome-hidden': chromeHidden, 'public-viewer--vr': stereoActive, 'public-viewer--pseudo-fs': pseudoFullscreen, 'public-viewer--map-crowded': floorMapCrowded, 'public-viewer--rail-lifted': dockLift.rail !== null, 'public-viewer--wa-lifted': dockLift.wa !== null, 'public-viewer--rail-tight': dockLift.railTight, 'public-viewer--mode-switch': showPhotoSwitch, 'public-viewer--powered': props.poweredBy && !props.hideOwnChrome, 'public-viewer--simple': simpleView, 'public-viewer--intro': hasTourData && !vtReady && !vtError && !props.hideIntro, 'public-viewer--revealed': vtReady }" :style="dockLiftStyle" @click="onViewerClick">

    <!-- Aerial plot map: flat drone photos with plots drawn on them -->
    <button
      v-if="aerialMaps.length && hasTourData && !chromeHidden && !showAerial"
      type="button"
      class="plot-map-btn"
      :style="{ top: plotLegend.length ? '102px' : '58px' }"
      @click.stop="showAerial = true"
    >
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7l6-3 6 3 6-3v13l-6 3-6-3-6 3z"/><path d="M9 4v13M15 7v13"/></svg>
      {{ aerialHasPlots ? 'Plot map' : 'Map' }}
    </button>
    <AerialMapViewer
      v-if="showAerial || (!hasTourData && aerialMaps.length)"
      :maps="aerialMaps"
      :closable="hasTourData"
      :scenes="aerialScenes"
      :active-scene-id="beenIn360 ? vtActiveNodeId : null"
      @close="showAerial = false"
      @open-scene="openSceneFromMap"
      @enquire="onAerialEnquire"
      @click.stop
    />

    <!-- Venue map: mall directory with search and routes between shops -->
    <button
      v-if="venueFloors.length && !chromeHidden && !showVenue && !showAerial"
      type="button"
      ref="venueBtnEl"
      class="plot-map-btn venue-map-btn"
      :style="{ '--venue-top': venueTop }"
      @click.stop="openVenue"
    >
      <!-- Raised white pill in a glass track (dock style), pin behind it -->
      <span class="venue-map-btn__face">{{ venueFindLabel }}</span>
      <span class="venue-map-btn__pin" aria-hidden="true">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>
      </span>
    </button>
    <VenueMapViewer
      v-if="showVenue || (!hasTourData && venueFloors.length)"
      :floors="venueFloors"
      :closable="hasTourData"
      :scenes="tourScenes"
      :active-scene-id="vtActiveNodeId"
      :initial-to="venueInitial.to"
      :initial-from="venueInitial.from"
      :initial-edit="venueInitial.edit"
      :back-label="routeGuide ? 'Back to your 360° walk' : 'Back to the 360° tour'"
      @close="showVenue = false"
      @open-scene="openSceneFromVenue"
      @walk-route="startRouteGuide"
      @route-gap="reportRouteGap"
      @track="(ev: string, p?: Record<string, unknown>) => $posthog?.capture(ev, p)"
      @click.stop
    />

    <!-- 3D floor map: only after the first 360 is up, so it never competes with it. -->
    <button
      v-if="map3dModel && hasTourData && vtReady && !chromeHidden && !show3dMap && !showAerial && !showVenue && !stereoActive"
      type="button"
      class="plot-map-btn map3d-btn"
      :style="{ top: map3dTop }"
      @click.stop="open3dMap"
    >
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/></svg>
      3D map
    </button>
    <Map3DViewer
      v-if="show3dMap && map3dModel"
      :model="map3dModel"
      :scenes="map3dScenes"
      :active-scene-id="vtActiveNodeId || null"
      :title="(props.tour as any)?.space?.title || 'this place'"
      :has-floor-plan="showMinimap"
      :back-label="routeGuide ? 'Back to your 360° walk' : '360° tour'"
      @close="show3dMap = false"
      @open-scene="openSceneFrom3d"
      @use-floor-plan="show3dMap = false"
      @track="(ev: string, p?: Record<string, unknown>) => $posthog?.capture(ev, p)"
      @click.stop
    />

    <!-- 360° / Photos switch: listings with regular photos as well as 360
         scenes. Stays on top of the gallery, so going back is one tap. -->
    <div
      v-if="showPhotoSwitch"
      class="mode-switch"
      :class="{ 'mode-switch--photos': showPhotos }"
      role="tablist"
      aria-label="View"
      @click.stop
    >
      <span class="mode-switch__pill" aria-hidden="true" />
      <button type="button" role="tab" class="mode-switch__btn" :class="{ 'mode-switch__btn--on': !showPhotos }" :aria-selected="!showPhotos" @click="setPhotosOpen(false)">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><ellipse cx="12" cy="12" rx="10" ry="4"/><path d="M12 2a10 10 0 0 1 0 20 10 10 0 0 1 0-20"/></svg>
        360°<span class="mode-switch__long">&nbsp;Tour</span>
      </button>
      <button type="button" role="tab" class="mode-switch__btn" :class="{ 'mode-switch__btn--on': showPhotos }" :aria-selected="showPhotos" :aria-label="`Photos, ${galleryPhotos.length}`" @click="setPhotosOpen(true)">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2.5"/><circle cx="9" cy="10.5" r="1.6"/><path d="m21 16-5-5-8 8"/></svg>
        <span class="mode-switch__word">Photos</span>
        <span class="mode-switch__count">{{ galleryPhotos.length }}</span>
      </button>
    </div>
    <Transition name="photos-fade">
      <PhotoGallery
        v-if="showPhotos"
        :photos="galleryPhotos"
        :title="props.tour?.space?.title || 'Listing'"
        @close="setPhotosOpen(false)"
        @view="onPhotoViewed"
      />
    </Transition>

    <!-- Floor-plan minimap: floor switcher under the map (2+ floors) -->
    <div
      v-if="showMinimap && floorMapFloors.length > 1 && vtReady && !chromeHidden && !stereoActive && !floorMapCrowded && floorMapView === 'normal' && !dockTabsOnScreen"
      class="floor-switch"
      :class="{ 'floor-switch--compact': floorMapCompact }"
      role="tablist"
      aria-label="Floors"
      @click.stop
    >
      <button
        v-for="f in floorMapFloors"
        :key="f.id"
        type="button"
        role="tab"
        class="floor-switch__btn"
        :class="{ 'floor-switch__btn--on': f.id === floorMapFloorId }"
        :aria-selected="f.id === floorMapFloorId"
        @click="browseDockFloor(f.id)"
      >{{ f.name }}</button>
    </div>

    <!-- Land: plot availability for the current view -->
    <Transition name="scene-toast">
      <div
        v-if="plotLegend.length && vtReady && !chromeHidden"
        class="plot-legend"
        role="status"
        :aria-label="plotLegend.map(l => `${l.count} ${l.label}`).join(', ')"
      >
        <span class="plot-legend__title">Plots</span>
        <span v-for="l in plotLegend" :key="l.key" class="plot-legend__item">
          <span class="plot-legend__dot" :style="{ background: l.color }" />
          {{ l.count }} {{ l.label.toLowerCase() }}
        </span>
      </div>
    </Transition>

    <!-- VR: one reticle per eye; doorways glow when near the centre of view,
         and looking at one for a moment (or tapping) walks through it. -->
    <div v-if="stereoActive" class="vr-layer" aria-hidden="true">
      <div v-for="eye in 2" :key="eye" class="vr-eye" :class="eye === 1 ? 'vr-eye--l' : 'vr-eye--r'">
        <span
          v-for="d in vrDoors"
          :key="d.id"
          class="vr-door"
          :class="{ 'vr-door--aim': d.id === vrAimId }"
          :style="{ left: `${d.x}%`, top: `${d.y}%` }"
        ><i /><b v-if="d.label">{{ d.label }}</b></span>
        <svg class="vr-reticle" :class="{ 'vr-reticle--aim': !!vrAimId }" viewBox="0 0 40 40">
          <circle cx="20" cy="20" r="3" class="vr-reticle__dot" />
          <circle cx="20" cy="20" r="14" class="vr-reticle__ring" :style="{ strokeDashoffset: `${88 * (1 - vrProgress)}` }" />
        </svg>
      </div>
    </div>

    <!-- Inside a car: one tap back to the showroom, facing the car again -->
    <Transition name="interior-back">
      <button v-if="showInteriorBack" type="button" class="interior-back" @click="backToShowroom">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 12H5M12 19l-7-7 7-7" /></svg>
        Back to showroom
      </button>
    </Transition>

    <!-- Two versions of the same spot, named by the owner -->
    <Transition name="interior-back">
      <div v-if="showVersions && versionHere" class="version-switch" :data-side="versionHere.side" role="group" :aria-label="versionHere.names.join(' or ')" @click.stop>
        <button v-for="(name, i) in versionHere.names" :key="i" type="button" class="version-switch__btn" :aria-pressed="versionHere.side === i" @pointerenter="warmVersion(i)" @pointerdown="warmVersion(i)" @focus="warmVersion(i)" @click="switchVersion(i)">
          <svg v-if="versionHereIcons?.[i] === 'sun'" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4.2" fill="currentColor" /><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.5 1.5M17.2 17.2l1.5 1.5M18.7 5.3l-1.5 1.5M6.8 17.2l-1.5 1.5" /></svg>
          <svg v-else-if="versionHereIcons?.[i] === 'moon'" viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M20.5 14.6A8.6 8.6 0 0 1 9.4 3.5a8.6 8.6 0 1 0 11.1 11.1z" /></svg>
          <span class="version-switch__name">{{ name }}</span>
        </button>
      </div>
    </Transition>

    <!-- Scene name toast -->
    <Transition name="scene-toast">
      <div v-if="sceneToastVisible && !sidebarLayout.showsTitle" ref="sceneToastEl" class="scene-toast" :class="{ 'scene-toast--below': showInteriorBack, 'scene-toast--under-switch': showVersions }">
        <span class="scene-toast__dot" />
        {{ sceneToastText }}
      </div>
    </Transition>

    <!-- Initial tour loading overlay — covers the black vt-canvas until first panorama is ready -->
    <!-- Opening screen: a big, heavily blurred photo of the first room (server-
         rendered, so it's there the instant the link opens — never a blank
         screen), the listing's name and key facts, and a progress ring. When
         the 360 is ready the blur dissolves into the live view of that room. -->
    <Transition name="vt-intro">
      <div v-if="hasTourData && !vtReady && !vtError && !simpleView && !props.hideIntro" class="vt-intro" aria-live="polite" :aria-label="`Loading ${introTitle}`">
        <img v-if="introLo" :src="introLo" class="vt-intro__bg" alt="" aria-hidden="true" fetchpriority="high" decoding="async" />
        <img v-if="introHi" :src="introHi" class="vt-intro__bg vt-intro__bg--hi" :class="{ 'vt-intro__bg--shown': introHiReady }" alt="" aria-hidden="true" decoding="async" @load="introHiReady = true" />
        <div class="vt-intro__shade" />

        <div class="vt-intro__content">
          <!-- The tour's own logo, on a light tile so dark and transparent logos read on the dark screen -->
          <div v-if="introLogo" class="vt-intro__logo" :class="{ 'vt-intro__logo--shown': introLogoReady }">
            <img :ref="onIntroLogoEl" :src="introLogo" :alt="introTitle" decoding="async" @load="introLogoReady = true" @error="introLogoFailed = true" />
          </div>
          <p class="vt-intro__title">{{ introTitle }}</p>
          <p v-if="introLocation" class="vt-intro__loc">{{ introLocation }}</p>
          <p v-if="introChips.length" class="vt-intro__facts">{{ introChips.join('  ·  ') }}</p>
        </div>

        <!-- Viewora tours (also inside the buyer app and embeds): the Viewora
             mark draws itself in the middle. White-label tours: a plain ring,
             no Viewora branding. -->
        <ViewerBrandLoader v-if="!whiteLabel" class="vt-intro__brand" />
        <UiRingLoader v-else class="vt-intro__ring" label="Loading virtual tour" />
      </div>
    </Transition>

    <!-- Interaction hint (shared with the car spin) — pointer-events:none so the first touch/click ALSO rotates the panorama -->
    <ViewerDragHint :show="showInteractionHint && !(journeys.length && journeyOn) && !props.journeyPreview" :touch="isTouchInput" />
    <ViewerWalkHint :show="walkHintVisible && !sidebarLayout.drawer" :words-above="walkHintWordsAbove" :touch="isTouchInput" />

    <!-- Control stack: toggle always visible, rail hides with chrome.
         Hidden entirely when hideOwnChrome is set — the host page (e.g. the
         buyer-facing detail screen) owns its own chrome (back/save buttons, room list,
         Chat CTA) and this would just duplicate it. -->
    <div v-if="!props.hideOwnChrome" ref="controlStackEl" class="viewer-control-stack" :class="{ 'viewer-control-stack--bar': sidebarBar }" :style="sidebarBarStyle">

      <!-- Always-visible chrome toggle (lives outside the rail so opacity:0 never touches it).
           Phones: only while hidden, to bring the controls back; "Hide controls" is in the ⋯ menu. -->
      <button
        v-if="!isPhone || chromeHidden"
        class="viewer-rail__btn viewer-rail__chrome-toggle"
        :class="{ 'viewer-rail__btn--active': chromeHidden }"
        type="button"
        aria-label="Toggle viewer chrome"
        :aria-pressed="chromeHidden"
        :data-tooltip="chromeHidden ? 'Show Controls' : 'Hide Controls'"
        @click.stop="toggleChrome"
      >
        <span class="chrome-switch" :class="{ 'chrome-switch--off': chromeHidden }">
          <span class="chrome-switch__thumb" />
        </span>
      </button>

      <!-- Rail (hides when chrome hidden) -->
      <div class="viewer-rail" aria-label="Viewer controls">

      <!-- Full button set — hidden in compact embed mode (small frame, opted-in
           tour, not fullscreen) in favor of just the fullscreen button below
           plus the scene dock for navigation. Reappears once fullscreen. -->
      <template v-if="!compactNavActive">
        <!-- Phones: Share and a ⋯ menu instead of the full rail -->
        <template v-if="isPhone">
          <button class="viewer-rail__btn" type="button" aria-label="Share tour" data-tooltip="Share" @click.stop="shareTour">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M16 8a3 3 0 1 0-2.83-4" />
            <path d="M8 12l8-4" />
            <path d="M8 12l8 4" />
            <circle cx="6" cy="12" r="2.5" />
            <circle cx="18" cy="6" r="2.5" />
            <circle cx="18" cy="18" r="2.5" />
          </svg>
        </button>
          <button
            class="viewer-rail__btn"
            :class="{ 'viewer-rail__btn--active': moreOpen }"
            type="button"
            aria-label="More options"
            aria-haspopup="menu"
            aria-controls="viewer-more-menu"
            :aria-expanded="moreOpen"
            @click.stop="moreOpen = !moreOpen"
          >
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.9" /><circle cx="12" cy="12" r="1.9" /><circle cx="19" cy="12" r="1.9" /></svg>
          </button>
        </template>

        <!-- Desktop: these sit in the rail (display: contents). Phones: the ⋯ menu. -->
        <div
          v-show="!isPhone || moreOpen"
          id="viewer-more-menu"
          class="viewer-rail__group"
          :class="{ 'viewer-more': isPhone }"
          :role="isPhone ? 'menu' : undefined"
          :aria-label="isPhone ? 'More options' : undefined"
          @click.capture="onMoreChoice"
        >
        <!-- VR Mode -->
        <button v-if="gyroscopeSupported && !simpleView" :role="isPhone ? 'menuitemcheckbox' : undefined" class="viewer-rail__btn" :class="{ 'viewer-rail__btn--active': stereoActive }" type="button" aria-label="VR mode" :aria-pressed="stereoActive" :aria-checked="isPhone ? stereoActive : undefined" data-tooltip="VR Mode" @click.stop="toggleStereoView">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M4.5 8.5h4a2.5 2.5 0 0 1 2.5 2.5v2a2.5 2.5 0 0 1-2.5 2.5h-4V8.5Z" />
            <path d="M19.5 8.5h-4a2.5 2.5 0 0 0-2.5 2.5v2a2.5 2.5 0 0 0 2.5 2.5h4V8.5Z" />
            <path d="M11 13h2" />
          </svg>
          <span class="viewer-rail__label">VR headset</span>
        </button>

        <!-- Share (phones: next to the ⋯ button) -->
        <template v-if="!isPhone">
        <button class="viewer-rail__btn" type="button" aria-label="Share tour" data-tooltip="Share" @click.stop="shareTour">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M16 8a3 3 0 1 0-2.83-4" />
            <path d="M8 12l8-4" />
            <path d="M8 12l8 4" />
            <circle cx="6" cy="12" r="2.5" />
            <circle cx="18" cy="6" r="2.5" />
            <circle cx="18" cy="18" r="2.5" />
          </svg>
        </button>
        </template>

        <!-- Guided Tour (multi-scene only) -->
        <button v-if="sceneCount > 1 && hasTourData && !simpleView" :role="isPhone ? 'menuitemcheckbox' : undefined" class="viewer-rail__btn viewer-rail__btn--guided" :class="{ 'viewer-rail__btn--active': autoplaying }" type="button" aria-label="Guided tour" :aria-pressed="autoplaying" :aria-checked="isPhone ? autoplaying : undefined" data-tooltip="Guided Tour" @click.stop="toggleAutoplay">
          <svg v-if="!autoplaying" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M8 5v14l11-7z" />
          </svg>
          <svg v-else viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M6 6h4v12H6zM14 6h4v12h-4z" />
          </svg>
          <span class="viewer-rail__label">{{ autoplaying ? 'Stop guided tour' : 'Guided tour' }}</span>
        </button>

        <!-- Auto Rotate -->
        <button v-if="!simpleView" :role="isPhone ? 'menuitemcheckbox' : undefined" class="viewer-rail__btn" :class="{ 'viewer-rail__btn--active': autoRotateActive }" type="button" aria-label="Toggle auto rotate" :aria-pressed="autoRotateActive" :aria-checked="isPhone ? autoRotateActive : undefined" data-tooltip="Auto Rotate" @click.stop="toggleAutoRotate">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M21.5 2v6h-6" />
            <path d="M21.5 8A10 10 0 1 1 8 2.5" />
          </svg>
          <span class="viewer-rail__label">Auto-rotate</span>
        </button>

        <!-- Gyroscope (shown only on touch/motion capable devices) -->
        <button v-if="gyroscopeSupported && !simpleView" :role="isPhone ? 'menuitemcheckbox' : undefined" class="viewer-rail__btn" :class="{ 'viewer-rail__btn--active': gyroscopeActive }" type="button" aria-label="Look around by moving your phone" :aria-pressed="gyroscopeActive" :aria-checked="isPhone ? gyroscopeActive : undefined" :data-tooltip="gyroscopeActive ? 'Motion on' : 'Move to look'" @click.stop="handleGyroscopeToggle">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <ellipse cx="12" cy="12" rx="10" ry="4" />
            <ellipse cx="12" cy="12" rx="4" ry="10" />
            <circle cx="12" cy="12" r="2" fill="currentColor" stroke="none" />
          </svg>
          <span class="viewer-rail__label">Move phone to look</span>
        </button>


        <template v-if="isPhone">
          <button v-if="fullscreenUseful && !fullscreenInRail" role="menuitem" class="viewer-rail__btn" type="button" aria-label="Fullscreen" @click.stop="toggleFullscreen">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3H3v5" /><path d="M16 3h5v5" /><path d="M21 16v5h-5" /><path d="M3 16v5h5" /></svg>
            <span class="viewer-rail__label">Fullscreen</span>
          </button>
          <button role="menuitem" class="viewer-rail__btn" type="button" aria-label="Hide controls" @click.stop="hideControlsFromMenu">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l18 18" /><path d="M10.6 5.1A10 10 0 0 1 12 5c6 0 9.5 7 9.5 7a17 17 0 0 1-2.9 3.7M6.1 6.6A17 17 0 0 0 2.5 12s3.5 7 9.5 7a9.6 9.6 0 0 0 4.3-1" /><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" /></svg>
            <span class="viewer-rail__label">Hide controls</span>
          </button>
        </template>
        </div>
      </template>

      <!-- Fullscreen — always visible on desktop, in compact embed mode and in
           any embed (phones: third, under Share and ⋯); a phone on the tour
           page has it in the ⋯ menu -->
      <button v-if="fullscreenInRail" class="viewer-rail__btn" type="button" :aria-label="isFullscreenActive ? 'Exit fullscreen' : 'Fullscreen'" :data-tooltip="isFullscreenActive ? 'Exit fullscreen' : 'Fullscreen'" @click.stop="toggleFullscreen">
        <svg v-if="isFullscreenActive" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M3 8h5V3" />
          <path d="M21 8h-5V3" />
          <path d="M16 21v-5h5" />
          <path d="M8 21v-5H3" />
        </svg>
        <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M8 3H3v5" />
          <path d="M16 3h5v5" />
          <path d="M21 16v5h-5" />
          <path d="M3 16v5h5" />
        </svg>
      </button>

      </div><!-- end .viewer-rail -->
    </div><!-- end .viewer-control-stack -->

    <!-- Contact column — left side, opposite the control rail: WhatsApp (from the
         space's phone number) then a small icon per social link the owner added.
         Nothing set, nothing shown. One container, so the dock / minimap lift
         logic (measureDockLift) moves them together. -->
    <!-- ── Contact column (hidden while open sidebar renders contact/social) ── -->
    <Transition name="wa-btn">
      <div
        v-if="contactCount > 0 && !chromeHidden && !props.hideOwnChrome && !sidebarLayout.hidesContact"
        ref="contactEl"
        class="viewer-contact"
        :class="{ 'viewer-contact--dense': socialLinks.length > 3 && contactCount <= 1 }"
      >
      <!-- More than one way to get in touch: one Contact button, options on tap. -->
      <template v-if="contactCount > 1">
        <button
          type="button"
          class="viewer-contact-btn"
          :class="{ 'viewer-contact-btn--open': contactOpen }"
          aria-label="Contact"
          aria-haspopup="menu"
          aria-controls="viewer-contact-menu"
          :aria-expanded="contactOpen"
          data-tooltip="Contact"
          @click.stop="contactOpen = !contactOpen"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3" /><circle cx="12" cy="10.5" r="2.6" /><path d="M7.5 17a5 5 0 0 1 9 0" /></svg>
        </button>
        <div v-show="contactOpen" id="viewer-contact-menu" class="viewer-contact-menu" role="menu" aria-label="Contact" @click.capture="closeContactSoon">
          <a v-if="whatsappHref" role="menuitem" :href="whatsappHref" class="viewer-contact-menu__item" target="_blank" rel="noopener noreferrer" @click.stop="onWhatsappClick">
            <span class="viewer-contact-menu__icon" style="background:#25d366"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12.04 2C6.49 2 2 6.48 2 12c0 1.89.52 3.66 1.42 5.18L2 22l4.98-1.39A9.96 9.96 0 0 0 12.04 22C17.56 22 22 17.52 22 12S17.56 2 12.04 2Zm5.8 14.16c-.24.68-1.44 1.32-1.98 1.39-.52.07-1.2.1-1.95-.12-.46-.14-1.05-.33-1.81-.66-3.18-1.38-5.24-4.6-5.39-4.81-.14-.21-1.3-1.73-1.3-3.3s.79-2.34 1.07-2.66c.28-.32.61-.4.82-.4h.58c.19 0 .45-.07.7.53.24.6.82 2.07.89 2.22.07.15.12.33.02.54-.1.21-.15.34-.3.52-.15.18-.31.4-.45.53-.15.16-.3.33-.13.63.16.31.71 1.17 1.52 1.9 1.04.92 1.9 1.21 2.22 1.37.31.16.49.14.67-.08.18-.22.77-.9.98-1.2.2-.31.4-.26.67-.16.28.1 1.74.82 2.04.97.3.14.5.22.58.34.08.12.08.74-.17 1.42Z"/></svg></span>
            <span class="viewer-contact-menu__text">WhatsApp</span>
          </a>
          <a v-if="callHref" role="menuitem" :href="callHref" class="viewer-contact-menu__item" @click.stop="onContactClick('call')">
            <span class="viewer-contact-menu__icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2Z"/></svg></span>
            <span class="viewer-contact-menu__text">Call<small>+{{ whatsappNumber }}</small></span>
          </a>
          <a v-if="emailHref" role="menuitem" :href="emailHref" class="viewer-contact-menu__item" @click.stop="onContactClick('email')">
            <span class="viewer-contact-menu__icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></svg></span>
            <span class="viewer-contact-menu__text">Email<small>{{ contactEmail }}</small></span>
          </a>
          <button v-if="leadFormOn" type="button" role="menuitem" class="viewer-contact-menu__item" @click.stop="openLeadForm">
            <span class="viewer-contact-menu__icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z" /></svg></span>
            <span class="viewer-contact-menu__text">Send an enquiry</span>
          </button>
          <a
            v-for="sl in socialLinks" :key="sl.key"
            role="menuitem"
            :href="sl.href"
            class="viewer-contact-menu__item"
            target="_blank"
            rel="noopener noreferrer"
            @click.stop="onSocialClick(sl.key)"
          >
            <span class="viewer-contact-menu__icon" :style="{ background: sl.color }"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path :d="sl.path" /></svg></span>
            <span class="viewer-contact-menu__text">{{ sl.label }}</span>
          </a>
        </div>
      </template>
      <!-- One way only (usually WhatsApp): the button itself, as before. -->
      <template v-else>
      <a
        v-if="whatsappHref"
        :href="whatsappHref"
        class="viewer-wa-btn"
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Chat on WhatsApp"
        data-tooltip="Chat on WhatsApp"
        @click.stop="onWhatsappClick"
      >
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M12.04 2C6.49 2 2 6.48 2 12c0 1.89.52 3.66 1.42 5.18L2 22l4.98-1.39A9.96 9.96 0 0 0 12.04 22C17.56 22 22 17.52 22 12S17.56 2 12.04 2Zm5.8 14.16c-.24.68-1.44 1.32-1.98 1.39-.52.07-1.2.1-1.95-.12-.46-.14-1.05-.33-1.81-.66-3.18-1.38-5.24-4.6-5.39-4.81-.14-.21-1.3-1.73-1.3-3.3s.79-2.34 1.07-2.66c.28-.32.61-.4.82-.4h.58c.19 0 .45-.07.7.53.24.6.82 2.07.89 2.22.07.15.12.33.02.54-.1.21-.15.34-.3.52-.15.18-.31.4-.45.53-.15.16-.3.33-.13.63.16.31.71 1.17 1.52 1.9 1.04.92 1.9 1.21 2.22 1.37.31.16.49.14.67-.08.18-.22.77-.9.98-1.2.2-.31.4-.26.67-.16.28.1 1.74.82 2.04.97.3.14.5.22.58.34.08.12.08.74-.17 1.42Z"/>
        </svg>
      </a>
      <button
        v-if="leadFormOn"
        type="button"
        class="viewer-social-btn viewer-enquiry-btn"
        aria-label="Send an enquiry"
        data-tooltip="Send an enquiry"
        @click.stop="openLeadForm"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></svg>
      </button>
      <a
        v-for="sl in socialLinks" :key="sl.key"
        :href="sl.href"
        class="viewer-social-btn"
        :style="{ background: sl.color }"
        target="_blank"
        rel="noopener noreferrer"
        :aria-label="`${sl.label}`"
        :data-tooltip="sl.label"
        @click.stop="onSocialClick(sl.key)"
      >
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path :d="sl.path" /></svg>
      </a>
      </template>
      </div>
    </Transition>

    <!-- Floating CTA button (bottom-left, always above dock) -->
    <!-- "Powered by Viewora": the lowest item of the bottom-right column (see
         measureDockLift). No background: white type with a soft shadow and the
         globe in the brand green, so it reads on any photo. -->
    <a
      v-if="props.poweredBy && !props.hideOwnChrome"
      :href="props.poweredByHref || 'https://viewora.software'"
      class="vo-powered"
      target="_blank"
      rel="noopener"
      aria-label="Powered by Viewora. Opens viewora.software"
      @click.stop="onPoweredByClick"
    >
      <span class="vo-powered__by" aria-hidden="true">Powered by</span>
      <svg class="vo-powered__globe" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="12" cy="12" r="9.2"/><ellipse cx="12" cy="12" rx="4" ry="9.2"/><path d="M3 12h18M4.6 7.2h14.8M4.6 16.8h14.8"/></g></svg>
      <span class="vo-powered__name" aria-hidden="true">Viewora</span>
    </a>

    <Transition name="viewer-cta-fade">
      <a
        v-if="ctaEnabled && !chromeHidden && !props.hideOwnChrome && !sidebarLayout.hidesCta"
        :href="ctaHref"
        class="viewer-cta-btn"
        target="_blank"
        rel="noopener noreferrer"
        @click.stop
        aria-label="Call to action"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
        {{ ctaButtonText }}
      </a>
    </Transition>

    <!-- Enquiry form (only when the owner's plan includes lead capture; the API says so
         via lead_form_enabled). Falls back to WhatsApp inside the form when sending fails. -->
    <LeadForm
      v-if="showLeadForm && leadFormOn && !props.hideOwnChrome"
      :space-id="(props.tour?.space as any).id"
      :space-title="(props.tour?.space as any)?.title || ''"
      :whatsapp-number="whatsappNumber"
      :owner-email="(props.tour?.space as any)?.email || null"
      :share-url="props.shareUrl"
      :source="props.isEmbed ? 'embed' : 'direct'"
      :white-label="whiteLabel"
      @close="showLeadForm = false"
    />

    <!-- Post-guided-tour modal -->
    <Transition name="post-tour">
      <div v-if="showPostTourModal && !props.hideOwnChrome" class="post-tour-overlay" @click.self="showPostTourModal = false">
        <div class="post-tour-card">
          <button class="post-tour__close" aria-label="Close" @click="showPostTourModal = false">
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
          </button>
          <img v-if="props.tour?.space?.logo_url" :src="props.tour.space.logo_url" class="post-tour__logo" alt="" />
          <div class="post-tour__body">
            <p class="post-tour__eyebrow">Tour complete</p>
            <h2 class="post-tour__title">{{ props.tour?.space?.title }}</h2>
            <p v-if="props.tour?.space?.description" class="post-tour__desc">{{ props.tour.space.description }}</p>
          </div>
          <a v-if="ctaEnabled" :href="ctaHref" class="post-tour__cta" target="_blank" rel="noopener noreferrer" @click="showPostTourModal = false">
            {{ ctaButtonText }}
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
          </a>
          <a v-else-if="whatsappHref" :href="whatsappHref" class="post-tour__cta post-tour__cta--whatsapp" target="_blank" rel="noopener noreferrer" @click="showPostTourModal = false">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12.04 2C6.49 2 2 6.48 2 12c0 1.89.52 3.66 1.42 5.18L2 22l4.98-1.39A9.96 9.96 0 0 0 12.04 22C17.56 22 22 17.52 22 12S17.56 2 12.04 2Zm5.8 14.16c-.24.68-1.44 1.32-1.98 1.39-.52.07-1.2.1-1.95-.12-.46-.14-1.05-.33-1.81-.66-3.18-1.38-5.24-4.6-5.39-4.81-.14-.21-1.3-1.73-1.3-3.3s.79-2.34 1.07-2.66c.28-.32.61-.4.82-.4h.58c.19 0 .45-.07.7.53.24.6.82 2.07.89 2.22.07.15.12.33.02.54-.1.21-.15.34-.3.52-.15.18-.31.4-.45.53-.15.16-.3.33-.13.63.16.31.71 1.17 1.52 1.9 1.04.92 1.9 1.21 2.22 1.37.31.16.49.14.67-.08.18-.22.77-.9.98-1.2.2-.31.4-.26.67-.16.28.1 1.74.82 2.04.97.3.14.5.22.58.34.08.12.08.74-.17 1.42Z"/></svg>
            Chat on WhatsApp
          </a>
          <button class="post-tour__dismiss" @click="showPostTourModal = false">Maybe later</button>
        </div>
      </div>
    </Transition>

    <Transition name="share-modal">
      <div v-if="showShareModal && !props.hideOwnChrome" class="share-overlay" @click.self="showShareModal = false">
        <div class="share-modal" role="dialog" aria-modal="true" aria-label="Share your tour">
          <div class="share-modal__topbar">
            <h2 class="share-modal__title">Share</h2>
            <button class="share-modal__close" @click="showShareModal = false" aria-label="Close share dialog">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>
            </button>
          </div>

          <div class="share-modal__tabs" role="tablist" aria-label="Share options">
            <button
              v-for="tab in shareTabs"
              :key="tab.id"
              type="button"
              class="share-modal__tab"
              :class="{ 'share-modal__tab--active': activeShareTab === tab.id }"
              :aria-selected="activeShareTab === tab.id"
              role="tab"
              @click="activeShareTab = tab.id"
            >
              {{ tab.label }}
            </button>
          </div>

          <div class="share-modal__body">
            <div v-if="activeShareTab === 'link'" class="share-modal__panel" role="tabpanel">
              <p class="share-modal__eyebrow">Link to share</p>
              <div class="share-modal__link-row">
                <span class="share-modal__link share-modal__link--scroll">{{ publicUrl }}</span>
                <a :href="publicUrl" target="_blank" rel="noopener" class="share-modal__open" title="Open in a new tab" aria-label="Open link in a new tab">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6"/><path d="M20 4 10 14"/><path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/></svg>
                </a>
                <button class="share-modal__copy" @click="copyPublicUrl">
                  <template v-if="urlCopied">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>
                    Copied
                  </template>
                  <template v-else>
                    Copy link
                  </template>
                </button>
              </div>

              <div class="share-modal__share-row" aria-label="Share to apps">
                <a
                  :href="shareWhatsappHref"
                  target="_blank"
                  rel="noopener"
                  class="share-modal__share-item"
                >
                  <span class="share-modal__share-icon share-modal__share-icon--whatsapp" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="currentColor"><path d="M12.04 2C6.49 2 2 6.48 2 12c0 1.89.52 3.66 1.42 5.18L2 22l4.98-1.39A9.96 9.96 0 0 0 12.04 22C17.56 22 22 17.52 22 12S17.56 2 12.04 2Zm5.8 14.16c-.24.68-1.44 1.32-1.98 1.39-.52.07-1.2.1-1.95-.12-.46-.14-1.05-.33-1.81-.66-3.18-1.38-5.24-4.6-5.39-4.81-.14-.21-1.3-1.73-1.3-3.3s.79-2.34 1.07-2.66c.28-.32.61-.4.82-.4h.58c.19 0 .45-.07.7.53.24.6.82 2.07.89 2.22.07.15.12.33.02.54-.1.21-.15.34-.3.52-.15.18-.31.4-.45.53-.15.16-.3.33-.13.63.16.31.71 1.17 1.52 1.9 1.04.92 1.9 1.21 2.22 1.37.31.16.49.14.67-.08.18-.22.77-.9.98-1.2.2-.31.4-.26.67-.16.28.1 1.74.82 2.04.97.3.14.5.22.58.34.08.12.08.74-.17 1.42Z"/></svg>
                  </span>
                  <span class="share-modal__share-label">WhatsApp</span>
                </a>
                <a
                  :href="shareFacebookHref"
                  target="_blank"
                  rel="noopener"
                  class="share-modal__share-item"
                >
                  <span class="share-modal__share-icon share-modal__share-icon--facebook" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="currentColor"><path d="M24 12.073C24 5.405 18.627 0 12 0S0 5.405 0 12.073C0 18.1 4.388 23.094 10.125 24v-8.437H7.078v-3.49h3.047V9.41c0-3.025 1.792-4.697 4.533-4.697 1.312 0 2.686.236 2.686.236v2.97h-1.513c-1.491 0-1.956.93-1.956 1.885v2.269h3.328l-.532 3.49h-2.796V24C19.612 23.094 24 18.1 24 12.073z"/></svg>
                  </span>
                  <span class="share-modal__share-label">Facebook</span>
                </a>
                <a
                  :href="shareLinkedInHref"
                  target="_blank"
                  rel="noopener"
                  class="share-modal__share-item"
                >
                  <span class="share-modal__share-icon share-modal__share-icon--linkedin" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="currentColor"><path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 0 1-2.063-2.065 2.064 2.064 0 1 1 2.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z"/></svg>
                  </span>
                  <span class="share-modal__share-label">LinkedIn</span>
                </a>
                <a
                  :href="shareXHref"
                  target="_blank"
                  rel="noopener"
                  class="share-modal__share-item"
                >
                  <span class="share-modal__share-icon share-modal__share-icon--x" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="currentColor"><path d="M18.9 2H22l-6.78 7.72L23.2 22h-6.4l-5-6.58L5.98 22H2.84l7.2-8.2L.8 2h6.55l4.53 5.98L18.9 2Zm-1.12 18h1.72L6.42 3.94H4.58L17.78 20Z"/></svg>
                  </span>
                  <span class="share-modal__share-label">X</span>
                </a>
                <a
                  :href="shareGmailHref"
                  class="share-modal__share-item"
                >
                  <span class="share-modal__share-icon share-modal__share-icon--gmail" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none"><path d="M4 6.5h16v11H4z" fill="currentColor" opacity="0.16"/><path d="M4 6.5 12 12 20 6.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M4.8 7.2 12 12.1 19.2 7.2" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
                  </span>
                  <span class="share-modal__share-label">Gmail</span>
                </a>
              </div>
            </div>

            <div v-else-if="activeShareTab === 'embed'" class="share-modal__panel" role="tabpanel">
              <p class="share-modal__eyebrow">Embed</p>
              <div class="share-modal__link-row share-modal__link-row--code">
                <code class="share-modal__link share-modal__link--code">{{ shareEmbedCode }}</code>
                <button class="share-modal__copy" @click="copyEmbedCode">
                  <template v-if="embedCopied">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>
                    Copied
                  </template>
                  <template v-else>
                    Copy iframe
                  </template>
                </button>
              </div>
              <div class="share-modal__preview-card">
                <iframe
                  :src="embedUrl"
                  class="share-modal__preview-frame"
                  title="Tour embed preview"
                  loading="lazy"
                  referrerpolicy="no-referrer"
                />
              </div>
            </div>

            <div v-else class="share-modal__panel share-modal__panel--qr" role="tabpanel">
              <p class="share-modal__eyebrow">QR code</p>
              <div class="share-modal__qr-card">
                <div class="share-modal__qr-wrap">
                  <img v-if="!qrLoading && qrDataUrl" :src="qrDataUrl" alt="QR code for the tour link" class="share-modal__qr-image" />
                  <div v-else class="share-modal__qr-placeholder">
                    <span class="share-modal__qr-loading" />
                  </div>
                </div>
                <p class="share-modal__qr-text">Scan to open the tour on any device.</p>
                <p class="share-modal__qr-url">{{ publicUrl }}</p>
                <button v-if="qrDataUrl" type="button" class="share-modal__copy" @click="downloadQrCode">
                  Download PNG
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Transition>

    <!-- ── VirtualTour mode: full multi-scene tour ── -->
    <ClientOnly v-if="hasTourData">
      <div
        ref="vtContainerEl"
        class="vt-canvas"
        :class="{
          'vt-canvas--ready': vtReady,
          'vt-canvas--focused': vtBlur,
          'vt-canvas--embed': props.isEmbed,
          'hide-nav-arrows': (!dockCollapsed && !sidebarEnabled) || props.hideNavArrows || compactNavActive || showAreaRail
        }"
      />
      <SimpleRoomView
        v-if="simpleView"
        class="public-viewer__simple"
        :scenes="simpleScenes"
        :active-id="vtActiveNodeId"
        :root-el="viewerRootEl"
        @select="(id: string) => handleDockSelect(id)"
      />

      <!-- VT error -->
      <!-- A scene that won't load: a calm card, not a raw error. Over the scene
           you're in once the tour is up (keep looking around); full screen if
           the tour never opened. Reconnects on its own when the network returns. -->
      <div v-if="vtError" class="vt-conn" :class="{ 'vt-conn--full': !vtReady }" role="alert" aria-live="polite">
        <div class="vt-conn__card">
          <span class="vt-conn__icon" aria-hidden="true">
            <svg v-if="vtOffline" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 8.8a15 15 0 0 1 4-2.6M22 8.8a15 15 0 0 0-9.6-4.7M5 12.9a10 10 0 0 1 3.5-2M19 12.9a10 10 0 0 0-3.7-2.2M8.5 16.4a5 5 0 0 1 7 0"/><path d="M12 20h.01M3 3l18 18"/></svg>
            <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 8v4M12 16h.01"/></svg>
          </span>
          <div class="vt-conn__copy">
            <b>{{ vtOffline ? "You're offline" : "This view didn't load" }}</b>
            <span v-if="vtFailedSceneName">{{ vtOffline ? `We'll open ${vtFailedSceneName} as soon as you're back online.` : `Couldn't open ${vtFailedSceneName}.` }}</span>
            <span v-else>{{ vtOffline ? "We'll reconnect as soon as you're back online." : 'Check your connection and try again.' }}</span>
          </div>
          <button type="button" class="vt-conn__btn" :disabled="vtRetrying" @click="retryScene">
            {{ vtRetrying ? 'Trying…' : 'Try again' }}
          </button>
        </div>
      </div>

      <template #fallback>
        <div class="vt-overlay-fallback" />
      </template>
    </ClientOnly>

    <!-- ── Single panorama mode: direct imageUrl prop ── -->
    <ViewerShell
      v-if="!hasTourData"
      ref="viewerShellRef"
      :active-scene="singleScene"
      :hotspots="props.hotspots"
      :is-editing="false"
      @loaded="emit('loaded')"
      @error="emit('error', $event)"
      @hotspot-click="emit('hotspot-click', $event)"
    />

    <!-- ── "Walk this route in 360": step-by-step guide along the hotspots ── -->
    <RouteGuide
      v-if="routeGuide && hasTourData && vtReady && !showVenue"
      :plan="routeGuide"
      :handle="vtHandle"
      :active-scene-id="vtActiveNodeId"
      :scenes="tourScenes"
      :floors="venueFloors"
      :transitioning="vtTransitioning"
      @walk="onGuideWalk"
      @rejoin="(id: string) => void openSceneFromMap(id)"
      @show-map="showGuideMap"
      @change-destination="showGuideMap('to')"
      @end="endRouteGuide"
    />

    <!-- ── Customizable Branded Sidebar (replaces dock & AreaRail when enabled) ── -->
    <TourSidebar
      v-if="sidebarActive && sidebarConfig"
      :space-id="String((props.tour?.space as any)?.id || (props.tour?.space as any)?.slug || 'tour')"
      :config="sidebarConfig"
      :scenes="sidebarScenes"
      :active-scene-id="vtActiveNodeId || null"
      :title="(props.tour?.space as any)?.title || null"
      :logo-url="(props.tour?.space as any)?.logo_url || null"
      :phone="contactPhone || null"
      :email="contactEmail || null"
      :whatsapp-href="whatsappHref"
      :social-links="(props.tour?.space as any)?.social_links || null"
      :lead-form-on="leadFormOn"
      :cta-enabled="ctaEnabled"
      :cta-text="ctaButtonText"
      :cta-href="ctaHref"
      :white-label="whiteLabel"
      :has-visits="journeys.length > 0"
      :floors="dockFloors"
      :low-memory="simpleView"
      :top-key="sidebarTopKey"
      @select="onSidebarSelect"
      @visits="openVisits"
      @route="onRoutePick"
      @enquiry="openLeadForm"
      @contact="onSidebarContact"
      @social="onSocialClick"
      @cta="onSidebarCta"
      @layout-change="onSidebarLayoutChange"
    />

    <!-- ── Areas down the left (tours with guided tours): each photo the visits use, once ── -->
    <AreaRail
      v-if="showAreaRail"
      :areas="areas"
      :active-scene-id="vtActiveNodeId"
      :has-visits="journeys.length > 0"
      @area="onAreaPick"
      @visits="openVisits"
      @route="onRoutePick"
      @explore="exploreOnMyOwn"
    />
    <!-- Exploring on their own: one tap back to the guided layout -->
    <button
      v-if="!sidebarHasVisits && (exploring || areas.length === 1) && areas.length && hasTourData && vtReady && !chromeHidden && !props.hideOwnChrome && !showVenue && !routeGuide && !journeyRunning"
      ref="guidedBackEl"
      type="button" class="guided-back" :style="guidedBackTop !== null ? { top: `${guidedBackTop}px` } : undefined" @click.stop="openVisits"
    >
      <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>
      Guided visit
    </button>

    <!-- ── Journey: the tour plays itself, stop by stop ── -->
    <Transition name="jp-fold">
    <JourneyPlayer
      v-if="(journeys.length || viewerCommand) && journeyOn && hasTourData && vtReady && (introSettled || viewerCommand || props.journeyPreview || props.journeyCommand) && !showVenue && !routeGuide"
      ref="journeyPlayerEl"
      :key="playerKey"
      :journeys="journeys"
      :api="journeyApi"
      :preview="props.journeyPreview"
      :command="props.journeyCommand ?? viewerCommand"
      @state="onJourneyState"
      @chapter="(i: number) => emit('journey-chapter', i)"
      @track="onJourneyTrack"
      @end="endJourney"
      @explore="exploreOnMyOwn"
    />
    </Transition>

    <!-- ── Scene dock (both modes) — hidden when hideOwnChrome is set; the
         host page drives scene switching itself via goToScene() ── -->
    <GlassDock
      v-if="sceneCount > 0 && !chromeHidden && !props.hideOwnChrome && !routeGuide && !journeyRunning && !showAreaRail && !sidebarEnabled"
      v-show="floorMapView !== 'maximized'"
      v-model:collapsed="dockCollapsed"
      :items="dockItems"
      :active-id="dockActiveId"
      :glass-class="MAGNET_DOCK ? 'dock-glass-superdark dock-magnet' : 'dock-glass-superdark'"
      :sortable="false"
      :bottom-px="20"
      :edge-inset-px="16"
      :max-strip-vw="dockMaxStripVw"
      :max-strip-px="860"
      :max-scale="1.4"
      :sigma-px="80"
      :lift-px="10"
      :collapsed-label="dockCollapsedLabel"
      :show-controls="!isPhone"
      dense
      :branches="hasInteriorLinks"
      :ungrouped-label="null"
      @select="onDockSelect"
    >
      <!-- Floor tabs (tours with floor plans): browse a floor without moving -->
      <template v-if="dockFloors.length" #header>
        <div ref="dockFloorsEl" class="dock-floors" :class="{ 'dock-floors--magnet': MAGNET_DOCK }" role="tablist" aria-label="Floors">
          <!-- Magnet effect: a recessed slot, and the white pill floating above it -->
          <template v-if="MAGNET_DOCK">
            <span class="dock-floors__slot" aria-hidden="true" />
            <span class="dock-floors__magnet" aria-hidden="true" />
          </template>
          <button
            v-for="f in dockFloors"
            :key="f.id"
            type="button"
            role="tab"
            class="dock-floors__btn"
            :class="{ 'dock-floors__btn--on': f.id === dockFloorId, 'dock-floors__btn--here': f.id === visitorFloorId && f.id !== dockFloorId }"
            :aria-selected="f.id === dockFloorId"
            :title="f.id === visitorFloorId ? `${f.name} — you are here` : f.name"
            @click="browseDockFloor(f.id)"
          >{{ f.name }}</button>
        </div>
      </template>
    </GlassDock>

  </div>
</template>

<script setup lang="ts">
import { canGrow, enterFullscreenSmoothly, exitFullscreenSmoothly, fitViewers, listenToHost, toggleHostFullscreen, watchScreenPlace } from '~/shared/utils/smoothFullscreen'
import { ref, shallowRef, computed, onMounted, onUnmounted, watch, nextTick } from 'vue'
import QRCode from 'qrcode'
import { useImage, useHead, useRuntimeConfig } from '#imports'
import { factsLine, formatPrice } from '~/utils/listingDisplay'
import { panoModeFor } from '~/shared/utils/viewerAdapters/tourPath'
import type { Hotspot } from '~/domain/hotspot'
import { resolveStartView, type TourScene } from '~/domain/scene'
import { planWalk } from '~/shared/utils/walkHeading'
import { safeHotspots } from '~/shared/utils/guards'
import { interiorScenes, isInteriorLink, sceneFolders } from '~/shared/utils/interiorLinks'
import { rememberVersion, usesVersions, versionFor, versionIcons, versionPairs, withoutVersionLinks, type VersionChoice, type VersionPair } from '~/shared/utils/sceneVersions'
import AerialMapViewer from '~/components/viewer/AerialMapViewer.vue'
import VenueMapViewer, { type VenueWalkRoute, type VenueRouteGap } from '~/components/viewer/VenueMapViewer.vue'
import RouteGuide from '~/components/viewer/RouteGuide.vue'
import JourneyPlayer, { type JourneyApi, type JourneyCommand, type JourneyTrack } from '~/components/viewer/JourneyPlayer.vue'
import AreaRail from '~/components/viewer/AreaRail.vue'
import TourSidebar, { type SidebarLayoutReport } from '~/components/viewer/TourSidebar.vue'
import { resolvedSidebarTextColor, sidebarConfigOf, type SidebarSceneInput } from '~/shared/utils/sidebarConfig'
import { hexToRgba, readableTextColor } from '~/shared/utils/contrast'
import { defineAsyncComponent } from 'vue'
// Loaded only on phones that need it (no WebGL2): no cost for everyone else.
const SimpleRoomView = defineAsyncComponent(() => import('~/components/viewer/SimpleRoomView.vue'))
// 3D map: its own chunk, and three.js only loads when the map opens.
const Map3DViewer = defineAsyncComponent(() => import('~/components/viewer/Map3DViewer.vue'))
import type { PublicMapModel } from '~/shared/utils/map3d/doc'
import type { SimpleScene } from '~/components/viewer/SimpleRoomView.vue'
import { canRun3d, simpleViewReason, type SimpleViewReason } from '~/shared/utils/simpleView'
import PhotoGallery, { type GalleryPhoto } from '~/components/viewer/PhotoGallery.vue'
import { routeJourney, tourAreas, tourJourneys, type TourArea } from '~/shared/utils/journey'
import { createVisitEvents } from '~/composables/useVisitEvents'
import { socialIcons } from '~/shared/utils/socialLinks'
import { useBesideBrandHeading } from '~/composables/useBesideBrandHeading'
import { copyText, warmSharePreview } from '~/shared/utils/copyText'
import { buildEmbedCode } from '~/shared/utils/embedCode'
import LeadForm from '~/components/viewer/LeadForm.vue'
import { buildSceneGraph, buildVenueFloors, scenePath, venueKindOf, venueWords } from '~/shared/utils/venue'
import {
  BACK_ITEM_ID, GROUP_ITEM_PREFIX, buildDockEntries, groupOf, positionLabel,
  type GroupableScene,
} from '~/shared/utils/sceneGroups'
import { toIntlPhoneDigits } from '~/utils/phone'
import { motionLikelySupported, type MotionError } from '~/shared/utils/viewerAdapters/motionControls'
import { PLOT_ENQUIRE_EVENT, PLOT_POLY_SUFFIX, PLOT_STATUS_META, focusShapeFor, type PlotEnquiryDetail } from '~/shared/utils/viewerAdapters/landMarkers'
import { releaseFocus, startFocus, type FocusSession } from '~/shared/focus/focusMode'
import ViewerShell from '~/features/viewer/ViewerShell.vue'
import {
  attachFloorPlanMap,
  buildFloorMapFloors,
  floorMapPluginConfig,
  floorMapSize,
  type FloorPlanMapController,
} from '~/shared/utils/viewerAdapters/floorPlanMap'
import { attachFloorCursor, type FloorCursorController } from '~/shared/utils/viewerAdapters/floorCursor'
import { createWalkHint, type WalkHint } from '~/shared/utils/walkHint'
import { attachGroundArrows, type GroundArrowsController } from '~/shared/utils/viewerAdapters/groundArrows'
import { attachSceneLimit, sceneLimitOf } from '~/shared/focus/sceneLimits'
import { viewerOptionsOf, introStyle, dockStartsOpen, exploreOnlySceneIds, guidedOnlySceneIds, hasOwnStartView, startSceneId, withoutLinksInto } from '~/shared/utils/viewerOptions'
import { highlightsByScene } from '~/shared/spotlight/fromHotspot'
import { attachSpotlights, setSpotlightHighlights, setSpotlightUrls, spotlightWeakDevice, type SpotlightController, type SpotlightObject } from '~/shared/spotlight'
import { SPOT_TEXT } from '~/shared/spotlight/strings'
import { attachScreens, screenItems, type ScreensController } from '~/shared/screens'
import { resolveNadirCover } from '~/shared/utils/viewerAdapters/nadirCover'
import { floorGlyph, isFloorIcon } from '~/shared/utils/hotspotIcons'
import { buildDockFloors, dockFloorOf, withInteriorsTab, INTERIORS_TAB_ID, OTHER_FLOOR_ID } from '~/shared/utils/dockFloors'
import GlassDock from '~/components/ui/GlassDock.vue'
import { framedView, keepWidthZoom, type FrameEnv } from '~/shared/utils/phoneFrame'
import { doorPortalsOn, doorWalk, isDoorPortal } from '~/shared/utils/doorPortal'
import { introSkipReason, playIntro } from '~/shared/utils/viewerAdapters/introAnimation'
import {
  initVirtualTourViewer,
  vtGoToNode,
  vtPrefetchScene,
  vtWalkToNode,
  vtEndPassHold,
  prefetchViewTiles,
  vtToggleMarkerActive,
  focusHotspot,
  cameraMoveMs,
  destroy,
  detectViewerPerformanceMode,
  toggleAutorotate,
  isAutorotateEnabled,
  startGyroscope,
  stopGyroscope,
  startStereo,
  stopStereo,
  configureStereo,
  onMotionStateChange,
  loadScene,
  type PsvViewerHandle,
} from '~/shared/utils/viewerAdapters/psvAdapter'
import { keyWalkDirection, pickKeyWalkLink } from '~/shared/utils/keyWalk'
import { isCardStyle } from '~/shared/utils/viewerAdapters/cardStyles'
import { openMediaLightbox, isMediaLightboxOpen } from '~/shared/utils/viewerAdapters/mediaLightbox'

const props = defineProps<{
  tour?: any
  shareUrl?: string
  imageUrl?: string
  isEditing?: boolean
  hotspots?: Hotspot[]
  isEmbed?: boolean
  // Suppresses this component's own floating chrome (control rail, WhatsApp
  // button, CTA button, scene dock, share/post-tour modals) for a host page
  // that supplies all of that itself — e.g. the buyer-facing detail screen
  // (pages/view/p/[slug].vue), which mounts this component directly inside
  // its own UI rather than as a full-page/iframed viewer. Deliberately a
  // separate flag from isEmbed (used by pages/embed/[slug].vue for real
  // third-party iframe embeds, which still need their own scene switcher
  // and WhatsApp lead button since there's no host chrome around them).
  hideOwnChrome?: boolean
  // Externally hides the in-panorama walk-through nav-arrow markers (same
  // .hide-nav-arrows mechanism this component already uses internally to
  // hide them while its own scene dock is expanded, via dockCollapsed —
  // see the `hide-nav-arrows` class binding above). Needed when hideOwnChrome
  // is set: the host page's own dock is a separate component instance with
  // its own collapsed state, so this component's internal dockCollapsed
  // never changes and can't drive that coordination on its own.
  hideNavArrows?: boolean
  // No "Preparing your tour" opening screen: the host loads this viewer out of
  // sight ahead of time (the car tour's interior) and shows its own small loader.
  hideIntro?: boolean
  // The journey editor's preview: the player waits for journeyCommand
  // ("play from step 3") instead of showing its start card.
  journeyPreview?: boolean
  journeyCommand?: JourneyCommand | null
  // Public tour pages: report what visitors do (guided visits, areas,
  // directions, photos seen) to the owner's dashboard. Tours with guided visits only.
  trackVisits?: boolean
  // "Powered by Viewora" badge, bottom left (pages pass it for every tour
  // that isn't white-label) and where it links (with the page's UTM tags).
  poweredBy?: boolean
  poweredByHref?: string
  hideEmbedShare?: boolean    // self-hosted exports: no "Embed" tab in the share dialog
}>()

const img = useImage()
// Spinner logo. Was the 930 KB original resized in CSS; now a 6 KB 160 px copy. White-label tours
// show the owner's own logo (or nothing), never the Viewora globe.
const optimizedLoadingLogo = computed<string | undefined>(() => {
  if (!whiteLabel.value) return '/globe-icon-160.png'
  const logo = (props.tour?.space as any)?.logo_url as string | undefined
  return logo ? img(logo, { width: 160, format: 'webp' }) : undefined
})

const emit = defineEmits<{
  (e: 'loaded'): void
  (e: 'error', err: Error): void
  (e: 'add-hotspot', payload: { yaw: number; pitch: number }): void
  (e: 'hotspot-click', id: string): void
  (e: 'remove-hotspot', id: string): void
  (e: 'chrome-toggle', hidden: boolean): void
  (e: 'scene-changed', sceneId: string): void
  (e: 'journey-chapter', index: number): void
}>()

const { $posthog } = useNuxtApp()
const analytics = useAnalytics()
const { apiFetch } = useApiFetch()

const viewerRootEl = ref<HTMLElement | null>(null)
const viewerShellRef = ref<InstanceType<typeof ViewerShell> | null>(null)
const controlStackEl = ref<HTMLElement | null>(null)

// ── Compact embed navigation (opt-in per tour via space.compact_embed_nav) ──
// When the embed frame is small, swap the full desktop control rail for a
// single fullscreen button and rely on the scene dock (already rendered in
// every embed) instead of in-panorama arrow hotspots. Restores full chrome
// once the viewer enters fullscreen, where there's room for it again.
const COMPACT_WIDTH_PX = 480
const COMPACT_HEIGHT_PX = 360
const isCompactSize = ref(false)
const isFullscreenActive = ref(false)
let resizeObserver: ResizeObserver | null = null
const compactNavActive = computed(() =>
  !!props.isEmbed &&
  !!props.tour?.space?.compact_embed_nav &&
  isCompactSize.value &&
  !isFullscreenActive.value
)

// ── VirtualTour state ──────────────────────────────────────────────────────
const vtContainerEl = ref<HTMLElement | null>(null)
/** The guided visit's player (a tapped spotlight can play through it). */
const journeyPlayerEl = ref<InstanceType<typeof JourneyPlayer> | null>(null)
/** Narrower than this, spotlights in a visit put their words in the visit's bar (JourneyPlayer HAND_OVER_W). */
const SPOT_BAR_MAX_W = 640
const vtHandle = ref<PsvViewerHandle | null>(null)
const vtReady = ref(false)
// Simple view: phones that can't run the 3D tour (no WebGL2) see each room as
// a drag-to-look photo instead of a dead end (shared/utils/simpleView.ts).
const simpleView = ref(false)

// ── Floor-plan minimap (only for tours with scenes placed on a plan) ──────
const floorMapFloorId = ref<string | null>(null)
const floorMapView = ref<'closed' | 'normal' | 'maximized'>('normal')
const floorMapCompact = ref(false)
// No room for the minimap above the open dock (e.g. a phone held sideways):
// it hides until the dock is collapsed.
const floorMapCrowded = ref(false)
const floorMapCtl = shallowRef<FloorPlanMapController | null>(null)
function destroyFloorMap() {
  floorMapCtl.value?.destroy()
  floorMapCtl.value = null
}

// ── Floor navigation (Street View-style discs on the floor) ──────────────
// Every scene link is a floor disc with a pin, plus the mouse cursor on
// laptops; phones and tablets get the discs and pins without it.
// ?floorcursor=0 turns it off (old chevrons; "Floor Pin" hotspots keep theirs).
let floorCursorCtl: FloorCursorController | null = null
let groundArrowsCtl: GroundArrowsController | null = null
// How the visitor moved to the next scene, for scene_navigated (sent on
// node change). Set when one of our walks starts, cleared if it fails.
let navVia: string | null = null
function floorNavEnabled(): boolean {
  if (typeof window === 'undefined') return true
  return new URLSearchParams(window.location.search).get('floorcursor') !== '0'
}
function groundArrowsEnabled(): boolean {
  if (typeof window === 'undefined') return true
  return new URLSearchParams(window.location.search).get('arrows') !== '0'
}
function destroyFloorCursor() {
  floorCursorCtl?.destroy()
  groundArrowsCtl?.destroy()
  groundArrowsCtl = null
  floorCursorCtl = null
}

// ── Object Spotlight (shared/spotlight): a HUD callout on objects in the
// photo, for scenes that have spotlight data. Its effect code loads on first use.
let spotlightCtl: SpotlightController | null = null
function destroySpotlights() {
  spotlightCtl?.destroy()
  spotlightCtl = null
  screensCtl?.destroy()
  screensCtl = null
}

// ── Screens (shared/screens): pictures, videos and maps fitted to 4 corners
// in the room. They go with the spotlights' lifecycle (same viewer).
let screensCtl: ScreensController | null = null
function showScreensFor(sceneId: string | null | undefined) {
  if (!screensCtl || !sceneId) return
  screensCtl.set(screenItems(buildAllHotspots()[sceneId]))
}
// Which scenes have spotlights: the tour data gives each one its file's URL.
// Only adds (the editor's journey preview passes scenes without them).
watch(() => props.tour?.scenes, (scenes) => {
  if (!Array.isArray(scenes)) return
  setSpotlightUrls(scenes.filter((s: any) => s?.id && s.spotlight_url).map((s: any) => [s.id, s.spotlight_url] as const))
}, { immediate: true })
const vtError = ref('')
/** The scene that failed to open (retry target) — null when the tour itself never opened. */
const vtFailedNodeId = ref<string | null>(null)
const vtRetrying = ref(false)
const online = ref(true)
const vtOffline = computed(() => !online.value)
const vtFailedSceneName = computed(() => {
  const sc = vtFailedNodeId.value ? tourScenes.value.find((x: any) => x.id === vtFailedNodeId.value) : null
  return sc?.name || sc?.title || ''
})
const vtFocusing = ref(false)
/** Background blur behind an open info card: on only once the camera has landed
 *  (a full-screen blur on every frame of the turn made it stutter). */
const vtBlur = ref(false)
const vtTransitioning = ref(false)

// Scene viewing limits (Tour settings): the visitor can't look past them.
// Paused while walking to another scene; each scene attaches its own.
let detachLimit: (() => void) | null = null
function applySceneLimit() {
  detachLimit?.(); detachLimit = null
  const viewer = vtHandle.value?.viewer
  if (!viewer || vtTransitioning.value) return
  const limit = sceneLimitOf(viewerOptionsOf(props.tour), vtActiveNodeId.value)
  if (limit) detachLimit = attachSceneLimit(viewer, limit, () => vtTransitioning.value)
}
onUnmounted(() => { detachLimit?.(); detachLimit = null })
const vtActiveNodeId = ref('')
watch([vtActiveNodeId, vtTransitioning, vtHandle, () => props.tour], applySceneLimit, { flush: 'post' })
// The dock starts folded so the photo fills the screen, unless the owner chose
// to show the scene list in Tour Settings (viewer_options.dock). With
// hideOwnChrome the host page has its own dock and this one never renders,
// so keep it collapsed there — otherwise hide-nav-arrows would hide the
// walk-through arrows for good.
const dockCollapsed = ref(!!props.hideOwnChrome || !dockStartsOpen(props.tour))
// The tour can arrive after this component is set up: apply the owner's choice
// once, when it does — unless the visitor has already opened or folded the dock.
let dockTouched = false
let applyingDockChoice = false
watch(dockCollapsed, () => { if (!applyingDockChoice) dockTouched = true }, { flush: 'sync' })
watch(() => props.tour?.space?.id, (id, prev) => {
  if (!id || id === prev || dockTouched || props.hideOwnChrome) return
  applyingDockChoice = true
  dockCollapsed.value = !dockStartsOpen(props.tour)
  applyingDockChoice = false
}, { flush: 'sync' })

// One-time nudge: the first time compact mode kicks in for this mounted
// instance, expand the dock so there's an obvious way to change scenes now
// that the in-panorama arrows are hidden. Only fires once — doesn't fight
// the user if they deliberately collapse the dock again afterwards.
let hasAutoExpandedDock = false
watch(compactNavActive, (active) => {
  if (active && !hasAutoExpandedDock) {
    hasAutoExpandedDock = true
    dockCollapsed.value = false
  }
})

let _removeVisibility = () => {}
let _removeInterruptAnimation = () => {}
let _removeFullscreenListener = () => {}

// ── Smart entry direction ──────────────────────────────────────────────────
// When navigating via a hotspot, store the entry context so the camera can
// face the door you just walked through instead of the scene default yaw.
type EntryContext = {
  fromSceneId:  string   // scene we're leaving
  clickedYaw:   number   // yaw of the hotspot that was clicked (in scene A)
  targetSceneId: string  // scene we're heading to
}
let pendingEntry: EntryContext | null = null
// Set when vtWalkToNode already chose the arrival view, so onNodeChanged
// doesn't rotate the camera a second time.
let walkedInto: string | null = null

/**
 * How to walk from the current room into `targetId`: which way to turn first,
 * how far to step, and which way to face on arrival so the visitor keeps
 * walking the same way (shared/utils/walkHeading.ts). The start view is used
 * only when the tour has no arrow back and no floor-plan direction to go on.
 * `afterId`: the room after that one, when a route knows it, to arrive facing it.
 * `face`: a guided visit's step view in that room: arrive already facing it, so
 * the turn happens during the walk instead of after landing.
 */
function walkTo(targetId: string, clickedYaw?: number | null, afterId?: string | null, face?: { yaw: number; pitch: number } | null, reverse = false) {
  // The other version of this same spot: no turn and no step, only the photo changes.
  const pair = versions.value[vtActiveNodeId.value]
  if (!face && pair && targetId === pair.ids[1 - pair.side]) {
    const at = vtHandle.value?.viewer?.getPosition?.() ?? { yaw: 0, pitch: 0 }
    return { towardYaw: null, arrive: { yaw: at.yaw + pair.turn, pitch: at.pitch }, stepScale: 1, step: false, previewUrl: previewFor(targetId) }
  }
  const route = planWalk({
    scenes: tourScenes.value as any[],
    plans: ((props.tour as any)?.floor_plans ?? []) as any[],
    linksByScene: (journeyRunning.value ? walkable(withoutLinksInto(buildAllHotspots(), exploreOnly.value)) : explorerHotspots()) as any,
  }, vtActiveNodeId.value, targetId, clickedYaw, afterId)
  const raw = tourScenes.value.find((x: any) => x.id === targetId)
  // A direction the owner set for this scene ("Start facing here") wins on every
  // arrival; scenes without one keep the heading worked out from the walk.
  // In a guided visit the route knows where it's going, so the start view
  // (meant for opening a room cold) gives way to the step's view, else the walk.
  const framed = face ? frameJourney({ yaw: face.yaw, pitch: face.pitch, zoom: restZoomHere() }) : null
  const arrive = framed
    ? { yaw: framed.yaw, pitch: framed.pitch }
    : route.arriveYaw !== null && (journeyRunning.value || !hasOwnStartView(raw))
      ? { yaw: route.arriveYaw, pitch: route.arrivePitch }
      : startViewFor(raw)
  // Stepping back (the ↓ key): no turn round and no step, just the crossfade,
  // still facing the way the visitor was looking (as Street View does).
  if (reverse && route.arriveYaw !== null) {
    return { towardYaw: null, arrive: { yaw: route.arriveYaw + Math.PI, pitch: 0 }, stepScale: route.stepScale, step: false, previewUrl: previewFor(targetId) }
  }
  return { towardYaw: route.travelYaw, arrive, stepScale: route.stepScale, step: route.step, previewUrl: previewFor(targetId) }
}

function previewFor(targetId: string): string | null {
  const raw = tourScenes.value.find((x: any) => x.id === targetId)
  return raw ? sceneImageUrl(raw) : null
}

// ── Inside a car ("See interior" badges) ─────────────────────────────────────
// Scenes reached through an interior badge, plus the scenes they link to with
// ordinary arrows (front seat ⇄ rear seat), are "inside". Every scene reachable
// from a badge's own scene by ordinary arrows is "outside" (the showroom), so
// an arrow from the car back to the showroom never pulls the showroom inside.
const interiorHome = computed(() => interiorScenes(buildAllHotspots()))

/** Where "Back to showroom" returns: the view the visitor had when they tapped the badge. */
const interiorReturn = ref<{ sceneId: string; yaw: number; pitch: number } | null>(null)

const interiorHere = computed(() => interiorHome.value[vtActiveNodeId.value] ?? null)
// Back outside by any route (an arrow, the dock): the saved view is spent.
watch(vtActiveNodeId, (id) => { if (!interiorHome.value[id]) interiorReturn.value = null })
const showInteriorBack = computed(() =>
  !!interiorHere.value && vtReady.value && !chromeHidden.value && !stereoActive.value && !props.hideOwnChrome)

// ── Two versions of one spot: Day | Night, With people | Without people… ─────
// (shared/utils/sceneVersions.ts). A tour without any stops at `hasVersions`.
const NO_VERSIONS: Record<string, VersionPair> = {}
const hasVersions = computed(() => usesVersions(tourScenes.value))
const versions = computed(() => hasVersions.value ? versionPairs(buildAllHotspots(), exploreScenes.value.map((s: any) => s.id)) : NO_VERSIONS)
const versionHere = computed(() => versions.value[vtActiveNodeId.value] ?? null)
const versionHereIcons = computed(() => versionHere.value ? versionIcons(versionHere.value.names) : null)
/** Arrows into a paired scene lead to the version the visitor last looked at. */
const versionChoice: VersionChoice = new Map()
watch(vtActiveNodeId, () => rememberVersion(versionChoice, versionHere.value))
const showVersions = computed(() =>
  !!versionHere.value && vtReady.value && !chromeHidden.value && !stereoActive.value && !props.hideOwnChrome
  && !journeyRunning.value && !routeGuide.value && !showInteriorBack.value)

function walkable(byScene: Record<string, Hotspot[]>): Record<string, Hotspot[]> {
  return hasVersions.value ? withoutVersionLinks(byScene) : byScene
}

/** Pointing at the other side fetches its photo, so the switch is quick; nothing is fetched before that. */
function warmVersion(side: number) {
  const pair = versionHere.value
  if (!pair || pair.side === side || vtTransitioning.value) return
  const raw = tourScenes.value.find((x: any) => x.id === pair.ids[side])
  if (raw) vtPrefetchScene(vtHandle.value, mapRawScene(raw))
}

function switchVersion(side: number) {
  const pair = versionHere.value
  if (!pair || pair.side === side || vtTransitioning.value) return
  void handleDockSelect(pair.ids[side]!, 'version-switch')
}

async function backToShowroom() {
  const here = interiorHere.value
  const handle = vtHandle.value
  if (!here || !handle || vtTransitioning.value) return
  const ret = interiorReturn.value && interiorReturn.value.sceneId === here.homeSceneId ? interiorReturn.value : null
  const target = here.homeSceneId
  interiorReturn.value = null
  vtTransitioning.value = true
  navVia = 'interior-back'
  pendingEntry = null
  walkedInto = target
  try {
    const ok = await vtWalkToNode(handle, target, {
      // Facing the car again: where you were looking, or straight at its badge.
      // No step forward: you're stepping back out of the car.
      arrive: ret ? { yaw: ret.yaw, pitch: ret.pitch } : { yaw: here.badgeYaw, pitch: 0 },
      previewUrl: previewFor(target),
      step: false,
    })
    if (!ok) { vtTransitioning.value = false; walkedInto = null; navVia = null }
  } catch {
    vtTransitioning.value = false
    walkedInto = null
    navVia = null
  }
}
const chromeHidden = ref(false)
const autoRotateActive = ref(false)
const gyroscopeActive = ref(false)
const stereoActive = ref(false)
let _removeMotionSync = () => {}
let vrFullscreenSeen = false
const autoplaying = ref(false)
const showPostTourModal = ref(false)
const sceneToastText = ref('')
const sceneToastVisible = ref(false)
const sceneToastEl = ref<HTMLElement | null>(null)

// The room-name popup sits top-centre, but the owner's card (logo, name,
// address: any length), the 360°/Photos switch and the shop button also live
// up there. Each time it shows, drop it just below whichever of them it would
// overlap sideways; with nothing in the way it keeps its normal spot.
const SCENE_TOAST_BLOCKERS = '.brand-card, .viewora-free-brand, .mode-switch, .venue-map-btn'
const SCENE_TOAST_GAP_PX = 10
function placeSceneToast() {
  const root = viewerRootEl.value
  const toast = sceneToastEl.value
  if (!root || !toast) return
  toast.style.top = ''
  const rootRect = root.getBoundingClientRect()
  const t = toast.getBoundingClientRect()
  const baseTop = parseFloat(getComputedStyle(toast).top) || 0
  let top = baseTop
  for (const el of document.querySelectorAll(SCENE_TOAST_BLOCKERS)) {
    const r = el.getBoundingClientRect()
    if (!r.width || !r.height) continue
    if (r.top - rootRect.top > rootRect.height / 2) continue // only things at the top
    if (r.right + SCENE_TOAST_GAP_PX <= t.left || r.left - SCENE_TOAST_GAP_PX >= t.right) continue
    top = Math.max(top, Math.round(r.bottom - rootRect.top + SCENE_TOAST_GAP_PX))
  }
  if (top !== baseTop) toast.style.top = `${top}px`
}
watch([sceneToastVisible, sceneToastText], ([visible]) => { if (visible) placeSceneToast() }, { flush: 'post' })
let sceneToastTimer: ReturnType<typeof setTimeout> | null = null
let autoplayTimer: ReturnType<typeof setTimeout> | null = null
let autoplayFromButton = false
const viewerPerformanceMode = ref<'lite' | 'full'>('full')
let vtInitVersion = 0
const showShareModal = ref(false)
const activeShareTab = ref<'link' | 'embed' | 'qr'>('link')
const urlCopied = ref(false)
const embedCopied = ref(false)
const qrDataUrl = ref('')
const qrLoading = ref(false)

// ── Interaction hint ───────────────────────────────────────────────────────
const showInteractionHint = ref(false)
// true = touch/swipe UI, false = mouse/drag UI — set in onMounted to avoid SSR mismatch
const isTouchInput = ref(false)

function dismissHint() {
  if (!showInteractionHint.value) return
  showInteractionHint.value = false
  try { window.localStorage.setItem('viewora-hint-dismissed', 'true') } catch { /* noop */ }
}

let hintDismissHandler: (() => void) | null = null

function setupHintDismissListener() {
  if (!viewerRootEl.value || hintDismissHandler) return
  hintDismissHandler = () => {
    dismissHint()
    hintDismissHandler = null
  }
  // passive + once: fires on the very first pointer contact, doesn't block PSV's own handler
  viewerRootEl.value.addEventListener('pointerdown', hintDismissHandler, { once: true, passive: true })
}

function teardownHintDismissListener() {
  if (hintDismissHandler && viewerRootEl.value) {
    viewerRootEl.value.removeEventListener('pointerdown', hintDismissHandler)
    hintDismissHandler = null
  }
}

// "Tap the arrows to move around": once, 2 s after the visitor's first swipe
// (shared/utils/walkHint.ts). Walking by any arrow, pin or key first
// means they don't need it.
const WALK_HINT_KEY = 'viewora-walk-hint-done'
const walkHintVisible = ref(false)
/** Its words go over its arrow, not under, where they'd cover the real arrows. */
const walkHintWordsAbove = ref(false)
/** How far below the middle of the view the words reach when they're under (WalkHint.vue), plus a gap. */
const WALK_HINT_REACH_PX = 112
let walkHint: WalkHint | null = null
const walkHintHeld = new Set<number>()
/** Where a finger went down on the hint's own arrow: a tap there walks too, or it would teach that arrows do nothing. */
let walkHintTap: { x: number; y: number } | null = null
/** Something else has the visitor's attention, or the arrows aren't there to tap. */
const walkHintBlocked = computed(() => showInteractionHint.value || (journeys.value.length > 0 && journeyOn.value)
  || autoplaying.value || showShareModal.value || showLeadForm.value || showPostTourModal.value || !!vtError.value
  || vtTransitioning.value || vtFocusing.value || stereoActive.value || chromeHidden.value || !!routeGuide.value
  || showVenue.value || showPhotos.value || showAerial.value || floorMapView.value === 'maximized')
function onWalkHintDown(e: PointerEvent) {
  if (!(e.target as HTMLElement | null)?.closest?.('.vt-canvas')) return
  walkHintHeld.add(e.pointerId)
  const icon = walkHintVisible.value ? viewerRootEl.value?.querySelector('.walk-hint__icon')?.getBoundingClientRect() : null
  walkHintTap = icon && walkHintHeld.size === 1 && e.clientX >= icon.left - 10 && e.clientX <= icon.right + 10 && e.clientY >= icon.top - 10 && e.clientY <= icon.bottom + 10
    ? { x: e.clientX, y: e.clientY } : null
  walkHint?.down()
}
function onWalkHintUp(e: PointerEvent) {
  if (!walkHintHeld.delete(e.pointerId) || walkHintHeld.size) return
  walkHint?.up()
  const tap = walkHintTap
  walkHintTap = null
  if (tap && e.type === 'pointerup' && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 10) groundArrowsCtl?.walkAhead()
}
onMounted(() => {
  if (props.journeyPreview) return
  try { if (window.localStorage.getItem(WALK_HINT_KEY)) return } catch { /* private mode */ }
  walkHint = createWalkHint({
    canShow: () => {
      const top = groundArrowsCtl?.top() ?? null
      if (!vtReady.value || walkHintBlocked.value || top === null) return false
      walkHintWordsAbove.value = top < (vtContainerEl.value?.clientHeight ?? 0) / 2 + WALK_HINT_REACH_PX
      return true
    },
    setVisible: (on) => { walkHintVisible.value = on },
    onDone: () => { try { window.localStorage.setItem(WALK_HINT_KEY, 'true') } catch { /* private mode */ } },
  })
  window.addEventListener('pointerdown', onWalkHintDown, { capture: true, passive: true })
  window.addEventListener('pointerup', onWalkHintUp, { capture: true, passive: true })
  window.addEventListener('pointercancel', onWalkHintUp, { capture: true, passive: true })
})
watch(() => walkHintVisible.value && walkHintBlocked.value, (covered) => { if (covered) walkHint?.interrupt() })
onUnmounted(() => {
  walkHint?.destroy()
  window.removeEventListener('pointerdown', onWalkHintDown, { capture: true })
  window.removeEventListener('pointerup', onWalkHintUp, { capture: true })
  window.removeEventListener('pointercancel', onWalkHintUp, { capture: true })
})

// A self-hosted copy has no Viewora embed address to hand out, so it hides that tab.
const shareTabs = ([
  { id: 'link', label: 'Send a link' },
  { id: 'embed', label: 'Embed' },
  { id: 'qr', label: 'QR code' },
] as const).filter(tab => !(props.hideEmbedShare && tab.id === 'embed'))

// ── Determines which mode we're in ────────────────────────────────────────
const hasTourData = computed(() => (props.tour?.scenes?.length ?? 0) > 0)
const isLiteMode = computed(() => viewerPerformanceMode.value === 'lite')

// Gyroscope only shown on devices that have motion sensors — handled in onMounted to avoid hydration mismatch
const gyroscopeSupported = ref(false)

// ── Scene list from tour ───────────────────────────────────────────────────
const tourScenes = computed<any[]>(() => {
  const raw = props.tour?.scenes ?? []
  return raw.slice().sort((a: any, b: any) => {
    const orderDiff = Number(a.order_index || 0) - Number(b.order_index || 0)
    if (orderDiff !== 0) return orderDiff
    return String(a.id || '').localeCompare(String(b.id || ''))
  })
})
// Scenes kept for guided visits (Tour Settings → "Guided visits only"): a visit
// walks through them; visitors exploring on their own never see them (no dock
// card, map dot, arrow or link, and the tour never opens on one). The editor's
// preview shows everything.
const guidedOnly = computed(() => props.journeyPreview
  ? new Set<string>()
  : guidedOnlySceneIds(props.tour, tourScenes.value.map((s: any) => s.id)))
const exploreScenes = computed<any[]>(() => tourScenes.value.filter((s: any) => !guidedOnly.value.has(s.id)))
// Explore-only scenes: guided visits (and area guides) skip their steps and
// don't walk through them. The editor's preview plays every step.
const exploreOnly = computed(() => props.journeyPreview
  ? new Set<string>()
  : exploreOnlySceneIds(props.tour, tourScenes.value.map((s: any) => s.id)))
const visitScenes = computed<any[]>(() => tourScenes.value.filter((s: any) => !exploreOnly.value.has(s.id)))
/** Hotspots as explorers see them: no links into guided-only scenes, and no version links (the switch has those). */
function explorerHotspots(): Record<string, Hotspot[]> {
  return walkable(withoutLinksInto(buildAllHotspots(), guidedOnly.value))
}
const sceneCount = computed(() => exploreScenes.value.length)
const floorMapFloors = computed(() => buildFloorMapFloors((props.tour as any)?.floor_plans, exploreScenes.value))
/**
 * The floor-plan minimap (bottom left) and "Find a shop" are two ways of
 * finding your way around, so never both: a venue with a shop directory gets
 * Find a shop; any other tour with floor plans gets the minimap. The dock's
 * floor tabs stay either way.
 */
const showMinimap = computed(() => floorMapFloors.value.length > 0 && venueFloors.value.length === 0)
// The minimap follows the controls: hidden with the chrome and in VR.
watch([chromeHidden, stereoActive], ([hidden, vr]) => { floorMapCtl.value?.setVisible(!hidden && !vr) })
const tourLoadKey = computed(() => {
  if (!hasTourData.value) return ''

  const sceneKey = tourScenes.value.map((scene: any) => scene?.id ?? '').filter(Boolean).join('|')
  const sceneImageKey = tourScenes.value.map((scene: any) => {
    if (!scene) return ''
    return scene.thumbnail_url || scene.raw_image_url || scene.tile_manifest_url || ''
  }).join('|')
  const hotspotKey = tourScenes.value
    .map((scene: any) => `${scene?.id ?? ''}:${Array.isArray(scene?.hotspots) ? scene.hotspots.length : 0}`)
    .join('|')
  const spaceKey = props.tour?.space?.id ?? props.tour?.space?.slug ?? ''

  return `${spaceKey}:${sceneKey}:${sceneImageKey}:${hotspotKey}:${viewerPerformanceMode.value}`
})

const activeSceneId = computed(() =>
  hasTourData.value
    ? (vtActiveNodeId.value || tourScenes.value[0]?.id || '')
    : ''
)

// Folders: hand-set categories, and one per car for scenes behind a "See
// interior" badge. Each car is its own folder; two cars with one name show as
// "RAV4" and "RAV4 (2)". Same rule as the editor (sceneFolders).
// The open folder's name over its cards ("Nissan Note" while inside a car)
// is for tours with "See interior" badges only. Elsewhere (a mall whose
// categories match its floor tabs) the dock stays as it was.
const hasInteriorLinks = computed(() => Object.keys(interiorHome.value).length > 0)
const folderOf = computed(() => sceneFolders(tourScenes.value as any[], interiorHome.value))

// Scenes as groupable entries — `group` is the scene's category, if any.
const groupableScenes = computed<GroupableScene[]>(() =>
  exploreScenes.value.map((s: any, idx: number) => ({
    id: s.id,
    label: s.name || `Scene ${idx + 1}`,
    group: folderOf.value[s.id] ?? null,
    imageUrl: s.thumbnail_url || null,
    // If tiles are ready or we have a thumbnail, the scene is functional.
    // Only show 'loading' if it's genuinely pending, and skip 'failed' if it actually works.
    badge: (s.tiles_ready || s.thumbnail_url || s.status === 'ready')
      ? null
      : (s.status === 'failed' || s.status === 'error' ? 'failed' : 'loading'),
  }))
)

// Floor tabs: on a tour with floor plans the dock lists one floor at a time.
// dockFloorId is the floor being shown; it follows the visitor on every
// scene change, and a tab tap browses another floor without moving. No tabs
// (no plans, or nothing to switch between) → every scene, as before.
// With "See interior" badges: walkthrough tab(s) + an "Interiors" tab.
const dockFloors = computed(() => {
  const ids = groupableScenes.value.map(s => s.id)
  return withInteriorsTab(buildDockFloors(floorMapFloors.value, ids), ids, id => !!interiorHome.value[id])
})
const visitorFloorId = computed(() => dockFloorOf(dockFloors.value, activeSceneId.value))
const dockFloorId = ref<string | null>(null)
// activeSceneId too: moving within the same floor also ends any browsing.
// (The minimap resets itself on every scene change.)
watch([activeSceneId, visitorFloorId, dockFloors], ([, floorId, floors]) => {
  dockFloorId.value = floorId ?? floors[0]?.id ?? null
}, { immediate: true })
function scenesOnFloor(floorId: string | null): GroupableScene[] {
  const floor = dockFloors.value.find(f => f.id === floorId)
  if (!floor) return groupableScenes.value
  const ids = new Set(floor.sceneIds)
  return groupableScenes.value.filter(s => ids.has(s.id))
}
const dockScenes = computed(() => scenesOnFloor(dockFloorId.value))
// Collapsed dock button: "⌃ Ground Floor" — the floor the visitor is on.
// Inside a car it's the car's name, so the visitor always knows which car.
const dockCollapsedLabel = computed(() => {
  const floor = dockFloors.value.find(f => f.id === visitorFloorId.value)
  if (floor?.id === INTERIORS_TAB_ID) return groupOf(scenesOnFloor(floor.id), activeSceneId.value) || floor.name
  return floor && floor.id !== OTHER_FLOOR_ID ? floor.name : ''
})

// Dock tab or minimap floor button: browse that floor in both, without
// moving. "Other" has no plan, so the minimap stays where it is.
// ── Magnet dock (experiment, Session 18) ─────────────────────────────────
// The active floor tab is a white pill floating above a recessed slot; both
// glide to the next tab (the slot a beat behind). Active scenes in the dock
// lift out of a recessed slot too (.dock-magnet in GlassDock.vue).
// To turn it all off: set MAGNET_DOCK to false (or revert the commit).
const MAGNET_DOCK = true
const dockFloorsEl = ref<HTMLElement | null>(null)
function syncFloorMagnet() {
  const row = dockFloorsEl.value
  const on = row?.querySelector<HTMLElement>('.dock-floors__btn--on')
  if (!row || !on) return
  row.style.setProperty('--mag-x', `${on.offsetLeft}px`)
  row.style.setProperty('--mag-w', `${on.offsetWidth}px`)
  if (!row.dataset.sync) {
    // First placement: appear in place, and only animate from the next move.
    row.dataset.sync = '1'
    requestAnimationFrame(() => { row.dataset.ready = '1' })
  }
}
if (MAGNET_DOCK) {
  watch([dockFloorsEl, dockFloorId, visitorFloorId, dockFloors, dockCollapsed], () => { void nextTick(syncFloorMagnet) }, { flush: 'post' })
  // Any tab resizing (the "you are here" dot pads a tab, font load, etc.) re-measures the pill.
  let floorRO: ResizeObserver | null = null
  watch(dockFloorsEl, (el) => {
    floorRO?.disconnect()
    if (!el || typeof ResizeObserver === 'undefined') return
    floorRO = new ResizeObserver(syncFloorMagnet)
    el.querySelectorAll('.dock-floors__btn').forEach(b => floorRO!.observe(b))
  }, { flush: 'post' })
  onUnmounted(() => floorRO?.disconnect())
  onMounted(() => {
    window.addEventListener('resize', syncFloorMagnet, { passive: true })
    // Tab widths change when the web font arrives.
    void document.fonts?.ready.then(syncFloorMagnet)
  })
  onUnmounted(() => window.removeEventListener('resize', syncFloorMagnet))
}

function browseDockFloor(floorId: string) {
  // Only real floors have a plan for the minimap to show.
  if (floorMapFloors.value.some(f => f.id === floorId)) floorMapCtl.value?.showFloor(floorId)
  if (floorId === dockFloorId.value) return
  dockFloorId.value = floorId
  openGroup.value = null
}

// ── Bottom layout: nothing overlaps the dock or each other ──
// The dock (or, collapsed, its expand button) owns the bottom of the viewer.
// Everything else is placed from its measured height, never from fixed
// offsets, so a taller dock, a short screen or a browser bar can't push
// two things onto each other:
//   - left column, bottom-up: CTA, WhatsApp (phones), floor-plan minimap.
//     It starts above the dock when the dock reaches under it.
//   - right control rail: sits above the dock when the dock reaches under
//     it, and switches to smaller buttons when the space is short.
//   - opening screen: centres in the space above the dock.
// Heights come from offsetHeight + the CSS bottom (not the on-screen
// position, which slides while the dock animates open/closed).
const dockTabsOnScreen = computed(() =>
  dockFloors.value.length > 0 && !dockCollapsed.value && sceneCount.value > 0 && !chromeHidden.value && !props.hideOwnChrome)
type DockLift = { map: number | null; cta: number | null; wa: number | null; rail: number | null; railTight: boolean; intro: number | null; powered: number | null }
const NO_LIFT: DockLift = { map: null, cta: null, wa: null, rail: null, railTight: false, intro: null, powered: null }
const dockLift = ref<DockLift>({ ...NO_LIFT })
/** The dock's strip width cap (vw). Larger screens narrow it so the dock stops
 *  short of the bottom-right "Powered by" badge (measureDockLift). */
const DOCK_STRIP_VW = 80
const dockMaxStripVw = ref(DOCK_STRIP_VW)
const dockLiftStyle = computed(() => ({
  ...(dockLift.value.intro !== null ? { '--vt-intro-bottom': `${dockLift.value.intro}px` } : {}),
  ...(dockLift.value.map !== null ? { '--fp-map-bottom': `${dockLift.value.map}px` } : {}),
  ...(dockLift.value.cta !== null ? { '--viewer-cta-bottom': `${dockLift.value.cta}px` } : {}),
  ...(dockLift.value.wa !== null ? { '--viewer-wa-bottom': `${dockLift.value.wa}px` } : {}),
  ...(dockLift.value.rail !== null ? { '--viewer-rail-bottom': `${dockLift.value.rail}px` } : {}),
  ...(dockLift.value.powered !== null ? { '--viewer-powered-bottom': `${dockLift.value.powered}px` } : {}),
}))

function onPoweredByClick() {
  $posthog?.capture('powered_by_click', { space_id: (props.tour?.space as any)?.id })
}
const DOCK_GAP_PX = 12
const EDGE_GAP_PX = 16        // phone left column with nothing under it
const RAIL_BADGE_GAP_PX = 10  // control rail above the "Powered by" badge
// Where "Powered by" sits centred under the dock instead of in the right
// column: phones held either way (narrow, or short with a touch screen).
// Must match the @media rule on .vo-powered in the styles below. Read live,
// so turning the phone round can't leave a stale answer behind.
const BADGE_UNDER_DOCK_MQ = '(max-width: 640px), (pointer: coarse) and (max-height: 500px)'
function badgeUnderDock(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.(BADGE_UNDER_DOCK_MQ).matches
}
const TOP_RESERVED_PX = 110   // branding block, top left (when it can't be measured)
let railNaturalH = 0          // control rail height at full button size

/** Phones: distance from the viewer's bottom to the middle of the rail button
 *  the left column lines up with, once the rail sits `stackBottom` px up: the
 *  Guided Tour button when shown, else the rail's lowest button (the ⋯ menu).
 *  Null when the rail has no buttons. */
function railLineUpCentre(root: HTMLElement, stackBottom: number): number | null {
  const stack = controlStackEl.value
  if (!stack) return null
  const s = stack.getBoundingClientRect()
  let btn = root.querySelector('.viewer-rail__btn--guided') as HTMLElement | null
  if (!btn?.offsetHeight) {
    btn = null
    for (const b of stack.querySelectorAll<HTMLElement>('.viewer-rail__btn')) {
      if (b.offsetHeight && (!btn || b.getBoundingClientRect().bottom > btn.getBoundingClientRect().bottom)) btn = b
    }
  }
  if (!btn) return null
  const b = btn.getBoundingClientRect()
  return stackBottom + (s.bottom - (b.top + b.height / 2))
}

/** Distance from the bottom of the left column to the middle of its lowest button. */
function lastItemCentre(col: HTMLElement): number {
  const c = col.getBoundingClientRect()
  let last: DOMRect | null = null
  for (const el of col.querySelectorAll<HTMLElement>('button, a')) {
    if (!el.offsetHeight) continue
    const r = el.getBoundingClientRect()
    if (!last || r.bottom > last.bottom) last = r
  }
  return last ? c.bottom - (last.top + last.height / 2) : col.offsetHeight / 2
}

function measureDockLift() {
  const root = viewerRootEl.value
  if (!root || chromeHidden.value || props.hideOwnChrome) {
    dockLift.value = { ...NO_LIFT }
    floorMapCrowded.value = false
    return
  }
  const rootRect = root.getBoundingClientRect()
  const rootH = rootRect.height
  const phone = floorMapCompact.value // same breakpoint as the phone CSS (max-width: 640px)

  // What sits at the bottom: the open dock, or the collapsed dock's button.
  const obstacleCandidate = root.querySelector(dockCollapsed.value ? '.glass-dock-expand-trigger' : '.glass-dock-container') as HTMLElement | null
  const obstacleStyle = obstacleCandidate ? getComputedStyle(obstacleCandidate) : null
  const obstacle = obstacleCandidate
    && obstacleCandidate.getClientRects().length > 0
    && obstacleStyle?.display !== 'none'
    && obstacleStyle?.visibility !== 'hidden'
    ? obstacleCandidate
    : null
  let clear = 0
  let obL = Infinity
  let obR = -Infinity
  if (obstacle) {
    const r = obstacle.getBoundingClientRect()
    // The visible top edge is authoritative on phones: it includes safe-area
    // insets, browser scaling and any dock transform that offsetHeight misses.
    const rectClear = Math.max(0, Math.round(rootRect.bottom - r.top))
    const boxClear = Math.max(0, Math.round((parseFloat(obstacleStyle?.bottom || '') || 0) + obstacle.offsetHeight))
    clear = Math.max(rectClear, boxClear)
    obL = r.left - rootRect.left
    obR = r.right - rootRect.left
  }
  const underDock = (l: number, r: number) => !!obstacle && obL < r + DOCK_GAP_PX && obR > l - DOCK_GAP_PX
  const rightOf = (el: Element | null) => el ? el.getBoundingClientRect().right - rootRect.left : 0

  const cta = root.querySelector('.viewer-cta-btn') as HTMLElement | null
  const wa = root.querySelector('.viewer-contact') as HTMLElement | null
  // "Powered by Viewora" never moves: phones have it centred under the dock,
  // larger screens in the bottom-right corner (both pure CSS). Here larger
  // screens only keep the dock narrow enough to stop short of it, and the
  // right rail above it.
  const powered = root.querySelector('.vo-powered') as HTMLElement | null
  const poweredBottom: number | null = null
  let poweredTop = 0
  let dockStripVw: number | null = null
  if (powered && !badgeUnderDock()) {
    const pr = powered.getBoundingClientRect()
    poweredTop = Math.max(0, Math.round(rootRect.bottom - pr.top))
    // The dock is centred: keep both its sides this far in from the edges.
    const reserve = rootRect.right - pr.left + DOCK_GAP_PX
    const glass = root.querySelector('.glass-dock') as HTMLElement | null
    const strip = root.querySelector('.glass-dock__strip') as HTMLElement | null
    const chrome = glass && strip ? Math.max(0, glass.offsetWidth - strip.offsetWidth) : 48
    const stripPx = rootRect.width - 2 * reserve - chrome
    dockStripVw = Math.max(25, Math.min(DOCK_STRIP_VW, Math.floor((stripPx / window.innerWidth) * 100)))
  }
  dockMaxStripVw.value = dockStripVw ?? DOCK_STRIP_VW
  const hasMap = !!root.querySelector('.psv-map')
  const mapSize = floorMapSize(floorMapCompact.value)
  const mapRight = 10 + mapSize

  // Right rail: above the dock when the dock reaches under it.
  let railBottom: number | null = null
  let railTight = false
  const stack = controlStackEl.value
  if (stack) {
    const r = stack.getBoundingClientRect()
    if (!dockLift.value.railTight) railNaturalH = stack.offsetHeight
    if (underDock(r.left - rootRect.left, r.right - rootRect.left)) railBottom = clear + DOCK_GAP_PX
    // The badge under it: the rail keeps above the badge (phones: 130 px up
    // by default; larger screens: centred, so only a tall rail reaches it).
    if (poweredTop) {
      const floor = poweredTop + RAIL_BADGE_GAP_PX
      const naturalGap = phone ? 130 : (rootH - railNaturalH) / 2
      if (railBottom !== null) railBottom = Math.max(railBottom, floor)
      else if (naturalGap < floor) railBottom = floor
    }
    if (railBottom !== null) railTight = rootH - railBottom - railNaturalH < DOCK_GAP_PX
  }

  let ctaBottom: number | null = null
  let waBottom: number | null = null
  let mapBottom: number | null = null
  if (phone) {
    // Phones: the open dock owns the full lower edge. Do not rely on horizontal
    // overlap: scaled embeds and narrow devices can otherwise strand Contact
    // below the dock even though the glass appears directly beside it.
    const phoneDockOpen = !!obstacle && !dockCollapsed.value
    let y = phoneDockOpen || underDock(0, Math.max(rightOf(cta), rightOf(wa), hasMap ? mapRight : 0))
      ? clear + DOCK_GAP_PX
      : EDGE_GAP_PX
    if (cta) { ctaBottom = y; y += cta.offsetHeight + DOCK_GAP_PX }
    if (wa) {
      // Line the column's lowest button (Contact) up with the rail's Guided
      // Tour button, else its ⋯ button, so the two sides read as one row with
      // the dock open or folded; never lower than the stack below allows.
      // The rail's own spot: as placed above, else its CSS spot (read while
      // it isn't lifted; just after a fold, the second pass reads it).
      const stackBottom = railBottom ?? (stack && dockLift.value.rail === null
        ? Math.round(rootRect.bottom - stack.getBoundingClientRect().bottom)
        : 130)
      const lineUp = railLineUpCentre(root, stackBottom)
      waBottom = lineUp === null ? y : Math.max(y, Math.round(lineUp - lastItemCentre(wa)))
      y = waBottom + wa.offsetHeight + DOCK_GAP_PX
    }
    mapBottom = y
  } else {
    // Larger screens: the CTA and map only move when the dock reaches them;
    // WhatsApp stays mid-left unless the map would come up under it.
    const liftCta = !!cta && underDock(0, rightOf(cta))
    if (liftCta) ctaBottom = clear + DOCK_GAP_PX
    const ctaTop = liftCta && cta ? clear + DOCK_GAP_PX + cta.offsetHeight : 0
    const baseMapBottom = 96
    if (underDock(0, mapRight)) mapBottom = Math.max(baseMapBottom, clear + DOCK_GAP_PX, ctaTop + DOCK_GAP_PX)
    if (wa && hasMap) {
      const mapTop = (mapBottom ?? baseMapBottom) + mapSize
      if (rootH / 2 - wa.offsetHeight / 2 < mapTop + DOCK_GAP_PX) waBottom = mapTop + DOCK_GAP_PX
    }
  }

  // No room for the map below the branding block: hide it (see floorMapCrowded).
  const brand = document.querySelector('.brand-card, .viewora-free-brand')
  const topReserved = brand ? Math.max(0, brand.getBoundingClientRect().bottom - rootRect.top) + DOCK_GAP_PX : TOP_RESERVED_PX
  const crowded = hasMap && mapBottom !== null && rootH - mapBottom - mapSize < topReserved
  // A crowded map leaves its slot; WhatsApp on a larger screen goes back to mid-left.
  if (crowded && !phone) waBottom = null

  dockLift.value = {
    map: mapBottom,
    cta: ctaBottom,
    wa: waBottom,
    rail: railBottom,
    railTight,
    intro: obstacle && !dockCollapsed.value ? clear + DOCK_GAP_PX : null,
    powered: poweredBottom,
  }
  floorMapCrowded.value = crowded
}

let dockLiftObserver: ResizeObserver | null = null
let dockLiftObserved: Element | null = null
function scheduleDockLift() {
  if (typeof window === 'undefined') return
  // Collapsing: put everything back straight away.
  if (dockCollapsed.value || chromeHidden.value) measureDockLift()
  nextTick(() => requestAnimationFrame(() => {
    // Follow size changes of the dock (tabs, folders, item count), the
    // control rail (buttons appearing) and the viewer itself.
    const dock = viewerRootEl.value?.querySelector('.glass-dock-container') ?? null
    if (dock !== dockLiftObserved && 'ResizeObserver' in window) {
      dockLiftObserver?.disconnect()
      dockLiftObserver = new ResizeObserver(() => measureDockLift())
      const powered = viewerRootEl.value?.querySelector('.vo-powered') ?? null
      for (const el of [dock, controlStackEl.value, contactEl.value, powered, viewerRootEl.value]) if (el) dockLiftObserver.observe(el)
      dockLiftObserved = dock
    }
    measureDockLift()
  }))
}

// Category folders: the dock shows one card per category; opening one lists
// its shots plus a back card. Follows the visitor — walking into a kitchen
// shot via a hotspot opens the Kitchen folder. With floor tabs, folders are
// built from the floor being shown.
const openGroup = ref<string | null>(null)
const dockState = computed(() => buildDockEntries(
  dockScenes.value, openGroup.value, activeSceneId.value,
  dockFloorId.value === INTERIORS_TAB_ID ? 'All cars' : 'All rooms',
))
const dockItems = computed(() => dockState.value.items as any[])
const dockActiveId = computed(() => dockState.value.activeItemId)
watch(activeSceneId, (id) => {
  // The visitor's own floor, not dockScenes: this can run before the dock
  // has switched floors.
  const g = groupOf(scenesOnFloor(visitorFloorId.value), id)
  if (g) openGroup.value = g
}, { immediate: true })

function onDockSelect(itemId: string) {
  if (itemId === BACK_ITEM_ID) { openGroup.value = null; return }
  if (itemId.startsWith(GROUP_ITEM_PREFIX)) {
    const g = itemId.slice(GROUP_ITEM_PREFIX.length)
    // Opening a category only shows its shots in the dock; the visitor picks
    // which one to go to (it used to jump to the first shot straight away).
    openGroup.value = g
    return
  }
  void handleDockSelect(itemId)
}

const ctaEnabled = computed(() =>
  !!(props.tour?.space?.cta_enabled && props.tour?.space?.cta_destination)
)
const ctaButtonText = computed(() =>
  (props.tour?.space?.cta_button_text as string) || 'Book a Viewing'
)
const ctaHref = computed(() => {
  const action = props.tour?.space?.cta_action as string
  const dest = (props.tour?.space?.cta_destination as string) || ''
  if (!dest) return '#'
  if (action === 'email') return `mailto:${dest}`
  if (action === 'phone') return `tel:${dest}`
  return dest.startsWith('http') ? dest : `https://${dest}`
})

const showLeadForm = ref(false)
const leadFormOn = computed(() => !!((props.tour?.space as any)?.lead_form_enabled && (props.tour?.space as any)?.id))
function openLeadForm() {
  showLeadForm.value = true
  $posthog?.capture('lead_form_button_click', { space_id: (props.tour?.space as any)?.id })
}

const whatsappNumber = computed<string | null>(() =>
  toIntlPhoneDigits((props.tour?.space as any)?.phone as string | undefined) || null
)

// ── Contact: one button with the options on tap, once there's more than WhatsApp ──
const contactEl = ref<HTMLElement | null>(null)
const contactOpen = ref(false)
const contactPhone = computed(() => (((props.tour?.space as any)?.phone as string) || '').trim())
const contactEmail = computed(() => (((props.tour?.space as any)?.email as string) || '').trim())
const callHref = computed(() => (whatsappNumber.value ? `tel:+${whatsappNumber.value}` : null))
const emailHref = computed(() => (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail.value) ? `mailto:${contactEmail.value}` : null))
/** Ways to reach the owner besides a phone call (a phone already means WhatsApp). */
const contactChannels = computed(() =>
  (whatsappHref.value ? 1 : 0) + (emailHref.value ? 1 : 0) + (leadFormOn.value ? 1 : 0) + socialLinks.value.length)
/** >1 → the Contact button and its menu; 1 → that one button, as before (email alone uses the menu, it has no button of its own). */
const contactCount = computed(() => {
  const n = contactChannels.value
  if (n === 1 && emailHref.value) return 2
  return n
})
function onContactClick(method: 'call' | 'email') {
  $posthog?.capture('contact_clicked', { method, space_id: (props.tour?.space as any)?.id })
}
function closeContactSoon() { setTimeout(() => { contactOpen.value = false }, 0) }
const onContactOutside = (e: Event) => {
  if (contactOpen.value && !contactEl.value?.contains(e.target as Node)) contactOpen.value = false
}
const onContactKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && contactOpen.value) { contactOpen.value = false; e.preventDefault() } }
onMounted(() => {
  if (typeof document === 'undefined') return
  document.addEventListener('pointerdown', onContactOutside, true)
  document.addEventListener('keydown', onContactKey)
})
onUnmounted(() => {
  if (typeof document === 'undefined') return
  document.removeEventListener('pointerdown', onContactOutside, true)
  document.removeEventListener('keydown', onContactKey)
})

/** Social icons: only the links the owner filled in (see socialLinks.ts). */
const socialLinks = computed(() => socialIcons((props.tour?.space as any)?.social_links))
function onSocialClick(network: string) {
  $posthog?.capture('social_link_clicked', { network, space_id: (props.tour?.space as any)?.id })
}

const whatsappHref = computed(() => {
  const clean = whatsappNumber.value
  if (!clean) return null
  const title = ((props.tour?.space as any)?.title as string) || 'this property'
  const link = props.shareUrl || ''
  const msg = link
    ? `Hi, I just viewed "${title}"${whiteLabel.value ? "" : " on Viewora"} and I'm interested.\n\nTour link: ${link}\n\nCould you please share more details?`
    : `Hi, I just viewed "${title}"${whiteLabel.value ? "" : " on Viewora"} and I'm interested. Could you please share more details?`
  return `https://wa.me/${clean}?text=${encodeURIComponent(msg)}`
})

// ── Aerial plot maps (own table, served alongside the tour) ──
const aerialMaps = computed<any[]>(() => {
  const list = (props.tour as any)?.aerial_maps
  return Array.isArray(list) ? list.filter((m: any) => m?.image_url).map((m: any) => ({ ...m, shapes: Array.isArray(m.shapes) ? m.shapes : [] })) : []
})
// Land listings open on the aerial plot map: a land buyer's first questions
// are "where is it, which plot, what's sold" — the map answers all three at a
// glance; "360° tour" then lets them stand on the land. Houses and every other
// type open in the 360 walkthrough, with "Plot map" one tap away.
const aerialHasPlots = computed(() => aerialMaps.value.some((m: any) => m.shapes.some((s: any) => s?.kind === 'plot')))
// Land with plots or 360 pins opens on the map — it's the hub buyers move
// from (tap a pin → stand there in 360 → "Map" → back).
const showAerial = ref(
  (props.tour as any)?.space?.space_type === 'land'
  && ((props.tour as any)?.aerial_maps ?? []).some((m: any) => Array.isArray(m?.shapes) && m.shapes.some((s: any) => s?.kind === 'plot' || s?.kind === 'scene'))
)

// 360 pins on the map: name + a small photo of each 360 view.
const aerialScenes = computed(() => tourScenes.value.map((sc: any, i: number) => {
  const src = sc.thumbnail_url || sc.raw_image_url || ''
  let thumb = src
  try { if (src) thumb = img(src, { width: 160, quality: 70, format: 'webp' }) || src } catch { /* keep src */ }
  return { id: sc.id as string, name: (sc.name || '').trim() || `View ${i + 1}`, thumb }
}))
// "You are here" only once the buyer has actually been in a 360 (not on the
// map-first opening).
const beenIn360 = ref(!showAerial.value)
watch(showAerial, (open) => { if (!open) beenIn360.value = true })
let pendingMapScene: string | null = null

/**
 * Tap on a 360 pin: switch the 360 to that spot behind the map, then lift the
 * map away — the buyer goes straight from the pin to standing there, without
 * glimpsing the previous room. Back to the map with the "Map" button.
 */
async function openSceneFromMap(sceneId: string, via: 'aerial-map' | 'map3d' = 'aerial-map') {
  if (via === 'aerial-map') $posthog?.capture('aerial_pin_opened', { scene: sceneId })
  if (!vtHandle.value || !vtReady.value) {
    // Still loading: the opening screen covers it; go there once ready.
    pendingMapScene = sceneId
    showAerial.value = false
    return
  }
  if (vtActiveNodeId.value === sceneId) { showAerial.value = false; return }
  if (vtTransitioning.value) return
  vtTransitioning.value = true
  navVia = via
  const lift = setTimeout(() => { showAerial.value = false }, 2500) // never stall on a slow link
  try {
    const ok = await vtGoToNode(vtHandle.value, sceneId)
    if (!ok) { vtTransitioning.value = false; navVia = null }
  } catch {
    vtTransitioning.value = false
    navVia = null
  } finally {
    clearTimeout(lift)
    showAerial.value = false
  }
}
// Pin tapped before the 360 finished loading: go there once it's ready.
watch(() => vtReady.value, (ready) => {
  if (ready && pendingMapScene) {
    const id = pendingMapScene
    pendingMapScene = null
    void openSceneFromMap(id)
  }
})
function onAerialEnquire(detail: PlotEnquiryDetail) {
  onPlotEnquire(new CustomEvent(PLOT_ENQUIRE_EVENT, { detail }))
}

// ── Venue map (mall directory + wayfinding) — floors that carry shops ──
const venueFloors = computed(() => buildVenueFloors((props.tour as any)?.floor_plans))
/** "Find a shop" for a mall, "Find a place" for a restaurant, hotel, campus… (set in the editor's Floor Plan tab). */
const venueFindLabel = computed(() => venueWords(venueKindOf(venueFloors.value)).find)
// Phones: with nothing else up there, "Find a shop" sits level with the
// owner's logo, top left (pages/p brand card; its name, or the free brand's
// heading, when there is no logo). Follows the logo as it loads and resizes.
const venueBtnEl = ref<HTMLElement | null>(null)
const venueLogoTop = ref<number | null>(null)
const venueTop = computed(() => {
  const below = aerialMaps.value.length && hasTourData.value ? (plotLegend.value.length ? 146 : 102) : (plotLegend.value.length ? 102 : 58)
  return below === 58 && !showPhotoSwitch.value && venueLogoTop.value !== null ? `${venueLogoTop.value}px` : `${below}px`
})
const VENUE_LOGO_MQ = '(max-width: 640px) and (min-width: 375px)'
let venueLogoObserver: ResizeObserver | null = null
let venueLogoObserved: Element | null = null
function placeVenueBtn() {
  const btn = venueBtnEl.value
  const root = viewerRootEl.value
  if (!btn || !root || !window.matchMedia?.(VENUE_LOGO_MQ).matches) { venueLogoTop.value = null; return }
  const mark = ['.brand-card__logo', '.brand-card__name', '.viewora-free-brand__name']
    .map(q => document.querySelector<HTMLElement>(q))
    .find(el => !!el && el.getClientRects().length > 0 && el.offsetHeight > 0) ?? null
  if (mark !== venueLogoObserved && 'ResizeObserver' in window) {
    venueLogoObserver?.disconnect()
    venueLogoObserved = mark
    if (mark) { venueLogoObserver = new ResizeObserver(() => placeVenueBtn()); venueLogoObserver.observe(mark) }
  }
  if (!mark) { venueLogoTop.value = null; return }
  const m = mark.getBoundingClientRect()
  const r = root.getBoundingClientRect()
  venueLogoTop.value = Math.max(8, Math.round(m.top + m.height / 2 - r.top - btn.offsetHeight / 2))
}
const scheduleVenueBtn = () => nextTick(() => requestAnimationFrame(placeVenueBtn))
watch([venueBtnEl, () => vtReady.value, () => chromeHidden.value], scheduleVenueBtn)
onMounted(() => window.addEventListener('resize', scheduleVenueBtn))
onUnmounted(() => { window.removeEventListener('resize', scheduleVenueBtn); venueLogoObserver?.disconnect() })

// A shared route link (?to=shop&from=shop) opens straight on the map.
const venueInitial = ref<{ to: string | null; from: string | null; edit?: 'to' | null }>((() => {
  if (typeof window === 'undefined') return { to: null, from: null }
  const q = new URLSearchParams(window.location.search)
  return { to: q.get('to'), from: q.get('from') }
})())
const showVenue = ref(false)
onMounted(() => { if (venueInitial.value.to && venueFloors.value.length) showVenue.value = true })
// A/B switch: ?glass=off removes every backdrop blur over the panorama, to measure
// what the glass costs the GPU while the view moves.
onMounted(() => {
  try {
    const q = new URLSearchParams(location.search)
    if (q.get('glass') === 'off') document.documentElement.dataset.glass = 'off'
    // ?dockimgs=off: no scene thumbnails in the dock, to measure what they cost.
    if (q.get('dockimgs') === 'off') document.documentElement.dataset.dockimgs = 'off'
  } catch { /* ignore */ }
})
function openVenue() {
  venueInitial.value = { to: null, from: null }
  showVenue.value = true
  $posthog?.capture('venue_map_opened')
}
/** "360°" on a shop: stand there, map lifted away. */
function openSceneFromVenue(sceneId: string) {
  showAerial.value = false
  void openSceneFromMap(sceneId).finally(() => { showVenue.value = false })
}

// ── 3D floor map (map_models; NUXT_PUBLIC_MAP3D) ──
const map3dOn = !!useRuntimeConfig().public.map3d
const map3dModel = computed<PublicMapModel | null>(() => {
  const m = (props.tour as any)?.map_model
  return map3dOn && m?.model_url && m?.doc ? m : null
})
const show3dMap = ref(false)
const map3dScenes = computed(() => {
  const explore = new Set(exploreScenes.value.map((s: any) => s.id))
  return aerialScenes.value.filter(s => explore.has(s.id))
})
// Below the aerial "Map" button when both are there.
const map3dTop = computed(() => {
  const aerialTop = plotLegend.value.length ? 102 : 58
  return aerialMaps.value.length ? `${aerialTop + 46}px` : `${aerialTop}px`
})
function open3dMap() {
  show3dMap.value = true
}
/** Tap a place on the 3D map: stand there, map lifted away. */
function openSceneFrom3d(sceneId: string) {
  void openSceneFromMap(sceneId, 'map3d').finally(() => { show3dMap.value = false })
}

// A route visitors asked for that the tour can't walk (or only part of): kept
// so hotspots can be added where visitors actually go. Fire-and-forget.
function reportRouteGap(gap: VenueRouteGap) {
  const spaceId = (props.tour as any)?.space?.id
  if (!spaceId) return
  $posthog?.capture('venue_route_gap', { reason: gap.reason, from: gap.fromName, to: gap.toName })
  apiFetch('/route-gaps', { method: 'POST', body: { spaceId, ...gap } }).catch(() => {})
}

// "Walk this route in 360": stand at the first stop, then RouteGuide leads
// the way hotspot by hotspot. Replaces the scene dock while it runs.
const routeGuide = ref<VenueWalkRoute | null>(null)
function startRouteGuide(plan: VenueWalkRoute) {
  routeGuide.value = plan
  openSceneFromVenue(plan.sceneIds[0])
}
function onGuideWalk(sceneId: string, yaw: number, afterId: string | null = null) {
  if (vtHandle.value) void walkThroughFloorCursor(vtHandle.value, sceneId, yaw, 'venue-guide', afterId)
}
/**
 * Back to the map on the same route, from where the visitor now stands —
 * or, with 'to', straight on choosing another destination.
 */
function showGuideMap(edit: 'to' | null = null) {
  if (routeGuide.value) venueInitial.value = { to: routeGuide.value.toKey, from: '__here', edit }
  showVenue.value = true
}
function endRouteGuide() {
  if (routeGuide.value) $posthog?.capture('venue_route_guide_ended', { to: routeGuide.value.destination, at: vtActiveNodeId.value })
  routeGuide.value = null
}

// ── Journeys: guided visits that play themselves (shared/utils/journey.ts) ──
// Only tours that carry published journeys get any of this; for every other
// tour `journeys` is empty and nothing below runs.
const journeys = computed(() => tourJourneys(props.tour, new Set(visitScenes.value.map((s: any) => s.id))))
const journeyOn = ref(true)
// The guided-visit card waits for the opening to finish (the screen fading,
// the opening flight landing) and a short beat after, instead of sitting on
// top of the flight. A fallback opens the way if no intro ever reports back.
const introSettled = ref(false)
let settleTimer: ReturnType<typeof setTimeout> | null = null
function settleIntro(afterMs: number) {
  if (settleTimer) clearTimeout(settleTimer)
  settleTimer = setTimeout(() => { introSettled.value = true; settleTimer = null }, afterMs)
}
watch(vtReady, (ready) => { if (ready && !introSettled.value && !settleTimer) settleIntro(6000) })
onUnmounted(() => { if (settleTimer) clearTimeout(settleTimer) })
// Someone who chose "Explore on my own" isn't asked again on this tour in
// this browser; the small "Guided visit" button still brings the card back.
const VISITS_DISMISSED_KEY = 'vo:visits-explored:'
function visitsDismissedKey() { return VISITS_DISMISSED_KEY + String((props.tour?.space as any)?.id ?? '') }
onMounted(() => {
  if (props.journeyPreview || props.journeyCommand) return
  try { if (localStorage.getItem(visitsDismissedKey())) { journeyOn.value = false; exploring.value = true } } catch { /* private mode */ }
})
const journeyState = ref(props.journeyPreview ? 'idle' : 'intro')
const journeyRunning = computed(() => journeys.value.length > 0 && journeyOn.value && journeyState.value !== 'intro' && journeyState.value !== 'idle')
// The tile level check asks this: on phones a playing visit gets sharp tiles
// for its close-ups, the views it zooms into (psvAdapter
// useDevicePixelsForTileLevels; spotlights count on their own). Not its wide
// views: those would download ~60% more over a visit and slow the next room
// and the next line on a phone's connection (phone test, 2026-12-21).
const CLOSE_UP_ZOOM = 8
watch(vtHandle, (h) => {
  if (!h?.viewer) return
  const v = h.viewer
  v.__vwGuided = () => journeyRunning.value && journeyState.value === 'playing'
    && (v.getZoomLevel?.() ?? 0) > restZoomHere() + CLOSE_UP_ZOOM
}, { immediate: true })

// Focus holds the camera: let go the moment a walk, a guided visit, a route or
// autoplay takes it (those animate the camera, and a hold would fight them).
watch(() => vtTransitioning.value || journeyRunning.value || !!routeGuide.value || autoplaying.value || stereoActive.value, (busy) => {
  if (!busy) return
  landFocus?.release(); landFocus = null
  releaseFocus(vtHandle.value?.viewer)
})

// Tours turn by themselves after 8 s without a touch. Mid-narration that
// would swing the camera off what's being described, so it's off while a
// journey is open and restored after.
let savedAutorotate: { autostartDelay: any; autostartOnIdle: any; initialStart?: boolean } | null = null
function holdAutorotate(hold: boolean) {
  const ar = vtHandle.value?.viewer?.getPlugin?.('autorotate')
  if (!ar) return
  try {
    if (hold) {
      if (!savedAutorotate) savedAutorotate = { autostartDelay: ar.config.autostartDelay, autostartOnIdle: ar.config.autostartOnIdle, initialStart: ar.state?.initialStart }
      ar.setOptions({ autostartDelay: null, autostartOnIdle: false })
      // PSV's first-start flag stays on until it has turned once, and with the
      // delay now null it compares "idle > null", true at once: the hold
      // itself started the turn (a spotlight opened before the first turn
      // was swung off its object and folded).
      if (ar.state) ar.state.initialStart = false
      ar.stop()
    } else if (savedAutorotate) {
      const { initialStart, ...options } = savedAutorotate
      ar.setOptions(options)
      if (ar.state && initialStart !== undefined) ar.state.initialStart = initialStart
      savedAutorotate = null
    }
  } catch { /* noop */ }
}
watch([journeyOn, () => journeys.value.length > 0, vtReady], ([on, has, ready]) => { if (ready) holdAutorotate(on && has) }, { immediate: true })

function onJourneyState(s: string) {
  journeyState.value = s
  $posthog?.capture('journey_state', { state: s })
}
function endJourney() {
  // The editor's preview keeps its player (it waits for the next "Play").
  if (props.journeyPreview) { journeyState.value = 'idle'; return }
  journeyOn.value = false
  journeyState.value = 'intro'
  viewerCommand.value = null
  leaveGuidedOnlyScene()
}
/** Not left standing in a guided-only scene once the visit is over: go to where explorers start. */
function leaveGuidedOnlyScene() {
  const here = vtActiveNodeId.value
  if (!here || !guidedOnly.value.has(here) || !vtHandle.value) return
  const to = startSceneId(props.tour, exploreScenes.value.map((s: any) => s.id))
  if (!to || to === here) return
  void vtGoToNode(vtHandle.value, to)
}

// ── Areas (left list) and directions ──
// Every photo the published visits use, listed once however many steps use
// it; choosing one plays all that's said there (tourAreas in journey.ts).
const areas = computed<TourArea[]>(() => (props.journeyPreview ? [] : tourAreas(props.tour, visitScenes.value)))
/**
 * "Explore on my own" on a hospital tour: the usual tour (the dock at the
 * bottom, the floor arrows) instead of the list of areas. The Guided Tour
 * button brings the guided layout back.
 */
const exploring = ref(false)
// ── Regular photos (gallery_image), served with the tour as `gallery` ──
// A listing can have both a 360 walk-through and normal photos; the switch
// at the top flips between them. The panorama stays mounted underneath, so
// coming back to 360° lands exactly where the visitor left off.
const galleryPhotos = computed<GalleryPhoto[]>(() => {
  const list = (props.tour as any)?.gallery
  if (!Array.isArray(list)) return []
  return list.filter((g: any) => g?.url).map((g: any) => ({ id: String(g.id ?? g.url), url: g.url, caption: g.caption ?? null }))
})
const showPhotos = ref(false)
const showPhotoSwitch = computed(() =>
  galleryPhotos.value.length > 0 && hasTourData.value && vtReady.value
  && !chromeHidden.value && !stereoActive.value && !props.hideOwnChrome
  && !showAerial.value && !showVenue.value && !routeGuide.value && !journeyRunning.value)
let photosHoldingRotate = false
function setPhotosOpen(open: boolean) {
  if (showPhotos.value === open) return
  showPhotos.value = open
  // Nothing to look at behind the photos; don't keep spinning the camera.
  if (open && !journeyRunning.value) { holdAutorotate(true); photosHoldingRotate = true }
  else if (!open && photosHoldingRotate) { holdAutorotate(false); photosHoldingRotate = false }
  $posthog?.capture(open ? 'viewer_photos_opened' : 'viewer_photos_closed', { photos: galleryPhotos.value.length })
}
const photosSeen = new Set<number>()
function onPhotoViewed(i: number) {
  if (photosSeen.has(i)) return
  photosSeen.add(i)
  $posthog?.capture('viewer_photo_viewed', { index: i, total: galleryPhotos.value.length })
}
// Anything that takes over the screen (VR, a journey, the maps) closes the photos.
watch(() => showPhotos.value && !showPhotoSwitch.value && !chromeHidden.value, (stray) => { if (stray) setPhotosOpen(false) })

// One area: the list would only repeat the guided visit, so the usual tour shows
// with a single "Guided visit" pill instead. Two or more: the list.
// While a visit is open (its card or the visit playing) the list steps aside: one thing at a time.
const sidebarConfig = computed(() => sidebarConfigOf(props.tour))
const sidebarEnabled = computed(() => !!sidebarConfig.value?.enabled)
const sidebarActive = computed(() =>
  sidebarEnabled.value && hasTourData.value && (vtReady.value || simpleView.value)
  && !chromeHidden.value && !props.hideOwnChrome
  && !showVenue.value && !routeGuide.value && !showAerial.value && !show3dMap.value && !stereoActive.value
  && !(journeys.value.length > 0 && journeyOn.value && journeyState.value !== 'idle'),
)
/** The sidebar already offers "Guided visits": no second button for it. */
const sidebarHasVisits = computed(() => sidebarActive.value && !sidebarConfig.value?.hidden_sections.includes('actions'))
const sidebarScenes = computed<SidebarSceneInput[]>(() =>
  // exploreScenes: guided-visit-only scenes stay hidden here, as in the dock.
  (exploreScenes.value as any[]).map((sc, i) => ({
    id: sc.id,
    name: (sc.name || sc.title || '').trim() || `View ${i + 1}`,
    group: (sc.group_name || '').trim() || null,
    thumb: sc.thumbnail_url || null,
    floorId: sc.floor_plan_id || null,
  })),
)
const sidebarLayout = ref<SidebarLayoutReport>({
  open: false,
  compact: false,
  position: 'left',
  widthPx: 0,
  hidesBrand: false,
  hidesContact: false,
  hidesCta: false,
  showsTitle: false,
  drawer: false,
})
/** Desktop tours with the sidebar: the controls become a bar in its colours, along the bottom. */
const sidebarBar = computed(() => (sidebarActive.value || (sidebarEnabled.value && chromeHidden.value)) && !sidebarLayout.value.compact && !isPhone.value)
const sidebarBarStyle = computed(() => {
  const t = sidebarConfig.value?.theme
  return sidebarBar.value && t
    ? { '--bar-bg': hexToRgba(t.bg_color, Math.max(0.92, t.bg_opacity)), '--bar-ink': resolvedSidebarTextColor(t), '--bar-accent': t.accent_color, '--bar-accent-ink': readableTextColor(t.accent_color) }
    : undefined
})
/** What stands at the top of the photo: the room's name moves aside for it. */
const sidebarTopKey = computed(() =>
  [showPhotoSwitch.value, showVersions.value && versionHere.value?.names.join('|'), showInteriorBack.value, showVenue.value, chromeHidden.value, plotLegend.value.length].join())
function syncSidebarRootAttrs() {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  const s = sidebarLayout.value
  if (sidebarActive.value && s.open && s.widthPx > 0) {
    root.dataset.sidebarOpen = s.position
    root.style.setProperty('--sidebar-offset', `${s.widthPx}px`)
  } else {
    delete root.dataset.sidebarOpen
    root.style.removeProperty('--sidebar-offset')
  }
  // Closed: its reopen button sits in that corner.
  if (sidebarActive.value && !s.open && !s.compact) root.dataset.sidebarClosed = s.position
  else delete root.dataset.sidebarClosed
  if (sidebarActive.value && s.hidesBrand) {
    root.dataset.sidebarHideBrand = '1'
  } else {
    delete root.dataset.sidebarHideBrand
  }
}
function onSidebarLayoutChange(report: SidebarLayoutReport) {
  sidebarLayout.value = report
  syncSidebarRootAttrs()
}
watch(sidebarActive, (on) => {
  if (!on) {
    sidebarLayout.value = { ...sidebarLayout.value, open: false, widthPx: 0, hidesBrand: false, hidesContact: false, hidesCta: false, showsTitle: false, drawer: false }
  }
  syncSidebarRootAttrs()
})
onUnmounted(() => {
  if (typeof document === 'undefined') return
  delete document.documentElement.dataset.sidebarOpen
  delete document.documentElement.dataset.sidebarHideBrand
  delete document.documentElement.dataset.sidebarClosed
  document.documentElement.style.removeProperty('--sidebar-offset')
})
function onSidebarSelect(sceneId: string) {
  if (journeyRunning.value) endJourney()
  void handleDockSelect(sceneId)
}
function onSidebarContact(kind: 'website' | 'email' | 'call' | 'whatsapp') {
  $posthog?.capture('contact_clicked', { method: kind, space_id: (props.tour?.space as any)?.id, source: 'sidebar' })
}
function onSidebarCta() {
  $posthog?.capture('cta_clicked', { space_id: (props.tour?.space as any)?.id, source: 'sidebar' })
}

const showAreaRail = computed(() => !sidebarEnabled.value && areas.value.length > 1 && hasTourData.value
  && !(journeys.value.length > 0 && journeyOn.value && journeyState.value !== 'idle') && vtReady.value
  && !exploring.value && !showVenue.value && !routeGuide.value && !chromeHidden.value && !props.hideOwnChrome)
// Phones: "Guided visit" sits level with the page's brand heading, which wraps clear of it.
const guidedBackEl = ref<HTMLElement | null>(null)
const { top: guidedBackTop } = useBesideBrandHeading(guidedBackEl, '(max-width: 600px)')
// Dragging to look around while the guided-visit card is up says "I'll
// explore": the card folds away (not remembered, unlike Explore on my own).
// Taps and the card's own buttons don't count; only a real drag on the tour.
const FOLD_DRAG_PX = 14
let foldDrag: { id: number; x: number; y: number } | null = null
function cardShowing() {
  return journeyOn.value && journeyState.value === 'intro' && introSettled.value && journeys.value.length > 0
    && !viewerCommand.value && !props.journeyPreview && !props.journeyCommand
}
function onFoldDown(e: PointerEvent) {
  foldDrag = cardShowing() && (e.target as HTMLElement | null)?.closest?.('.vt-canvas') ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null
}
function onFoldMove(e: PointerEvent) {
  if (!foldDrag || e.pointerId !== foldDrag.id) return
  if (Math.hypot(e.clientX - foldDrag.x, e.clientY - foldDrag.y) < FOLD_DRAG_PX) return
  foldDrag = null
  if (cardShowing()) endJourney()
}
function onFoldEnd() { foldDrag = null }
// Walking to another room with the card up (a tap on the floor) folds it too.
watch(() => vtActiveNodeId.value, (now, before) => { if (before && now !== before && cardShowing()) endJourney() })
watch(viewerRootEl, (el, old) => {
  for (const [t, fn] of [['pointerdown', onFoldDown], ['pointermove', onFoldMove], ['pointerup', onFoldEnd], ['pointercancel', onFoldEnd]] as const) {
    old?.removeEventListener(t, fn as any, true)
    el?.addEventListener(t, fn as any, { capture: true, passive: true })
  }
}, { immediate: true })

function exploreOnMyOwn() {
  exploring.value = true
  try { localStorage.setItem(visitsDismissedKey(), String(Date.now())) } catch { /* private mode */ }
  endJourney()
}
// The host page's brand card sits top-left too: it moves right of the list
// while the list shows (CSS on :root[data-area-rail] in pages/p and pages/embed).
watch(showAreaRail, (on) => {
  if (typeof document === 'undefined') return
  if (on) document.documentElement.dataset.areaRail = '1'
  else delete document.documentElement.dataset.areaRail
}, { immediate: true })
onUnmounted(() => { if (typeof document !== 'undefined') delete document.documentElement.dataset.areaRail })
/** An area's guide or directions for the player; null = the visits' own start card. */
const viewerCommand = ref<JourneyCommand | null>(null)
const playerKey = ref(0)
let commandNonce = 0
function playNow(j: NonNullable<JourneyCommand['adhoc']>) {
  viewerCommand.value = { journey: 0, chapter: 0, nonce: ++commandNonce, adhoc: j }
  journeyOn.value = true
}
function onAreaPick(a: TourArea) {
  visitEvents?.track('area_open', { sceneId: a.sceneId })
  $posthog?.capture('area_opened', { area: a.title })
  if (a.guide) { playNow(a.guide); return }
  // Nothing said there yet: just go.
  if (journeyRunning.value) endJourney()
  void openSceneFromMap(a.sceneId)
}
function openVisits() {
  exploring.value = false
  viewerCommand.value = null
  playerKey.value++ // a fresh player opens on "What brings you here?"
  journeyState.value = 'intro'
  journeyOn.value = true
}
function onRoutePick(from: string | null, to: string) {
  const start = from ?? vtActiveNodeId.value
  if (!start || start === to) return
  let path = scenePath(buildSceneGraph(tourScenes.value as any[]), venueFloors.value, start, to)
  if (path.length < 2) path = [start, to] // not linked by arrows: the player goes straight there
  const names = new Map(areas.value.map(a => [a.sceneId, a.title]))
  const j = routeJourney(path, id => names.get(id) ?? null)
  if (!j) return
  visitEvents?.track('route_start', { sceneId: to, meta: { from: start } })
  $posthog?.capture('route_started', { from: names.get(start), to: names.get(to), rooms: path.length })
  playNow(j)
}

// ── Visit analytics (public tours with guided visits only) ──
let visitEvents: ReturnType<typeof createVisitEvents> | null = null
const apiBase = (useRuntimeConfig().public.apiBaseUrl as string) || ''
function onJourneyTrack(t: JourneyTrack) {
  const { event, ...data } = t
  visitEvents?.track(event, data)
}
onMounted(() => {
  const spaceId = (props.tour as any)?.space?.id
  if (!props.trackVisits || props.journeyPreview || !spaceId || !journeys.value.length) return
  visitEvents = createVisitEvents(spaceId, apiBase)
  visitEvents.start()
})
onUnmounted(() => { visitEvents?.stop(); visitEvents = null })
watch(vtActiveNodeId, (id) => { if (id) visitEvents?.track('scene_view', { sceneId: id }) })

function waitFor(ok: () => boolean, ms: number, stopped: () => boolean = () => false) {
  return new Promise<void>((resolve) => {
    const until = Date.now() + ms
    const t = setInterval(() => { if (ok() || stopped() || Date.now() > until) { clearInterval(t); resolve() } }, 50)
  })
}

const easeInOut = (t: number) => 0.5 - 0.5 * Math.cos(Math.PI * t)
let journeySpin = 0

/** The viewer's normal (wide) zoom level, what a journey returns to between close-ups. */
function restZoom(): number {
  const z = vtHandle.value?.viewer?.config?.defaultZoomLvl
  return typeof z === 'number' ? z : 0
}

// ── Framing a visit's views for this screen (shared/utils/phoneFrame) ──
// The visit's box covers the bottom of the view, and a phone held upright
// shows about half the width framed in the editor: views aim a little lower
// (the spot sits in the middle of the part above the box) and, on a narrow
// screen, zoom out to keep the framed width.
let journeyCover: () => number = () => 0
function frameEnv(): FrameEnv | null {
  const v = vtHandle.value?.viewer
  const size = v?.state?.size
  const minFov = v?.config?.minFov, maxFov = v?.config?.maxFov
  if (!size?.width || !size?.height || typeof minFov !== 'number' || typeof maxFov !== 'number') return null
  return { w: size.width, h: size.height, cover: journeyCover(), minFov, maxFov }
}
/** The last framed aim and what was asked: "Use this view" reads back what was asked. */
let lastFramed: { at: { yaw: number; pitch: number; zoom: number }; asked: { yaw: number; pitch: number; zoom: number } } | null = null
function frameJourney(to: { yaw: number; pitch: number; zoom?: number }): { yaw: number; pitch: number; zoom?: number } {
  const env = frameEnv()
  const v = vtHandle.value?.viewer
  if (!env || !v) return to
  const z0 = to.zoom ?? Number(v.getZoomLevel?.() ?? restZoom())
  const f = framedView({ yaw: to.yaw, pitch: to.pitch, zoom: z0 }, env)
  lastFramed = { at: f, asked: { yaw: to.yaw, pitch: to.pitch, zoom: z0 } }
  return { yaw: f.yaw, pitch: f.pitch, ...(to.zoom != null || Math.abs(f.zoom - z0) > 0.5 ? { zoom: f.zoom } : {}) }
}
/** The wide zoom for this screen (a narrow one goes wider to keep the framed width). */
function restZoomHere(): number {
  const env = frameEnv()
  return env ? keepWidthZoom(restZoom(), env) : restZoom()
}

const journeyApi: JourneyApi = {
  async walkTo(target, stopped, direct, face) {
    // Straight there in one step (e.g. back to the middle of the room when
    // the tour has no arrow that way): heading from the floor plan.
    if (direct) {
      const h = vtHandle.value
      if (!h || vtActiveNodeId.value === target) return
      if (vtFocusing.value) dismissInfoCard(h)
      await waitFor(() => !vtTransitioning.value, 4000, stopped)
      await walkThroughFloorCursor(h, target, null, 'journey', null, face)
      await waitFor(() => vtActiveNodeId.value === target && !vtTransitioning.value, 10000, stopped)
      return
    }
    // One room at a time along the tour's own links, each step the same walk
    // as clicking that room's arrow, so arrivals face the way you're going.
    // Rooms on the way are passed through (a quicker turn and crossfade, no
    // tiles, no pause): the route is still seen, without a silent wait of ~2 s
    // per room. The room the step is in downloads from the start of the walk.
    const raw = tourScenes.value.find((s: any) => s.id === target)
    if (vtHandle.value && raw) vtPrefetchScene(vtHandle.value, mapRawScene(raw))
    try {
      for (let guard = 0; guard < 40 && !stopped(); guard++) {
        const h = vtHandle.value
        const here = vtActiveNodeId.value
        if (!h || here === target) return
        const path = scenePath(buildSceneGraph(tourScenes.value as any[]), venueFloors.value, here, target)
        const next = path[1]
        if (!next) { await journeyApi.jumpTo(target, face ?? undefined); return }
        if (vtFocusing.value) dismissInfoCard(h)
        await waitFor(() => !vtTransitioning.value, 4000, stopped)
        const arrow = (buildAllHotspots()[here] ?? []).find(x => x.type === 'scene_link' && x.targetSceneId === next)
        const passing = next !== target
        // Last room: arrive facing the step's view; on the way, face onward.
        await walkThroughFloorCursor(h, next, arrow?.yaw ?? null, 'journey', path[2] ?? null, passing ? null : face, false, null, passing)
        await waitFor(() => vtActiveNodeId.value === next && !vtTransitioning.value, 10000, stopped)
        if (!passing) await waitFor(() => false, 250, stopped) // a beat on arrival, like a step
      }
    } finally {
      vtEndPassHold(vtHandle.value) // stopped part-way: the room on screen loads its tiles
    }
  },
  async jumpTo(sceneId, view) {
    const h = vtHandle.value
    if (!h) return
    if (vtFocusing.value) dismissInfoCard(h)
    await waitFor(() => !vtTransitioning.value, 4000)
    if (vtActiveNodeId.value !== sceneId) {
      vtTransitioning.value = true
      navVia = 'journey'
      // With no view given, let the room open on its own start view.
      walkedInto = view ? sceneId : null
      const arrive = view ? frameJourney({ ...view, zoom: view.zoom ?? restZoom() }) : null
      const ok = await vtWalkToNode(h, sceneId, { step: false, arrive: arrive ? { yaw: arrive.yaw, pitch: arrive.pitch } : null })
      if (!ok) { vtTransitioning.value = false; walkedInto = null; navVia = null }
      await waitFor(() => vtActiveNodeId.value === sceneId && !vtTransitioning.value, 10000)
      // Arrive at the step's close-up, or wide when it has none.
      if (view) await journeyApi.look({ ...view, zoom: view.zoom ?? restZoom() }, view.zoom ? 900 : 500)
      else await journeyApi.widen(500)
    } else if (view) {
      await journeyApi.look({ ...view, zoom: view.zoom ?? restZoom() }, 900)
    }
  },
  async widen(ms) {
    const v = vtHandle.value?.viewer
    if (!v) return
    const rest = restZoomHere()
    if (Math.abs((v.getZoomLevel?.() ?? rest) - rest) < 1) return
    try { await v.animate({ zoom: rest, speed: ms }) } catch { /* stopped */ }
  },
  async look(view, ms) {
    const v = vtHandle.value?.viewer
    if (!v) return
    const to = frameJourney(view)
    try { await v.animate({ yaw: to.yaw, pitch: to.pitch, ...(to.zoom != null ? { zoom: to.zoom } : {}), speed: ms }) } catch { /* stopped */ }
  },
  lookAround(ms, stopped) {
    // One continuous eased turn (a chain of animate() calls would stop and
    // start at every leg), level-ish, back where it began.
    const v = vtHandle.value?.viewer
    if (!v) return Promise.resolve()
    const me = ++journeySpin
    const from = v.getPosition()
    const pitch0 = from.pitch
    const t0 = performance.now()
    return new Promise<void>((resolve) => {
      const tick = (now: number) => {
        if (stopped() || me !== journeySpin) return resolve()
        const t = Math.min(1, (now - t0) / ms)
        const e = easeInOut(t)
        // Drift toward the horizon on the way round, back to the start pitch at the end.
        const pitch = pitch0 * (1 - Math.sin(Math.PI * t) * 0.8)
        try { v.rotate({ yaw: from.yaw + e * Math.PI * 2, pitch }) } catch { return resolve() }
        if (t < 1) requestAnimationFrame(tick)
        else resolve()
      }
      requestAnimationFrame(tick)
    })
  },
  stopCamera() {
    journeySpin++
    try { vtHandle.value?.viewer?.stopAnimation?.() } catch { /* noop */ }
  },
  async openCard(id) {
    const h = vtHandle.value
    if (!h) return
    await waitFor(() => !vtTransitioning.value, 4000)
    if (vtFocusing.value && activeInfoMarkerId === id) return
    await handleMarkerClick(h, id, 'info')
  },
  closeCard() {
    if (vtHandle.value && vtFocusing.value) dismissInfoCard(vtHandle.value)
  },
  showPin(p) {
    const m = vtHandle.value?.markers
    if (!m || typeof document === 'undefined') return
    // Two rings spreading out from a dot, and the spot's name under it.
    const el = document.createElement('div')
    el.className = 'jy-spot'
    el.innerHTML = '<span class="jy-spot__ring"></span><span class="jy-spot__ring jy-spot__ring--late"></span><span class="jy-spot__dot"></span>'
    if (p.label) {
      const t = document.createElement('span')
      t.className = 'jy-spot__label'
      t.textContent = p.label
      el.appendChild(t)
    }
    try { m.removeMarker(JOURNEY_PIN_ID) } catch { /* none yet */ }
    try {
      m.addMarker({ id: JOURNEY_PIN_ID, position: { yaw: p.yaw, pitch: p.pitch }, element: el, size: { width: 64, height: 64 }, anchor: 'center center', hoverScale: 1 })
    } catch { /* the scene is changing: no marker this time */ }
  },
  hidePin() {
    try { vtHandle.value?.markers?.removeMarker(JOURNEY_PIN_ID) } catch { /* not shown */ }
  },
  async playSpotlight(key, voice, bottomInset, text) {
    const ctl = spotlightCtl
    if (!ctl) return undefined
    await waitFor(() => !vtTransitioning.value, 4000)
    if (vtFocusing.value && vtHandle.value) dismissInfoCard(vtHandle.value)
    if (vtActiveNodeId.value) ctl.setScene(vtActiveNodeId.value)
    return ctl.play(key, { voice, bottomInset, ...text })
  },
  stopSpotlight() {
    spotlightCtl?.close()
  },
  preloadSpotlight(key) {
    // Its voice, and the sharp tiles around the object, while the line before it is said.
    spotlightCtl?.preload(key, (obj) => { if (vtHandle.value) prefetchViewTiles(vtHandle.value, obj.polygon) })
  },
  container: () => vtContainerEl.value,
  setCover(fn) { journeyCover = fn ?? (() => 0) },
}
/** The one "mark the spot" marker a journey line can show (JourneyPlayer showPin). */
const JOURNEY_PIN_ID = 'journey-spot'

// ── Placing a marked spot (journey editor) ──
// The editor's "Place it" shows the marker on the preview: drag it onto the
// spot, or click the photo to drop it there. Each move is reported back.
// While placing, clicking the floor doesn't walk to another room.
const spotPlacing = ref(false)
let stopSpotPlacing: (() => void) | null = null
function placeSpot(at: { yaw: number; pitch: number } | null, label: string | undefined, onMove: (p: { yaw: number; pitch: number }) => void): boolean {
  endSpotPlacing()
  const h = vtHandle.value
  const viewer = h?.viewer
  if (!h || !viewer) return false
  let cur = at ?? (viewer.getPosition?.() as { yaw: number; pitch: number })
  journeyApi.showPin!({ yaw: cur.yaw, pitch: cur.pitch, label })
  const el = (viewer.container as HTMLElement | undefined)?.querySelector<HTMLElement>('.jy-spot')
  if (!el) return false
  el.classList.add('jy-spot--edit')
  spotPlacing.value = true
  const toSphere = (e: PointerEvent) => {
    const r = (viewer.container as HTMLElement).getBoundingClientRect()
    return viewer.dataHelper.viewerCoordsToSphericalCoords({ x: e.clientX - r.left, y: e.clientY - r.top }) as { yaw: number; pitch: number } | null
  }
  const moveTo = (p: { yaw: number; pitch: number }) => {
    cur = { yaw: p.yaw, pitch: p.pitch }
    try { h.markers.updateMarker({ id: JOURNEY_PIN_ID, position: cur }) } catch { /* scene changed */ }
  }
  let dragging = false
  let droppedAt = 0
  const stop = (e: Event) => e.stopPropagation()
  const down = (e: PointerEvent) => {
    if (e.button !== 0) return
    e.stopPropagation(); e.preventDefault() // the photo mustn't turn under the marker
    dragging = true
    el.classList.add('is-dragging')
  }
  const move = (e: PointerEvent) => {
    if (!dragging) return
    e.preventDefault()
    const p = toSphere(e)
    if (p) moveTo(p)
  }
  const up = () => {
    if (!dragging) return
    dragging = false
    droppedAt = Date.now()
    el.classList.remove('is-dragging')
    onMove(cur)
  }
  // A click on the photo drops the marker there (not the click that ends a drag).
  const click = (e: any) => {
    if (Date.now() - droppedAt < 300 || e?.data?.rightclick) return
    if (typeof e?.data?.yaw !== 'number') return
    moveTo({ yaw: e.data.yaw, pitch: e.data.pitch })
    onMove(cur)
  }
  el.addEventListener('pointerdown', down)
  el.addEventListener('mousedown', stop)
  el.addEventListener('touchstart', stop, { passive: true })
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
  window.addEventListener('pointercancel', up)
  viewer.addEventListener('click', click)
  stopSpotPlacing = () => {
    el.removeEventListener('pointerdown', down)
    el.removeEventListener('mousedown', stop)
    el.removeEventListener('touchstart', stop)
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    window.removeEventListener('pointercancel', up)
    try { viewer.removeEventListener('click', click) } catch { /* viewer gone */ }
  }
  return true
}
function endSpotPlacing() {
  stopSpotPlacing?.()
  stopSpotPlacing = null
  if (spotPlacing.value) journeyApi.hidePin!()
  spotPlacing.value = false
}
onUnmounted(endSpotPlacing)

// ── Opening screen data ──
// First room's photo, tiny (≈4 KB, instant) and medium (≈15–40 KB) — both
// rendered blurred, so the low resolution never shows. Server-rendered with
// the page; a preload hint starts the tiny one before any JS runs.
// The room the tour opens in: the owner's choice in Tour Settings, else the first.
const introScene = computed(() => {
  const id = startSceneId(props.tour, exploreScenes.value.map((s: any) => s.id))
  return exploreScenes.value.find((s: any) => s.id === id) ?? exploreScenes.value[0] ?? tourScenes.value[0] ?? null
})
const introSrc = computed(() => introScene.value?.thumbnail_url || props.tour?.space?.cover_image_url || '')
const introLo = computed(() => {
  if (!introSrc.value) return ''
  try { return img(introSrc.value, { width: 320, quality: 55, format: 'webp' }) } catch { return introSrc.value }
})
const introHi = computed(() => {
  if (!introSrc.value) return ''
  try { return img(introSrc.value, { width: 1024, quality: 60, format: 'webp' }) } catch { return '' }
})
const introHiReady = ref(false)
const introTitle = computed(() => (props.tour?.space?.title as string) || 'Virtual tour')
const introLogoReady = ref(false)
const introLogoFailed = ref(false)
const introLogo = computed(() => (introLogoFailed.value ? '' : (props.tour?.space?.logo_url as string) || ''))
// The intro is server-rendered, so a cached logo can finish before @load is bound.
function onIntroLogoEl(el: any) {
  if (el instanceof HTMLImageElement && el.complete && el.naturalWidth) introLogoReady.value = true
}
const introLocation = computed(() => (props.tour?.space?.location_text as string) || '')
const introChips = computed(() => {
  const sp: any = props.tour?.space ?? {}
  const chips: string[] = []
  if (sp.price_kes) chips.push(formatPrice(sp.price_kes, sp.price_period))
  const facts = factsLine(sp)
  if (facts) chips.push(facts)
  return chips
})
useHead(() => introLo.value && !props.hideIntro ? { link: [{ rel: 'preload', as: 'image', href: introLo.value, fetchpriority: 'high' } as any] } : {})
// Light viewer: the first room's small preview (≤50 KiB) downloads with the page's
// scripts instead of after them (the viewer then finds it in the browser cache).
const panoRoute = useRoute() // here, not inside the computed: the head is resolved on the server after setup
const panoFirstPreview = computed(() => {
  const q = panoRoute.query.pano
  if (panoModeFor(panoRoute.path, q) === 'off') return ''
  const p = (introScene.value as any)?.pano
  return p?.v === 1 && typeof p?.preview?.url === 'string' && p.tiles === (introScene.value as any)?.tile_manifest_url ? p.preview.url as string : ''
})
useHead(() => panoFirstPreview.value ? { link: [{ rel: 'preload', as: 'fetch', href: panoFirstPreview.value, crossorigin: 'anonymous', fetchpriority: 'high' } as any] } : {})

// Same for a first room without light files: it opens on its resized thumbnail, which
// used to be asked for last, after all the scripts and the dock's pictures (0.9 s on
// the website's embed). The head asks for it the way the viewer will, screen size and
// all (sceneImageUrl), and the viewer takes over that download (psvAdapter.ts).
const firstPhotoScript = computed(() => {
  if (panoFirstPreview.value || panoModeFor(panoRoute.path, panoRoute.query.pano) === 'off') return ''
  const raw = introScene.value?.thumbnail_url
  if (!raw) return ''
  let urls: string[]
  try { urls = [scenePreviewUrl(raw, false), scenePreviewUrl(raw, true)] } catch { return '' }
  if (!urls.every(u => u.includes('/cdn-cgi/image/'))) return ''
  const list = JSON.stringify(urls).replace(/</g, '\\u003c')
  return `if(!/#scene=/.test(location.hash)){let u=${list}[+(matchMedia('(pointer: coarse)').matches||innerWidth<900)],p=fetch(u,{mode:'cors',credentials:'omit',priority:'high',headers:{Accept:'image/webp,*/*'}});p.catch(()=>{});window.__vwFirst={u,p}}`
})
if (import.meta.server) useHead(() => firstPhotoScript.value ? { script: [{ innerHTML: firstPhotoScript.value, tagPriority: 'high' } as any] } : {})

// Counts plots on the scene being viewed, e.g. "4 available · 1 reserved · 3 sold".
const plotLegend = computed(() => {
  const sceneId = vtActiveNodeId.value
  const scene = tourScenes.value.find((s: any) => s.id === sceneId)
  if (!scene || !Array.isArray(scene.hotspots)) return []
  const counts: Record<string, number> = { available: 0, reserved: 0, sold: 0 }
  for (const h of scene.hotspots as any[]) {
    if (h?.content?.kind !== 'plot') continue
    const st = h.content.plot_status in counts ? h.content.plot_status : 'available'
    counts[st]++
  }
  return (Object.keys(counts) as Array<keyof typeof PLOT_STATUS_META>)
    .filter(k => counts[k] > 0)
    .map(k => ({ key: k, count: counts[k], ...PLOT_STATUS_META[k] }))
})

// ── Object Spotlight: "Ask about this" (the panel's button) ──
// WhatsApp to the owner naming the object, recorded as a WhatsApp lead like the
// contact button. Analytics get the object's id only, never the visitor.
function onSpotlightAsk(obj: SpotlightObject) {
  const number = whatsappNumber.value
  if (!number) return
  const space = props.tour?.space as any
  const msg = SPOT_TEXT.askMessage(obj.title, (space?.title as string) || 'this place', props.shareUrl || publicUrl.value)
  $posthog?.capture('spotlight_ask', { space_id: space?.id, object: obj.id })
  if (space?.id) apiFetch('/leads', { method: 'POST', body: { spaceId: space.id, source: 'whatsapp' } }).catch(() => {})
  window.open(`https://wa.me/${number}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer')
}

// ── Land: "Enquire about this plot" (fired by the plot card in landMarkers.ts) ──
function onPlotEnquire(e: Event) {
  const d = (e as CustomEvent<PlotEnquiryDetail>).detail
  if (!d) return
  const space = props.tour?.space as any
  const title = (space?.title as string) || 'this land'
  const facts = [d.size, d.price].filter(Boolean).join(', ')
  const link = props.shareUrl || publicUrl.value
  const msg = `Hi, I'm interested in ${d.label}${facts ? ` (${facts})` : ''} at "${title}".`
    + (link ? `\n\nTour link: ${link}` : '')
    + `\n\nIs it still available?`

  $posthog?.capture('plot_enquiry', { space_id: space?.id, plot: d.label, status: d.status })

  if (whatsappNumber.value) {
    if (space?.id) {
      apiFetch('/leads', { method: 'POST', body: { spaceId: space.id, source: 'whatsapp' } }).catch(() => {})
    }
    window.open(`https://wa.me/${whatsappNumber.value}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer')
    return
  }
  if (ctaEnabled.value) {
    window.open(ctaHref.value, '_blank', 'noopener,noreferrer')
    return
  }
  const email = space?.email as string | undefined
  if (email) {
    window.location.href = `mailto:${email}?subject=${encodeURIComponent(`${d.label} – ${title}`)}&body=${encodeURIComponent(msg)}`
  }
}

function onWhatsappClick() {
  const spaceId = (props.tour?.space as any)?.id
  if (!spaceId) return
  // Fire-and-forget: record a WhatsApp click as a lead so it appears in the Lead Hub
  apiFetch('/leads', {
    method: 'POST',
    body: { spaceId, source: 'whatsapp' },
  }).catch(() => {})
}

// ── Single-scene mode (no tour) ────────────────────────────────────────────
const singleScene = computed<TourScene | null>(() => {
  if (!props.imageUrl) return null
  return {
    id: 'direct',
    imageUrl: props.imageUrl,
    title: undefined,
    hotspots: props.hotspots ?? [],
    settings: { hfov_default: 90, pitch_default: 0, yaw_default: 0, auto_rotate_enabled: false },
  }
})

const publicUrl = computed(() => {
  if (props.shareUrl) return props.shareUrl
  return typeof window !== 'undefined' ? window.location.href : ''
})

// White-label tours (branding_enabled) must not name Viewora anywhere a visitor can read.
const whiteLabel = computed(() => !!props.tour?.space?.branding_enabled)
const shareText = computed(() => whiteLabel.value
  ? `Take a look at this virtual tour: ${publicUrl.value}`
  : `Check out this immersive virtual tour created with Viewora: ${publicUrl.value}`)
const shareWhatsappHref = computed(() => `https://wa.me/?text=${encodeURIComponent(shareText.value)}`)
const shareXHref = computed(() => `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText.value)}`)
const shareFacebookHref = computed(() => `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(publicUrl.value)}`)
const shareLinkedInHref = computed(() => `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(publicUrl.value)}`)
const shareGmailHref = computed(() => `https://mail.google.com/mail/?view=cm&fs=1&su=${encodeURIComponent('Viewora virtual tour')}&body=${encodeURIComponent(shareText.value)}`)
const embedUrl = computed(() => {
  if (!publicUrl.value) return ''
  try {
    const target = new URL(publicUrl.value, typeof window !== 'undefined' ? window.location.origin : 'https://viewora.software')
    const slug = target.pathname.split('/').filter(Boolean).pop() || ''
    return `${target.origin}/embed/${slug}`
  } catch {
    return publicUrl.value.replace('/p/', '/embed/')
  }
})
const embedPosterUrl = computed(() => {
  try {
    const target = new URL(embedUrl.value)
    const slug = target.pathname.split('/').filter(Boolean).pop() || ''
    if (!slug) return ''
    const base = apiBase.replace(/\/$/, '') || 'https://api.viewora.software'
    return `${base}/embed/${encodeURIComponent(slug)}/poster-v1.jpg`
  } catch {
    return ''
  }
})
const shareEmbedCode = computed(() => {
  const title = props.tour?.space?.title || (props.tour?.space?.branding_enabled ? 'Virtual tour' : 'Viewora tour')
  return buildEmbedCode({
    embedUrl: embedUrl.value,
    title,
    posterUrl: embedPosterUrl.value,
    brandingEnabled: !!props.tour?.space?.branding_enabled,
  })
})

function sceneImageUrl(scene: any): string {
  if (!scene) return ''
  // Always prefer thumbnail (2048×1024) as the PSV baseUrl — it's shown as the
  // low-res preview while tiles load, and is a safe WebGL-compatible fallback
  // when tiles don't exist. raw_image_url (40-50 MB) exceeds mobile GPU limits.
  const rawUrl = scene.thumbnail_url || scene.raw_image_url || scene.tile_manifest_url || ''
  if (!rawUrl || rawUrl.startsWith('data:') || rawUrl.startsWith('blob:')) return rawUrl
  
  // Resized preview shown the instant the scene opens; the 4096px tiles add
  // detail right after. Phones get 1024px (~45 KB) instead of the 2048px q85
  // request (~220 KB) that kept the sphere black on mobile data. Only widths
  // in image.screens are valid for the Vercel optimizer.
  const small = typeof window !== 'undefined' && (
    window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth < 900
  )
  try {
    return scenePreviewUrl(rawUrl, small)
  } catch {
    return rawUrl
  }
}
function scenePreviewUrl(rawUrl: string, small: boolean): string {
  return img(rawUrl, { width: small ? 1024 : 1536, format: 'webp', quality: small ? 70 : 75 })
}

async function copyPublicUrl() {
  if (await copyText(publicUrl.value)) {
    urlCopied.value = true
    setTimeout(() => { urlCopied.value = false }, 2000)
    analytics.track('tour_shared', { method: 'link', space_id: props.tour?.space?.id })
  } else {
    flashToast('Could not copy. Press and hold the link to copy it.', 3500)
  }
}

async function copyEmbedCode() {
  if (await copyText(shareEmbedCode.value)) {
    embedCopied.value = true
    setTimeout(() => { embedCopied.value = false }, 2000)
    analytics.track('tour_shared', { method: 'embed', space_id: props.tour?.space?.id })
  } else {
    flashToast('Could not copy. Select the code and copy it.', 3500)
  }
}

// ── Map raw API scene → TourScene (for passing to initVirtualTourViewer) ──
/** Saved start view, else the tour's, else facing the arrow to the next scene (domain/scene). */
function startViewFor(s: any) {
  const list = tourScenes.value
  const i = list.findIndex((x: any) => x.id === s?.id)
  return resolveStartView(s, props.tour?.space?.property_360_settings?.[0], {
    nextSceneId: i >= 0 ? list[i + 1]?.id ?? null : null,
  })
}

function mapRawScene(s: any): TourScene {
  const settings360 = props.tour?.space?.property_360_settings?.[0]
  const start = startViewFor(s)
  return {
    id: s.id,
    imageUrl: sceneImageUrl(s),
    rawImageUrl: s.raw_image_url || undefined,
    tileManifestUrl: s.tile_manifest_url || undefined,
    tileCols: s.tile_cols ?? undefined,
    tileRows: s.tile_rows ?? undefined,
    tilesReady: s.tiles_ready ?? false,
    tileMediumManifestUrl: s.tile_medium_manifest_url || undefined,
    tileMediumCols: s.tile_medium_cols ?? undefined,
    tileMediumRows: s.tile_medium_rows ?? undefined,
    pano: s.pano ?? null,
    width: s.width ?? undefined,
    height: s.height ?? undefined,
    positionX: s.position_x ?? 0,
    positionY: s.position_y ?? 0,
    title: s.name,
    hotspots: [],
    settings: {
      hfov_default: settings360?.hfov_default ?? 90,
      pitch_default: start.pitch,
      yaw_default: start.yaw,
      auto_rotate_enabled: settings360?.auto_rotate_enabled ?? false,
    },
    nadirCover: resolveNadirCover(settings360?.nadir_cover, s.id),
  }
}

// ── Build hotspots dict from all scenes in tour ────────────────────────────
function buildAllHotspots(): Record<string, Hotspot[]> {
  const result: Record<string, Hotspot[]> = {}
  for (const s of tourScenes.value) {
    if (Array.isArray(s.hotspots)) {
      result[s.id] = safeHotspots(s.hotspots)
    }
  }
  return result
}

// ── Connection: retry a scene that wouldn't load ──────────────────────────
async function retryScene() {
  if (vtRetrying.value) return
  vtRetrying.value = true
  const target = vtFailedNodeId.value
  const handle = vtHandle.value
  if (!handle || !vtReady.value || !target) {
    // The tour itself never opened: start it again.
    vtError.value = ''
    vtRetrying.value = false
    void initVT()
    return
  }
  vtError.value = ''
  vtTransitioning.value = true
  try {
    await vtGoToNode(handle, target) // success clears the card; failure raises it again
  } catch { /* shown by onError */ }
  vtTransitioning.value = false
  vtRetrying.value = false
}
function onNetOnline() {
  online.value = true
  if (vtError.value) void retryScene()
}
function onNetOffline() { online.value = false }
onMounted(() => {
  online.value = typeof navigator === 'undefined' ? true : navigator.onLine
  window.addEventListener('online', onNetOnline)
  window.addEventListener('offline', onNetOffline)
})
onUnmounted(() => {
  window.removeEventListener('online', onNetOnline)
  window.removeEventListener('offline', onNetOffline)
})

// ── Simple view (no WebGL2) ──────────────────────────────────────────────
function enterSimpleView(startId: string, reason: SimpleViewReason) {
  simpleView.value = true
  vtError.value = ''
  vtTransitioning.value = false
  vtActiveNodeId.value = startId || exploreScenes.value[0]?.id || ''
  console.info('[Viewora] simple view:', reason)
  $posthog?.capture('simple_view', { reason })
}
/** Each room as the simple view draws it: a quick small photo, then a sharper one. */
const simpleScenes = computed<SimpleScene[]>(() => {
  if (!simpleView.value) return []
  return exploreScenes.value.map((s: any) => {
    const raw: string = s.thumbnail_url || ''
    const sized = (width: number, quality: number) => {
      if (!raw || raw.startsWith('data:') || raw.startsWith('blob:')) return raw
      try { return img(raw, { width, format: 'webp', quality }) } catch { return raw }
    }
    const pano = s.pano
    const preview = pano?.v === 1 && typeof pano?.preview?.url === 'string' ? pano.preview.url as string : ''
    const start = startViewFor(s)
    return {
      id: s.id,
      name: (s.name || s.title || 'Room') as string,
      sd: preview || sized(1024, 70),
      hd: sized(2048, 72) || preview,
      yaw: start.yaw,
      pitch: start.pitch,
    }
  })
})

// ── Initialize VirtualTour viewer ─────────────────────────────────────────
async function initVT() {
  if (!vtContainerEl.value || !hasTourData.value) return
  const version = ++vtInitVersion

  // Tear down previous instance
  if (vtHandle.value) {
    _removeMotionSync()
    _removeMotionSync = () => {}
    gyroscopeActive.value = false
    stereoActive.value = false
    destroyFloorMap()
    destroyFloorCursor()
    destroySpotlights()
    destroy(vtHandle.value)
    vtHandle.value = null
  }

  vtReady.value = false
  vtError.value = ''
  vtFocusing.value = false
  vtBlur.value = false

  const mappedScenes = tourScenes.value.map(mapRawScene)
  // Every scene is loaded (a visit goes everywhere); only the links into
  // guided-only scenes are left out, so explorers see no way in.
  const hotspotsByScene = explorerHotspots()
  // Highlights (object / area hotspots) show and open as spotlights.
  setSpotlightHighlights(highlightsByScene(hotspotsByScene))

  // ── Scene memory — restore from URL hash if present ─────────────────────
  // When a viewer is refreshed or the link is shared with #scene=<id>,
  // start from the remembered/shared scene instead of always scene 0.
  const hashSceneId = typeof window !== 'undefined'
    ? (window.location.hash.match(/#scene=([^&]+)/)?.[1] ?? '')
    : ''
  const validHashScene = hashSceneId && exploreScenes.value.some(s => s.id === hashSceneId)
    ? hashSceneId
    : ''
  // A shared #scene= link wins; else the scene the owner chose in Tour Settings; else the first.
  const startNodeId = validHashScene || (startSceneId(props.tour, exploreScenes.value.map((s: any) => s.id)) ?? '')
  const autoRotate = props.tour?.space?.property_360_settings?.[0]?.auto_rotate_enabled ?? false
  floorMapCompact.value = window.matchMedia('(max-width: 640px)').matches

  // No WebGL2 (old, low-end phones): the 3D viewer can't start at all.
  const simpleWhy = simpleViewReason()
  if (simpleWhy) { enterSimpleView(startNodeId, simpleWhy); return }

  try {
    const handle = await initVirtualTourViewer(
      vtContainerEl.value,
      mappedScenes,
      hotspotsByScene,
      startNodeId,
      {
        autoRotate,
        performanceMode: viewerPerformanceMode.value,
        loadingImg: optimizedLoadingLogo.value,
        floorMap: showMinimap.value
          ? { imageUrl: floorMapFloors.value[0].imageUrl, config: floorMapPluginConfig(floorMapFloors.value, { compact: floorMapCompact.value }) }
          : undefined,
        twoFingerTouch: false,
        // The plugin's own floor arrows walk like ours do.
        onLinkClick: (nodeId, yaw) => {
          if (version !== vtInitVersion || !vtHandle.value) return
          void walkThroughFloorCursor(vtHandle.value, nodeId, yaw, 'arrow')
        },
        onReady: (opening) => {
          if (version !== vtInitVersion) return
          vtReady.value = true
          // How long the opening screen waited for the first view to be sharp (cap: OPENING_SHARP_WAIT_MS).
          $posthog?.capture('tour_opened', { sharp: opening.sharp, waited_ms: opening.waitedMs })
          autoRotateActive.value = false // nothing turns on load; the autorotate event flips it later
          vtActiveNodeId.value = startNodeId
          emit('loaded')
          // Next tick: vtHandle is set once initVirtualTourViewer has returned.
          setTimeout(() => { if (version === vtInitVersion && vtHandle.value) maybePlayIntro(vtHandle.value, !!validHashScene, autoRotate) }, 0)
        },
        onError: (err, failedNodeId) => {
          if (version !== vtInitVersion) return
          if (!vtReady.value && !canRun3d()) { enterSimpleView(startNodeId, 'viewer-failed'); return }
          vtTransitioning.value = false
          vtRetrying.value = false
          vtFailedNodeId.value = failedNodeId ?? null
          vtError.value = err.message || 'Panorama load failed'
          $posthog?.capture('scene_load_failed', { scene: failedNodeId ?? null, offline: !online.value })
          emit('error', err)
        },
        onNodeChanged: (nodeId) => {
          if (version !== vtInitVersion) return
          vtTransitioning.value = false
          vtFocusing.value = false
          vtBlur.value = false
          vtError.value = ''
          vtFailedNodeId.value = null
          vtRetrying.value = false
          activeInfoMarkerId = ''
          preFocusPosition = null
          landFocus?.release(); landFocus = null
          $posthog?.capture('scene_navigated', {
            from_scene: vtActiveNodeId.value,
            to_scene: nodeId,
            // Nothing of ours started it: the plugin's own ring arrow.
            via: navVia ?? 'arrow',
          })
          navVia = null
          vtActiveNodeId.value = nodeId

          // Deactivate all info markers
          const allHS = buildAllHotspots()
          for (const hotspots of Object.values(allHS)) {
            for (const h of hotspots) vtToggleMarkerActive(handle, h.id, false)
          }

          // Arrival view already applied by vtWalkToNode — don't rotate again.
          if (walkedInto === nodeId) { walkedInto = null; pendingEntry = null; return }

          // ── Smart entry direction ──────────────────────────────────────
          // Orient the camera so the viewer faces the door they just walked
          // through, not the scene default. This makes navigation feel natural
          // — you "walk in" and immediately see the room you came from.
          const ownView = hasOwnStartView(tourScenes.value.find((x: any) => x.id === nodeId))
          if (ownView) pendingEntry = null // the owner's direction for this scene wins (below)
          if (pendingEntry && pendingEntry.targetSceneId === nodeId) {
            const entry     = pendingEntry
            pendingEntry    = null
            const newSceneHotspots = allHS[nodeId] ?? []

            // Look for the back hotspot in the new scene (one that leads back to where we came from)
            const backHotspot = newSceneHotspots.find(
              h => h.type === 'scene_link' && h.targetSceneId === entry.fromSceneId,
            )

            let facingYaw: number
            if (backHotspot) {
              // Face the hotspot that leads back — you're now "standing in front of" the door you came through
              facingYaw = backHotspot.yaw
            } else {
              // No back hotspot found — flip 180° from the direction we were heading
              facingYaw = entry.clickedYaw + Math.PI
              if (facingYaw > Math.PI) facingYaw -= 2 * Math.PI
            }

            // Short, snappy rotation — just reorients, not a dramatic sweep.
            // 200ms delay lets the thumbnail upload to GPU first so the rotation
            // animation doesn't compete with texture upload on scene entry.
            setTimeout(() => {
              requestAnimationFrame(() => {
                try {
                  handle.viewer?.animate({
                    yaw:   facingYaw,
                    pitch: 0,
                    speed: '8rpm',
                  })
                } catch { /* noop */ }
              })
            }, 200)
          } else {
            // Dock/autoplay navigation: no pendingEntry means the camera pitch was
            // never reset. If the user was looking at a floor arrow (pitch ≈ -0.8 rad)
            // before clicking the dock button, they'd arrive in the new scene staring
            // at the floor. Reset to the scene's configured default pitch/yaw.
            const targetScene = mappedScenes.find(s => s.id === nodeId)
            setTimeout(() => {
              requestAnimationFrame(() => {
                try {
                  handle.viewer?.animate({
                    yaw:   targetScene?.settings.yaw_default ?? 0,
                    pitch: targetScene?.settings.pitch_default ?? 0,
                    speed: '8rpm',
                  })
                } catch { /* noop */ }
              })
            }, 200)
          }
        },
        onMarkerClick: (markerId, type, url) => {
          if (version !== vtInitVersion) return
          $posthog?.capture('hotspot_interacted', { hotspot_type: type })
          handleMarkerClick(handle, markerId, type, url)
        },
        onBackgroundClick: () => {
          if (version !== vtInitVersion) return
          if (!vtFocusing.value && !activeInfoMarkerId) return
          dismissInfoCard(handle)
        },
        onAutorotateChange: (enabled) => {
          autoRotateActive.value = enabled
        },
      }
    )
    if (version !== vtInitVersion) { destroy(handle); return }
    vtHandle.value = handle
    if (showMinimap.value) {
      // The minimap is an extra: any failure here must leave the tour working.
      try {
        floorMapCtl.value = attachFloorPlanMap(handle, floorMapFloors.value, {
          compact: floorMapCompact.value,
          onSelectScene: (sceneId) => handleDockSelect(sceneId, 'floor-map'),
          onFloorShown: (floorId) => { floorMapFloorId.value = floorId },
          onViewChanged: (view) => { floorMapView.value = view },
        })
        floorMapCtl.value?.setVisible(!chromeHidden.value && !stereoActive.value)
      } catch (err) {
        console.warn('[Viewora] Floor-plan minimap failed to start', err)
        floorMapCtl.value = null
      }
    }
    const allHS = explorerHotspots()
    const floorNav = floorNavEnabled()
    const isFloorLink = (h: Hotspot) => h.type === 'scene_link' && !!h.targetSceneId && !isInteriorLink(h) && (floorNav || isFloorIcon(h.icon))
    const doors = doorPortalsOn()
    const isPortal = (h: Hotspot) => doors && isDoorPortal(h)
    if (Object.values(allHS).some(list => list.some(isFloorLink))) {
      try {
        const sceneName = (id: string) => mappedScenes.find(s => s.id === id)?.title || 'Next scene'
        floorCursorCtl = attachFloorCursor(handle, {
          getLinks: (sceneId) => (allHS[sceneId] ?? [])
            .filter(isFloorLink)
            .map(h => ({
              hotspotId: h.id, targetSceneId: h.targetSceneId!, name: sceneName(h.targetSceneId!), yaw: h.yaw, pitch: h.pitch,
              glyph: floorGlyph(h.icon), color: h.navColor, floorLabel: h.floorLabel,
              doorway: h.corners?.length === 4 ? h.corners : undefined, scale: Number(h.scale || 1), hoverScale: Number(h.hoverScale || 1.3),
              portal: isPortal(h),
            })),
          // An open spotlight too: the cursor would sit on the object, over the
          // bright cut-out (it stays under the pointer after the hint's click).
          isBlocked: () => vtTransitioning.value || vtFocusing.value || stereoActive.value || chromeHidden.value || spotPlacing.value || !!spotlightCtl?.claimsPointer() || !!screensCtl?.claimsTap()
            || !!(handle.viewer?.container as HTMLElement | undefined)?.classList?.contains('vw-spot-on'),
          onWalk: (targetSceneId, yaw, via, hotspotId) => walkThroughFloorCursor(handle, targetSceneId, yaw, via, null, null, false, hotspotId),
          onPrefetch: (link) => vtPrefetchScene(handle, mappedScenes.find(sc => sc.id === link.targetSceneId)),
          cursor: floorNav,
          onTarget: (link) => groundArrowsCtl?.highlightYaw(link ? link.yaw : null),
        })
      } catch (err) {
        console.warn('[Viewora] Floor cursor failed to start', err)
        floorCursorCtl = null
      }
      // Ring of ground arrows at the bottom of the view (?arrows=0 turns it off).
      if (floorNav && groundArrowsEnabled()) {
        try {
          groundArrowsCtl = attachGroundArrows(handle, {
            getLinks: (sceneId) => (allHS[sceneId] ?? [])
              .filter(h => isFloorLink(h) && !isPortal(h))
              .map(h => ({ hotspotId: h.id, targetSceneId: h.targetSceneId!, name: mappedScenes.find(sc => sc.id === h.targetSceneId)?.title || 'Next scene', yaw: h.yaw, pitch: h.pitch })),
            // An open spotlight too: looking down at an object on a counter or
            // table, the ring lands on it, in the bright cut-out.
            isBlocked: () => vtTransitioning.value || vtFocusing.value || stereoActive.value || chromeHidden.value || spotPlacing.value
              || journeyRunning.value || !!routeGuide.value || showVenue.value || showPhotos.value
              || !!(handle.viewer?.container as HTMLElement | undefined)?.classList?.contains('vw-spot-on'),
            onWalk: (targetSceneId, yaw) => walkThroughFloorCursor(handle, targetSceneId, yaw, 'ground-arrow'),
          })
        } catch (err) {
          console.warn('[Viewora] Ground arrows failed to start', err)
          groundArrowsCtl = null
        }
      }
    }
    // ↑ walks to the link ahead and ↓ steps back to the one behind (Street View);
    // ← → still turn. Up/down never tilt the view.
    handle.viewer?.addEventListener('key-press', (e: any) => {
      // Already cancelled: the visitor is typing in a field, or a dialog is up.
      if (e?.defaultPrevented) return
      const dir = keyWalkDirection(String(e?.key ?? ''))
      if (!dir) return
      e.preventDefault?.()
      if (version !== vtInitVersion || vtTransitioning.value || vtFocusing.value || stereoActive.value || chromeHidden.value
        || (journeyRunning.value && journeyState.value === 'playing') || !!routeGuide.value || showVenue.value || showPhotos.value) return
      const pos = handle.viewer?.getPosition?.()
      if (!pos) return
      const links = (explorerHotspots()[vtActiveNodeId.value] ?? [])
        .filter(h => h.type === 'scene_link' && !!h.targetSceneId)
        .map(h => ({ yaw: h.yaw, targetSceneId: h.targetSceneId!, hotspotId: h.id }))
      const link = pickKeyWalkLink(links, pos.yaw, dir)
      if (link) void walkThroughFloorCursor(handle, link.targetSceneId, link.yaw, dir === 'forward' ? 'key-forward' : 'key-back', null, null, dir === 'back')
    })
    try {
      spotlightCtl = attachSpotlights(handle, {
        isBlocked: () => vtTransitioning.value || vtFocusing.value || stereoActive.value || gyroscopeActive.value
          // An open card, or the tap that just closed one, isn't a tap on the object behind it.
          || !!activeInfoMarkerId || performance.now() - cardClosedAt < 400
          // Nor is a tap on a screen in front of it.
          || !!screensCtl?.claimsTap()
          // A visit that's playing owns the view; paused or finished, a tap on an object opens it.
          || chromeHidden.value || spotPlacing.value || (journeyRunning.value && journeyState.value === 'playing') || !!routeGuide.value || showVenue.value || autoplaying.value,
        // Autorotate would swing the camera off the object (and close it).
        onStart: () => { holdAutorotate(true); dismissHint() },
        onEnd: () => holdAutorotate(journeyOn.value && journeys.value.length > 0),
        lite: () => isLiteMode.value || spotlightWeakDevice(),
        // Phones with the visit's bar up: a tapped object plays through the
        // visit (its words in the bar, no sheet over the view).
        redirect: (key: string) => {
          const jp = journeyPlayerEl.value
          const w = vtContainerEl.value?.clientWidth ?? 0
          if (!jp || !journeyRunning.value || w <= 0 || w >= SPOT_BAR_MAX_W) return false
          if (!['paused', 'done'].includes(journeyState.value)) return false
          void jp.playSpot(key)
          return true
        },
        // "Ask about this": only when the owner has a WhatsApp number (free on every plan).
        canAsk: () => !!whatsappNumber.value,
        ask: onSpotlightAsk,
      })
      if (vtActiveNodeId.value) spotlightCtl.setScene(vtActiveNodeId.value)
    } catch (err) {
      console.warn('[Viewora] Spotlight failed to start', err)
      spotlightCtl = null
    }
    try {
      screensCtl = attachScreens(handle.viewer, {
        blocked: () => vtTransitioning.value || stereoActive.value || spotPlacing.value,
        lite: () => isLiteMode.value,
        onUse: ({ source, how }) => $posthog?.capture('screen_used', { source, how, scene_id: vtActiveNodeId.value }),
      })
      screensCtl.setHidden(vtTransitioning.value || stereoActive.value)
      showScreensFor(vtActiveNodeId.value)
    } catch (err) {
      console.warn('[Viewora] Screens failed to start', err)
      screensCtl = null
    }
    // Buttons follow the real state, however motion/VR turned on or off.
    _removeMotionSync()
    _removeMotionSync = onMotionStateChange(handle, (st) => {
      gyroscopeActive.value = st.gyroscope
      stereoActive.value = st.stereo
    })
    configureStereo(handle, { onTap: vrTapSelect, fullscreenTarget: viewerRootEl.value })
  } catch (err: any) {
    if (version !== vtInitVersion) return
    if (!canRun3d()) { enterSimpleView(startNodeId, 'viewer-failed'); return }
    vtError.value = err?.message || 'Viewer initialisation failed'
    emit('error', err instanceof Error ? err : new Error(String(err)))
  }
}

// Plays once per viewer mount — wide-angle zoom settling into the scene

function loadFullQuality() {
  viewerPerformanceMode.value = 'full'
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.setItem('viewora-viewer-performance-mode', 'full')
    } catch { /* noop */ }
  }
  if (hasTourData.value) {
    setTimeout(() => initVT(), 0)
  }
}

let activeInfoMarkerId = ''
/** When an open card was last closed (a tap that closes one opens nothing else). */
let cardClosedAt = 0
let preFocusPosition: { yaw: number; pitch: number; zoom: number } | null = null
/** Focus mode on an open land card (plot, zone, road): shared/focus/focusMode.ts. */
let landFocus: FocusSession | null = null

function findHotspot(id: string): Hotspot | null {
  for (const hotspots of Object.values(buildAllHotspots())) {
    const h = hotspots.find(x => x.id === id)
    if (h) return h
  }
  return null
}

function dismissInfoCard(handle: PsvViewerHandle) {
  if (activeInfoMarkerId) cardClosedAt = performance.now()
  // Free the camera before turning it back.
  landFocus?.release(); landFocus = null
  vtFocusing.value = false
  vtBlur.value = false
  activeInfoMarkerId = ''
  const allHS = buildAllHotspots()
  for (const hotspots of Object.values(allHS)) {
    for (const h of hotspots) vtToggleMarkerActive(handle, h.id, false)
  }
  // Restore camera to pre-focus position
  if (preFocusPosition && handle.viewer) {
    const pos = preFocusPosition
    preFocusPosition = null
    try {
      handle.viewer.animate({ yaw: pos.yaw, pitch: pos.pitch, zoom: pos.zoom, speed: cameraMoveMs(handle, pos) })
    } catch { /* noop */ }
  } else {
    preFocusPosition = null
  }
}

async function handleMarkerClick(handle: PsvViewerHandle, markerId: string, type: string, url = '') {
  if (vtTransitioning.value) return

  if (type === 'info') {
    // Card looks (Photo card, Bubble, Ring note...) open where they stand: no
    // camera move, no zoom, no blur. First tap opens the card with its picture;
    // a tap on the open card shows the picture (or video) full screen.
    const card = findHotspot(markerId)
    if (card && isCardStyle(card.cardStyle)) {
      const open = activeInfoMarkerId === markerId
      if (open) {
        const media = card.videoUrl ? { youtube: card.videoUrl } : card.imageUrl ? { image: card.imageUrl } : null
        if (media) { if (!isMediaLightboxOpen()) openMediaLightbox(media, card.label || 'Point of interest') }
        else dismissInfoCard(handle)
        return
      }
      if (vtFocusing.value || activeInfoMarkerId) dismissInfoCard(handle)
      activeInfoMarkerId = markerId
      vtToggleMarkerActive(handle, markerId, true)
      return
    }
    // Toggle: clicking the already-active info hotspot closes the card
    if (vtFocusing.value && activeInfoMarkerId === markerId) {
      dismissInfoCard(handle)
      return
    }
    // Save camera position before zooming so we can restore it on dismiss
    try {
      const pos = handle.viewer?.getPosition?.()
      const zoom = handle.viewer?.getZoomLevel?.() ?? 50
      if (pos) preFocusPosition = { yaw: pos.yaw, pitch: pos.pitch, zoom }
    } catch { /* noop */ }
    // Deactivate any other active info cards
    const all = buildAllHotspots()
    for (const hotspots of Object.values(all)) {
      for (const h of hotspots) {
        if (h.id !== markerId) vtToggleMarkerActive(handle, h.id, false)
      }
    }
    activeInfoMarkerId = markerId
    vtFocusing.value = true
    vtToggleMarkerActive(handle, markerId, true)
    await focusHotspot(handle, markerId)
    if (!vtFocusing.value || activeInfoMarkerId !== markerId) return
    // Land shapes: Focus instead of the blur. The rest dims (painted on the
    // sphere, so it stays put while the visitor looks along a road), the camera
    // is held on a shape bigger than the view, and one sweep shows all of it.
    const shape = (() => { const h = findHotspot(markerId); return h ? focusShapeFor(h) : null })()
    if (shape && handle.viewer) {
      landFocus?.release()
      const session = startFocus(handle.viewer, [shape], { lite: isLiteMode.value })
      landFocus = session
      $posthog?.capture('focus_opened', { kind: findHotspot(markerId)?.kind ?? null })
      if (session.wide) void session.sweep()
      return
    }
    vtBlur.value = true
    return
  }

  // For non-info types, always clear any active info card first
  dismissInfoCard(handle)

  const all = buildAllHotspots()

  if (type === 'url') {
    // Open external link — url comes directly from the marker data attribute
    const target = url || (() => {
      for (const hotspots of Object.values(all)) {
        const h = hotspots.find(x => x.id === markerId)
        if (h?.url) return h.url
      }
      return ''
    })()
    if (target) window.open(target, '_blank', 'noopener,noreferrer')

  } else if (type === 'scene_link') {
    try {
      const marker = handle.markers?.getMarker(markerId)
      const linkedSceneId = marker?.config?.data?.targetSceneId
        || (() => {
          for (const hotspots of Object.values(all)) {
            const h = hotspots.find(x => x.id === markerId)
            if (h?.targetSceneId) return h.targetSceneId
          }
          return null
        })()
      const targetSceneId = linkedSceneId ? versionFor(versions.value, linkedSceneId, versionChoice) : null

      if (targetSceneId) {
        // Capture the yaw of the clicked hotspot so onNodeChanged can orient
        // the camera toward the entry point (facing the door you walked through).
        const clickedHotspot = (() => {
          for (const hotspots of Object.values(all)) {
            const h = hotspots.find(x => x.id === markerId)
            if (h) return h
          }
          return null
        })()

        // Into a car: remember this view so "Back to showroom" returns to it.
        if (isInteriorLink(clickedHotspot)) {
          const at = handle.viewer?.getPosition?.()
          interiorReturn.value = at ? { sceneId: vtActiveNodeId.value, yaw: at.yaw, pitch: at.pitch } : null
        }

        // Walk through the door: step toward the clicked arrow, crossfade,
        // arrive facing into the next room.
        vtTransitioning.value = true
        navVia = 'hotspot'
        pendingEntry = null
        walkedInto = targetSceneId
        const success = await vtWalkToNode(handle, targetSceneId, walkTo(targetSceneId, clickedHotspot?.yaw))
        if (!success) { vtTransitioning.value = false; walkedInto = null; navVia = null }
      }
    } catch {
      vtTransitioning.value = false
      pendingEntry = null
    }
  }

  emit('hotspot-click', markerId)
}

// ── Opening animation (Tour Settings, viewer_options.intro) ──────────────────
// Off unless the owner turned it on. The first room opens as a little planet
// and settles into its start view; the visitor's first touch stops it.
function maybePlayIntro(handle: PsvViewerHandle, deepLink: boolean, autoRotate: boolean) {
  const viewer = handle.viewer
  if (!viewer || typeof window === 'undefined') return
  const conn = (navigator as any).connection
  const skip = introSkipReason({
    style: introStyle(props.tour),
    reducedMotion: !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
    saveData: !!conn?.saveData,
    liteMode: isLiteMode.value,
    deepLink,
    guided: journeyRunning.value,
    aerial: showAerial.value,
    hosted: !!props.hideIntro,
  })
  // No flight: the card follows the opening screen's fade.
  if (skip) { settleIntro(700); return }
  const at = viewer.getPosition?.()
  const zoom = viewer.getZoomLevel?.()
  if (!at || typeof zoom !== 'number') { settleIntro(700); return }
  // Starts as the opening screen fades (600 ms), so the planet is seen settling.
  void playIntro(viewer, { yaw: at.yaw, pitch: at.pitch, zoom }, { delayMs: 450 }).then((played) => {
    $posthog?.capture(played ? 'intro_played' : 'intro_skipped')
    // Landed: a short beat in the room, then the guided-visit card.
    settleIntro(played ? 700 : 300)
    // The owner's auto-rotate picks up where the animation ends (PSV's own pairing).
    // Not while it's held (holdAutorotate): a spotlight opened during the
    // animation would otherwise be turned away from and fold shut.
    if (played && autoRotate && !savedAutorotate && vtHandle.value === handle && !isAutorotateEnabled(handle)) toggleAutorotate(handle)
  })
}

// Same walk as clicking the floor arrow of that link. `hotspotId`: the link
// clicked; a door portal walks to the door's centre and arrives on its view.
async function walkThroughFloorCursor(handle: PsvViewerHandle, targetSceneId: string, yaw: number | null, via: string, afterId: string | null = null, face: { yaw: number; pitch: number } | null = null, reverse = false, hotspotId: string | null = null, pass = false) {
  if (vtTransitioning.value || vtActiveNodeId.value === targetSceneId) return
  // Arrows lead to the version the visitor chose; visits and routes name their own scene.
  if (hotspotId || via === 'ground-arrow' || via === 'arrow' || via.startsWith('key-')) targetSceneId = versionFor(versions.value, targetSceneId, versionChoice)
  vtTransitioning.value = true
  const door = hotspotId && doorPortalsOn() ? findHotspot(hotspotId) : null
  const isDoor = !!door && isDoorPortal(door)
  navVia = isDoor ? 'door' : via
  pendingEntry = null
  walkedInto = targetSceneId
  if (via !== 'venue-guide') walkHint?.walked()
  try {
    const plan = walkTo(targetSceneId, yaw, afterId, face, reverse)
    const walk = isDoor ? doorWalk(plan, { corners: door!.corners!, view: door!.view }) : plan
    const success = await vtWalkToNode(handle, targetSceneId, pass ? { ...walk, pass: true } : walk)
    if (!success) { vtTransitioning.value = false; walkedInto = null; navVia = null }
  } catch {
    vtTransitioning.value = false
    walkedInto = null
    navVia = null
  }
}

// ── GlassDock navigation ───────────────────────────────────────────────────
async function handleDockSelect(sceneId: string, via: string = 'dock') {
  if (simpleView.value) {
    // No 3D viewer: the simple view opens the room.
    if (sceneId && sceneId !== vtActiveNodeId.value) vtActiveNodeId.value = sceneId
    return
  }
  autoplayFromButton = true
  if (autoplaying.value) { autoplaying.value = false; if (autoplayTimer) { clearTimeout(autoplayTimer); autoplayTimer = null } }
  if (vtHandle.value && !vtTransitioning.value && vtActiveNodeId.value !== sceneId) {
    vtTransitioning.value = true
    navVia = via
    try {
      // Scene strip / guided tour / floor-plan map: walk toward that room
      // when the tour knows where it is, else straight ahead.
      walkedInto = sceneId
      const success = await vtWalkToNode(vtHandle.value, sceneId, walkTo(sceneId))
      if (!success) { vtTransitioning.value = false; walkedInto = null; navVia = null }
    } catch {
      vtTransitioning.value = false
      walkedInto = null
      navVia = null
    }
  }
}

// Lets a host page using hideOwnChrome (e.g. the buyer-facing detail
// screen, which hides this component's own scene dock) drive scene
// switching from its own room list instead.
/** Which photo is showing and which way it faces (the journey editor's "Use this view"). */
function getView() {
  const pos = vtHandle.value?.viewer?.getPosition?.()
  if (!pos || !vtActiveNodeId.value) return null
  const zoom = Number(vtHandle.value?.viewer?.getZoomLevel?.() ?? 0)
  // Still where a visit's line framed it (the preview paused mid-visit): the view as asked.
  const f = lastFramed
  if (f && Math.abs(pos.yaw - f.at.yaw) < 0.002 && Math.abs(pos.pitch - f.at.pitch) < 0.002 && Math.abs(zoom - f.at.zoom) < 0.6) {
    return { sceneId: vtActiveNodeId.value, yaw: f.asked.yaw, pitch: f.asked.pitch, zoom: Math.round(f.asked.zoom * 10) / 10 }
  }
  return { sceneId: vtActiveNodeId.value, yaw: pos.yaw as number, pitch: pos.pitch as number, zoom: Math.round(zoom * 10) / 10 }
}
/** Show a photo, facing `view` (and at its zoom) when given: the journey editor selecting a step. */
function showScene(sceneId: string, view?: { yaw: number; pitch: number; zoom?: number } | null) {
  return journeyApi.jumpTo(sceneId, view ?? undefined)
}
/** The preview's field of view (the journey editor's phone check). */
function getFov() {
  const v = vtHandle.value?.viewer
  const size = v?.state?.size
  if (!v || !size?.width) return null
  const zoom = Number(v.getZoomLevel?.() ?? 0)
  let vfov = 60
  try { vfov = v.dataHelper.zoomLevelToFov(zoom) } catch { /* default */ }
  // playing: a visit plays in the preview (it shows its own box then).
  const playing = journeyState.value === 'playing' || journeyState.value === 'paused'
  return { vfov, aspect: size.width / size.height, zoom, minFov: v.config?.minFov as number, maxFov: v.config?.maxFov as number, playing }
}
defineExpose({
  goToScene: (sceneId: string) => handleDockSelect(sceneId, 'host-chrome'),
  getView,
  getFov,
  showScene,
  placeSpot,
  endSpotPlacing,
})

// ── Lifecycle ─────────────────────────────────────────────────────────────
// ── Tooltip touch flash ────────────────────────────────────────────────────
let tooltipFlashTimer: ReturnType<typeof setTimeout> | null = null

function onRailTouchStart(e: TouchEvent) {
  const btn = (e.target as HTMLElement).closest('[data-tooltip]') as HTMLElement | null
  if (!btn) return
  // Remove any existing flash first (handles rapid taps)
  controlStackEl.value?.querySelectorAll('.tooltip-show').forEach(el => el.classList.remove('tooltip-show'))
  if (tooltipFlashTimer) clearTimeout(tooltipFlashTimer)
  btn.classList.add('tooltip-show')
  tooltipFlashTimer = setTimeout(() => btn.classList.remove('tooltip-show'), 1200)
}

// Re-measure the dock lift whenever the dock or what it would cover changes,
// including everything that takes the dock away and brings it back (its v-if:
// a guided visit, the areas rail, a route guide, the venue map). Without them,
// "Explore on my own" brought the dock back with the rail still where it was
// without it, overlapping it until the dock was folded and opened again.
watch(
  () => [dockCollapsed.value, chromeHidden.value, dockItems.value.length, dockFloors.value.length, ctaEnabled.value, vtReady.value, floorMapCompact.value, contactCount.value, socialLinks.value.length, compactNavActive.value, floorMapFloors.value.length,
    !!routeGuide.value, journeyRunning.value, showAreaRail.value, sidebarActive.value, sidebarLayout.value.hidesContact, sidebarLayout.value.hidesCta, showVenue.value, floorMapView.value],
  scheduleDockLift,
)

onMounted(() => {
  window.addEventListener(PLOT_ENQUIRE_EVENT, onPlotEnquire)
  window.addEventListener('resize', scheduleDockLift)
  scheduleDockLift()
  if (typeof window !== 'undefined' && props.isEmbed && viewerRootEl.value && 'ResizeObserver' in window) {
    resizeObserver = new ResizeObserver((entries) => {
      const box = entries[0]?.contentRect
      if (!box) return
      isCompactSize.value = box.width < COMPACT_WIDTH_PX || box.height < COMPACT_HEIGHT_PX
    })
    resizeObserver.observe(viewerRootEl.value)
  }
  if (typeof document !== 'undefined') {
    const onFullscreenChange = () => {
      const fsEl = nativeFsElement()
      isFullscreenActive.value = !!fsEl || pseudoFullscreen.value || hostExpanded
      // Leaving fullscreen during VR (Android back gesture, Esc) leaves VR too.
      if (fsEl) vrFullscreenSeen = stereoActive.value
      else if (stereoActive.value && vrFullscreenSeen) { vrFullscreenSeen = false; stopStereo(vtHandle.value) }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (pseudoFullscreen.value) setPseudoFullscreen(false)
      // Filling the page around an embed: smoothFullscreen.ts listens for Esc.
    }
    document.addEventListener('fullscreenchange', onFullscreenChange)
    document.addEventListener('webkitfullscreenchange', onFullscreenChange)
    document.addEventListener('keydown', onKey)
    window.addEventListener('message', onHostMessage)
    if (props.isEmbed) { listenToHost(); watchScreenPlace(); window.addEventListener('resize', fitViewers) }
    if (inIframe()) postToHost('exit') // cheap ping: embed.js answers with a hello
    onFullscreenChange()
    _removeFullscreenListener = () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange)
      document.removeEventListener('webkitfullscreenchange', onFullscreenChange)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('message', onHostMessage)
      window.removeEventListener('resize', fitViewers)
      document.documentElement.style.overflow = ''
    }
  }

  if (typeof window !== 'undefined') {
    // Detect input type: coarse = touch/stylus, fine = mouse
    isTouchInput.value = window.matchMedia('(pointer: coarse)').matches

    // Phones and tablets (iOS asks permission on first use; elsewhere a
    // missing sensor is reported when the buyer taps the button).
    gyroscopeSupported.value = motionLikelySupported()

    try {
      const savedMode = window.sessionStorage.getItem('viewora-viewer-performance-mode')
      viewerPerformanceMode.value = savedMode === 'lite' || savedMode === 'full'
        ? savedMode
        : detectViewerPerformanceMode()
    } catch {
      viewerPerformanceMode.value = detectViewerPerformanceMode()
    }
  } else {
    viewerPerformanceMode.value = detectViewerPerformanceMode()
  }

  controlStackEl.value?.addEventListener('touchstart', onRailTouchStart, { passive: true })

  // Restore viewer after screen wake / tab return.
  // Two failure modes handled:
  // 1. WebGL context loss — GPU reclaims resources entirely, canvas goes blank.
  // 2. Partial tile failure — in-flight fetches are killed by Android background
  //    throttling. Context survives but some tiles show red warning triangles.
  //    Detected by checking how long the page was hidden: >30s means any
  //    in-flight fetches are likely dead, so force a full scene reload.
  let hiddenAt = 0
  let autoRotateWasRunning = false
  const onVisibilityChange = () => {
    if (document.visibilityState === 'hidden') {
      hiddenAt = Date.now()
      // Stop autorotate while tab is hidden — avoids burning GPU on background render frames.
      if (vtHandle.value && isAutorotateEnabled(vtHandle.value)) {
        autoRotateWasRunning = true
        toggleAutorotate(vtHandle.value)
      }
      return
    }
    // Resume autorotate if it was running before the tab was hidden.
    if (autoRotateWasRunning && vtHandle.value && !isAutorotateEnabled(vtHandle.value)) {
      autoRotateWasRunning = false
      toggleAutorotate(vtHandle.value)
    } else {
      autoRotateWasRunning = false
    }
    if (!vtHandle.value) return
    const renderer = vtHandle.value.viewer?.renderer?.renderer
    // three's renderer has no isContextLost(); the WebGL context does.
    const contextLost = renderer?.getContext?.()?.isContextLost?.() ?? false
    const longAbsence = hiddenAt > 0 && (Date.now() - hiddenAt) > 30_000
    if (contextLost || longAbsence) {
      hiddenAt = 0
      const scene = tourScenes.value.find((s: TourScene) => s.id === vtActiveNodeId.value)
      if (scene) loadScene(vtHandle.value, scene).catch(() => {})
    }
  }
  document.addEventListener('visibilitychange', onVisibilityChange)
  _removeVisibility = () => document.removeEventListener('visibilitychange', onVisibilityChange)

  // Cancel any in-progress camera animation the instant the user interacts.
  // PSV's animate() doesn't stop on user input by default — without this, the
  // smart-entry rotation fights the user until it completes.
  const onInterruptAnimation = () => {
    try { vtHandle.value?.viewer?.stopAnimation() } catch { /* noop */ }
  }
  viewerRootEl.value?.addEventListener('pointerdown', onInterruptAnimation, { passive: true })
  _removeInterruptAnimation = () => viewerRootEl.value?.removeEventListener('pointerdown', onInterruptAnimation)

  if (hasTourData.value) {
    // wait one tick for vtContainerEl to be rendered by ClientOnly
    setTimeout(() => initVT(), 0)
  }

  // Prefetch thumbnails + first tile of the 2nd and 3rd scenes during idle time.
  // Thumbnails appear instantly on navigation; the first tile primes the browser cache
  // so the transition feels immediate even before PSV's preload finishes.
  if (typeof requestIdleCallback !== 'undefined') {
    requestIdleCallback(() => {
      const nextScenes = tourScenes.value.slice(1, 3)
      const conn = (navigator as any).connection
      if (conn?.saveData || /(^|-)2g$/.test(conn?.effectiveType || '')) return
      const light = panoModeFor(panoRoute.path, panoRoute.query.pano) !== 'off'
      for (const s of nextScenes) {
        // The light viewer never shows this picture for a room with light files,
        // and warms the rooms behind the arrows itself.
        if (light && s.pano) continue
        // Warm the same resized preview the viewer will request (was the raw
        // 600 KB thumbnail.jpg, a different URL that never got reused).
        const preview = sceneImageUrl(s)
        if (preview) { const im = new Image(); im.decoding = 'async'; im.src = preview }

        // Warm one tile of the set that's actually displayed (medium).
        if (s.tile_medium_manifest_url) {
          fetch(`${s.tile_medium_manifest_url}/0_0.webp`, { priority: 'low' } as any).catch(() => {})
        }
      }
    }, { timeout: 3000 })
  }
})

// Show hint after the viewer is ready — wait for the init overlay to finish fading (600ms transition + buffer)
watch(vtReady, (ready) => {
  if (!ready) return
  if (typeof window === 'undefined') return
  try { if (window.localStorage.getItem('viewora-hint-dismissed')) return } catch { /* noop */ }
  setTimeout(() => {
    if (showInteractionHint.value) return
    showInteractionHint.value = true
    setupHintDismissListener()
  }, 900) // 600ms overlay fade + 300ms buffer
})

onUnmounted(() => {
  window.removeEventListener(PLOT_ENQUIRE_EVENT, onPlotEnquire)
  window.removeEventListener('resize', scheduleDockLift)
  dockLiftObserver?.disconnect()
  dockLiftObserver = null
  vtInitVersion++
  _removeMotionSync()
  stopVrLoop()
  destroyFloorMap()
  destroyFloorCursor()
  destroySpotlights()
  if (vtHandle.value) { destroy(vtHandle.value); vtHandle.value = null }
  if (sceneToastTimer) clearTimeout(sceneToastTimer)
  if (autoplayTimer) clearTimeout(autoplayTimer)
  if (tooltipFlashTimer) clearTimeout(tooltipFlashTimer)
  controlStackEl.value?.removeEventListener('touchstart', onRailTouchStart)
  teardownHintDismissListener()
  _removeVisibility()
  _removeInterruptAnimation()
  _removeFullscreenListener()
  resizeObserver?.disconnect()
  resizeObserver = null
})

// Re-init VT if the tour data changes (e.g. navigating to a different tour)
watch(
  () => tourLoadKey.value,
  (next, prev) => {
    if (next && next !== prev && hasTourData.value) {
      // wait for vtContainerEl after re-render
      setTimeout(() => initVT(), 0)
    }
  }
)

// Close info card on background click; restore chrome if hidden
function onViewerClick(e?: MouseEvent) {
  // A tap on a plot's shaded area opens its card via PSV's select-marker; the
  // native click then bubbles here and must not immediately dismiss it.
  // (HTML pins stop propagation themselves; SVG polygons can't.)
  if ((e?.target as Element | null)?.closest?.(`[id$="${PLOT_POLY_SUFFIX}"]`)) return
  if (chromeHidden.value) {
    toggleChrome()
    return
  }
  if (vtFocusing.value && vtHandle.value) {
    dismissInfoCard(vtHandle.value)
  }
}

function showActionMessage(message: string) {
  void message
}

function toggleChrome() {
  chromeHidden.value = !chromeHidden.value
  emit('chrome-toggle', chromeHidden.value)
}

// ── Phones: Share + a "⋯ More" menu instead of seven rail buttons ─────────
// VR, guided tour, auto-rotate, motion, fullscreen and "Hide controls" live in
// the menu; the scene strip loses its ‹ ˅ › arrows (the cards do the same).
const isPhone = ref(false)
const moreOpen = ref(false)
/** iPhone Safari can't fullscreen a page element; outside an iframe the tour page already fills the screen. */
const fullscreenUseful = ref(true)
/** Fullscreen as its own rail button rather than a ⋯ menu item. Embedded on
 *  someone else's page it matters most, so phones get it under Share and ⋯. */
const fullscreenInRail = computed(() =>
  !isPhone.value || compactNavActive.value || (!!props.isEmbed && fullscreenUseful.value))
let phoneMq: MediaQueryList | null = null
const onPhoneMq = () => { isPhone.value = !!phoneMq?.matches; if (!isPhone.value) moreOpen.value = false }
const onMoreOutside = (e: Event) => {
  if (moreOpen.value && !controlStackEl.value?.contains(e.target as Node)) moreOpen.value = false
}
const onMoreKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && moreOpen.value) { moreOpen.value = false; e.preventDefault() } }
/** Any choice in the menu closes it, after the button's own handler has run. */
function onMoreChoice() { if (isPhone.value) setTimeout(() => { moreOpen.value = false }, 0) }
function hideControlsFromMenu() { moreOpen.value = false; if (!chromeHidden.value) toggleChrome() }
onMounted(() => {
  if (typeof window === 'undefined') return
  phoneMq = window.matchMedia('(max-width: 640px)')
  onPhoneMq()
  phoneMq.addEventListener?.('change', onPhoneMq)
  const root: any = document.documentElement
  fullscreenUseful.value = !!(root.requestFullscreen || root.webkitRequestFullscreen) || inIframe()
  document.addEventListener('pointerdown', onMoreOutside, true)
  document.addEventListener('keydown', onMoreKey)
})
onUnmounted(() => {
  phoneMq?.removeEventListener?.('change', onPhoneMq)
  if (typeof document === 'undefined') return
  document.removeEventListener('pointerdown', onMoreOutside, true)
  document.removeEventListener('keydown', onMoreKey)
})
watch(chromeHidden, (h) => { if (h) moreOpen.value = false })

function toggleAutoRotate() {
  if (hasTourData.value) {
    if (vtHandle.value) {
      toggleAutorotate(vtHandle.value)
      autoRotateActive.value = isAutorotateEnabled(vtHandle.value)
    }
  } else {
    viewerShellRef.value?.toggleAutorotate?.()
    autoRotateActive.value = !autoRotateActive.value
  }
}

// ── Phone motion & VR ───────────────────────────────────────────────────────
// No await before start*(): iOS only shows its motion prompt inside the tap.
function motionErrorText(err: MotionError): string {
  if (err === 'denied') return 'Motion access is blocked. Reload and tap “Allow” when asked. If it doesn’t ask, close and reopen your browser'
  if (err === 'insecure') return 'Motion control needs a secure (https) link'
  if (inIframe()) return 'Motion is blocked inside this page. Open the full tour to use it, or drag to look around'
  return 'Couldn’t read your motion sensors. Allow “Motion sensors” for this site in your browser settings, or drag to look around'
}

function flashToast(text: string, ms = 3200) {
  sceneToastText.value = text
  sceneToastVisible.value = true
  if (sceneToastTimer) clearTimeout(sceneToastTimer)
  sceneToastTimer = setTimeout(() => { sceneToastVisible.value = false }, ms)
}

function handleGyroscopeToggle() {
  if (!vtHandle.value) return
  if (gyroscopeActive.value) {
    stopGyroscope(vtHandle.value)
    return
  }
  startGyroscope(vtHandle.value).then((err) => {
    flashToast(err ? motionErrorText(err) : 'Move your phone to look around', err ? 4200 : 2400)
  })
}

function shareTour() {
  showShareModal.value = true
}

// ── Fullscreen ─────────────────────────────────────────────────────────────
// iPhone Safari has no element Fullscreen API, and an iframe can't leave its
// own box. Order of attempts:
//   1. native (standard, then webkit-prefixed — iPad / older Safari)
//   2. top-level page without the API → CSS pseudo-fullscreen (fixed, 100dvh)
//   3. inside a host page's iframe → ask the host (embed.js) to expand the
//      iframe over the page; if no host script announced itself, open the
//      full tour in a new tab (synchronously, so iOS doesn't block it).
const pseudoFullscreen = ref(false)
const hostCanExpand = ref(false)
let hostExpanded = false

function nativeFsElement(): Element | null {
  const d = document as any
  return d.fullscreenElement || d.webkitFullscreenElement || null
}
function inIframe(): boolean {
  try { return window.self !== window.top } catch { return true }
}
function postToHost(action: 'enter' | 'exit') {
  try { window.parent.postMessage({ source: 'viewora', type: 'fullscreen', action }, '*') } catch { /* ignore */ }
}
function setPseudoFullscreen(on: boolean) {
  pseudoFullscreen.value = on
  isFullscreenActive.value = on || !!nativeFsElement()
  document.documentElement.style.overflow = on ? 'hidden' : ''
}
function onHostMessage(e: MessageEvent) {
  if (e.source !== window.parent) return
  const d = e.data
  if (!d || d.source !== 'viewora-host') return
  if (d.type === 'hello') hostCanExpand.value = true
  // Not while it moves: new buttons would cost the motion its frames.
  if (d.type === 'fullscreen-state' && d.moving !== true) {
    hostExpanded = !!d.expanded
    isFullscreenActive.value = hostExpanded || !!nativeFsElement()
  }
}

async function toggleFullscreen() {
  if (typeof document === 'undefined' || typeof window === 'undefined') return
  try {
    // The site's embed.js spreads the tour over the page (smoothFullscreen.ts).
    if (props.isEmbed && toggleHostFullscreen()) return
    const fsRoot = viewerRootEl.value?.closest?.<HTMLElement>('[data-fullscreen-root]')
    if (nativeFsElement()) {
      // Embeds shrink back to their place on the page (smoothFullscreen.ts).
      if (canGrow(fsRoot) && nativeFsElement() === fsRoot) { await exitFullscreenSmoothly(fsRoot); return }
      const d = document as any
      await (document.exitFullscreen?.() ?? d.webkitExitFullscreen?.())
      return
    }
    if (pseudoFullscreen.value) { setPseudoFullscreen(false); return }
    if (hostExpanded) { postToHost('exit'); return }

    // Fullscreen the whole page container (brand card, watermark and the viewer), not just
    // the viewer wrapper, or the siblings outside it vanish when fullscreen starts.
    const target: any = viewerRootEl.value?.closest?.("[data-fullscreen-root]") || viewerRootEl.value?.parentElement || viewerRootEl.value
    const request = target?.requestFullscreen || target?.webkitRequestFullscreen
    if (request) {
      if (canGrow(fsRoot)) await enterFullscreenSmoothly(fsRoot)
      else await request.call(target)
      return
    }
    if (!inIframe()) { setPseudoFullscreen(true); return }
    if (hostCanExpand.value) { postToHost('enter'); return }
    // Plain iframe on a page without embed.js: only the full page can go fullscreen.
    const url = props.shareUrl || publicUrl.value
    if (url) window.open(url, '_blank', 'noopener')
  } catch {
    // Native fullscreen can be refused (permissions policy, no user gesture).
    // Fall back rather than leaving a dead button.
    if (!inIframe()) setPseudoFullscreen(true)
    else if (hostCanExpand.value) postToHost('enter')
  }
}

function toggleStereoView() {
  if (!hasTourData.value) {
    viewerShellRef.value?.toggleStereo?.()
    return
  }
  if (!vtHandle.value) return
  if (stereoActive.value) {
    stopStereo(vtHandle.value)
    return
  }
  // VR fills the screen. iPhone has no element fullscreen and an iframe can't
  // outgrow its box, so ask the host page (embed.js) to expand it, or fall back
  // to the full tour page. Both are synchronous, which iOS requires for the
  // motion-permission prompt that startStereo() raises.
  const d = document as any
  const nativeFs = !!(d.fullscreenEnabled || d.webkitFullscreenEnabled)
  let askedHost = false
  if (inIframe() && !nativeFs) {
    if (hostCanExpand.value) { postToHost('enter'); askedHost = true }
    else {
      const url = props.shareUrl || publicUrl.value
      if (url) { window.open(url, '_blank', 'noopener'); return }
    }
  }
  startStereo(vtHandle.value).then((err) => {
    if (err) {
      if (askedHost) postToHost('exit')
      flashToast(motionErrorText(err), 4200)
    }
  })
}

// VR gaze: doorways (scene links) of the current room, projected into each
// eye. Looking at one for VR_DWELL_MS — or tapping while aimed — walks through.
const VR_AIM_RAD = 0.16      // ≈9° from the centre of view
const VR_DWELL_MS = 1600
const vrDoors = ref<Array<{ id: string; x: number; y: number; label: string }>>([])
const vrAimId = ref('')
const vrProgress = ref(0)
let vrRaf = 0
let vrAimSince = 0
let vrLast = 0

const vrDoorSource = computed(() => {
  const list = (explorerHotspots()[vtActiveNodeId.value] ?? [])
    .filter(h => h.type === 'scene_link' && h.targetSceneId && Number.isFinite(h.yaw) && Number.isFinite(h.pitch))
  return list.map(h => ({
    id: h.id,
    yaw: h.yaw as number,
    pitch: h.pitch as number,
    label: tourScenes.value.find((x: any) => x.id === h.targetSceneId)?.name || '',
  }))
})

/** Great-circle angle between two view directions. */
function angularDistance(a: { yaw: number; pitch: number }, b: { yaw: number; pitch: number }): number {
  const c = Math.sin(a.pitch) * Math.sin(b.pitch) + Math.cos(a.pitch) * Math.cos(b.pitch) * Math.cos(a.yaw - b.yaw)
  return Math.acos(Math.max(-1, Math.min(1, c)))
}

function vrTick(now: number) {
  vrRaf = 0
  const h = vtHandle.value
  if (!stereoActive.value || !h?.viewer) return
  vrRaf = requestAnimationFrame(vrTick)
  if (now - vrLast < 30) return // ~30 fps is plenty for the overlay
  vrLast = now
  const v: any = h.viewer
  const pos = v.getPosition()
  const size = v.getSize?.() ?? { width: 1, height: 1 }
  const doors: Array<{ id: string; x: number; y: number; label: string }> = []
  let aim = ''
  let best = VR_AIM_RAD
  for (const d of vrDoorSource.value) {
    const dist = angularDistance(pos, d)
    if (dist > 1.1) continue // behind / far outside the eye's view
    try {
      const p = v.dataHelper.sphericalCoordsToViewerCoords({ yaw: d.yaw, pitch: d.pitch })
      // Mono screen x → position inside one eye (each eye is half as wide with
      // the same vertical field of view, so horizontal offsets double).
      const x = ((p.x - size.width / 4) / (size.width / 2)) * 100
      const y = (p.y / size.height) * 100
      if (x > -10 && x < 110 && y > -10 && y < 110) doors.push({ id: d.id, x, y, label: d.label })
    } catch { /* noop */ }
    if (dist < best && !vtTransitioning.value) { best = dist; aim = d.id }
  }
  vrDoors.value = doors
  if (aim !== vrAimId.value) { vrAimId.value = aim; vrAimSince = now }
  vrProgress.value = aim ? Math.min(1, (now - vrAimSince) / VR_DWELL_MS) : 0
  if (aim && vrProgress.value >= 1) vrWalk(aim)
}

function vrWalk(markerId: string) {
  vrAimId.value = ''
  vrProgress.value = 0
  if (vtHandle.value && !vtTransitioning.value) void handleMarkerClick(vtHandle.value, markerId, 'scene_link')
}

/** A tap in VR walks through the doorway being looked at; otherwise it exits VR. */
function vrTapSelect(): boolean {
  if (!vrAimId.value) return false
  vrWalk(vrAimId.value)
  return true
}

function stopVrLoop() {
  if (vrRaf) cancelAnimationFrame(vrRaf)
  vrRaf = 0
  vrDoors.value = []
  vrAimId.value = ''
  vrProgress.value = 0
}

// Screens hide while the scene changes (they belong to the old one) and in VR.
watch([vtTransitioning, stereoActive], ([moving, vr]) => {
  screensCtl?.setHidden(moving || vr)
  screensCtl?.refresh()
})

watch(stereoActive, (on) => {
  stopVrLoop()
  if (!on) { vrFullscreenSeen = false; if (hostExpanded) postToHost('exit') }
  if (on && typeof window !== 'undefined') {
    sceneToastVisible.value = false
    vrRaf = requestAnimationFrame(vrTick)
  }
})

function scheduleNextAutoplayScene() {
  if (autoplayTimer) clearTimeout(autoplayTimer)
  autoplayTimer = setTimeout(async () => {
    if (!autoplaying.value || !vtHandle.value) return
    const list = exploreScenes.value
    const idx = list.findIndex((s: any) => s.id === vtActiveNodeId.value)
    const isLast = idx === list.length - 1
    if (isLast) {
      autoplaying.value = false
      if (autoplayTimer) { clearTimeout(autoplayTimer); autoplayTimer = null }
      showPostTourModal.value = true
      return
    }
    const next = list[idx + 1] // idx -1 (a guided-only scene): the first
    if (!next) return
    vtTransitioning.value = true
    navVia = 'autoplay'
    autoplayFromButton = false
    try {
      const ok = await vtGoToNode(vtHandle.value, next.id)
      if (!ok) { vtTransitioning.value = false; navVia = null }
    } catch { vtTransitioning.value = false; navVia = null }
  }, 9000)
}

function toggleAutoplay() {
  // A tour with a journey: the Guided Tour button opens the journey instead.
  if (journeys.value.length) { openVisits(); return }
  autoplaying.value = !autoplaying.value
  if (autoplaying.value) {
    scheduleNextAutoplayScene()
  } else {
    if (autoplayTimer) { clearTimeout(autoplayTimer); autoplayTimer = null }
  }
}

watch([showShareModal, publicUrl], async ([open, url]) => {
  activeShareTab.value = 'link'
  qrDataUrl.value = ''
  qrLoading.value = false
  if (!open || !url) return
  warmSharePreview(url)

  qrLoading.value = true
  try {
    qrDataUrl.value = await QRCode.toDataURL(url, {
      width: 512,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#111827', light: '#ffffff' },
    })
  } finally {
    qrLoading.value = false
  }
})

function downloadQrCode() {
  if (!qrDataUrl.value) return
  const slug = publicUrl.value.split('/').filter(Boolean).pop() || 'viewora-tour'
  const link = document.createElement('a')
  link.href = qrDataUrl.value
  link.download = `${slug}-qr.png`
  link.click()
}

watch(
  () => hasTourData.value,
  () => {
    autoRotateActive.value = false
  },
)

// Scene name toast on transition
watch(vtActiveNodeId, (newId, oldId) => {
  if (!newId || newId === oldId) return

  emit('scene-changed', newId)
  spotlightCtl?.setScene(newId)
  showScreensFor(newId)

  // ── Persist current scene in URL hash ─────────────────────────────────
  // Allows the viewer to resume from this scene on refresh, and makes the
  // URL shareable — someone opening the link lands on the same scene.
  // Skipped when hideOwnChrome is set: the host page owns its own URL, this isn't ours
  // to rewrite there.
  if (typeof window !== 'undefined' && !props.hideOwnChrome) {
    const url = `${window.location.pathname}${window.location.search}#scene=${newId}`
    window.history.replaceState(null, '', url)
  }

  if (!oldId) return   // suppress toast on initial load
  const scene = tourScenes.value.find((s: any) => s.id === newId)
  const name = scene?.name || ''
  const position = positionLabel(groupableScenes.value, newId)
  if (!name && !position) return
  // Just the room's name ("Bedroom Hallway"); an unnamed shot inside a
  // category falls back to the category's name ("Kitchen"), no counts.
  sceneToastText.value = name || (position ?? '').split(' · ')[0]
  sceneToastVisible.value = true
  if (sceneToastTimer) clearTimeout(sceneToastTimer)
  sceneToastTimer = setTimeout(() => { sceneToastVisible.value = false }, 2600)
  if (autoplaying.value && !autoplayFromButton) scheduleNextAutoplayScene()
})

</script>

<style scoped>
.public-viewer {
  position: relative;
  width: 100%;
  height: 100%;
  background: #0a0a0a;
  overflow: hidden;
  overscroll-behavior: none;
}

/* Pseudo-fullscreen: iPhone and any browser without the element Fullscreen API. */
.public-viewer--pseudo-fs {
  position: fixed !important;
  inset: 0;
  width: 100vw;
  height: 100vh;
  height: 100dvh;
  z-index: 2147482000;
  padding-top: env(safe-area-inset-top);
}

/* ── VR ── covers the whole screen even where element fullscreen doesn't
   exist (iPhone), and hides all of our UI except the VR layer. */
.public-viewer--vr {
  position: fixed !important;
  inset: 0;
  width: 100vw;
  height: 100vh;
  height: 100dvh;
  z-index: 2147483000;
  touch-action: none;
}
.public-viewer--vr > :not(.vt-canvas):not(.vr-layer) {
  visibility: hidden !important;
  pointer-events: none !important;
}
/* PSV's DOM overlays (floor arrows, link tooltips, our land labels) can't
   render per-eye; the VR layer's doorway markers replace them. */
.public-viewer--vr :deep(.psv-virtual-tour-arrows),
.public-viewer--vr :deep(.psv-virtual-tour-link),
.public-viewer--vr :deep(.psv-virtual-tour-tooltip),
.public-viewer--vr :deep(.psv-markers) { display: none !important; }
.vr-layer { position: absolute; inset: 0; z-index: 40; pointer-events: none; display: flex; }
.vr-eye { position: relative; width: 50%; height: 100%; overflow: hidden; }
.vr-eye--l { border-right: 1px solid rgba(0,0,0,0.85); }
.vr-reticle {
  position: absolute; left: 50%; top: 50%; width: 36px; height: 36px;
  transform: translate(-50%, -50%) rotate(-90deg);
  filter: drop-shadow(0 0 3px rgba(0,0,0,0.6));
}
.vr-reticle__dot { fill: #fff; }
.vr-reticle__ring {
  fill: none; stroke: #fff; stroke-width: 2.6; stroke-linecap: round;
  stroke-dasharray: 88; opacity: 0; transition: opacity 0.2s ease;
}
.vr-reticle--aim .vr-reticle__ring { opacity: 1; }
.vr-door {
  position: absolute; transform: translate(-50%, -50%);
  display: flex; flex-direction: column; align-items: center; gap: 6px;
}
.vr-door i {
  display: block; width: 26px; height: 26px; border-radius: 50%;
  border: 2.5px solid rgba(255,255,255,0.9); background: rgba(255,255,255,0.18);
  box-shadow: 0 0 14px rgba(255,255,255,0.35);
  transition: transform 0.2s ease, background 0.2s ease;
}
.vr-door b {
  font-size: 12px; font-weight: 800; color: #fff; white-space: nowrap;
  padding: 3px 8px; border-radius: 8px; background: rgba(0,0,0,0.55);
}
.vr-door--aim i { transform: scale(1.35); background: rgba(255,255,255,0.5); }

/* Stack: holds the always-visible toggle + the hideable rail */
.viewer-control-stack {
  position: absolute;
  right: 18px;
  top: 50%;
  transform: translateY(-50%);
  z-index: 35;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}

/* Dock underneath (measureDockLift): sit on top of it instead of mid-height. */
.public-viewer--rail-lifted .viewer-control-stack {
  top: auto;
  bottom: var(--viewer-rail-bottom);
  transform: none;
}
/* ...and smaller buttons when the space above the dock is short. */
.public-viewer--rail-tight .viewer-control-stack,
.public-viewer--rail-tight .viewer-rail { gap: 6px; }
.public-viewer--rail-tight .viewer-rail__btn { width: 34px; height: 34px; border-radius: 11px; }

/* Rail: no longer absolutely positioned — stack handles that */
.viewer-rail {
  display: flex;
  flex-direction: column;
  gap: 10px;
  transition: opacity 220ms ease, transform 220ms ease;
}

.public-viewer--chrome-hidden .viewer-rail {
  opacity: 0;
  pointer-events: none;
  transform: translateX(8px);
}

.viewer-rail__btn {
  width: 42px;
  height: 42px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 14px;
  background: rgba(10, 12, 20, 0.66);
  backdrop-filter: blur(14px) saturate(1.15);
  -webkit-backdrop-filter: blur(14px) saturate(1.15);
  color: rgba(255, 255, 255, 0.68);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: transform 140ms ease, background 140ms ease, color 140ms ease, border-color 140ms ease;
  /* Raised-slab edge, same recipe as the dock, scaled down. */
  border-radius: 16px;
  box-shadow:
    0 1px 2px rgba(0, 0, 0, 0.30),
    0 8px 18px rgba(0, 0, 0, 0.32),
    inset 0 1.5px 1px rgba(255, 255, 255, 0.34),
    inset 1px 0 1px rgba(255, 255, 255, 0.10),
    inset 0 -2px 4px rgba(0, 0, 0, 0.18);
}

.viewer-rail__btn svg {
  width: 18px;
  height: 18px;
}

.viewer-rail__btn:hover {
  color: #fff;
  background: rgba(255, 255, 255, 0.1);
  border-color: rgba(255, 255, 255, 0.18);
  transform: translateY(-1px);
}

.viewer-rail__btn--active {
  color: #fff;
  background: rgba(255, 255, 255, 0.14);
  border-color: rgba(255, 255, 255, 0.26);
}

.viewer-rail__btn:active {
  transform: scale(0.96);
}

/* Tooltip on hover — floats to the left of each button */
.viewer-rail__btn[data-tooltip]::before {
  content: attr(data-tooltip);
  position: absolute;
  right: calc(100% + 9px);
  top: 50%;
  transform: translateY(-50%) translateX(4px);
  background: rgba(10, 11, 16, 0.95);
  border: 1px solid rgba(255, 255, 255, 0.09);
  backdrop-filter: blur(14px);
  color: rgba(255, 255, 255, 0.88);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.02em;
  white-space: nowrap;
  padding: 5px 10px;
  border-radius: 6px;
  pointer-events: none;
  opacity: 0;
  transition: opacity 130ms ease, transform 130ms ease;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.35);
  z-index: 50;
}

/* Desktop hover */
.viewer-rail__btn[data-tooltip]:hover::before {
  opacity: 1;
  transform: translateY(-50%) translateX(0);
}

/* Mobile tap flash — self-dismissing via keyframe */
.viewer-rail__btn.tooltip-show::before {
  animation: tooltip-flash 1.1s cubic-bezier(0.22, 1, 0.36, 1) forwards;
}

@keyframes tooltip-flash {
  0%   { opacity: 0; transform: translateY(-50%) translateX(4px); }
  18%  { opacity: 1; transform: translateY(-50%) translateX(0); }
  72%  { opacity: 1; transform: translateY(-50%) translateX(0); }
  100% { opacity: 0; transform: translateY(-50%) translateX(2px); }
}

/* Toggle switch (chrome hide/show button) */
.viewer-rail__chrome-toggle svg {
  display: none;
}

.chrome-switch {
  width: 28px;
  height: 16px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.22);
  padding: 2px;
  display: flex;
  align-items: center;
  transition: background 220ms ease;
  flex-shrink: 0;
}

.chrome-switch--off {
  background: rgba(255, 255, 255, 0.08);
}

.chrome-switch__thumb {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.5);
  transition: transform 240ms cubic-bezier(0.34, 1.56, 0.64, 1);
  transform: translateX(12px);
  flex-shrink: 0;
}

.chrome-switch--off .chrome-switch__thumb {
  transform: translateX(0);
}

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

.share-modal {
  width: 100%;
  max-width: 560px;
  background: #fff;
  border-radius: 16px;
  box-shadow: 0 1px 2px rgba(60, 64, 67, 0.3), 0 8px 24px rgba(60, 64, 67, 0.18);
  color: #202124;
  overflow: hidden;
}

.share-modal__topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 18px 20px 12px;
}

.share-modal__title { font-size: 22px; font-weight: 400; color: #202124; line-height: 1.2; }

.share-modal__close {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: transparent;
  border: none;
  color: #5f6368;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background 120ms, color 120ms;
}

.share-modal__close:hover { background: rgba(60, 64, 67, 0.08); color: #202124; }

.share-modal__tabs {
  display: flex;
  gap: 8px;
  padding: 0 20px;
  border-bottom: 1px solid #e8eaed;
}

.share-modal__tab {
  position: relative;
  padding: 12px 4px 11px;
  border: none;
  background: transparent;
  color: #5f6368;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
}

.share-modal__tab--active { color: #1a73e8; }

.share-modal__tab--active::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  bottom: -1px;
  height: 2px;
  border-radius: 999px;
  background: #1a73e8;
}

.share-modal__body { padding: 16px 20px 20px; }

.share-modal__panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.share-modal__eyebrow {
  font-size: 13px;
  font-weight: 500;
  color: #5f6368;
}

.share-modal__link-row {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  border: 1px solid #dadce0;
  border-radius: 10px;
  padding: 0 12px;
  background: #fff;
}

.share-modal__link-row--code {
  align-items: center;
  padding: 10px 12px;
}

.share-modal__link {
  flex: 1;
  min-width: 0;
  font-size: 13px;
  color: #3c4043;
  white-space: nowrap;
  overflow-x: auto;
  overflow-y: hidden;
  font-family: 'Roboto Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', monospace;
}

.share-modal__link--scroll { scrollbar-width: thin; }

.share-modal__link--code {
  white-space: nowrap;
  word-break: normal;
}

.share-modal__copy {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 32px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid #dadce0;
  background: #f8f9fa;
  color: #1a73e8;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
  transition: background 120ms, color 120ms, border-color 120ms;
  flex-shrink: 0;
}

.share-modal__copy:hover { background: #eef3fd; border-color: #c6dafc; }
.share-modal__open { display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; border-radius: 50%; border: 1px solid #dadce0; background: #f8f9fa; color: #1a73e8; flex-shrink: 0; text-decoration: none; transition: background 120ms, border-color 120ms, transform 120ms; }
.share-modal__open:hover { background: #eef3fd; border-color: #c6dafc; transform: translateY(-1px); }

.share-modal__share-row {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
  padding-top: 6px;
}

.share-modal__share-item {
  width: 76px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  border: none;
  background: transparent;
  color: #3c4043;
  text-decoration: none;
}

.share-modal__share-icon {
  width: 48px;
  height: 48px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
}

.share-modal__share-icon svg { width: 22px; height: 22px; }
.share-modal__share-icon--whatsapp { color: #25d366; background: rgba(37, 211, 102, 0.12); }
.share-modal__share-icon--facebook { color: #1877F2; background: rgba(24, 119, 242, 0.10); }
.share-modal__share-icon--linkedin { color: #0A66C2; background: rgba(10, 102, 194, 0.10); }
.share-modal__share-icon--x { color: #111827; background: #f3f4f6; }
.share-modal__share-icon--gmail { color: #ea4335; background: rgba(234, 67, 53, 0.10); }
.share-modal__share-label { font-size: 12px; font-weight: 500; color: #3c4043; }

.share-modal__preview-card {
  border: 1px solid #dadce0;
  border-radius: 14px;
  overflow: hidden;
  background: #f8f9fa;
}

.share-modal__preview-frame {
  display: block;
  width: 100%;
  height: 300px;
  border: 0;
  background: #fff;
}

.share-modal__panel--qr { align-items: center; }

.share-modal__qr-card {
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  border: 1px solid #dadce0;
  border-radius: 16px;
  padding: 20px;
  background: #fff;
}

.share-modal__qr-wrap {
  width: 192px;
  height: 192px;
  border-radius: 14px;
  border: 1px solid #e8eaed;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #fff;
}

.share-modal__qr-image {
  width: 176px;
  height: 176px;
}

.share-modal__qr-placeholder {
  width: 176px;
  height: 176px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.share-modal__qr-loading {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  border: 3px solid #e8eaed;
  border-top-color: #1a73e8;
  animation: share-spin 0.8s linear infinite;
}

.share-modal__qr-text {
  font-size: 13px;
  color: #5f6368;
  text-align: center;
}

.share-modal__qr-url {
  font-size: 12px;
  color: #80868b;
  text-align: center;
  word-break: break-all;
}

@keyframes share-spin { to { transform: rotate(360deg); } }

.share-modal-enter-active, .share-modal-leave-active {
  transition: opacity 180ms ease;
}

.share-modal-enter-active .share-modal, .share-modal-leave-active .share-modal {
  transition: transform 180ms ease, opacity 180ms ease;
}

.share-modal-enter-from { opacity: 0; }
.share-modal-enter-from .share-modal { transform: scale(0.92) translateY(12px); }
.share-modal-leave-to { opacity: 0; }
.share-modal-leave-to .share-modal { transform: scale(0.95) translateY(6px); }

.viewer-quality-banner {
  position: absolute;
  left: 50%;
  top: 18px;
  transform: translateX(-50%);
  z-index: 36;
  display: flex;
  align-items: center;
  gap: 14px;
  width: min(100vw - 24px, 680px);
  padding: 12px 14px;
  border-radius: 16px;
  background: rgba(7, 10, 16, 0.82);
  border: 1px solid rgba(255, 255, 255, 0.1);
  box-shadow: 0 18px 40px rgba(0, 0, 0, 0.35);
  backdrop-filter: blur(18px) saturate(1.1);
  -webkit-backdrop-filter: blur(18px) saturate(1.1);
}

.viewer-quality-banner__copy {
  min-width: 0;
  flex: 1;
}

.viewer-quality-banner__title {
  font-size: 12px;
  font-weight: 800;
  color: rgba(255, 255, 255, 0.9);
  margin: 0 0 2px;
}

.viewer-quality-banner__msg {
  margin: 0;
  font-size: 11px;
  line-height: 1.45;
  color: rgba(255, 255, 255, 0.55);
}

.viewer-quality-banner__btn {
  flex-shrink: 0;
  height: 34px;
  padding: 0 12px;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(255, 255, 255, 0.08);
  color: rgba(255, 255, 255, 0.88);
  font-size: 11px;
  font-weight: 800;
  cursor: pointer;
  transition: background 140ms ease, color 140ms ease, border-color 140ms ease;
}

.viewer-quality-banner__btn:hover {
  background: rgba(255, 255, 255, 0.14);
  border-color: rgba(255, 255, 255, 0.2);
  color: #fff;
}

.viewer-action-badge {
  position: absolute;
  right: 18px;
  top: calc(50% + 210px);
  z-index: 36;
  max-width: 220px;
  padding: 8px 12px;
  border-radius: 999px;
  background: rgba(8, 10, 16, 0.9);
  border: 1px solid rgba(255, 255, 255, 0.1);
  color: rgba(255, 255, 255, 0.84);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.35);
  pointer-events: none;
}

.public-viewer--chrome-hidden :deep(.dock-glass-superdark) {
  opacity: 0;
  pointer-events: none;
}

@media (max-width: 640px) {
  .viewer-control-stack {
    right: 10px;
    /* Add safe-area-inset-right for Android devices in landscape
       where the gesture bar is on the right side */
    right: calc(10px + env(safe-area-inset-right, 0px));
    top: auto;
    /* Add safe-area-inset-bottom so controls clear the home indicator/gesture bar */
    bottom: calc(130px + env(safe-area-inset-bottom, 0px));
    bottom: var(--viewer-rail-bottom, calc(130px + env(safe-area-inset-bottom, 0px)));
    transform: none;
    gap: 8px;
  }

  .viewer-rail {
    gap: 8px;
  }

  .viewer-rail__btn {
    width: 44px;
    height: 44px;
    border-radius: 13px;
  }

  .viewer-action-badge {
    right: 10px;
    top: auto;
    bottom: 42px;
    max-width: 180px;
  }

  .viewer-quality-banner {
    top: 10px;
    width: calc(100vw - 20px);
    padding: 10px 12px;
    gap: 10px;
    border-radius: 14px;
  }

  .viewer-quality-banner__title {
    font-size: 11px;
  }

  .viewer-quality-banner__msg {
    font-size: 10px;
  }

  .viewer-quality-banner__btn {
    height: 32px;
    padding: 0 10px;
    font-size: 10px;
  }
}

/* ── VirtualTour canvas ─────────────────────────────────── */
/* Simple view (phones without 3D): no frosted-glass blur, which is costly on
   those phones; the panels get a solid tint instead so text stays readable. */
.public-viewer--simple :deep(*) {
  -webkit-backdrop-filter: none !important;
  backdrop-filter: none !important;
}
.public-viewer--simple :deep(.glass-dock-container),
.public-viewer--simple :deep(.glass-dock-expand-trigger),
.public-viewer--simple :deep(.viewer-rail__btn),
.public-viewer--simple :deep(.viewer-more) {
  background-color: rgba(16, 16, 22, 0.84) !important;
}
.vt-canvas {
  position: absolute;
  inset: 0;
  opacity: 0;
  transition: opacity 0.9s ease, filter 0.5s ease;
  touch-action: none;
  overscroll-behavior: none;
  -webkit-overflow-scrolling: auto;
  user-select: none;
  -webkit-user-select: none;
  -webkit-tap-highlight-color: transparent;
  /* WebGL is already GPU-composited — will-change: transform would create an
     unnecessary EXTRA compositor layer on top, wasting mobile GPU memory. */
}
.vt-canvas--ready { opacity: 1; }
/* Fades in once the camera has landed; off at once when the card closes, so the
   return move never runs under a blur. */
.vt-canvas--focused :deep(.psv-canvas-container) { filter: blur(3px) brightness(0.7); transition: filter 0.2s ease-out; }
@media (prefers-reduced-motion: reduce) { .vt-canvas--focused :deep(.psv-canvas-container) { transition: none; } }

.vt-canvas :deep(.psv-container) {
  width: 100% !important;
  height: 100% !important;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  -webkit-tap-highlight-color: transparent;
  /* Remove PSV's default cursor so we can set our own below */
  cursor: default;
}

/* Grab cursor on desktop — consistent with native panorama viewers */
@media (pointer: fine) {
  .vt-canvas :deep(.psv-container) { cursor: grab; }
  .vt-canvas :deep(.psv-container:active) { cursor: grabbing; }
  /* Floor cursor pointing at a scene link (floorCursor.ts) */
  .vt-canvas :deep(.psv-container.psv--floor-cursor:not(:active)) { cursor: pointer; }
}

/* ── Overlays ───────────────────────────────────────────── */
.vt-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  pointer-events: none;
  background: rgba(8, 10, 16, 0.85);
  backdrop-filter: blur(12px);
  z-index: 10;
}
.vt-overlay--error { background: rgba(10, 10, 10, 0.85); }

.vt-overlay-icon { width: 28px; height: 28px; color: rgba(255,255,255,0.25); }

/* Scene didn't load: a card over the scene you're in (full screen if the tour never opened) */
.vt-conn { position: absolute; left: 0; right: 0; bottom: 132px; display: flex; justify-content: center; padding: 0 16px; z-index: 11; pointer-events: none; }
.vt-conn--full { inset: 0; bottom: 0; align-items: center; background: rgba(8, 10, 16, 0.88); backdrop-filter: blur(12px); }
.vt-conn__card { pointer-events: auto; display: flex; align-items: center; gap: 14px; max-width: 460px; width: 100%; padding: 14px 16px; border-radius: 18px; color: #fff; background: rgba(17, 20, 28, 0.88); border: 1px solid rgba(255,255,255,0.12); box-shadow: 0 12px 40px rgba(0,0,0,0.35); backdrop-filter: blur(16px); -webkit-backdrop-filter: blur(16px); animation: vt-conn-in 0.25s ease-out; }
.vt-conn--full .vt-conn__card { flex-direction: column; text-align: center; padding: 28px 24px; max-width: 340px; gap: 16px; }
.vt-conn__icon { flex: none; display: grid; place-items: center; width: 40px; height: 40px; border-radius: 12px; background: rgba(255,255,255,0.1); }
.vt-conn__icon svg { width: 22px; height: 22px; }
.vt-conn--full .vt-conn__icon { width: 56px; height: 56px; border-radius: 18px; }
.vt-conn--full .vt-conn__icon svg { width: 28px; height: 28px; }
.vt-conn__copy { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; font-size: 12.5px; line-height: 1.4; color: rgba(255,255,255,0.7); }
.vt-conn__copy b { font-size: 14px; font-weight: 700; color: #fff; }
.vt-conn__btn { flex: none; height: 38px; padding: 0 16px; border: 0; border-radius: 12px; background: #fff; color: #111827; font-size: 13px; font-weight: 700; cursor: pointer; }
.vt-conn__btn:disabled { opacity: 0.6; cursor: default; }
.vt-conn--full .vt-conn__btn { width: 100%; }
@keyframes vt-conn-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) { .vt-conn__card { animation: none; } }
@media (max-width: 640px) { .vt-conn { bottom: 112px; } }
.vt-overlay-msg  { font-size: 12px; color: rgba(255,255,255,0.3); font-weight: 500; }

/* ── Plugin arrow hover — scene thumbnail card ──────────────────────────── */
:global(.vt-link-card) {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 130px;
  max-width: 160px;
}

:global(.vt-link-card__img) {
  width: 100%;
  height: 72px;
  object-fit: cover;
  border-radius: 8px;
  display: block;
  pointer-events: none;
  user-select: none;
}

:global(.vt-link-card__name) {
  margin: 0;
  font-size: 11px;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.92);
  text-align: center;
  letter-spacing: 0.02em;
  text-overflow: ellipsis;
  overflow: hidden;
  white-space: nowrap;
}

.vt-loading-ring {
  width: 28px;
  height: 28px;
  border: 2px solid rgba(255,255,255,0.12);
  border-top-color: rgba(59, 130, 246, 0.7);
  border-radius: 50%;
  animation: vt-spin 0.8s linear infinite;
}
@keyframes vt-spin { to { transform: rotate(360deg); } }

/* ── Cinematic vignette ─────────────────────────────────── */
.vt-vignette {
  position: absolute;
  inset: 0;
  background: radial-gradient(circle, transparent 40%, rgba(0,0,0,0.6) 100%);
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.5s ease;
  z-index: 5;
}
.vt-vignette--active { opacity: 1; }

/* ── PSV/VirtualTour overrides ──────────────────────────── */
/* Embedded in someone else's page the frame is small: walk arrows about half size, like Street View's. */
:global(.vt-canvas--embed .psv-virtual-tour-arrow) { width: 68px !important; height: 68px !important; }
@media (max-width: 640px) {
  :global(.vt-canvas--embed .psv-virtual-tour-arrow) { width: 56px !important; height: 56px !important; }
}
:global(.psv-virtual-tour-arrow) {
  /* Let viewora-hotspot control its own display */
  background: transparent !important;
  border: none !important;
}

.vt-canvas :deep(.psv-compass) {
  background: rgba(10, 12, 20, 0.6);
  backdrop-filter: blur(8px);
  border: 1px solid rgba(255,255,255,0.1);
  border-radius: 50%;
  margin-left: 12px;
  margin-bottom: 220px;
  width: 80px !important;
  height: 80px !important;
}
@media (min-width: 640px) {
  .vt-canvas :deep(.psv-compass) {
    margin-left: 20px;
    margin-bottom: 20px;
    width: 120px !important;
    height: 120px !important;
  }
}

.vt-canvas :deep(.psv-tooltip) {
  background: rgba(10, 12, 20, 0.75);
  border: 1px solid rgba(255,255,255,0.12);
  backdrop-filter: blur(12px);
  border-radius: 12px;
  padding: 8px 16px;
  font-size: 11px;
  font-weight: 700;
  color: #fff;
  letter-spacing: 0.03em;
  text-transform: uppercase;
}

/* Raise the PSV markers layer above the GlassDock (z-index: 30).
   PSV's default .psv-markers z-index is 10 which creates a stacking context
   that sits below the dock, hiding nav arrows behind it. */
.vt-canvas :deep(.psv-markers) {
  z-index: 35 !important;
}

:global(.psv-marker) { overflow: visible !important; }
:global(viewora-hotspot) {
  display: block !important;
  width: 100% !important;
  height: 100% !important;
  position: relative !important;
}

/* ── Settings gear button ───────────────────────────────── */
.vt-settings-btn {
  position: absolute;
  bottom: 24px;
  right: 24px;
  z-index: 20;
  width: 38px;
  height: 38px;
  border-radius: 10px;
  background: rgba(10, 12, 20, 0.72);
  border: 1px solid rgba(255, 255, 255, 0.10);
  backdrop-filter: blur(12px);
  color: rgba(255, 255, 255, 0.65);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background 150ms, color 150ms, transform 150ms;
}
.vt-settings-btn:hover {
  background: rgba(255, 255, 255, 0.10);
  color: #fff;
  transform: rotate(30deg);
}
.vt-settings-btn svg { width: 17px; height: 17px; }

/* ── PSV Settings panel overrides ───────────────────────── */
:global(.psv-settings) {
  background: rgba(10, 12, 20, 0.96) !important;
  border: 1px solid rgba(255, 255, 255, 0.08) !important;
  border-radius: 14px !important;
  backdrop-filter: blur(16px) !important;
  padding: 6px !important;
  min-width: 200px !important;
}
:global(.psv-settings-item) {
  border-radius: 8px !important;
  padding: 10px 14px !important;
  color: rgba(255, 255, 255, 0.75) !important;
  font-size: 13px !important;
  font-weight: 500 !important;
  transition: background 120ms !important;
}
:global(.psv-settings-item:hover) {
  background: rgba(255, 255, 255, 0.07) !important;
  color: #fff !important;
}
:global(.psv-settings-item--active .psv-settings-item-icon) {
  color: #3b82f6 !important;
}
:global(.dock-glass-superdark) {
  background: rgba(255, 255, 255, 0.10) !important;
  backdrop-filter: blur(12px) !important;
  -webkit-backdrop-filter: blur(12px) !important;
  border: 1px solid rgba(255, 255, 255, 0.20) !important;
  /* Lift above iPhone home indicator bar when viewport-fit=cover is active */
  margin-bottom: env(safe-area-inset-bottom, 0px) !important;
  box-shadow:
    0 8px 32px rgba(0, 0, 0, 0.35),
    inset 0 1px 0 rgba(255, 255, 255, 0.25),
    inset 0 -1px 0 rgba(255, 255, 255, 0.05) !important;
}

/* Legibility step: a faint dark film under the glass (blur/fill/border unchanged).
   Skipped on touch, where the solid fallback below already applies. */
@media (hover: hover) {
  :global(.dock-glass-superdark.dock-magnet) {
    background: linear-gradient(rgba(8, 10, 16, 0.14), rgba(8, 10, 16, 0.14)), rgba(255, 255, 255, 0.10) !important;
  }
}

/* Raised-slab edge (viewer dock only): rounder corners, a bright lip along the top
   and a soft inner shade along the bottom, plus a tight contact shadow so it sits
   on the scene like an object on a table. Fill, blur and border colour unchanged. */
:global(.dock-glass-superdark.dock-magnet) {
  border-radius: 26px !important;
  box-shadow:
    0 1px 2px rgba(0, 0, 0, 0.30),
    0 14px 30px rgba(0, 0, 0, 0.34),
    inset 0 2px 1px rgba(255, 255, 255, 0.42),
    inset 1px 0 1px rgba(255, 255, 255, 0.14),
    inset -1px 0 1px rgba(255, 255, 255, 0.08),
    inset 0 -3px 6px rgba(0, 0, 0, 0.16),
    inset 0 -1px 0 rgba(255, 255, 255, 0.10) !important;
}
@media (max-width: 640px) {
  :global(.dock-glass-superdark.dock-magnet) { border-radius: 22px !important; }
}

/* ?dockimgs=off (measurement switch): no dock thumbnails. */
:global(html[data-dockimgs="off"] .glass-dock img) { display: none !important; }

/* ?glass=off (measurement switch): no backdrop blur anywhere. */
:global(html[data-glass="off"] *) {
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
}

/* ── Plain-DOM hotspot styles ───────────────────────────── */

/* ── NAV hotspot: dark circle + pulse ring + label ──── */
:global(.vhs-nav) {
  position: relative;
  width: 52px;
  height: 72px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-start;
  cursor: pointer;
  transition: transform 0.2s ease;
  filter: drop-shadow(0 4px 12px rgba(0,0,0,0.5));
}
:global(.vhs-nav:hover) { transform: scale(1.18); }

/* Explore mode on a hospital tour: the way back to the guided layout (top right,
   where the "Areas" button sits on phones in guided mode). */
.guided-back {
  position: absolute; z-index: 47; top: calc(12px + env(safe-area-inset-top, 0px)); right: 12px;
  display: inline-flex; align-items: center; gap: 8px; height: 40px; padding: 0 16px 0 5px;
  border: 1px solid rgba(255, 255, 255, 0.18); border-radius: 999px;
  background: rgba(22, 24, 30, 0.42); color: #fff;
  backdrop-filter: blur(22px) saturate(170%); -webkit-backdrop-filter: blur(22px) saturate(170%);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.14), 0 4px 16px rgba(0, 0, 0, 0.18);
  font: inherit; font-size: 14px; font-weight: 700; letter-spacing: -0.01em; cursor: pointer;
  transition: background 140ms ease, transform 100ms ease;
}
.guided-back svg { box-sizing: content-box; padding: 7px; border-radius: 50%; background: #fff; color: #111; }
.guided-back:hover { background: rgba(22, 24, 30, 0.58); }
.guided-back:active { transform: scale(0.97); }
.guided-back:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) { .guided-back { background: rgba(22, 24, 30, 0.86); } }
@media (prefers-reduced-motion: reduce) { .guided-back { transition: none; } .guided-back:active { transform: none; } }
/* Phones: the tour's brand card can reach the right half; sit just below it. */
@media (max-width: 600px) { .guided-back { top: calc(92px + env(safe-area-inset-top, 0px)); height: 38px; padding: 0 14px; } }

/* "Mark the spot": a journey line's pulsing marker (journeyApi.showPin).
   Rings spread out from a dot; transform + opacity only, so it costs no layout. */
:global(.jy-spot) { position: relative; width: 64px; height: 64px; pointer-events: none; }
:global(.jy-spot__dot) {
  position: absolute; inset: 0; margin: auto; width: 18px; height: 18px; border-radius: 50%;
  background: #e11d48; box-shadow: 0 0 0 3px #fff, 0 4px 14px rgba(0, 0, 0, 0.45);
}
:global(.jy-spot__ring) {
  position: absolute; inset: 0; margin: auto; width: 64px; height: 64px; border-radius: 50%;
  border: 3px solid #fff; background: rgba(225, 29, 72, 0.25);
  animation: jy-spot-pulse 1.8s ease-out infinite; opacity: 0;
}
:global(.jy-spot__ring--late) { animation-delay: 0.9s; }
/* Being placed in the editor: grab it and drag. */
:global(.jy-spot--edit) { pointer-events: auto; cursor: grab; touch-action: none; }
:global(.jy-spot--edit.is-dragging) { cursor: grabbing; }
:global(.jy-spot--edit .jy-spot__dot) { width: 22px; height: 22px; }
:global(.jy-spot__label) {
  position: absolute; top: calc(100% + 2px); left: 50%; transform: translateX(-50%);
  padding: 4px 10px; border-radius: 999px; background: #fff; color: #111827;
  font: 700 13px/1.2 system-ui, sans-serif; white-space: nowrap; box-shadow: 0 4px 14px rgba(0, 0, 0, 0.35);
}
@keyframes jy-spot-pulse {
  0%   { transform: scale(0.3); opacity: 0.95; }
  100% { transform: scale(1.4); opacity: 0; }
}
@media (prefers-reduced-motion: reduce) {
  :global(.jy-spot__ring) { animation: none; opacity: 0.7; transform: scale(0.9); }
  :global(.jy-spot__ring--late) { display: none; }
}

:global(.vhs-nav__pulse) {
  position: absolute;
  top: 0; left: 0; right: 0; bottom: 20px;
  margin: auto;
  width: 52px;
  height: 52px;
  border-radius: 50%;
  border: 2px solid rgba(255, 255, 255, 0.7);
  animation: vhs-nav-pulse 2s ease-out infinite;
  pointer-events: none;
}
@keyframes vhs-nav-pulse {
  0%   { transform: scale(1);   opacity: 0.8; }
  100% { transform: scale(1.9); opacity: 0;   }
}

:global(.vhs-nav__icon) {
  width: 48px;
  height: 48px;
  object-fit: contain;
  pointer-events: none;
}

:global(.vhs-nav__arrow) {
  width: 48px;
  height: 48px;
  border-radius: 50%;
  background: rgba(17, 19, 24, 0.86);
  border: 2px solid rgba(255, 255, 255, 0.9);
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.35);
}
:global(.vhs-nav__arrow svg) { width: 22px; height: 22px; }

:global(.vhs-nav__label) {
  margin-top: 6px;
  font-size: 9px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: rgba(255,255,255,0.85);
  white-space: nowrap;
  text-shadow: 0 1px 6px rgba(0,0,0,0.95);
  background: rgba(0,0,0,0.55);
  padding: 2px 7px;
  border-radius: 20px;
  backdrop-filter: blur(4px);
  max-width: 100px;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* ── INFO hotspot: colored pin trigger + animated card ── */
:global(.vhs-info) {
  position: relative;
  width: 40px;
  height: 40px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  pointer-events: auto;
}

:global(.vhs-info__trigger) {
  position: relative;
  width: 20px;
  height: 20px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  transition: transform 0.2s ease;
  z-index: 2;
}
:global(.vhs-info:hover .vhs-info__trigger) { transform: scale(1.25); }

:global(.vhs-info__pin-ring) {
  position: absolute;
  inset: -10px;
  border-radius: 50%;
  border: 2px solid var(--vhs-color, #ffffff);
  opacity: 0.6;
  animation: vhs-info-ring 2.5s ease-out infinite;
  pointer-events: none;
}
@keyframes vhs-info-ring {
  0%   { transform: scale(1);   opacity: 0.65; }
  100% { transform: scale(2.1); opacity: 0;    }
}

:global(.vhs-info__trigger-icon) {
  width: 34px;
  height: 34px;
  object-fit: contain;
  pointer-events: none;
  filter: drop-shadow(0 2px 10px rgba(0,0,0,0.6));
  position: relative;
  z-index: 1;
}
:global(.vhs-info:hover .vhs-info__trigger-icon) { filter: drop-shadow(0 4px 14px rgba(0,0,0,0.7)) brightness(1.08); }

:global(.vhs-info__pin-dot) {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  box-shadow: 0 0 12px var(--vhs-color, #ffffff), 0 2px 6px rgba(0,0,0,0.5);
  border: 3px solid rgba(255,255,255,0.97);
  background-clip: padding-box;
  transition: transform 0.2s ease, box-shadow 0.2s ease;
}
:global(.vhs-info--active .vhs-info__pin-dot) {
  box-shadow: 0 0 20px var(--vhs-color, #ffffff), 0 2px 8px rgba(0,0,0,0.6);
}

/* Card hidden by default — floats above the pin, slides in on .vhs-info--active */
:global(.vhs-info__card) {
  position: absolute;
  bottom: calc(100% + 10px);
  left: 50%;
  width: 220px;
  background: rgba(6, 8, 16, 0.97);
  backdrop-filter: blur(28px) saturate(180%);
  -webkit-backdrop-filter: blur(28px) saturate(180%);
  border: 1px solid rgba(255,255,255,0.11);
  border-radius: 16px;
  overflow: hidden;
  box-shadow: 0 24px 64px rgba(0,0,0,0.75), inset 0 1px 0 rgba(255,255,255,0.07);
  color: #fff;
  font-family: -apple-system, 'Inter', sans-serif;
  /* Hidden state */
  opacity: 0;
  transform: translateX(-50%) translateY(8px) scale(0.93);
  pointer-events: none;
  transition: opacity 0.32s cubic-bezier(0.23,1,0.32,1), transform 0.32s cubic-bezier(0.23,1,0.32,1);
}
/* Active: card visible */
:global(.vhs-info--active .vhs-info__card) {
  opacity: 1;
  transform: translateX(-50%) translateY(0) scale(1);
  pointer-events: auto;
}

:global(.vhs-info__img) {
  width: 100%;
  height: 110px;
  background-size: cover;
  background-position: center;
  background-color: rgba(255,255,255,0.04);
}

:global(.vhs-info__body) { padding: 12px 14px 14px; }

:global(.vhs-info__header) {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 7px;
}

:global(.vhs-info__icon) {
  width: 14px; height: 14px;
  object-fit: contain;
  opacity: 0.9;
  flex-shrink: 0;
}

:global(.vhs-info__tag) {
  font-size: 9px;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.1em;
}

:global(.vhs-info__title) {
  margin: 0 0 5px;
  font-size: 13px;
  font-weight: 700;
  line-height: 1.35;
  letter-spacing: -0.01em;
}

:global(.vhs-info__desc) {
  margin: 0 0 8px;
  font-size: 11px;
  color: rgba(255,255,255,0.5);
  line-height: 1.55;
}

:global(.vhs-info__link) {
  display: inline-block;
  font-size: 11px;
  font-weight: 600;
  text-decoration: none;
  margin-top: 2px;
}
:global(.vhs-info__link:hover) { text-decoration: underline; }

/* On touch devices (mobile), disable the continuous pulse animations entirely.
   These rings repaint every frame. On desktop the GPU handles it easily;
   on mobile the ongoing GPU cost contributes to dropped frames during panning.
   The hotspot dot and icon remain visible — only the animated ring is off. */
@media (hover: none) and (pointer: coarse) {
  :global(.vhs-nav__pulse),
  :global(.vhs-info__pin-ring) {
    animation: none;
  }
}

/* Reset PSV marker defaults */
:global(.psv-marker) { overflow: visible !important; background: none !important; border: none !important; }

/* Hide arrows when dock is open */
/* Only the VirtualTourPlugin's native floor arrows toggle with the dock.
   Hotspot markers (.vhs-nav, .vhs-info) are always visible regardless of dock state. */
:global(.hide-nav-arrows .psv-virtual-tour-arrow) {
  display: none !important;
}

/* ── Initial tour loading overlay ────────────────────── */
/* ── Opening screen ── */
.vt-intro {
  position: absolute; inset: 0; z-index: 25; overflow: hidden;
  display: flex; align-items: center; justify-content: center;
  /* Centre the content in the space above the open scene dock (measured
     in measureDockLift) so its arrows never sit on the progress line. */
  box-sizing: border-box; padding: 16px 0 var(--vt-intro-bottom, 16px);
  background: #0b0d12; pointer-events: none;
}
/* The first room's photo, near sharp and dimmed. The tiny copy stays blurred
   so its low resolution never shows; the 1024 px copy fades in over it. */
.vt-intro__bg {
  position: absolute; inset: -2%; width: 104%; height: 104%; object-fit: cover;
  filter: blur(14px) brightness(0.7);
  transform: scale(1.02); /* still: moving a blurred photo made the graphics chip blur the whole screen again every frame */
  transition: filter 0.6s ease, opacity 0.6s ease;
}
.vt-intro__bg--hi { opacity: 0; filter: blur(1.5px) brightness(0.7); }
.vt-intro__bg--shown { opacity: 1; }
.vt-intro__shade {
  position: absolute; inset: 0;
  background: linear-gradient(180deg, rgba(0,0,0,0.32) 0%, rgba(0,0,0,0) 38%, rgba(0,0,0,0) 70%, rgba(0,0,0,0.3) 100%);
}
/* Name and facts sit in the upper part of the screen, the ring in the middle. */
.vt-intro__content {
  position: absolute; z-index: 1; left: 50%; top: max(9%, calc(env(safe-area-inset-top, 0px) + 28px));
  transform: translateX(-50%);
  width: min(720px, calc(100% - 48px));
  display: flex; flex-direction: column; align-items: center; text-align: center; gap: 6px;
  color: #fff; font-family: var(--font-sans);
  text-shadow: 0 1px 18px rgba(0,0,0,0.35);
  animation: vt-intro-in 0.6s ease-out both;
}
@keyframes vt-intro-in { from { opacity: 0; } }
.vt-intro__logo {
  display: flex; align-items: center; justify-content: center;
  padding: 8px 12px; margin-bottom: 10px; border-radius: 10px;
  background: rgba(255,255,255,0.94);
  opacity: 0; transition: opacity 0.4s ease;
}
.vt-intro__logo--shown { opacity: 1; }
.vt-intro__logo img { display: block; max-height: 44px; max-width: min(180px, 50vw); width: auto; height: auto; object-fit: contain; }
.vt-intro__title {
  margin: 0; font-size: clamp(24px, 3.4vw, 40px); font-weight: 300; line-height: 1.15; letter-spacing: -0.01em;
  overflow-wrap: break-word;
}
.vt-intro__loc { margin: 0; font-size: 14px; font-weight: 400; color: rgba(255,255,255,0.82); }
.vt-intro__facts {
  margin: 2px 0 0; font-size: 13px; font-weight: 400; color: rgba(255,255,255,0.82);
  font-variant-numeric: tabular-nums; white-space: pre-wrap;
}
/* White-label loader (UiRingLoader), centred on the screen above the dock. */
.vt-intro .vt-intro__ring { position: relative; z-index: 1; width: 84px; height: 84px; animation: vt-intro-in 0.4s ease-out 0.15s both; }

/* Viewora mark: the loader, in the middle of the space above the dock
   (.vt-intro centres it and keeps clear of the dock with --vt-intro-bottom). */
.vt-intro .vt-intro__brand { position: relative; z-index: 1; --vbl-size: 52px; }
@media (max-width: 640px) {
  .vt-intro .vt-intro__brand { --vbl-size: 40px; }
}
@media (max-height: 560px) {
  .vt-intro .vt-intro__brand { --vbl-size: 36px; }
}

/* Ready: the text goes first, then the dimmed photo dissolves into the live
   360 of the same room. */
.vt-intro-leave-active { transition: opacity 280ms ease-out; }
.vt-intro-leave-active .vt-intro__bg { filter: blur(0) brightness(1); animation: none; transition: filter 280ms ease-out; }
.vt-intro-leave-active .vt-intro__content,
.vt-intro-leave-active .vt-intro__ring,
.vt-intro-leave-active .vt-intro__brand { transition: opacity 120ms ease; opacity: 0; }
.vt-intro-leave-to { opacity: 0; }
@media (prefers-reduced-motion: reduce) {
  .vt-intro__bg, .vt-intro__content, .vt-intro__ring, .vt-intro__brand { animation: none; }
  .vt-intro-leave-active { transition-duration: 120ms; }
}
/* Phones: the contact column (left) and control rail (right) sit over the
   screen, so the text keeps between them. */
@media (max-width: 640px) {
  .vt-intro__content { width: calc(100% - 2 * (60px + env(safe-area-inset-right, 0px))); top: max(12%, calc(env(safe-area-inset-top, 0px) + 56px)); }
  .vt-intro__title { font-size: 24px; }
  .vt-intro__loc, .vt-intro__facts { font-size: 12.5px; }
  .vt-intro .vt-intro__ring { width: 68px; height: 68px; }
}
/* Short screens (phones on their side): smaller stack, no logo or facts. */
@media (max-height: 560px) {
  .vt-intro__content { top: max(6%, calc(env(safe-area-inset-top, 0px) + 12px)); gap: 4px; }
  .vt-intro__logo, .vt-intro__facts { display: none; }
  .vt-intro__title { font-size: 22px; }
  .vt-intro .vt-intro__ring { width: 58px; height: 58px; }
}

.vt-init-overlay {
  position: absolute;
  inset: 0;
  z-index: 25;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 20px;
  background: #0a0a0a;
  pointer-events: none;
}

.vt-init-overlay__logo-wrap {
  width: 90px;
  height: 90px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.03);
  border: 1px solid rgba(255, 255, 255, 0.1);
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 0 30px rgba(255, 255, 255, 0.05), inset 0 0 15px rgba(255, 255, 255, 0.05);
  animation: init-logo-glow 2s ease-in-out infinite alternate;
}

.vt-init-overlay__logo {
  width: 64px;
  height: 64px;
  object-fit: contain;
  animation: init-logo-spin 6s linear infinite;
}

.vt-init-overlay__label {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.2em;
  text-transform: uppercase;
  color: rgba(255, 255, 255, 0.4);
  margin: 0;
}

@keyframes init-logo-spin { to { transform: rotate(360deg); } }
@keyframes init-logo-glow {
  from { border-color: rgba(255,255,255,0.08); box-shadow: 0 0 20px rgba(255,255,255,0.03), inset 0 0 10px rgba(255,255,255,0.03); }
  to   { border-color: rgba(255,255,255,0.2);  box-shadow: 0 0 40px rgba(255,255,255,0.1),  inset 0 0 20px rgba(255,255,255,0.1); }
}

.vt-init-load-leave-active { transition: opacity 0.6s ease; }
.vt-init-load-leave-to     { opacity: 0; }

/* ── Scene name toast ─────────────────────────────────── */
.plot-map-btn {
  position: absolute; left: 50%; transform: translateX(-50%); z-index: 56;
  display: inline-flex; align-items: center; gap: 7px;
  height: 36px; padding: 0 16px;
  border-radius: 999px; border: 1.5px solid rgba(255,255,255,0.9);
  background: rgba(24, 36, 84, 0.92); color: #fff;
  font-size: 13px; font-weight: 800; cursor: pointer;
  box-shadow: 0 8px 24px rgba(0,0,0,0.4);
}
.plot-map-btn:hover { background: rgba(30, 46, 108, 0.98); }

/* "Find a shop": the dock's glass as a track, the active floor tab's white
   pill in front, a location pin behind it on the right. On hover the pill
   leans toward the pin and the pin lifts. */
.venue-map-btn {
  top: var(--venue-top, 58px);
  height: 40px; padding: 4px; gap: 0;
  background: rgba(255, 255, 255, 0.10);
  backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px);
  border: 1px solid rgba(255, 255, 255, 0.20);
  /* Raised-slab edge, same recipe as the dock, scaled down. */
  box-shadow:
    0 1px 2px rgba(0, 0, 0, 0.30),
    0 10px 22px rgba(0, 0, 0, 0.32),
    inset 0 1.5px 1px rgba(255, 255, 255, 0.40),
    inset 1px 0 1px rgba(255, 255, 255, 0.12),
    inset 0 -2px 4px rgba(0, 0, 0, 0.16);
  transition: background 0.2s ease;
}
.venue-map-btn:hover { background: rgba(255, 255, 255, 0.16); }
.venue-map-btn__face {
  display: inline-flex; align-items: center; height: 100%;
  padding: 0 16px; border-radius: 999px;
  background: #fff; color: #0b0d12;
  font-size: 13px; font-weight: 800; letter-spacing: 0.01em; white-space: nowrap;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.28), inset 0 -1px 0 rgba(0, 0, 0, 0.06);
  transition: transform 0.35s cubic-bezier(0.34, 1.56, 0.64, 1);
}
.venue-map-btn__pin {
  display: grid; place-items: center;
  width: 34px; height: 100%;
  color: rgba(255, 255, 255, 0.9);
  transition: transform 0.35s cubic-bezier(0.34, 1.56, 0.64, 1), color 0.2s ease;
}
.venue-map-btn:hover .venue-map-btn__face { transform: translateX(3px); }
.venue-map-btn:hover .venue-map-btn__pin { transform: translateY(-2px); color: #fff; }
.venue-map-btn:active .venue-map-btn__face { transform: translateX(3px) scale(0.97); }
.venue-map-btn:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
@media (prefers-reduced-motion: reduce) {
  .venue-map-btn__face, .venue-map-btn__pin { transition: none; }
}
/* Phones: the branding card (logo, name, address) fills the top left, so the
   button moves to the empty top-right corner and gets a little smaller. Under
   375 px that corner is too tight, so it stays centred and drops below the
   card (about 128 px tall, 20 px from the top). */
@media (max-width: 640px) {
  .venue-map-btn { left: auto; right: 12px; transform: none; height: 36px; }
  .venue-map-btn__face { padding: 0 13px; font-size: 12px; }
  .venue-map-btn__pin { width: 30px; }
}
@media (max-width: 374px) {
  .venue-map-btn { left: 50%; right: auto; transform: translateX(-50%); top: calc(var(--venue-top, 58px) + 102px); }
}
/* Touch devices: no blur over the moving panorama (same trade-off as the dock). */
@media (hover: none) and (pointer: coarse) {
  .venue-map-btn {
    backdrop-filter: none; -webkit-backdrop-filter: none;
    background: rgba(10, 12, 18, 0.92);
  }
}

.plot-legend {
  position: absolute;
  top: 58px; left: 50%; transform: translateX(-50%);
  z-index: 55;
  display: flex; align-items: center; gap: 12px;
  padding: 7px 14px;
  border-radius: 999px;
  background: rgba(10, 11, 16, 0.82);
  border: 1px solid rgba(255,255,255,0.1);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  color: rgba(255,255,255,0.9);
  font-size: 12px; font-weight: 600;
  white-space: nowrap;
  box-shadow: 0 6px 20px rgba(0,0,0,0.35);
  pointer-events: none;
}
.plot-legend__title {
  font-size: 10px; font-weight: 800; letter-spacing: 0.12em; text-transform: uppercase;
  color: rgba(255,255,255,0.5);
}
.plot-legend__item { display: inline-flex; align-items: center; gap: 6px; }
.plot-legend__dot { width: 8px; height: 8px; border-radius: 50%; }
@media (max-width: 480px) {
  .plot-legend { gap: 9px; padding: 6px 11px; font-size: 11px; }
  .plot-legend__title { display: none; }
}

/* ── Floor-plan minimap (PSV MapPlugin, bottom left) + floor switcher ── */
/* Lift the map clear of the bottom-left CTA button. */
.public-viewer :deep(.psv-map--bottom-left:not(.psv-map--maximized)) { margin: 0 0 var(--fp-map-bottom, 96px) 10px; }
/* No room above the open dock (floorMapCrowded): hidden by CSS, not the
   plugin's hide(), so a scene change can't bring it back. visibility keeps
   its size, so it reappears intact when the dock is collapsed. */
.public-viewer--map-crowded :deep(.psv-map:not(.psv-map--maximized)) { visibility: hidden; pointer-events: none; }
/* Switcher beside the map, top-aligned with it: map bottom 96 + size 150 (floorMapSize). */
.floor-switch {
  position: absolute;
  left: 168px; bottom: calc(var(--fp-map-bottom, 96px) + 150px); transform: translateY(100%);
  z-index: 55;
  display: flex; flex-direction: column; gap: 4px;
  max-width: 160px;
}
@media (max-width: 640px) {
  /* 128: clear of the phone CTA button (bottom 88 + 34 tall) */
  .public-viewer :deep(.psv-map--bottom-left:not(.psv-map--maximized)) { margin-bottom: var(--fp-map-bottom, 128px); }
}
.floor-switch--compact { left: 130px; bottom: calc(var(--fp-map-bottom, 128px) + 112px); max-width: 130px; }
.floor-switch__btn {
  height: 30px; padding: 0 12px;
  border-radius: 999px; border: 1px solid rgba(255,255,255,0.12);
  background: rgba(10, 11, 16, 0.82); color: rgba(255,255,255,0.75);
  backdrop-filter: blur(16px); -webkit-backdrop-filter: blur(16px);
  font-size: 12px; font-weight: 700; text-align: left;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  cursor: pointer;
}
.floor-switch__btn:not(.floor-switch__btn--on):hover { color: #fff; }
.floor-switch__btn--on { background: #fff; color: #0b0d12; border-color: #fff; }
.floor-switch--compact .floor-switch__btn { height: 28px; padding: 0 10px; font-size: 11px; }

/* The dock and its collapsed button are position: fixed in GlassDock (the
   editor needs that). Here they belong to the viewer box, like everything
   they share the bottom of the screen with, so a browser bar or a viewer
   that isn't the whole window can't move the dock away from them. */
.public-viewer :deep(.glass-dock-container),
.public-viewer :deep(.glass-dock-expand-trigger) { position: absolute; }
/* Phones: down to the bottom edge, clear of the gesture bar / home indicator. */
@media (max-width: 640px) {
  .public-viewer :deep(.glass-dock-container),
  .public-viewer :deep(.glass-dock-expand-trigger) { bottom: calc(10px + env(safe-area-inset-bottom, 0px)) !important; }
}
/* The global .dock-glass-superdark rule lifts the glass by the safe area for
   docks that don't handle it themselves. This one already sits above the safe
   area (bottom above), so that margin would count it twice. */
.public-viewer :deep(.dock-glass-superdark) { margin-bottom: 0 !important; }

/* ── Medium-size scene dock (public viewer only; the editor keeps GlassDock's
   full size). About a fifth smaller than the default, so it leaves more of
   the panorama in view. ── */
.public-viewer :deep(.glass-dock--padded) { padding: 10px; }
.public-viewer :deep(.glass-dock--with-header) { gap: 6px; }
.public-viewer :deep(.glass-dock__strip) { gap: 6px; }
.public-viewer :deep(.glass-dock__item) {
  --thumb-w: 72px; --thumb-h: 40px;
  width: 88px; min-width: 88px; max-width: 88px;
  padding: 6px 6px 8px; gap: 6px; border-radius: 12px;
}
.public-viewer :deep(.glass-dock__section) { --item-w: 88px; }
.public-viewer :deep(.glass-dock__label) { font-size: 10.5px; }
@media (min-width: 640px) {
  .public-viewer :deep(.glass-dock--padded) { padding: 14px; }
  .public-viewer :deep(.glass-dock__strip) { gap: 8px; }
  .public-viewer :deep(.glass-dock__item) {
    --thumb-w: 92px; --thumb-h: 50px;
    width: 112px; min-width: 112px; max-width: 112px;
    padding: 8px 10px 10px; gap: 7px; border-radius: 14px;
  }
  .public-viewer :deep(.glass-dock__section) { --item-w: 112px; }
  .public-viewer :deep(.glass-dock__sectionItems) { gap: 8px; }
  .public-viewer :deep(.glass-dock__thumb) { border-radius: 10px; }
  .public-viewer :deep(.glass-dock__label) { font-size: 11.5px; }
}

/* ── Dock floor tabs (GlassDock #header) ── */
.dock-floors {
  display: flex; gap: 6px;
  overflow-x: auto; scrollbar-width: none;
  -webkit-overflow-scrolling: touch;
}
.dock-floors::-webkit-scrollbar { display: none; }
.dock-floors__btn {
  position: relative; flex: none;
  height: 26px; padding: 0 11px;
  border-radius: 999px; border: 1px solid rgba(255,255,255,0.12);
  background: rgba(255,255,255,0.06); color: rgba(255,255,255,0.75);
  font-size: 11.5px; font-weight: 700; white-space: nowrap;
  cursor: pointer;
}
.dock-floors__btn:not(.dock-floors__btn--on):hover { background: rgba(255,255,255,0.12); color: #fff; }
.dock-floors__btn--on { background: #fff; color: #0b0d12; border-color: #fff; }

/* ── Magnet floor tabs (experiment; MAGNET_DOCK) ──
   Slot = the other magnet (recessed, follows a beat late); pill = floats above it. */
.dock-floors--magnet {
  position: relative; padding: 4px; margin: 0; width: max-content; max-width: 100%;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.10);
  border: 1px solid rgba(255, 255, 255, 0.20);
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.25), inset 0 1px 0 rgba(255, 255, 255, 0.25), inset 0 -1px 0 rgba(255, 255, 255, 0.05);
}
.dock-floors--magnet .dock-floors__btn { z-index: 2; transition: color 0.25s ease; color: rgba(255,255,255,0.88); text-shadow: 0 1px 1px rgba(0,0,0,0.16); }
.dock-floors--magnet .dock-floors__btn--on { text-shadow: none; }
.dock-floors--magnet .dock-floors__btn:not(.dock-floors__btn--on):hover,
.dock-floors--magnet .dock-floors__btn--on { background: transparent; border-color: transparent; }
.dock-floors--magnet .dock-floors__btn--on { color: #0b0d12; }
.dock-floors--magnet .dock-floors__btn:not(.dock-floors__btn--on) { background: transparent; border-color: transparent; }
.dock-floors__slot, .dock-floors__magnet {
  position: absolute; left: 0; border-radius: 999px; pointer-events: none;
  opacity: 0;
}
.dock-floors--magnet[data-sync] .dock-floors__slot,
.dock-floors--magnet[data-sync] .dock-floors__magnet { opacity: 1; }
.dock-floors__slot { display: none; }
.dock-floors__magnet {
  top: 4px; height: 26px; z-index: 1;
  width: var(--mag-w, 0px);
  transform: translateX(var(--mag-x, 0px));
  background: #fff;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.28), inset 0 -1px 0 rgba(0, 0, 0, 0.06);
}
.dock-floors--magnet[data-ready] .dock-floors__magnet {
  transition: transform 0.42s cubic-bezier(0.34, 1.56, 0.64, 1), width 0.42s cubic-bezier(0.34, 1.56, 0.64, 1);
}
.dock-floors--magnet[data-ready] .dock-floors__slot {
  transition: transform 0.65s cubic-bezier(0.22, 1, 0.36, 1), width 0.65s cubic-bezier(0.22, 1, 0.36, 1);
}
@media (prefers-reduced-motion: reduce) {
  .dock-floors--magnet[data-ready] .dock-floors__magnet,
  .dock-floors--magnet[data-ready] .dock-floors__slot { transition: none; }
}
/* Browsing another floor: a dot marks the floor the visitor is on. */
.dock-floors__btn--here { padding-left: 22px; }
.dock-floors__btn--here::before {
  content: ''; position: absolute; left: 10px; top: 50%;
  width: 6px; height: 6px; margin-top: -3px; border-radius: 50%;
  background: #22c55e;
}
@media (max-width: 640px) {
  .dock-floors__btn { height: 26px; padding: 0 10px; font-size: 11px; }
  .dock-floors__btn--here { padding-left: 20px; }
  .dock-floors__btn--here::before { left: 8px; }
}

/* ── 360° / Photos switch ──
   Same glass track + white sliding pill as the dock's floor tabs. */
.mode-switch {
  position: absolute; top: 18px; left: 50%; transform: translateX(-50%);
  z-index: 75;
  display: grid; grid-template-columns: 1fr 1fr;
  padding: 4px; border-radius: 999px;
  background: rgba(14, 16, 22, 0.55);
  backdrop-filter: blur(14px) saturate(1.2); -webkit-backdrop-filter: blur(14px) saturate(1.2);
  border: 1px solid rgba(255, 255, 255, 0.20);
  box-shadow: 0 1px 2px rgba(0,0,0,0.3), 0 10px 26px rgba(0,0,0,0.32), inset 0 1px 0 rgba(255,255,255,0.18);
  animation: mode-switch-in 0.45s cubic-bezier(0.22, 1, 0.36, 1) both;
}
@keyframes mode-switch-in { from { opacity: 0; transform: translate(-50%, -8px); } }
.mode-switch__pill {
  position: absolute; top: 4px; bottom: 4px; left: 4px;
  width: calc(50% - 4px); border-radius: 999px;
  background: #fff;
  box-shadow: 0 2px 10px rgba(0,0,0,0.28), inset 0 -1px 0 rgba(0,0,0,0.06);
  transition: transform 0.42s cubic-bezier(0.34, 1.56, 0.64, 1);
}
.mode-switch--photos .mode-switch__pill { transform: translateX(100%); }
.mode-switch__btn {
  position: relative; z-index: 1;
  display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  height: 34px; padding: 0 16px;
  border: 0; border-radius: 999px; background: transparent;
  color: rgba(255,255,255,0.88); font-size: 13px; font-weight: 700; white-space: nowrap;
  cursor: pointer; transition: color 0.25s ease;
}
.mode-switch__btn:not(.mode-switch__btn--on):hover { color: #fff; }
.mode-switch__btn--on { color: #0b0d12; }
.mode-switch__btn:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
.mode-switch__count {
  min-width: 20px; height: 18px; padding: 0 6px; border-radius: 999px;
  display: inline-grid; place-items: center;
  font-size: 10.5px; font-weight: 800; font-variant-numeric: tabular-nums;
  background: rgba(255,255,255,0.18); color: inherit;
}
.mode-switch__btn--on .mode-switch__count { background: rgba(11,13,18,0.1); }
/* Room for the switch: the scene-name toast and land plot-map controls drop below it. */
.public-viewer--mode-switch .scene-toast { top: 70px; }
.public-viewer--mode-switch .plot-map-btn,
.public-viewer--mode-switch .plot-legend { margin-top: 16px; }

/* Phones: the tour's name card owns the top-left, so the switch tucks right. */
@media (max-width: 640px) {
  .mode-switch { left: auto; right: 12px; top: 14px; transform: none; }
  @keyframes mode-switch-in { from { opacity: 0; transform: translateY(-8px); } }
  .mode-switch__btn { height: 32px; padding: 0 12px; font-size: 12.5px; }
  .mode-switch__long { display: none; }
  /* One short pill, icons and numbers: "◎ 360°  ▣ 23". The brand card is
     logo + name only on phones, so this fits beside it at 360 px. */
  .mode-switch__word { display: none; }
  .mode-switch__btn { height: 36px; padding: 0 12px; gap: 5px; }
  .mode-switch__count { background: transparent; padding: 0; min-width: 0; font-size: 12.5px; }
  .mode-switch__btn--on .mode-switch__count { background: transparent; }
}
@media (hover: none) and (pointer: coarse) {
  .mode-switch { backdrop-filter: none; -webkit-backdrop-filter: none; background: rgba(10, 12, 18, 0.88); }
}

.photos-fade-enter-active, .photos-fade-leave-active { transition: opacity 0.28s ease, transform 0.28s ease; }
.photos-fade-enter-from, .photos-fade-leave-to { opacity: 0; transform: scale(1.015); }
@media (prefers-reduced-motion: reduce) {
  .mode-switch { animation: none; }
  .mode-switch__pill { transition: none; }
  .photos-fade-enter-active, .photos-fade-leave-active { transition: opacity 0.15s linear; transform: none; }
}

.scene-toast {
  position: absolute;
  top: 18px; left: 50%; transform: translateX(-50%);
  z-index: 60;
  display: flex; align-items: center; gap: 7px;
  padding: 6px 14px 6px 10px;
  border-radius: 8px;
  background: rgba(10, 11, 16, 0.92);
  border: 1px solid rgba(255,255,255,0.09);
  backdrop-filter: blur(20px) saturate(1.2);
  color: rgba(255,255,255,0.88);
  font-size: 12px; font-weight: 600; letter-spacing: 0.02em;
  white-space: nowrap;
  box-shadow: 0 4px 16px rgba(0,0,0,0.4);
  pointer-events: none;
}
.scene-toast--below { top: 76px; }
@media (min-width: 641px) { .scene-toast--under-switch { top: 76px; } }

/* ── Back to showroom (inside a car) ─────────────────── */
/* Same look as the maps' "Back to the 360° tour" (.vmv-back360 in
   VenueMapViewer.vue): solid rose pill, white ring, arrow. */
.interior-back {
  position: absolute;
  top: 16px; top: calc(16px + env(safe-area-inset-top, 0px));
  left: 50%; transform: translateX(-50%);
  z-index: 61;
  display: inline-flex; align-items: center; gap: 8px;
  height: 46px; padding: 0 20px 0 16px;
  border: 0; border-radius: 999px;
  background: #e11d48;
  color: #fff;
  font-size: 15px; font-weight: 800; white-space: nowrap;
  box-shadow: 0 0 0 3px rgba(255,255,255,0.9), 0 8px 24px rgba(225,29,72,0.45);
  cursor: pointer;
  transition: background 160ms ease;
}
.interior-back:hover { background: #be123c; }
.interior-back:focus-visible { outline: 2px solid #fff; outline-offset: 4px; }
@media (max-width: 640px) {
  .interior-back { height: 42px; font-size: 14px; }
}
/* ── Version switch (Day | Night, With people | Without people…) ── */
/* A plain dark pill: no backdrop blur, which the browser would redo on every
   frame of a drag. Only the white half moves, by transform. */
.version-switch {
  position: absolute;
  top: 16px; top: calc(16px + env(safe-area-inset-top, 0px));
  left: 50%; transform: translateX(-50%);
  z-index: 61;
  display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  width: max-content; max-width: calc(100% - 24px); box-sizing: border-box;
  padding: 4px; border-radius: 999px;
  background: rgba(18, 18, 23, 0.86);
  box-shadow: inset 0 0 0 1px rgba(255,255,255,0.2), 0 6px 18px rgba(0,0,0,0.28);
}
.version-switch::before {
  content: ''; position: absolute; top: 4px; bottom: 4px; left: 4px; width: calc(50% - 4px);
  border-radius: 999px; background: #fff;
  transition: transform 320ms cubic-bezier(0.22,1,0.36,1);
}
.version-switch[data-side='1']::before { transform: translateX(100%); }
.version-switch__btn {
  position: relative; display: inline-flex; align-items: center; justify-content: center; gap: 7px;
  min-width: 0; height: 40px; padding: 0 16px; border: 0; border-radius: 999px; background: none;
  color: rgba(255,255,255,0.92); font-size: 14px; font-weight: 700; cursor: pointer;
  transition: color 200ms ease;
}
.version-switch__btn svg { flex: none; }
.version-switch__name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.version-switch__btn[aria-pressed='true'] { color: #16161a; cursor: default; }
.version-switch__btn:focus-visible { outline: 2px solid #fff; outline-offset: 3px; }
/* Phones: under the tour's name and contact, which fill the top row. */
@media (max-width: 640px) {
  .version-switch { top: 84px; top: calc(84px + env(safe-area-inset-top, 0px)); }
  .version-switch__btn { padding: 0 13px; }
}
/* Listings with photos: under the 360° / Photos switch, which has that spot. */
@media (min-width: 641px) {
  .public-viewer--mode-switch .version-switch { top: 74px; top: calc(74px + env(safe-area-inset-top, 0px)); }
  .public-viewer--mode-switch .scene-toast--under-switch { top: 134px; }
}
@media (prefers-reduced-motion: reduce) { .version-switch::before { transition: none; } }

.interior-back-enter-active { transition: opacity 220ms ease, transform 220ms cubic-bezier(0.22,1,0.36,1); }
.interior-back-leave-active { transition: opacity 180ms ease, transform 180ms ease; }
.interior-back-enter-from, .interior-back-leave-to { opacity: 0; transform: translateX(-50%) translateY(-8px); }

.scene-toast__dot {
  width: 5px; height: 5px;
  border-radius: 50%;
  background: rgba(255,255,255,0.55);
  flex-shrink: 0;
}
.scene-toast-enter-active { transition: opacity 200ms ease, transform 200ms cubic-bezier(0.22,1,0.36,1); }
.scene-toast-leave-active  { transition: opacity 240ms ease, transform 240ms ease; }
.scene-toast-enter-from    { opacity: 0; transform: translateX(-50%) translateY(-6px); }
.scene-toast-leave-to      { opacity: 0; transform: translateX(-50%) translateY(-4px); }



/* ── Hotspot hover labels — always visible, no background box ── */
:global(.vhs-info__hover-label) {
  position: absolute;
  bottom: calc(100% + 6px);
  left: 50%;
  transform: translateX(-50%);
  background: none;
  border: none;
  backdrop-filter: none;
  color: #fff;
  font-size: 11px; font-weight: 600; letter-spacing: 0.02em;
  text-shadow: 0 1px 4px rgba(0,0,0,0.9), 0 0 8px rgba(0,0,0,0.6);
  white-space: nowrap;
  padding: 0;
  opacity: 1; pointer-events: none;
  box-shadow: none;
}
:global(.vhs-info--active .vhs-info__hover-label) { opacity: 0; }

@media (max-width: 640px) {
  .scene-toast { font-size: 11px; padding: 6px 12px 6px 10px; top: 12px; }
  /* Long messages wrap instead of running off the screen. */
  .scene-toast { max-width: calc(100% - 24px); box-sizing: border-box; white-space: normal; text-align: center; }
}

/* ── "Powered by Viewora" badge ───────────────────────────
   Bottom right, the lowest item of the right column: measureDockLift keeps it
   above the dock and mobile browser chrome, and stacks the control rail
   above it, so it moves with the dock as it opens and closes. No background: "Powered by" in
   small Inter, the globe in the brand green (#00dc82, viewora-marketing
   DESIGN_SYSTEM.txt) and "Viewora" in Outfit, the app's display font (both
   already loaded). A soft shadow under the type keeps it readable on bright
   or busy photos. */
.vo-powered {
  position: absolute;
  right: calc(18px + env(safe-area-inset-right, 0px));
  bottom: var(--viewer-powered-bottom, calc(14px + env(safe-area-inset-bottom, 0px)));
  z-index: 34;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: #fff;
  text-decoration: none;
  line-height: 1;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.55), 0 0 10px rgba(0, 0, 0, 0.35);
  -webkit-tap-highlight-color: transparent;
  transition: opacity 150ms ease, transform 100ms ease;
}
.vo-powered:hover { opacity: 0.88; }
.vo-powered:active { transform: scale(0.97); }
.vo-powered:focus-visible { outline: 2px solid #fff; outline-offset: 4px; border-radius: 4px; }
.vo-powered__by {
  font-family: var(--font-sans, 'Inter', system-ui, sans-serif);
  font-size: 11.5px;
  font-weight: 500;
  letter-spacing: 0.01em;
  color: rgba(255, 255, 255, 0.9);
  margin-right: 1px;
}
.vo-powered__globe {
  width: 18px;
  height: 18px;
  flex-shrink: 0;
  color: #00dc82;
  filter: drop-shadow(0 1px 1.5px rgba(0, 0, 0, 0.55));
}
.vo-powered__name {
  margin-left: -2px;
  font-family: 'Outfit', var(--font-display, 'Inter'), system-ui, sans-serif;
  font-size: 18px;
  font-weight: 700;
  letter-spacing: -0.02em;
}
/* A 48 px tap area round the type. */
.vo-powered::before { content: ''; position: absolute; inset: -14px -8px; }
.public-viewer--chrome-hidden .vo-powered,
.public-viewer--vr .vo-powered { opacity: 0; pointer-events: none; }
@media (max-width: 640px) {
  .vo-powered { right: calc(12px + env(safe-area-inset-right, 0px)); gap: 5px; }
  .vo-powered__by { font-size: 10.5px; }
  .vo-powered__globe { width: 15px; height: 15px; }
  .vo-powered__name { font-size: 15px; }
}
/* Phones: centred at the very bottom, under the dock, and it never moves.
   The dock (open or folded) moves up by the badge's height plus a gap, so
   neither crowds the other. Same query as BADGE_UNDER_DOCK_MQ in the script:
   narrow screens, and phones on their side (short, touch). */
@media (max-width: 640px), (pointer: coarse) and (max-height: 500px) {
  .public-viewer--powered :deep(.glass-dock-container),
  .public-viewer--powered :deep(.glass-dock-expand-trigger) { bottom: calc(40px + env(safe-area-inset-bottom, 0px)) !important; }
  /* Folding: a short drop and fade that stops above the badge, instead of
     sliding the whole dock off screen across it. */
  .public-viewer--powered :deep(.glass-dock-container--collapsed) { transform: translate(-50%, 12px) !important; }
  .vo-powered {
    right: auto;
    left: 50%;
    bottom: calc(12px + env(safe-area-inset-bottom, 0px));
    transform: translateX(-50%);
  }
  .vo-powered:active { transform: translateX(-50%) scale(0.97); }
}
/* The guided-visit card leaves softly (folded by a drag, or a choice). */
.jp-fold-leave-active { transition: opacity 180ms ease, transform 180ms ease; }
.jp-fold-leave-to { opacity: 0; transform: translateY(6px); }
@media (prefers-reduced-motion: reduce) { .jp-fold-leave-active { transition: none; } }

/* While the opening screen shows, the tour's controls wait: the walk arrows,
   hotspots, dock, side buttons, map and floor switch would otherwise pop up
   one by one over it as each finishes loading. They keep their places (so
   the dock measurements hold) and fade in together once the 360 is ready. */
.public-viewer--intro :deep(.glass-dock-container),
.public-viewer--intro :deep(.glass-dock-expand-trigger),
.public-viewer--intro :deep(.psv-map),
.public-viewer--intro :deep(.psv-compass),
.public-viewer--intro .viewer-control-stack,
.public-viewer--intro .viewer-contact,
.public-viewer--intro .viewer-cta-btn,
.public-viewer--intro .viewer-action-badge,
.public-viewer--intro .floor-switch,
.public-viewer--intro .plot-legend,
.public-viewer--intro .plot-map-btn {
  opacity: 0 !important; visibility: hidden !important; pointer-events: none !important;
}
/* The walk arrows and hotspots are drawn in 3D (VirtualTourPlugin renderMode
   '3d', nested preserve-3d). Any opacity on their containers, even a fade
   that ends at 1, flattens that 3D and the arrows point the wrong way. So
   they're only made invisible, and come back as the opening screen fades. */
.public-viewer--intro .vt-canvas :deep(.psv-markers),
.public-viewer--intro .vt-canvas :deep(.psv-virtual-tour-arrows) {
  visibility: hidden !important; pointer-events: none !important;
}
.public-viewer--revealed :deep(.glass-dock-container),
.public-viewer--revealed :deep(.glass-dock-expand-trigger),
.public-viewer--revealed :deep(.psv-map),
.public-viewer--revealed .viewer-control-stack,
.public-viewer--revealed .viewer-contact,
.public-viewer--revealed .viewer-cta-btn,
.public-viewer--revealed .floor-switch {
  animation: vo-chrome-in 0.3s ease-out 0.12s both;
}
@keyframes vo-chrome-in { from { opacity: 0; } }
@media (prefers-reduced-motion: reduce) {
  .public-viewer--revealed :deep(.glass-dock-container),
  .public-viewer--revealed :deep(.glass-dock-expand-trigger),
  .public-viewer--revealed :deep(.psv-map),
  .public-viewer--revealed .viewer-control-stack,
  .public-viewer--revealed .viewer-contact,
  .public-viewer--revealed .viewer-cta-btn,
  .public-viewer--revealed .floor-switch { animation: none; }
}
/* While the opening screen shows, the Viewora mark draws itself at the
   middle instead (ViewerBrandLoader); the badge fades in once the tour is
   open. It keeps its place, so nothing around it moves. */
.public-viewer--intro .vo-powered { opacity: 0; pointer-events: none; }
/* Short landscape phones: name only. */
@media (max-height: 420px) {
  .vo-powered__by { display: none; }
}
@media (prefers-reduced-motion: reduce) {
  .vo-powered { transition: none; }
}

/* ── Floating CTA button ──────────────────────────────── */
.viewer-cta-btn {
  position: absolute;
  left: 20px;
  left: calc(20px + env(safe-area-inset-left, 0px));
  bottom: var(--viewer-cta-bottom, calc(26px + env(safe-area-inset-bottom, 0px)));
  z-index: 35;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 38px;
  padding: 0 16px;
  border-radius: 8px;
  background: #ffffff;
  color: #0a0b10;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.02em;
  text-decoration: none;
  white-space: nowrap;
  box-shadow: 0 4px 20px rgba(0,0,0,0.35);
  transition: transform 140ms ease, box-shadow 140ms ease, background 140ms ease;
}
.viewer-cta-btn:hover {
  background: rgba(255,255,255,0.92);
  transform: translateY(-1px);
  box-shadow: 0 6px 24px rgba(0,0,0,0.4);
}
.viewer-cta-btn:active { transform: scale(0.97); }
.viewer-cta-fade-enter-active, .viewer-cta-fade-leave-active { transition: opacity 200ms ease, transform 200ms ease; }
.viewer-cta-fade-enter-from, .viewer-cta-fade-leave-to { opacity: 0; transform: translateY(6px); }


/* ── Contact column (left side, mirrors the control stack) ─────────────────
   WhatsApp, then one small round icon per social link. The container owns the
   position (mid-height, or lifted by measureDockLift); the buttons just stack. */
.viewer-contact {
  position: absolute;
  left: 18px;
  left: calc(18px + env(safe-area-inset-left, 0px));
  top: 50%;
  transform: translateY(-50%);
  z-index: 35;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  --soc: 40px;
}
.viewer-contact--dense { gap: 8px; --soc: 36px; }
.viewer-wa-btn {
  position: relative;
  width: 52px;
  height: 52px;
  border-radius: 50%;
  background: #25D366;
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  text-decoration: none;
  box-shadow: 0 4px 24px rgba(37, 211, 102, 0.55), 0 2px 10px rgba(0, 0, 0, 0.35);
  transition: transform 140ms ease, box-shadow 140ms ease;
}
.viewer-wa-btn svg {
  width: 28px;
  height: 28px;
  position: relative;
  z-index: 1;
}
.viewer-wa-btn::after {
  content: '';
  position: absolute;
  inset: -3px;
  border-radius: 50%;
  border: 2px solid rgba(37, 211, 102, 0.7);
  animation: wa-ring 2.4s ease-out infinite;
  pointer-events: none;
}
@keyframes wa-ring {
  0%   { transform: scale(1);   opacity: 0.9; }
  100% { transform: scale(1.75); opacity: 0; }
}
.viewer-wa-btn:hover {
  transform: translateY(-2px);
  box-shadow: 0 8px 32px rgba(37, 211, 102, 0.7), 0 2px 12px rgba(0, 0, 0, 0.4);
}
.viewer-wa-btn:hover::after { animation: none; opacity: 0; }
.viewer-wa-btn:active { transform: scale(0.95); }

/* Social icons: smaller than WhatsApp so the column stays light */
.viewer-social-btn {
  position: relative;
  width: var(--soc);
  height: var(--soc);
  border-radius: 50%;
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  text-decoration: none;
  border: 1.5px solid rgba(255, 255, 255, 0.28);
  box-shadow: 0 3px 14px rgba(0, 0, 0, 0.4);
  transition: transform 140ms ease, box-shadow 140ms ease;
}
.viewer-enquiry-btn { background: #2b2f3a; border: 1px solid rgba(255,255,255,0.18); cursor: pointer; color: #fff; padding: 0; }
.viewer-social-btn svg { width: calc(var(--soc) * 0.5); height: calc(var(--soc) * 0.5); }
.viewer-social-btn:hover { transform: translateY(-2px); box-shadow: 0 6px 20px rgba(0, 0, 0, 0.5); }
.viewer-social-btn:active { transform: scale(0.95); }

/* Tooltip floats to the right of each button */
.viewer-wa-btn[data-tooltip]::before,
.viewer-social-btn[data-tooltip]::before {
  content: attr(data-tooltip);
  position: absolute;
  left: calc(100% + 9px);
  top: 50%;
  transform: translateY(-50%) translateX(-4px);
  background: rgba(10, 11, 16, 0.95);
  border: 1px solid rgba(255, 255, 255, 0.09);
  backdrop-filter: blur(14px);
  color: rgba(255, 255, 255, 0.88);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.02em;
  white-space: nowrap;
  padding: 5px 10px;
  border-radius: 6px;
  pointer-events: none;
  opacity: 0;
  transition: opacity 130ms ease, transform 130ms ease;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.35);
  z-index: 50;
}
.viewer-wa-btn[data-tooltip]:hover::before,
.viewer-social-btn[data-tooltip]:hover::before {
  opacity: 1;
  transform: translateY(-50%) translateX(0);
}
.public-viewer--chrome-hidden .viewer-contact {
  opacity: 0;
  pointer-events: none;
}
/* Map under it (measureDockLift): sit above the map instead of mid-height. */
.public-viewer--wa-lifted .viewer-contact { top: auto; bottom: var(--viewer-wa-bottom); transform: none; }
.wa-btn-enter-active, .wa-btn-leave-active { transition: opacity 200ms ease, transform 200ms ease; }
.wa-btn-enter-from, .wa-btn-leave-to { opacity: 0; transform: translateY(-50%) translateX(-8px); }

@media (max-width: 640px) {
  .viewer-contact {
    left: 10px;
    left: calc(10px + env(safe-area-inset-left, 0px));
    top: auto;
    bottom: calc(200px + env(safe-area-inset-bottom, 0px));
    bottom: var(--viewer-wa-bottom, calc(200px + env(safe-area-inset-bottom, 0px)));
    transform: none;
    gap: 8px;
    --soc: 34px;
  }
  .viewer-contact--dense { gap: 6px; --soc: 32px; }
  .viewer-wa-btn { width: 46px; height: 46px; }
  .viewer-wa-btn svg { width: 24px; height: 24px; }
  .wa-btn-enter-from, .wa-btn-leave-to { transform: translateX(-8px); }
}


/* ── Post-tour modal ──────────────────────────────────────────────────────── */
.post-tour-overlay {
  position: absolute;
  inset: 0;
  z-index: 150;
  background: rgba(4, 5, 10, 0.65);
  backdrop-filter: blur(12px) saturate(1.1);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
}
.post-tour-card {
  position: relative;
  width: 100%;
  max-width: 340px;
  background: rgba(10, 11, 16, 0.98);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 16px;
  padding: 28px 24px 22px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.6), inset 0 1px 0 rgba(255,255,255,0.05);
  text-align: center;
}
.post-tour__close {
  position: absolute;
  top: 12px; right: 12px;
  width: 22px; height: 22px;
  border-radius: 5px;
  background: rgba(255,255,255,0.06);
  border: none; cursor: pointer;
  color: rgba(255,255,255,0.38);
  display: flex; align-items: center; justify-content: center;
  transition: background 120ms, color 120ms;
}
.post-tour__close:hover { background: rgba(255,255,255,0.12); color: rgba(255,255,255,0.82); }
.post-tour__logo {
  max-width: 100px; max-height: 36px;
  object-fit: contain; opacity: 0.88;
}
.post-tour__body { display: flex; flex-direction: column; gap: 5px; }
.post-tour__eyebrow {
  font-size: 9px; font-weight: 700;
  letter-spacing: 0.14em; text-transform: uppercase;
  color: rgba(255,255,255,0.35);
}
.post-tour__title {
  font-size: 18px; font-weight: 700;
  color: rgba(255, 255, 255, 0.93);
  letter-spacing: -0.02em; line-height: 1.25; margin: 0;
}
.post-tour__desc {
  font-size: 12.5px; color: rgba(255,255,255,0.4);
  line-height: 1.6; margin: 0;
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
}
.post-tour__cta {
  display: flex; align-items: center; justify-content: center; gap: 7px;
  width: 100%; height: 44px;
  border-radius: 9px;
  background: #ffffff;
  color: #0a0b10; font-size: 13px; font-weight: 700;
  text-decoration: none; letter-spacing: 0.02em;
  box-shadow: 0 4px 16px rgba(0,0,0,0.25);
  transition: background 140ms ease, transform 140ms ease;
}
.post-tour__cta:hover { background: rgba(255,255,255,0.92); transform: translateY(-1px); }
.post-tour__cta--whatsapp { background: #25D366; color: #fff; }
.post-tour__cta--whatsapp:hover { background: #20bd5a; }
.post-tour__dismiss {
  background: none; border: none; cursor: pointer;
  font-size: 11px; font-weight: 500;
  color: rgba(255,255,255,0.25); letter-spacing: 0.03em;
  transition: color 120ms;
}
.post-tour__dismiss:hover { color: rgba(255,255,255,0.5); }
.post-tour-enter-active { transition: opacity 220ms ease; }
.post-tour-enter-active .post-tour-card { transition: transform 220ms cubic-bezier(0.22,1,0.36,1); }
.post-tour-leave-active  { transition: opacity 180ms ease; }
.post-tour-enter-from    { opacity: 0; }
.post-tour-enter-from .post-tour-card { transform: scale(0.93) translateY(16px); }
.post-tour-leave-to      { opacity: 0; }

@media (max-width: 640px) {
  .viewer-cta-btn {
    left: 12px;
    bottom: var(--viewer-cta-bottom, 88px);
    height: 34px;
    font-size: 11px;
    padding: 0 13px;
  }
  .post-tour-card { padding: 22px 18px 18px; gap: 12px; }
  .post-tour__title { font-size: 17px; }
}

/* ─────────────────────────────────────────────────────────────────────────
   MOBILE PERFORMANCE — strip every backdrop-filter and heavy GPU effect
   ─────────────────────────────────────────────────────────────────────────
   During panorama pan, the WebGL canvas redraws at 60fps. Every element
   with backdrop-filter must re-sample and re-blur that changing canvas
   on EVERY FRAME. With 15+ blur layers, mobile GPUs drop frames continuously.

   On touch devices we replace all backdrop-filter blurs with solid
   semi-transparent backgrounds. Visual quality drops slightly; frame rate
   goes from 20-30fps → 60fps. That trade-off is always correct on mobile.

   Also removes will-change: transform from overlay elements — stacking
   compositor layers exhausts GPU memory on mid-range Android phones.
   ───────────────────────────────────────────────────────────────────────── */
@media (hover: none) and (pointer: coarse) {

  /* NOTE: do NOT add contain:layout to .public-viewer or .vt-canvas —
     contain:layout breaks height:100% resolution from the parent, which
     causes the viewer to be shorter than the screen on Android. */

  /* Control rail buttons */
  .viewer-rail__btn {
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
    background: rgba(8, 10, 16, 0.88) !important;
  }

  /* Scene toast */
  .scene-toast {
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
    background: rgba(8, 10, 16, 0.92) !important;
  }

  /* Overlays */
  .vt-overlay {
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
    background: rgba(8, 10, 16, 0.90) !important;
  }

  /* Share modal */
  .share-overlay {
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
    background: rgba(10, 12, 18, 0.82) !important;
  }

  /* Quality banner */
  .viewer-quality-banner {
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
    background: rgba(7, 10, 16, 0.92) !important;
  }

  /* Post-tour modal */
  .post-tour-overlay {
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
    background: rgba(4, 5, 10, 0.85) !important;
  }

  /* Dock — the heaviest offender: full-width, always visible during pan */
  :global(.dock-glass-superdark) {
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
    background: rgba(10, 12, 18, 0.92) !important;
  }

  /* Hotspot info card */
  :global(.vhs-info__card) {
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
    background: rgba(6, 8, 16, 0.97) !important;
  }

  /* Hotspot hover label */
  :global(.vhs-info__hover-label) {
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
    background: none !important;
  }

  /* Nav hotspot label (if shown) */
  :global(.vhs-nav__label) {
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
    background: rgba(0, 0, 0, 0.7) !important;
  }

  /* PSV tooltip */
  .vt-canvas :deep(.psv-tooltip) {
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
    background: rgba(8, 10, 16, 0.95) !important;
  }

  /* PSV compass */
  .vt-canvas :deep(.psv-compass) {
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
    background: rgba(8, 10, 16, 0.80) !important;
  }

  /* Drop shadows on hotspot icons force per-frame filter recalculation —
     replace with a simpler box-shadow which is compositor-only */
  :global(.vhs-nav) {
    filter: none !important;
  }
  :global(.vhs-nav__icon),
  :global(.psv-hs-icon-img) {
    filter: drop-shadow(0 2px 8px rgba(0, 0, 0, 0.5)) !important;
  /* Remove will-change from overlay elements — too many compositor layers
     exhausts GPU memory on mid-range Android */
  }

  .viewer-control-stack,
  .viewer-cta-btn,
  .viewer-contact,
  .viewer-wa-btn,
  .viewer-social-btn,
  .scene-toast {
    will-change: auto !important;
  }
  /* Ring animation is cheap but adds a repaint layer — disable on touch */
  .viewer-wa-btn::after { animation: none; }
  .viewer-wa-btn[data-tooltip]::before,
  .viewer-social-btn[data-tooltip]::before { backdrop-filter: none !important; }
}

/* ── Interaction Hint Overlay ─────────────────────────────────────────── */
/* .viewer-hint: components/viewer/DragHint.vue */

/* ── Viewer: tier-specific overrides ────────────────────────────────────
   The broad @media block above strips backdrop-filter on ALL touch devices.
   These tier classes apply finer control inside the viewer itself.         */

/* LOW-END: also kill hotspot marker animations and pulse rings */
:global(.device-tier-low) .vt-canvas :deep(.psv-markers) {
  /* Reduce marker complexity — no animations at all */
}
:global(.device-tier-low .vhs-nav__pulse),
:global(.device-tier-low .vhs-info__pin-ring) {
  animation: none !important;
  opacity: 0.4;
}
:global(.device-tier-low .vhs-nav__arrow) {
  box-shadow: none !important;
}

/* MID-RANGE: pulse rings visible but slower/simpler */
:global(.device-tier-mid .vhs-nav__pulse) {
  animation-duration: 3s !important;
}
:global(.device-tier-mid .vhs-info__pin-ring) {
  animation-duration: 3.5s !important;
}

/* Rail group: invisible on desktop (its buttons sit in the rail as before). */
.viewer-rail__group { display: contents; }
.viewer-rail__label { display: none; }

/* Phones: the ⋯ menu, opening to the left of the rail. */
.viewer-more {
  position: absolute;
  right: calc(100% + 10px);
  bottom: 0;
  z-index: 2;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 210px;
  padding: 6px;
  border-radius: 14px;
  background: rgba(12, 14, 22, 0.94);
  border: 1px solid rgba(255, 255, 255, 0.12);
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.4);
}
.viewer-more .viewer-rail__btn {
  width: 100%;
  height: 48px;
  justify-content: flex-start;
  gap: 12px;
  padding: 0 12px;
  border: 0;
  border-radius: 10px;
  /* !important: the phone rule above sets every rail button to a dark slab. */
  background: transparent !important;
  box-shadow: none;
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
  color: rgba(255, 255, 255, 0.86);
  transform: none;
}
.viewer-more .viewer-rail__btn svg { width: 20px; height: 20px; flex-shrink: 0; }
.viewer-more .viewer-rail__btn:active { background: rgba(255, 255, 255, 0.08) !important; }
.viewer-more .viewer-rail__btn:focus-visible { outline: 2px solid #fff; outline-offset: -2px; }
.viewer-more .viewer-rail__btn--active { color: #fff; background: rgba(255, 255, 255, 0.1) !important; }
.viewer-more .viewer-rail__btn::before,
.viewer-more .viewer-rail__btn::after { display: none; }
.viewer-more .viewer-rail__label { display: inline; font-size: 14px; font-weight: 600; letter-spacing: -0.01em; }

/* ── Contact button (more than one way to get in touch) + its menu ── */
.viewer-contact-btn {
  width: 46px; height: 46px;
  display: grid; place-items: center;
  border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  background: rgba(10, 12, 20, 0.82);
  color: #fff;
  cursor: pointer;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.3), 0 8px 18px rgba(0, 0, 0, 0.3);
  transition: background 140ms ease, transform 140ms ease;
}
.viewer-contact-btn svg { width: 22px; height: 22px; }
.viewer-contact-btn:active { transform: scale(0.96); }
.viewer-contact-btn:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
.viewer-contact-btn--open { background: #fff; color: #0b0d12; }
.viewer-contact-menu {
  position: absolute;
  left: calc(100% + 10px);
  top: 50%;
  transform: translateY(-50%);
  z-index: 2;
  display: flex; flex-direction: column; gap: 2px;
  min-width: 220px; max-width: min(280px, calc(100vw - 90px));
  padding: 6px;
  border-radius: 14px;
  background: rgba(12, 14, 22, 0.94);
  border: 1px solid rgba(255, 255, 255, 0.12);
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.4);
}
.viewer-contact-menu__item {
  display: flex; align-items: center; gap: 12px;
  min-height: 48px; padding: 0 10px;
  border: 0; border-radius: 10px; background: transparent;
  color: #fff; text-decoration: none; text-align: left; cursor: pointer;
  font: inherit;
}
.viewer-contact-menu__item:hover, .viewer-contact-menu__item:active { background: rgba(255, 255, 255, 0.08); }
.viewer-contact-menu__item:focus-visible { outline: 2px solid #fff; outline-offset: -2px; }
.viewer-contact-menu__icon {
  width: 30px; height: 30px; flex-shrink: 0;
  display: grid; place-items: center;
  border-radius: 9px;
  background: rgba(255, 255, 255, 0.12);
  color: #fff;
}
.viewer-contact-menu__icon svg { width: 17px; height: 17px; }
.viewer-contact-menu__text {
  display: flex; flex-direction: column; min-width: 0;
  font-size: 14px; font-weight: 600; letter-spacing: -0.01em;
}
.viewer-contact-menu__text small {
  font-size: 11.5px; font-weight: 500; color: rgba(255, 255, 255, 0.62);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  font-variant-numeric: tabular-nums;
}
/* Phones: the contact button sits above the scene strip, so the menu opens upward. */
@media (max-width: 640px) {
  .viewer-contact-btn { width: 44px; height: 44px; border-radius: 13px; }
  .viewer-contact-menu { left: 0; top: auto; bottom: calc(100% + 10px); transform: none; }
}

/* ── Branded sidebar: the controls as one bar in the panel's colours ── */
.public-viewer .viewer-control-stack--bar {
  top: auto;
  right: auto;
  bottom: calc(18px + env(safe-area-inset-bottom, 0px));
  left: 50%;
  transform: translateX(-50%);
  flex-direction: row;
  gap: 2px;
  padding: 5px 12px;
  border-radius: 30px;
  background: var(--bar-bg);
  transition: left 320ms cubic-bezier(0.22, 1, 0.36, 1);
}
:root[data-sidebar-open="left"] .viewer-control-stack--bar { left: calc(50% + var(--sidebar-offset, 280px) / 2); }
:root[data-sidebar-open="right"] .public-viewer .viewer-control-stack--bar { right: auto; left: calc(50% - var(--sidebar-offset, 280px) / 2); }
.viewer-control-stack--bar .viewer-rail { flex-direction: row; gap: 2px; }
.public-viewer--chrome-hidden .viewer-control-stack--bar .viewer-rail { display: none; }
.viewer-control-stack--bar .viewer-rail__btn {
  position: relative;
  width: 48px;
  height: 48px;
  border: 0;
  border-radius: 24px;
  background: none;
  box-shadow: none;
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
  color: var(--bar-ink);
}
.viewer-control-stack--bar .chrome-switch { background: color-mix(in srgb, var(--bar-ink) 40%, transparent); }
.viewer-control-stack--bar .chrome-switch__thumb { background: var(--bar-ink); box-shadow: none; }
.viewer-control-stack--bar .viewer-rail__btn svg { width: 22px; height: 22px; }
.viewer-control-stack--bar .viewer-rail__btn:hover { background: color-mix(in srgb, var(--bar-ink) 14%, transparent); transform: none; }
.viewer-control-stack--bar .viewer-rail .viewer-rail__btn--active { background: var(--bar-accent); color: var(--bar-accent-ink); }
.viewer-control-stack--bar .viewer-rail__btn[data-tooltip]::before { top: auto; right: auto; bottom: calc(100% + 12px); left: 50%; transform: translateX(-50%) translateY(4px); }
.viewer-control-stack--bar .viewer-rail__btn[data-tooltip]:hover::before { transform: translateX(-50%); }

/* ── Branded sidebar: what floats on its side steps clear of it while it's open ── */
:root[data-sidebar-open="left"] .viewer-contact,
:root[data-sidebar-open="left"] .viewer-cta-btn {
  left: calc(var(--sidebar-offset, 256px) + 18px + env(safe-area-inset-left, 0px));
}
:root[data-sidebar-closed="left"] .viewer-cta-btn { left: calc(78px + env(safe-area-inset-left, 0px)); }
:root[data-sidebar-closed="right"] .vo-powered { right: calc(78px + env(safe-area-inset-right, 0px)); }
:root[data-sidebar-open="right"] .viewer-control-stack,
:root[data-sidebar-open="right"] .vo-powered {
  right: calc(var(--sidebar-offset, 256px) + 18px + env(safe-area-inset-right, 0px));
}
:root[data-sidebar-open="left"] .mode-switch,
:root[data-sidebar-open="left"] .version-switch,
:root[data-sidebar-open="left"] .interior-back,
:root[data-sidebar-open="left"] .plot-map-btn,
:root[data-sidebar-open="left"] .venue-map-btn,
:root[data-sidebar-open="left"] .map3d-btn,
:root[data-sidebar-open="left"] .plot-legend {
  left: calc(50% + var(--sidebar-offset, 256px) / 2);
}
:root[data-sidebar-open="right"] .mode-switch,
:root[data-sidebar-open="right"] .version-switch,
:root[data-sidebar-open="right"] .interior-back,
:root[data-sidebar-open="right"] .plot-map-btn,
:root[data-sidebar-open="right"] .venue-map-btn,
:root[data-sidebar-open="right"] .map3d-btn,
:root[data-sidebar-open="right"] .plot-legend {
  left: calc(50% - var(--sidebar-offset, 256px) / 2);
}
</style>
