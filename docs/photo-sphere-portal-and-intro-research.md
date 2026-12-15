# Door portals and the opening animation: research

Date: 2026-12-16. Status: **research only**. No feature code has been written yet. The brief is pasted in the session; its text ends partway through the data model.

## 1. What exists today

| Area | What the code does | Where |
|---|---|---|
| Framework | Nuxt 3 (`^3.10`), Vue 3, three `0.179.1` | `package.json` |
| Photo Sphere Viewer | Every package is installed at **5.14.1**. Only `core` and `markers-plugin` are pinned exactly; the rest use `^5.14.1`. | `package.json`, `node_modules/@photo-sphere-viewer/*` |
| Plugins in use | Markers, Overlays, Autorotate, Gyroscope, Stereo, VirtualTour (always last), Map (loaded only when needed), Settings | `shared/utils/viewerAdapters/psvAdapter.ts` |
| Public viewer | `initVirtualTourViewer()`: `dataMode: 'client'`, `positionMode: 'manual'`, `renderMode: '3d'`. The plugin's own floor-arrow clicks go to the host's walk instead. | `psvAdapter.ts` around lines 2068–2450, host `components/viewer/PsvViewer.vue` |
| Editor viewer | Uses Markers only, with no VirtualTour; scenes change through `setPanorama` with a fade | `psvAdapter.ts` `loadScene()`, `features/viewer/panorama/PsvViewer.vue` |
| Panorama format | Equirectangular **tiles** (`SceneSafeTilesAdapter`, or a KTX2 variant when the GPU supports it), with a CDN-resized WebP preview as the base. A `lite` mode exists for Save-Data or slow connections. | `SceneSafeTilesAdapter.ts`, `KtxEquirectangularTilesAdapter.ts` |
| 360° video | A second, lazy-loaded PSV viewer with the video adapter (guided visits) | `shared/utils/viewerAdapters/videoStage.ts` (feature branch) |
| Links and hotspots | `Hotspot` with `type: 'scene_link'`, `targetSceneId`, `linkStyle?: 'interior'`, `points?` (polygon), `corners?`, `view?` ({yaw, pitch, zoom}). Stored in the backend `hotspots` table, with extras in `content` jsonb. | `domain/hotspot/index.ts`, `viewora-backend/src/routes/hotspots.ts` (zod) |
| Room-to-room move | **Already a walk**. `vtWalkToNode()` turns level toward the link, the camera steps forward *inside* the sphere (`walkMotion.ts`), the next room fades in on a sphere centred where the step ends, and you arrive facing the direction from `walkHeading.ts` `planWalk` (back-link → set north → measured → start view). Reduced motion gives a plain crossfade. With phone motion on, the walk aligns the gyroscope instead of moving the camera. | `psvAdapter.ts` `vtWalkToNode`, `walkMotion.ts`, `shared/utils/walkHeading.ts` |
| Preload | `preloadPreview()` puts the next room's WebP preview in the HTTP cache. `prefetchSceneTiles()` fetches its tiles. Both run on `pointerenter`/`touchstart` of nav markers and 1.5 s after each room change. VirtualTour `preload: true` applies only to tours with ≤6 scenes. Tile fetches are throttled to 8 at a time. Three.js `Cache.maxItems` is 3 on touch devices and 8 otherwise. | `psvAdapter.ts` |
| Autorotate | 0.5 rpm. It starts only after **10 minutes idle** (`AUTOROTATE_IDLE_MS`), and only when the tour's `auto_rotate_enabled` is on. | `psvAdapter.ts`, `PsvViewer.vue` |
| Opening | A DOM loading card (`.vt-intro`) covers the viewer until it is ready. **There is no camera movement on load.** "Smart Focus" was removed on purpose on 2026-11-23 (commit `9224c5b`) because it ignored drags. | `PsvViewer.vue` |
| Interruption | A `pointerdown` on the viewer calls `viewer.stopAnimation()` | `PsvViewer.vue` |
| Analytics | PostHog via `$posthog.capture`, with `navVia` recording how a room was reached | `PsvViewer.vue` |
| Tests | node:test-style unit tests in `tests/`; nothing covers PSV transitions. Earlier transition work was checked headless with Playwright and swiftshader. | `tests/` |

## 2. Official APIs that matter (5.14.1, checked in the installed `.d.ts`)

- **`utils.Animation`**: `new utils.Animation({ properties: { k: { start, end } }, duration, delay?, easing?, onTick(props, progress) })`. It behaves like a promise: it resolves `true` when it completes and `false` when cancelled, and it has `.cancel()`.
- **AutorotatePlugin**: `start()`, `stop()`, `toggle()`, `isEnabled()`, `setKeypoints()`, and the options `autostartDelay`, `autostartOnIdle`, `autorotateSpeed`, `autorotatePitch`, `autorotateZoomLvl`.
- **Viewer**: `animate({ yaw, pitch, zoom, speed })`, `rotate()`, `zoom()`, `stopAnimation()`, `setOption('fisheye', n)`, and `setPanorama(pano, { transition: { speed, effect: 'fade' | 'black' | 'white', rotation }, showLoader, position, zoom })`.
- **VirtualTourPlugin**: `setCurrentNode(id, { effect, speed, rotation, showLoader, rotateTo, zoomTo })`, `transitionOptions(toNode, fromNode, fromLink)`, per-node `markers`, `preload`, and `getLinkTooltip`.
- **MarkersPlugin**: `polygon` takes spherical points or `[yaw, pitch][]`, and supports SVG styling, a tooltip, a CSS class, `select-marker` and hover events. `imageLayer` and `elementLayer` (3D) exist but are not needed here.

The official intro demo works like this. It starts in "little planet" (pitch −90°, zoom 0, fisheye 2). On `ready`, one `utils.Animation` carries pitch, yaw, zoom and fisheye to the room's start view, calling `rotate`, `zoom` and `setOption('fisheye')` on each tick. When it finishes, it calls `autorotate.start()`.

## 3. What the brief asks for compared with what is already built

**Feature A: door portals.** About 70% of the brief already works, through `vtWalkToNode`: stop autorotate, align level toward the link, step forward, crossfade, arrive facing the right way, restore interaction, reduced-motion crossfade, and preload on hover. What is missing:

1. **A door-anchored target** in place of a floor arrow. The default state is near-invisible, hover or focus reveals it, and it carries a room label.
2. **An author-set arrival view** (`targetView`). Today the arrival is always computed, and that is the weakest part on real tours (see the walk-transition notes).
3. **Aiming at the door itself**: the turn uses the door's centre yaw, and the step length comes from the door's apparent size, a rough distance cue.
4. **A guard against double activation** at the door marker. The walk does not lock re-entry today.
5. **A "back through the door" link** in the target room. The editor's existing "return arrow" toggle can create it.

**Feature B: opening animation.** Nothing is built, and it conflicts with the 23 Nov decision. It is technically small: one `utils.Animation` plus `AutorotatePlugin.start()`.

## 4. Recommended implementation

### A. Door portal (no new table, no new dependency)

**Data.** Use the existing `scene_link` hotspot with `linkStyle: 'door'`, mapped onto the brief's `DoorPortalLink`:

| Brief | Stored as |
|---|---|
| `sourceSceneId` / `targetSceneId` | hotspot `scene_id` / `targetSceneId` (existing) |
| `anchor` | hotspot `yaw`/`pitch` (existing), set to the door's centre |
| door outline | `corners` (existing: the editor's "Trace the doorway", 4 corners) |
| `targetView` | `view` (existing field, already validated by zod) |
| `appearance.label` | `label` (existing) |
| `transition.type` / `prefetch` | not stored in slice 1. Fixed: walk, prefetch on hover or focus. |
| `maskAsset` | not built (see Rejected alternatives) |
| `reverseLink` | the editor's return-link toggle, which creates an ordinary door link back |

The only backend change is `link_style: z.enum(['interior', 'door'])` in `routes/hotspots.ts`, with a rule that a door must have its 4 traced corners. This writes to an existing table's `content` jsonb, which the user approved on 2026-12-16. No migration is needed.

**Changed during the build:** the editor already had "Trace the doorway" (4 `corners`), and the floor cursor already drew traced doorways with a room-name plate (`floorCursor.ts` `doorwayMarkers`). So a door portal is that traced doorway in a new quiet look, not a new polygon type.

**Viewer.**
- `floorCursor.ts` draws door links as the traced doorway in a **quiet** look: a 1.5 px white edge at 0.3 opacity with no fill, no draw-in animation, no glow and no pulse. The plate is a small `<button>`. There is no floor disc or pin. Door links stay out of the VirtualTour `links` array (no plugin floor arrow), the ground-arrow ring and the floor cursor's aim.
- **Hover, focus or first tap**: the outline and label show, and `preloadPreview` plus `prefetchSceneTiles` start.
- **Touch**: the first tap reveals, the second tap walks. A tap on the label walks straight away.
- **Confirmed activation**: reuse `vtWalkToNode` with `towardYaw` set to the door's centre and `arrive` set to `view` when the author gave one, otherwise to `planWalk`. `stepScale` comes from the door's angular height. The arrival zoom is `view.zoom` when it is set.
- A per-viewer "walking" lock stops a second activation from starting another walk.
- **Fallbacks**: reduced motion, phone motion or `lite` mode get the existing crossfade path. No black frame: the old room stays drawn until the fade ends, as now.
- **Accessibility**: the plate itself is the `<button>` ("Go through to {room}"). Tab reaches it, focus lights the door, and Enter or Space walks through.

**Editor.** In the link panel, a third style next to Floor arrow and See interior: **Door** (shown with `?doors=1`, or when a link is already a door). It uses the existing doorway trace. "Arrive facing → Choose in the next room" saves the door, opens the target room with a bar ("Use this view" / "Cancel"), writes `view` on the door and comes back.

### B. Opening animation (opt-in)

- Add a per-tour setting, **"Opening animation"**, **off by default**, so existing tours keep the 23 Nov behaviour.
- When it is on, it runs once per page load, in the first room, after that room's preview is on screen. The tiles do not need to be in.
- It uses the official pattern: one `utils.Animation` from little planet to the start view over about 2.2–2.5 s, with `inOutCubic` easing.
- It is **cancelled on the first pointerdown, wheel or key** (`anim.cancel()`). The existing pointerdown hook already calls `stopAnimation()`; the hook will cancel this animation too.
- Autorotate starts afterwards **only** when the tour has `auto_rotate_enabled`. Otherwise it keeps the 10-minute idle rule.
- It is skipped for reduced motion, Save-Data and `lite` mode, inside guided visits and aerial-map openings, and when the URL has a deep link (`?scene=`, a shared view).
- Analytics: `intro_played` and `intro_skipped`, with no personal data.
- The next-room preload already waits on `firstRoomSettled`. That wait will also cover the intro, so its tile downloads don't compete with it, as happened in the 2026-11-04 profile.

## 5. Rejected alternatives

- **Swinging-door animation.** It cannot stay aligned with the door's perspective in an equirectangular photo, and the brief itself allows dropping it.
- **Transparent WebP/PNG door masks as `imageLayer`.** These need extra assets per door and an authoring tool. A polygon is enough to make the door clickable.
- **A masked "through the doorway" reveal** (the target room drawn inside the door's shape first). This needs a custom shader or a stencil on PSV's internal scene: more renderer internals than `walkMotion.ts` already patches, and fragile across PSV upgrades. Worth revisiting only once slice 1 has been watched on phones.
- **The `effect: 'black'` threshold.** It produces exactly the black frame the brief forbids. The existing fade over the forward step already reads as going through.
- **Predecoding with `createImageBitmap`.** PSV's adapter loads and decodes its own `Image`, and a bitmap we decode can't be handed to it without forking the tiles adapter. The bitmap would cost memory (about 8 MB for a 2048×1024 preview) and gain nothing. The real saving, the preview being in the HTTP cache, already exists.
- **AI door detection.** No paid AI, and it is not needed for a polygon the author draws in a few clicks.
- **A second viewer, GSAP, Three.js scenes or other viewers.** These are forbidden by the brief and unnecessary.

## 6. Risks

- **Performance.** A polygon marker is an SVG path the Markers plugin reprojects every frame. That is cheap at 1–4 doors per room and would get costly at dozens. The intro animates fisheye, which calls `setOption` on every tick; that is fine on mid-range phones in the official demo, but it should be measured with `perfRecorder` on the vivo test phone.
- **Compatibility.** `walkMotion.ts` patches `renderer.transition` and `__onPositionUpdated`, which are PSV internals checked against 5.14.1. **Recommendation: pin every `@photo-sphere-viewer/*` package to exactly `5.14.1`**. A caret upgrade of one plugin would pass `checkVersion` warnings and could break the walk without anyone noticing.
- **UX.** A near-invisible door is easy to miss on touch screens, where there is no hover. That is a reason to keep a small, quiet label visible on doors at `idleVisibility: 'minimal'` (the default) and offer `hidden` as an option.
- **Product.** The opening animation reverses a decision you made three weeks ago. Hence the opt-in setting.

## 7. Smallest safe vertical slice

1. **Slice A1 (app and backend, behind `?doors=1` until signed off):** the backend enum adds `door`; the viewer draws door polygons with hover and focus reveal, walks to the door, uses the author's arrival view and locks against double activation; the editor gets the Door style with polygon and arrival view. Tests: a unit test for door step scale and arrival choice, plus headless frame checks for no black frame and no jump at the end of the fade. Screenshots at 360 px and 1280 px.
2. **Slice B1:** the opt-in opening animation, cancellable, with skip rules and analytics.

Each slice stops for review before the next.

## 8. As built (2026-12-16)

- **Backend:** `link_style` accepts `'door'`, which needs 4 `corners`. `viewer_options.intro` accepts `'planet'`.
- **App, shared:**
  - `shared/utils/doorPortal.ts`: flag, door centre, step length and the door walk.
  - `shared/utils/introRules.ts`: when the intro plays.
  - `shared/utils/viewerAdapters/introAnimation.ts`: `utils.Animation` little planet → start view; stopped by pointer, wheel, key, a panorama change, or a walk (`stopIntro`).
- **App, viewer:**
  - `floorCursor.ts`: quiet doorway, button plate, and on touch a first tap that lights the door and a second that walks.
  - `psvAdapter.ts`: no plugin arrow for doors, `arriveZoom`, `vtPrefetchScene`.
  - `PsvViewer.vue`: the door walk, and the intro started on ready.
- **App, editor:**
  - Door style, arrival-view pick and the "Opening animation" switch in Tour Settings.
  - The dock and the intro are saved in one request.
- **Unit tests:** `tests/doorPortal.test.ts` and `tests/introRules.test.ts`, plus backend `hotspotContent` and `viewerOptions`.
