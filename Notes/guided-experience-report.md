# Guided experiences: overnight report (2026-12-05)

Branch `feature/guided-experience` in **Viewora** (app) and **viewora-backend**.
Nothing was merged to `main` or deployed. No database migration is needed. No paid service was added.

## 1. What already existed (and was kept)

Viewora already had a capable guided-visit system, so this work extends it rather than replacing it.

- **Data.** A visit is a `journeys` row (backend `src/routes/journeys.ts`) holding *steps*, and each step holds *sentences* (lines).
  - A step has a photo, an arrival view and lines.
  - A line can turn the camera (`view`), open an info card (`hotspot_id`), show a pulsing pin (`pin`) or play an Object Spotlight (`spotlight`).
  - Lines are voiced by the free Kokoro TTS worker.
- **Compiling.** `shared/utils/journey.ts` compiles steps into player actions (`walk`, `look`, `say`, `card`, `spot`, `wait`). Owners never set angles or durations; walks between steps follow the tour's own links.
- **Player.** `components/viewer/JourneyPlayer.vue` plays the actions, using a run counter and a `stopped()` guard (no orphaned timers).
  - It already had the start card, a picker when there are several visits, pause and resume mid-sentence, and pausing when the visitor drags.
  - It also had story bars per step, previous/next, Space and arrow keys, edge taps, captions with "lyrics" paging, mute, "continue where you left off" and keeping the screen awake.
- **Highlights.** Object Spotlights (`shared/spotlight/`) already cover outlines (polygons), focus dimming, narration and styles.
- **Editor.** `features/editor/JourneysPanel.vue` already had a step list, live preview, phone framing, a voice picker and a publish switch.
- **Analytics.** `visit_events` and the "Guided visits" dashboard (starts, steps reached, completion, exit step).
- **Video.** `@photo-sphere-viewer/equirectangular-video-adapter` and `video-plugin` were installed but **unused**. There was no 360° video anywhere.

So the biggest gaps against the brief were:
- 360° video (Priority 2, "particularly important").
- Branching / decision points (Priority 4).
- A named stage navigator.
- Validation before publishing.

Those are what this work adds.

## 2. Features added

### 360° video moments (photo → video → photo)
- **Authoring.** The editor's "+ 360° video after this line" uploads an MP4 or WebM to the tour.
  - Before uploading, the browser checks the file. It must be 2:1 (equirectangular) and playable, and its length is read for the running time.
  - The video gets an optional name, e.g. "The consultation".
- **Playback.** After that line, the photo gives way to the video.
  - **Direction.** It opens at the visitor's current yaw, pitch and zoom, using the same field-of-view range as the tour.
  - **Fade-in.** It fades in only once a frame is decoded; until then the photo stays up and the bar says "Loading the video…".
  - **Looking around.** The visitor can look around while it plays, and dragging does not pause the visit.
  - **Controls.** The bar turns into a seek line with "0:42 / 1:30".
  - **Pause and resume.** Pause (button or Space) pauses the video, and Resume carries on from that moment.
  - **The end.** When the clip ends, the photo comes back turned to where the visitor was looking in the video, and the visit carries on.
- **Failure modes, handled plainly:**
  - Sound blocked by the browser: it plays muted, with a "Turn sound on" button.
  - Buffering: "Buffering…".
  - Failed or timed out after 25 s: "The video didn't load, so the visit carries on" for 2.6 s, then the visit carries on. The failure is logged to the console.
  - A missing video never blocks a visit.
- **Clean-up.** Previous/next, choosing a step, ending the visit or leaving the page all close the video. Its PSV viewer, WebGL context, texture and `<video>` are destroyed.
- **Performance.** The video code is in lazy chunks (the adapter chunk is 2.8 kB), so tours without videos download none of it.
- **Security.** Only videos uploaded through Viewora can be saved (the backend checks the URL). The viewer's CSP already allows the media domain.

### Questions at the end of a step (branching)
- **Authoring.** A step can "Ask where to go next": a question with up to 4 answers. Each answer goes to a step of this visit or starts another visit of the tour.
- **Playback.** The visit waits for a tap, with no timer. Keys 1–4 answer. Pause hides the question and Resume asks again.
- **Loops are impossible by construction.** Only a visitor's tap moves on. The checks still warn when an answer replays the same step.
- **Bad answers are dropped.** At compile time, answers that lead nowhere are removed: a deleted step, a step without a photo, or a visit not in this tour. A question left with no answers is not asked.
- **End of a visit.** A finished visit offers up to two of the tour's other visits next to "Watch again".

### Stage navigator
- "Step 2 of 5" is now a button. It opens a list of every step by name, marked done (✓), "Now" or upcoming, and tapping a step goes there. Escape closes it.
- It works the same on phones, where the bar segments are too thin to tap.

### Checks before going live (`shared/utils/journeyCheck.ts`)
- **Errors block switching a visit on.** The editor toast says "Fix one thing first: see the list under the steps." Errors are:
  - No step has a photo.
  - An answer goes to a deleted step or visit.
  - An answer leads nowhere.
  - A question or answer has no wording.
  - A video isn't one of ours.
- **Warnings are only listed.** Warnings are:
  - A step without a photo (it is skipped).
  - A silent step.
  - An info card that was deleted.
  - An answer that replays its own step.
  - Lines without a voice yet ("Generate voice").
  - A step that can't be walked to.
- Each problem names its step, and the step name is a link.

### Reduced motion
With `prefers-reduced-motion`:
- Visit turns and zooms cut instead of animating.
- The slow turn round the room is skipped (the line is still read).
- Walks already crossfaded, and still do.

### Analytics
- **New events:**
  - `video_watch`: the share watched, 0–100, counted once per video per run.
  - `choice_made`: the answer's position.
- **Dashboard.** Per visit, it shows "Video at 2. Furnace: 31 played · typically watched 72%", and a bar per answer with its number of picks.
- **Privacy.** No personal data is recorded: only positions and percentages.

## 3. Bugs found and fixed while testing
- **Space didn't pause the video.** PSV sends every page keydown to its plugins even with `keyboard: false`. Space paused the visit, then the video plugin played the clip again. The plugin's key handler is now unhooked (`videoStage.ts`).
- **The editor would have deleted videos and questions.** Its `normalise()` dropped them when a visit loaded, so the next autosave would have erased them. Caught by the editor screenshot run and fixed.
- **Autosave would have failed.** The backend refused an empty question or answer while it was still being typed. Drafts are now allowed; the app's checks stop an incomplete one from going live.
- **The player crashed on start.** A watcher read `stopAfter` before it was declared ("Cannot access … before initialization"). Fixed by moving the block.
- **Phone overlap.** The question and step list ran under the tour's round buttons on phones. They now keep clear.

## 4. Files

| | App (`Viewora`) | Backend (`viewora-backend`) |
|---|---|---|
| New | `shared/utils/viewerAdapters/videoStage.ts`, `shared/utils/journeyCheck.ts`, `tests/journeyExperience.test.ts`, `Notes/guided-experience-report.md` | – |
| Changed | `components/viewer/JourneyPlayer.vue`, `components/viewer/PsvViewer.vue`, `features/editor/JourneysPanel.vue`, `components/analytics/GuidedVisitInsights.vue`, `shared/utils/journey.ts`, `composables/useVisitEvents.ts` | `src/routes/journeys.ts` (`video`, `choice`, video upload), `src/utils/visitInsights.ts`, `src/routes/analytics.ts`, tests |

### API additions
- **`POST /spaces/:spaceId/journey-videos/upload-url {contentType, fileSize}`**
  - Requires the owner, an active plan, the plan's per-file limit and free storage.
  - Returns a presigned PUT with the exact `ContentLength` signed, so a larger file is refused by R2.
- **`POST /spaces/:spaceId/journey-videos/confirm {key}`**
  - Checks the key belongs to this tour and that the file landed (HEAD).
  - Adds its size to storage use, then returns the public URL.
- **Journey step schema** gained:
  - `sentences[].video {url, title?, duration_ms?, yaw_offset?}`
  - `choice {prompt, options[{id, label, step_id?, journey_id?}]}`

### Database
No change. Steps are JSON, and `visit_events.event` is TEXT.

## 5. Tests run (actual results)
- **App unit tests:** 279 pass, 0 fail, including 11 new ones in `tests/journeyExperience.test.ts`. They cover compile, answer pruning, area guides and the checks.
- **Backend:** 437 pass, 0 fail, including new schema, upload-route and insights tests. `tsc --noEmit` is clean.
- **App typecheck** (`tsc` on `.nuxt/tsconfig.json`): 86 errors before and 86 after, so nothing new.
  - These are the known pre-existing ones. `.vue` files aren't covered by that check; the production build compiles them.
- **Production build** (`nuxi build`): passes.
- **Browser tests** (headless Chrome, software WebGL): local build against the live Gertrude tour, with a test visit added only inside the test proxy. Nothing was saved anywhere.
  - **1280 px**, all as intended:
    1. The video loads, fades in and plays.
    2. Dragging looks around without pausing.
    3. Space pauses, with the time frozen; Space resumes and carries on.
    4. Seeking to the end returns to the photo facing the same way.
    5. The question shows, and answer 1 goes to "Control panel".
    6. The step list shows done / now / next.
    7. The end screen offers the other visit.
    8. No console errors.
  - **360 px (mobile emulation):** the same flow passes on its own.
    - Once, run second in the same browser after the 1280 run, the video timed out.
    - The visit showed the "didn't load" note and carried on as designed.
    - It did not happen again when 360 px, 360 px as desktop, or 1280 px as mobile were run alone. Treat it as a software-rendering artefact, but watch for it on real phones.
- **Editor:**
  - Videos and questions survive loading.
  - The broken answer is flagged, and switching the visit on is refused.
  - Screenshots at 1280 px and 360 px.
- **Dashboard:** checked at 1280 px and 360 px with test numbers, which come from the test proxy, not real data.
- **Not done:**
  - Real iPhone or Android hardware.
  - A real upload to R2 (the upload route is unit-tested, but no file was actually sent to storage).
  - Long-session memory profiling.

## 6. Known limitations
- **`yaw_offset`** is stored but not used yet. It is for videos filmed facing a different way from the photo, and needs an alignment tool in the editor.
- **Playback speed** (1.25×, 1.5×) and **background ambience** are not built.
  - Speed needs the line clock (`lineClock.ts`) and the timed waits to scale together; worth a small follow-up.
- **Multiple languages** are not built.
  - Strings in the player are still inline (as before). The data model has no per-language lines yet.
- **Several camera moves per line** (keyframes with easing and holds) are not built.
  - Each line has one view, and the turn into it is eased (zoom out, turn, zoom in).
  - This was a deliberate choice: the existing "one view per line" model keeps authoring simple, and showed no gap in testing.
- **Animated flow paths, arrows between machines, and stage numbers floating in the scene** were not built. Pins, spotlights and info cards cover most of that need today.
- **AI assistant:** nothing new. "Ask about this" on spotlights already exists, and no paid AI was added.
- **Spatial audio:** not attempted.
- **Videos must be MP4 (H.264) or WebM, 2:1.**
  - Very large 8K files will stutter on phones. Recommend 4K (3840×1920) at about 10–20 Mbps.
- **Deploy the backend first.** The app's new analytics events are refused by an old backend, and an unknown event fails its whole batch.

## 7. How to try it
1. Deploy `viewora-backend` `feature/guided-experience` to a preview or staging Railway service, and the app branch to a Vercel preview pointing at it.
2. In the editor, open **Guided tour**, pick a step, write a line, then use **+ 360° video after this line** to upload a 2:1 MP4.
3. Below the lines, use **+ Ask where to go next**, write the question, and set each answer's **Goes to…**.
4. Look at the list under the steps: red items must be fixed before the visit can be switched on.
5. Press **▶ Play the whole visit** in the editor, or open the tour and start the visit.
6. Try Space, dragging inside the video, the seek line, "Step 2 of 5", and answering with 1–4.

### Demo journey
I did not create one in any real account: that would mean writing to production data. Also, the brief asks not to make claims about a real client.

A process demo needs a tour you own and are cleared to show, for example the Viewora demo house or a test industrial space:
- Steps such as Arrival → Reception → Assessment → Consultation (with a 360° clip) → a question ("Surgery or day treatment?") → Recovery → Discharge.
- Narration that describes the process in general terms.

The test visit used for screenshots is in the test script, not in the product.

## 8. Recommended next steps
1. Review on a Vercel preview with a real 360° clip on a mid-range Android phone and an iPhone.
2. Merge the backend, then the app (in that order, for analytics).
3. Small follow-ups:
   - The video alignment tool (`yaw_offset`), dragging the video to match the photo.
   - Playback speed.
   - Narration for the question ("Where next?") as a voiced line.
4. Later: per-language lines, and a "process path" overlay (an arrowed line drawn between points on the sphere, reusing the spotlight polygon renderer).
