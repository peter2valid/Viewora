<template>
  <div v-if="state !== 'idle'" class="jp" :class="{ 'jp--intro': state === 'intro' }" aria-live="polite" @click.stop @pointerdown.stop>
    <!-- Before it starts: one tap (browsers only allow sound after one).
         A small frosted card, like an iPhone sheet: the visit, one main
         button, and an equally easy way out to look around alone. -->
    <div v-if="state === 'intro' && journeys.length > 1" class="jp-intro">
      <p class="jp-intro__eyebrow">Guided visits</p>
      <h2 class="jp-intro__title">What brings you here?</h2>
      <div class="jp-choices">
        <button v-for="(j, i) in journeys" :key="i" type="button" class="jp-choice" @click="leftAt(i) ? continueVisit(i) : start(i)">
          <span class="jp-choice__play" aria-hidden="true">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
          </span>
          <span class="jp-choice__text">
            <span class="jp-choice__title">{{ j.title }}</span>
            <span class="jp-choice__meta">{{ leftAt(i) ? 'Continue where you left off' : `About ${minutesOf(j)} min` }}</span>
          </span>
        </button>
      </div>
      <button type="button" class="jp-btn jp-btn--glass" @click="explore">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/></svg>
        Explore on my own
      </button>
    </div>
    <div v-else-if="state === 'intro'" class="jp-intro">
      <p class="jp-intro__eyebrow">Guided visit · {{ minutesOf(journey) }} min</p>
      <h2 class="jp-intro__title">{{ journey.title }}</h2>
      <p v-if="journey.subtitle" class="jp-intro__sub">{{ journey.subtitle }}</p>
      <div class="jp-intro__actions">
        <template v-if="leftAt(ji)">
          <button type="button" class="jp-btn jp-btn--primary" :title="leftAtLabel(ji)" @click="continueVisit(ji)">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>
            Continue<span class="jp-btn__meta">· step {{ (leftAt(ji)?.chapter ?? 0) + 1 }}</span>
          </button>
          <div class="jp-intro__row">
            <button type="button" class="jp-btn jp-btn--glass" @click="start(ji)">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>
              Start over
            </button>
            <button type="button" class="jp-btn jp-btn--glass" aria-label="Explore on my own" @click="explore">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/></svg>
              Explore
            </button>
          </div>
        </template>
        <template v-else>
          <button type="button" class="jp-btn jp-btn--primary" @click="start(0)">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>
            Start the visit
          </button>
          <button type="button" class="jp-btn jp-btn--glass" @click="explore">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/></svg>
            Explore on my own
          </button>
        </template>
      </div>
    </div>

    <!-- Playing / paused / finished: a slim strip across the bottom, edge to edge.
         Laptop: one row (controls | title + caption | CC, sound, close).
         Phone: title, caption, then the controls. Bars along the top, one per step. -->
    <div v-else class="jp-story" :class="{ 'jp-story--spot': spotOn && !spotHanded, 'jp-story--done': state === 'done' }">
      <div ref="barEl" class="jp-story__body">
        <!-- A step's question: the visit waits for an answer (1–4 on a keyboard). -->
        <div v-if="asking && state === 'playing'" class="jp-ask" role="group" :aria-label="asking.prompt">
          <p class="jp-ask__q">{{ asking.prompt }}</p>
          <div class="jp-ask__opts">
            <button v-for="(o, i) in asking.options" :key="i" type="button" class="jp-ask__opt" @click="answer(i)">
              <span class="jp-ask__key" aria-hidden="true">{{ i + 1 }}</span>{{ o.label }}
            </button>
          </div>
        </div>
        <!-- Every step by name: where you are, what's done, what's next. -->
        <ol v-if="stepsOpen && canListSteps" id="jp-steps" class="jp-steps">
          <li v-for="(c, i) in journey.chapters" :key="i">
            <button
              type="button" class="jp-steps__row" :class="{ 'is-now': i === chapter, 'is-done': i < chapter }"
              :aria-current="i === chapter ? 'step' : undefined" @click="stepsOpen = false; goChapter(i)"
            >
              <span class="jp-steps__n" aria-hidden="true">
                <svg v-if="i < chapter" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>
                <template v-else>{{ i + 1 }}</template>
              </span>
              <span class="jp-steps__title">{{ c.title }}</span>
              <span v-if="i === chapter" class="jp-steps__now">Now</span>
              <span v-else-if="i < chapter" class="jp-sr">done</span>
            </button>
          </li>
        </ol>
        <div class="jp-bars" role="group" aria-label="Steps">
          <button
            v-for="(f, i) in stepFills"
            :key="i"
            type="button"
            class="jp-bars__seg"
            :class="{ 'is-now': i === chapter && state !== 'done' }"
            :aria-label="`Step ${i + 1}: ${journey.chapters[i]?.title || ''}`"
            :aria-current="i === chapter ? 'step' : undefined"
            :disabled="kind !== 'visit' || stopAfter !== null"
            @click="goChapter(i)"
          ><i><b :style="{ transform: `scaleX(${f})` }" /></i></button>
        </div>

        <div class="jp-story__grid">
          <div class="jp-story__text">
            <p class="jp-story__head">
              <button
                v-if="canListSteps" type="button" class="jp-story__eyebrow jp-stepsbtn" :aria-expanded="stepsOpen"
                aria-controls="jp-steps" title="All steps" @click="stepsOpen = !stepsOpen"
              >{{ stepLabel }}<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="stepsOpen ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'"/></svg></button>
              <span v-else class="jp-story__eyebrow">{{ stepLabel }}</span>
              <span class="jp-story__title">{{ videoOn ? (videoTitle || '360° video') : spotTitle || (kind === 'area' || (state === 'done' && stopAfter === null) ? journey.title : journey.chapters[chapter]?.title) }}</span>
            </p>
            <!-- Two lines at a time, like turning a page: both stay up while the
                 voice reads them (what's been said bright, what's still to come
                 dim), and once both are said the next two slide in. Two lines
                 tall, however long the script. Screen readers get the whole line once. -->
            <div v-if="videoOn || videoNote" class="jp-vid" role="group" aria-label="360° video">
              <template v-if="videoNote">
                <p class="jp-caption__inner">{{ videoNote }}</p>
              </template>
              <template v-else-if="videoLoading">
                <p class="jp-caption__inner jp-vid__wait"><span class="jp-vid__spin" aria-hidden="true" />Loading the video…</p>
              </template>
              <template v-else>
                <div class="jp-vid__row">
                  <input
                    class="jp-vid__seek" type="range" min="0" :max="Math.max(1, videoDur)" step="0.1" :value="videoTime"
                    :style="{ '--p': `${videoDur ? (videoTime / videoDur) * 100 : 0}%` }"
                    aria-label="Seek" :aria-valuetext="`${clock(videoTime)} of ${clock(videoDur)}`"
                    @input="seekVideo(($event.target as HTMLInputElement).valueAsNumber)"
                  >
                  <span class="jp-vid__time">{{ clock(videoTime) }} / {{ clock(videoDur) }}</span>
                </div>
                <p class="jp-vid__hint">
                  <template v-if="videoBuffering">Buffering…</template>
                  <template v-else>Drag to look around. The visit carries on when it ends.</template>
                  <button v-if="videoSilent && !muted" type="button" class="jp-vid__sound" @click="unblockSound">Turn sound on</button>
                </p>
              </template>
            </div>
            <div v-else ref="captionBox" class="jp-caption" :class="{ 'jp-caption--off': !captionsOn && state === 'playing', 'jp-caption--lyrics': lyrics }">
              <template v-if="lyrics">
                <div class="jp-lyrics" :style="{ transform: `translateY(${-lyricPage * 1.4}em)` }" aria-hidden="true">
                  <span
                    v-for="(c, i) in chunks" :key="`${caption.length}:${i}`" class="jp-lyric"
                    :class="{ 'is-now': i >= lyricPage && i <= lyricAt, 'is-next': i > lyricAt && i < lyricPage + LYRIC_PAGE }"
                  >{{ c }}</span>
                </div>
                <span class="jp-sr">{{ caption }}</span>
              </template>
              <p v-else class="jp-caption__inner">
                <template v-if="state === 'paused' && pausedByUser">You're looking around. The visit carries on from here when you're ready.</template>
                <template v-else-if="state === 'done' && stopAfter !== null">End of this step.</template>
                <template v-else-if="state === 'done' && kind === 'area'">That's {{ journey.title }}. Pick another area, or look around.</template>
                <template v-else-if="state === 'done' && kind === 'route'">You're here. Look around, or pick another area.</template>
                <template v-else-if="state === 'done'">Thanks for visiting. Look around as long as you like.</template>
                <template v-else-if="captionsOn">{{ caption || ' ' }}</template>
              </p>
            </div>
          </div>

          <div class="jp-story__ctl">
            <template v-if="state === 'done'">
              <button v-if="kind !== 'route'" type="button" class="jp-pill jp-pill--light" @click="goChapter(stopAfter ?? 0, stopAfter !== null)">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>
                Watch again
              </button>
              <button v-for="n in nextVisits" :key="n.i" type="button" class="jp-pill" @click="start(n.i)">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>
                {{ n.title }}
              </button>
              <button type="button" class="jp-pill" @click="explore">Explore on my own</button>
            </template>
            <template v-else>
              <button v-if="journey.chapters.length > 1" type="button" class="jp-round" aria-label="Previous step" title="Previous step (←)" :disabled="chapter === 0" @click="goChapter(chapter - 1, stopAfter !== null)">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 6h2v12H6zM20 6v12L9.5 12z"/></svg>
              </button>
              <button v-if="state === 'paused'" type="button" class="jp-play" :aria-label="pausedByUser ? 'Resume visit' : 'Play'" :title="(pausedByUser ? 'Resume visit' : 'Play') + ' (Space)'" @click="resume">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>
              </button>
              <button v-else type="button" class="jp-play" aria-label="Pause" title="Pause (Space)" @click="pause(false)">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>
              </button>
              <button v-if="journey.chapters.length > 1" type="button" class="jp-round" aria-label="Next step" title="Next step (→)" :disabled="chapter >= journey.chapters.length - 1" @click="goChapter(chapter + 1, stopAfter !== null)">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M16 6h2v12h-2zM4 18V6l10.5 6z"/></svg>
              </button>
            </template>
          </div>

          <div class="jp-story__side">
            <template v-if="state !== 'done'">
              <button type="button" class="jp-round jp-round--cc" :class="{ 'is-on': captionsOn }" :aria-pressed="captionsOn" :aria-label="captionsOn ? 'Hide captions' : 'Show captions'" :title="captionsOn ? 'Hide captions' : 'Show captions'" @click="toggleCaptions">CC</button>
              <button type="button" class="jp-round" :aria-label="muted ? 'Sound on' : 'Sound off'" :title="muted ? 'Sound on' : 'Sound off'" @click="toggleMute">
                <svg v-if="!muted" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5L6 9H2v6h4l5 4zM15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/></svg>
                <svg v-else width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5L6 9H2v6h4l5 4zM22 9l-6 6M16 9l6 6"/></svg>
              </button>
            </template>
            <button type="button" class="jp-round jp-round--x" aria-label="End the visit" title="End the visit" @click="end">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
            </button>
          </div>
        </div>
      </div>
    </div>
    <!-- Tap feedback: a chevron flashes on the side that was tapped. -->
    <div v-if="edgeFlash" :key="edgeFlashKey" class="jp-edge-flash" :class="`jp-edge-flash--${edgeFlash}`" aria-hidden="true">
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path :d="edgeFlash === 'left' ? 'M15 6l-6 6 6 6' : 'M9 6l6 6-6 6'"/></svg>
    </div>
  </div>
</template>

<script setup lang="ts">
// Plays a Journey (shared/utils/journey.ts): walks, turns, cards and
// narration in order, with nobody pressing anything after "Start".
//
// Every action can be run again from its beginning (walk = "be in that room",
// card = "this card open"), so Pause just stops the current action and Resume
// starts it over, except a line of narration, which carries on mid-sentence.
// Dragging the view pauses; Resume carries on from there.
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { deg, journeyMinutes, speakMs, type Journey, type JourneyAction, type JourneyChoice, type JourneyView } from '~/shared/utils/journey'
import { runLine } from '~/shared/utils/lineClock'
import { captionChunks, chunkAt } from '~/shared/utils/captionChunks'
import { screenWake, type ScreenWake } from '~/shared/utils/screenWake'

export interface JourneyApi {
  /** Walk to a scene through the tour's links. Resolves on arrival (or when stopped).
   *  `face`: arrive already facing this (the step's view), zoomed out. */
  walkTo(sceneId: string, stopped: () => boolean, direct?: boolean, face?: { yaw: number; pitch: number } | null): Promise<void>
  /** Straight to a scene (used by Next / Back), facing `view` at its zoom (wide when none). */
  jumpTo(sceneId: string, view?: { yaw: number; pitch: number; zoom?: number }): Promise<void>
  /** Zoom back out to the normal wide view, keeping the direction. No-op when already wide. */
  widen(ms: number): Promise<void>
  look(to: { yaw: number; pitch: number; zoom?: number }, ms: number): Promise<void>
  /** One slow eased turn of the whole room, ending where it started. */
  lookAround(ms: number, stopped: () => boolean): Promise<void>
  stopCamera(): void
  openCard(hotspotId: string): Promise<void>
  closeCard(): void
  /** A pulsing marker at a spot (radians) while a line is read; hidePin takes it away. */
  showPin?(pin: { yaw: number; pitch: number; label?: string }): void
  hidePin?(): void
  /**
   * Opens one of this room's Object Spotlights (its key) with no tap, using
   * `voice` (the visit's own audio element, already allowed to play) for its
   * recording. Resolves once it has closed; stopSpotlight closes it early.
   */
  /** bottomInset: px of the view the visit's bar covers (the spotlight keeps clear of it). */
  /** Resolves when it has closed, with how ('moved': the visitor took the camera). */
  playSpotlight?(key: string, voice: HTMLAudioElement | null, bottomInset?: number, text?: SpotlightTextHooks): Promise<string | undefined>
  stopSpotlight?(): void
  /** Starts downloading a spotlight's recording ahead of playSpotlight. */
  preloadSpotlight?(key: string): void
  /** The element the visitor drags; pressing on it pauses the visit. */
  container(): HTMLElement | null
  /**
   * Plays a 360° video over the photo, facing where the visitor is looking,
   * from `from` seconds. Resolves 'ended' (it closed itself, back on the
   * photo), 'stopped' (stopped() turned true: it stays up, paused, until
   * playVideo again or closeVideo) or 'error' (nothing is left showing).
   */
  playVideo?(url: string, o: {
    from?: number
    muted: boolean
    stopped: () => boolean
    onTime?: (t: number, duration: number) => void
    onBuffering?: (waiting: boolean) => void
    onSoundBlocked?: () => void
    /** It is on screen (faded in over the photo). */
    onShown?: () => void
  }): Promise<'ended' | 'stopped' | 'error'>
  pauseVideo?(): void
  seekVideo?(seconds: number): void
  muteVideo?(muted: boolean): void
  /** Back to the photo (where the visitor was looking in the video). */
  closeVideo?(): Promise<void>
  /**
   * How many px at the bottom of the view the visit's box covers, asked when
   * the camera turns (views are framed in the part above it). null: none.
   */
  setCover?(fn: (() => number) | null): void
}

/**
 * Phones: the spotlight hands its words to the visit's bar instead of opening
 * its own sheet over the view. onText: they start; onProgress: how far the
 * typing has got (used when there's no recording to follow).
 */
export interface SpotlightTextHooks {
  onText(obj: { title: string; label: string; lines: string[] }): void
  onProgress(frac: number): void
}

/**
 * Play something now. The editor's preview: from a step of `journey`, or just
 * that step. The tour: `adhoc` = an area's guide or directions, played
 * straight away (no start card).
 */
export interface JourneyCommand { journey: number; chapter: number; only?: boolean; nonce: number; adhoc?: Journey | null }

/** What visitors do, for the owner's dashboard (visit_events). Never sent from the editor's preview. */
export interface JourneyTrack { event: 'visit_start' | 'step_reached' | 'visit_complete' | 'visit_exit' | 'area_complete' | 'route_arrive' | 'video_watch' | 'choice_made'; journeyId?: string; sceneId?: string; step?: number; value?: number }

const props = defineProps<{
  journeys: Journey[]
  api: JourneyApi
  /** Editor preview: no start card; it waits for `command`. */
  preview?: boolean
  command?: JourneyCommand | null
}>()
const emit = defineEmits<{ (e: 'end'): void; (e: 'explore'): void; (e: 'state', s: string): void; (e: 'chapter', i: number): void; (e: 'track', t: JourneyTrack): void }>()

const state = ref<'idle' | 'intro' | 'playing' | 'paused' | 'done'>(props.preview ? 'idle' : 'intro')
const ji = ref(0)
/** An area's guide or directions, played instead of a visit until the next Start. */
const adhoc = ref<Journey | null>(null)
const journey = computed<Journey>(() => adhoc.value ?? props.journeys[ji.value] ?? props.journeys[0]!)
const kind = computed(() => journey.value.kind ?? 'visit')
const stepLabel = computed(() => {
  const finished = state.value === 'done' && stopAfter.value === null
  if (kind.value === 'area') return finished ? 'Area guide · done' : 'Area guide'
  if (kind.value === 'route') return finished ? 'Arrived' : `Directions · ${chapter.value + 1} of ${journey.value.chapters.length}`
  return finished ? 'Visit complete' : `Step ${chapter.value + 1} of ${journey.value.chapters.length}`
})
/** Set when only one step is being played (editor "Play this step"). */
const stopAfter = ref<number | null>(null)
/** The list of every step (opened from "Step 2 of 5"): visits with 2+ steps, while one is under way. */
const stepsOpen = ref(false)
const canListSteps = computed(() => kind.value === 'visit' && stopAfter.value === null
  && journey.value.chapters.length > 1 && (state.value === 'playing' || state.value === 'paused'))
watch(canListSteps, (v) => { if (!v) stepsOpen.value = false })
const chapter = ref(0)
const action = ref(0)
const caption = ref('')
const muted = ref(false)
const pausedByUser = ref(false)
/** A spotlight is playing as part of the visit: the bar folds down to its controls. */
const spotOn = ref(false)
/** Phones: the spotlight's words play in this bar (its title and lines), not in a sheet of its own. */
const spotHanded = ref(false)
const spotTitle = ref('')
/** The spotlight's own sheet is for wider screens; under this the bar has the words (runSpotlight's SHEET_MAX_W). */
const HAND_OVER_W = 640
const barEl = ref<HTMLElement | null>(null)
/** How much of the view's bottom the bar covers, plus a little air (read once, before the effect). */
function barInset(): number {
  const bar = barEl.value
  const view = props.api.container()
  if (!bar || !view) return 0
  const b = bar.getBoundingClientRect(), v = view.getBoundingClientRect()
  return Math.max(0, Math.round(v.bottom - b.top + 12))
}
const minutesOf = (j: Journey) => journeyMinutes(j)

// ── Progress: one segment per line of the step on screen ──────────────────
// Like a status clip: the line being said fills its segment as the voice goes,
// lines already said are full, and the next step starts a fresh set.
/** How far the line being said has got (0–1). */
const lineFrac = ref(0)
// A spotlight counts as a line too: it gets its own segment, filled as it reads.
// So does a video: its segment fills as it plays.
const speaks = (a: JourneyAction | undefined) => !!a && (('say' in a && !!a.say) || 'spot' in a || 'video' in a)
/** Where each segment's line sits in this step's actions. */
const segAt = computed<number[]>(() => {
  const acts = journey.value.chapters[chapter.value]?.actions ?? []
  const idx = acts.map((a, i) => (speaks(a) ? i : -1)).filter(i => i >= 0)
  return idx.length ? idx : [Math.max(0, acts.length - 1)] // a quiet step: one segment
})
/** The line on screen (or coming up next); past the end once the step is done. */
const lineNow = computed(() => {
  if (state.value === 'done') return segAt.value.length
  const n = segAt.value.findIndex(i => i >= action.value)
  return n < 0 ? segAt.value.length - 1 : n
})
const segFills = computed<number[]>(() => {
  const acts = journey.value.chapters[chapter.value]?.actions ?? []
  const idx = segAt.value
  if (state.value === 'done') return idx.map(() => 1)
  return idx.map((i) => {
    if (action.value > i) return 1
    if (action.value < i) return 0
    return speaks(acts[i]) ? Math.min(1, Math.max(0, lineFrac.value)) : 0
  })
})
watch(chapter, (i) => emit('chapter', i))

/**
 * Lyrics-style captions (captionChunks.ts): the line is cut into pieces that
 * fit one caption line at the box's width; the one being said follows the
 * voice (lineFrac).
 */
const captionBox = ref<HTMLElement | null>(null)
const maxChars = ref(60)
function measureCaption() {
  const box = captionBox.value
  if (!box || !box.clientWidth) return
  const fs = parseFloat(getComputedStyle(box).fontSize) || 16
  maxChars.value = Math.max(16, Math.min(80, Math.floor(box.clientWidth / (fs * 0.55))))
}
const chunks = computed(() => captionChunks(caption.value, maxChars.value))
const lyrics = computed(() => captionsOn.value && chunks.value.length > 1
  && (state.value === 'playing' || (state.value === 'paused' && !pausedByUser.value)))
const lyricAt = computed(() => chunkAt(chunks.value, lineFrac.value))
/** Lines shown together; the caption turns to the next ones only when all of them are said (slow readers keep up). */
const LYRIC_PAGE = 2
/** The first line of the pair on screen. */
const lyricPage = computed(() => Math.floor(lyricAt.value / LYRIC_PAGE) * LYRIC_PAGE)
onMounted(() => window.addEventListener('resize', measureCaption))
onBeforeUnmount(() => window.removeEventListener('resize', measureCaption))

/** One bar per step (the story bars): done steps full, the current one filling line by line. */
const stepFills = computed<number[]>(() => journey.value.chapters.map((_, i) => {
  if (state.value === 'done' && stopAfter.value === null) return 1
  if (i < chapter.value) return 1
  if (i > chapter.value) return 0
  const f = segFills.value
  return f.length ? f.reduce((a, b) => a + b, 0) / f.length : 0
}))

/** Space pauses / resumes, ← → change step, like a video player. Not while typing. */
function onKey(e: KeyboardEvent) {
  if (state.value !== 'playing' && state.value !== 'paused') return
  const t = e.target as HTMLElement | null
  if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return
  if (e.key === 'Escape' && stepsOpen.value) { stepsOpen.value = false; return }
  // A question is up: 1–4 pick an answer.
  if (asking.value && /^[1-4]$/.test(e.key)) {
    const i = Number(e.key) - 1
    if (asking.value.options[i]) { e.preventDefault(); answer(i) }
    return
  }
  if (e.code === 'Space' && !(t && t.tagName === 'BUTTON')) {
    e.preventDefault()
    if (state.value === 'paused') resume()
    else pause(false)
  } else if (e.key === 'ArrowRight' && chapter.value < journey.value.chapters.length - 1) {
    void goChapter(chapter.value + 1, stopAfter.value !== null)
  } else if (e.key === 'ArrowLeft' && chapter.value > 0) {
    void goChapter(chapter.value - 1, stopAfter.value !== null)
  }
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))

// ── Analytics: a visit's start, each step reached, and how it ended ────────
// One "run" per Start / area / directions; Watch again starts a new one.
let tracked: { journey: Journey; at: number; steps: Set<number>; ended: boolean } | null = null
function track(t: JourneyTrack) { if (!props.preview) emit('track', t) }
function beginTracking() {
  tracked = { journey: journey.value, at: Date.now(), steps: new Set(), ended: false }
  if (kind.value === 'visit' && journey.value.id) track({ event: 'visit_start', journeyId: journey.value.id })
}
function trackStep(i: number) {
  const t = tracked
  if (!t || t.journey !== journey.value || t.steps.has(i) || stopAfter.value !== null) return
  t.steps.add(i)
  if (kind.value === 'visit' && t.journey.id) track({ event: 'step_reached', journeyId: t.journey.id, step: i })
}
function trackEnd(finished: boolean) {
  const t = tracked
  if (!t || t.ended || t.journey !== journey.value) return
  t.ended = true
  const j = t.journey
  if (j.kind === 'area' && finished && j.sceneId) track({ event: 'area_complete', sceneId: j.sceneId })
  else if (j.kind === 'route' && finished && j.sceneId) track({ event: 'route_arrive', sceneId: j.sceneId })
  else if ((j.kind ?? 'visit') === 'visit' && j.id) {
    if (finished) track({ event: 'visit_complete', journeyId: j.id, value: Date.now() - t.at })
    else track({ event: 'visit_exit', journeyId: j.id, step: Math.max(0, ...t.steps) })
  }
}

/** Each run gets a number; anything from an older run sees it is stopped. */
let run = 0

function setState(s: typeof state.value) {
  state.value = s
  emit('state', s)
}

// ── Narration ──────────────────────────────────────────────────────────────
// Each line plays its own recording (made once by the TTS worker, served from
// R2) through one <audio> element. The clip is the clock: the visit moves on
// when it ends, and Pause/Resume pick it up mid-sentence. A line without a
// recording shows its caption for a reading time.
let clip: HTMLAudioElement | null = null
let unlocked = false
// A moment of silence, played on the visitor's first tap so iOS lets this
// element play later lines by itself (Safari only allows sound after a tap).
const SILENCE = 'data:audio/wav;base64,UklGRkQDAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YSADAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA=='
function unlockAudio() {
  // Once is enough, and never over a line that's loaded (e.g. paused mid-sentence).
  if (!clip || unlocked || (clip.getAttribute('src') && clip.getAttribute('src') !== SILENCE)) return
  unlocked = true
  try {
    clip.src = SILENCE
    const p = clip.play()
    // Only a refusal means "still locked". AbortError just means the first line
    // took over the element before the silence finished, which is fine.
    if (p) p.catch((e: any) => { if (e?.name === 'NotAllowedError') unlocked = false })
  } catch { unlocked = false }
}

/** Where a paused line got to, so Resume carries on mid-sentence. */
let resumeAt: { key: string; at: number } | null = null
const lineKey = () => `${ji.value}:${chapter.value}:${action.value}`

async function say(text: string, stopped: () => boolean, audio?: string, ms?: number): Promise<void> {
  lineFrac.value = 0
  caption.value = text
  const key = lineKey()
  const from = resumeAt?.key === key ? resumeAt.at : 0
  resumeAt = null
  let use: HTMLAudioElement | null = null
  if (audio && clip) {
    if (clip.getAttribute('src') !== audio) clip.src = audio
    clip.muted = muted.value
    use = clip
  }
  preloadAhead()
  const r = await runLine({
    clip: use, ms: ms ?? speakMs(text), from, stopped,
    onProgress: (at, of) => { if (!stopped()) lineFrac.value = of > 0 ? at / of : 0 },
  })
  if (!r.finished) resumeAt = { key, at: r.at }
}

// Fetch the next couple of recordings ahead of time (they're cached for good).
const preloaded = new Map<string, HTMLAudioElement>()
function preloadAhead() {
  if (typeof Audio === 'undefined') return
  const want: string[] = []
  const chapters = journey.value.chapters
  for (let c = chapter.value, a = action.value + 1; c < chapters.length && want.length < 2; c++, a = 0) {
    for (const act of chapters[c]!.actions.slice(a)) {
      if ('audio' in act && act.audio) want.push(act.audio)
      if (want.length >= 2) break
    }
  }
  for (const url of want) {
    if (preloaded.has(url)) continue
    const el = new Audio()
    el.preload = 'auto'
    el.src = url
    preloaded.set(url, el)
  }
  while (preloaded.size > 4) {
    const [url, el] = preloaded.entries().next().value!
    el.removeAttribute('src')
    preloaded.delete(url)
  }
}

const CAPTIONS_KEY = 'viewora:journey-captions'
const captionsOn = ref(true)
// Re-measure the caption whenever its text or visibility changes (declared here, after captionsOn).
watch([caption, state, captionsOn], () => { void nextTick(measureCaption) })
function toggleCaptions() {
  captionsOn.value = !captionsOn.value
  try { localStorage.setItem(CAPTIONS_KEY, captionsOn.value ? '1' : '0') } catch { /* private mode */ }
}

const sleep = (ms: number, stopped: () => boolean) => new Promise<void>((resolve) => {
  const end = Date.now() + ms
  const t = setInterval(() => { if (stopped() || Date.now() >= end) { clearInterval(t); resolve() } }, 50)
})

const view = (v: JourneyView) => ({ yaw: deg(v.yaw), pitch: deg(v.pitch ?? 0), ...(v.zoom != null ? { zoom: v.zoom } : {}) })

// ── Running ────────────────────────────────────────────────────────────────
async function exec(a: JourneyAction, stopped: () => boolean) {
  if ('walk' in a) {
    props.api.closeCard()
    if (!a.say) caption.value = '' // last line is done; don't leave it up while walking
    // Step back from a close-up before moving on, like looking up before walking.
    await props.api.widen(800)
    if (stopped()) return
    await Promise.all([
      props.api.walkTo(a.walk, stopped, a.direct, a.face ? { yaw: view(a.face).yaw, pitch: view(a.face).pitch } : null),
      a.say ? say(a.say, stopped) : Promise.resolve(),
    ])
    // Turn to what this step is about, then lean in when it was set zoomed.
    if (a.face && !stopped()) {
      const f = view(a.face)
      await props.api.look({ yaw: f.yaw, pitch: f.pitch }, 900)
      if (f.zoom && !stopped()) await props.api.look(f, 1100)
    }
  } else if ('look' in a) {
    const v = view(a.look)
    if (a.reframe) {
      // Zoom out, turn, zoom in: the same move as between steps, within one photo.
      await props.api.widen(700)
      if (!stopped()) await props.api.look({ yaw: v.yaw, pitch: v.pitch }, a.ms ?? 1000)
      if (v.zoom && !stopped()) await props.api.look(v, 1000)
    } else {
      await props.api.look(v, a.ms ?? 1500)
    }
  } else if ('around' in a) {
    await Promise.all([
      props.api.lookAround(a.around, stopped),
      a.say ? say(a.say, stopped) : Promise.resolve(),
    ])
  } else if ('card' in a) {
    await props.api.openCard(a.card)
    if (a.say) await say(a.say, stopped, a.audio, a.ms)
    else await sleep(a.hold ?? 4000, stopped)
    if (!stopped()) {
      props.api.closeCard()
      await sleep(900, stopped) // let the camera settle back before moving on
    }
  } else if ('spot' in a) {
    props.api.preloadSpotlight?.(a.spot) // downloads while the line is said and the camera turns
    if (a.say) await say(a.say, stopped, a.audio, a.ms)
    if (stopped() || !props.api.playSpotlight) return
    caption.value = ''
    lineFrac.value = 0
    // Wider screens: the bar folds to its controls (the spotlight's own panel
    // has the words). Phones: the words play here instead, as captions under
    // the object's title, so nothing covers the view above the bar.
    // Either way the spotlight is told how much of the view the bar covers.
    const view = props.api.container()
    spotHanded.value = !!view && view.clientWidth > 0 && view.clientWidth < HAND_OVER_W
    spotOn.value = true
    await nextTick()
    const inset = barInset()
    // Its recording plays through the visit's own element (sound is allowed on
    // it), so the segment fills from that clip as the spotlight reads.
    const el = clip
    const voiced = () => !!el && el.duration > 0
    const tick = () => { if (voiced() && !stopped()) lineFrac.value = Math.min(1, el!.currentTime / el!.duration) }
    el?.addEventListener('timeupdate', tick)
    if (el) el.muted = muted.value
    const text: SpotlightTextHooks | undefined = spotHanded.value
      ? {
          onText: (o) => {
            if (stopped()) return
            spotTitle.value = o.title
            caption.value = o.lines.join(' ') || o.title
            lineFrac.value = 0
          },
          onProgress: (f) => { if (!voiced() && !stopped()) lineFrac.value = f },
        }
      : undefined
    let why: string | undefined
    try { why = await props.api.playSpotlight(a.spot, el, inset, text) }
    finally {
      el?.removeEventListener('timeupdate', tick)
      spotOn.value = false
      spotHanded.value = false
      spotTitle.value = ''
      caption.value = ''
    }
    // Dragged the view away: the visitor is looking around, so the visit waits
    // (the spotlight plays again on Resume).
    if (why === 'moved' && !stopped()) { pause(true); return }
    if (!stopped()) await sleep(500, stopped) // a breath before the visit carries on
  } else if ('video' in a) {
    await playVideo(a, stopped)
  } else if ('say' in a) {
    if (a.pin) props.api.showPin?.({ yaw: deg(a.pin.yaw), pitch: deg(a.pin.pitch), label: a.pin.label })
    await say(a.say, stopped, a.audio, a.ms)
    if (a.pin && !stopped()) props.api.hidePin?.()
  } else if ('wait' in a) {
    await sleep(a.wait, stopped)
  }
}

async function play() {
  const me = ++run
  const stopped = () => me !== run
  setState('playing')
  pausedByUser.value = false
  while (!stopped()) {
    const c = journey.value.chapters[chapter.value]
    if (!c) break
    trackStep(chapter.value)
    const a = c.actions[action.value]
    if (!a) {
      // The step asks where to go next: wait for an answer (it moves the visit itself).
      if (c.choice && stopAfter.value === null && !adhoc.value) { await ask(c.choice, stopped); return }
      if (stopAfter.value === chapter.value) break
      if (chapter.value >= journey.value.chapters.length - 1) break
      chapter.value++
      action.value = 0
      continue
    }
    try { await exec(a, stopped) } catch { /* a failed step shouldn't end the visit */ }
    if (stopped()) return
    action.value++
    lineFrac.value = 0
  }
  if (stopped()) return
  caption.value = ''
  if (stopAfter.value === null) trackEnd(true)
  setState('done')
}

// ── 360° video (photo → video → photo) ──────────────────────────────────────
// The photo gives way to the video facing the same way (the tour's
// playVideo), the bar turns into its controls, and the visit carries on when
// it ends. Pause pauses it (it stays up); Resume plays on from that moment.
// Anything that moves the visit elsewhere closes it (leaveVideo).
const videoOn = ref(false)
const videoLoading = ref(false)
const videoBuffering = ref(false)
/** Playing without sound because the browser wanted a tap first. */
const videoSilent = ref(false)
const videoTitle = ref('')
const videoTime = ref(0)
const videoDur = ref(0)
/** A short honest note in place of the controls (it didn't load). */
const videoNote = ref('')
/** Furthest point reached in the video on screen (0–1), for the owner's dashboard. */
let videoBest = 0
function clock(sec: number) {
  const t = Math.max(0, Math.floor(sec || 0))
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`
}
async function playVideo(a: Extract<JourneyAction, { video: string }>, stopped: () => boolean) {
  if (!props.api.playVideo) return
  props.api.closeCard()
  caption.value = ''
  const key = lineKey()
  const from = resumeAt?.key === key ? resumeAt.at : undefined
  resumeAt = null
  if (from === undefined) videoBest = 0
  videoTitle.value = a.title ?? ''
  videoOn.value = true
  videoNote.value = ''
  videoLoading.value = from === undefined
  videoBuffering.value = false
  if (from === undefined) { videoTime.value = 0; videoDur.value = (a.ms ?? 0) / 1000 }
  lineFrac.value = videoDur.value ? videoTime.value / videoDur.value : 0
  const why = await props.api.playVideo(a.video, {
    from,
    muted: muted.value,
    stopped,
    onShown: () => { if (!stopped()) videoLoading.value = false },
    onTime: (t, d) => {
      if (stopped()) return
      videoTime.value = t
      if (d > 0) { videoDur.value = d; lineFrac.value = Math.min(1, t / d); videoBest = Math.max(videoBest, t / d) }
    },
    onBuffering: (w) => { if (!stopped()) videoBuffering.value = w },
    onSoundBlocked: () => { videoSilent.value = true },
  })
  videoLoading.value = false
  if (why === 'stopped') {
    // Paused (or left): Resume plays on from here.
    resumeAt = { key, at: videoTime.value }
    return
  }
  trackVideo(why === 'ended' ? 1 : videoBest)
  videoOn.value = false
  videoSilent.value = false
  if (why === 'error' && !stopped()) {
    videoNote.value = 'The video didn’t load, so the visit carries on.'
    await sleep(2600, stopped)
    videoNote.value = ''
  }
}
/** Closes the video wherever the visit goes next. */
async function leaveVideo() {
  if (videoOn.value) trackVideo(videoBest)
  videoOn.value = false
  videoLoading.value = false
  videoSilent.value = false
  videoNote.value = ''
  await props.api.closeVideo?.()
}
function seekVideo(t: number) {
  if (!Number.isFinite(t)) return
  videoTime.value = t
  if (videoDur.value) lineFrac.value = Math.min(1, t / videoDur.value)
  props.api.seekVideo?.(t)
  // Paused: Resume plays on from the new moment.
  if (state.value === 'paused' && resumeAt) resumeAt = { ...resumeAt, at: t }
}
/** The browser allowed the video only silently: a tap is what it was waiting for. */
function unblockSound() {
  videoSilent.value = false
  props.api.muteVideo?.(false)
}
let videoTracked = ''
function trackVideo(share: number) {
  const t = tracked
  if (!t || t.journey !== journey.value || kind.value !== 'visit' || !t.journey.id) return
  const k = `${chapter.value}:${action.value}:${t.at}`
  if (videoTracked === k) return // once per video per run
  videoTracked = k
  track({ event: 'video_watch', journeyId: t.journey.id, step: chapter.value, value: Math.round(Math.min(1, Math.max(0, share)) * 100) })
}

// ── A step's question ──────────────────────────────────────────────────────
// Asked once the step's lines are done. The visit waits (no timer): an answer
// goes to a step of this visit or starts another visit. Pause hides it and
// Resume asks again. Only a tap moves on, so answers can't loop by themselves.
const asking = ref<JourneyChoice | null>(null)
function ask(c: JourneyChoice, stopped: () => boolean): Promise<void> {
  caption.value = ''
  lineFrac.value = 0
  asking.value = c
  return new Promise((resolve) => {
    const t = setInterval(() => { if (stopped() || !asking.value) { clearInterval(t); resolve() } }, 100)
  })
}
function answer(i: number) {
  const c = asking.value
  const o = c?.options[i]
  if (!c || !o) return
  asking.value = null
  const j = journey.value
  if (j.id && kind.value === 'visit') track({ event: 'choice_made', journeyId: j.id, step: chapter.value, value: i })
  if (o.journey) {
    const at = props.journeys.findIndex(x => x.id === o.journey)
    if (at >= 0) {
      // Chosen at the visit's last step: it was seen to the end.
      if (chapter.value >= j.chapters.length - 1) trackEnd(true)
      start(at)
      return
    }
  }
  if (o.chapter != null && j.chapters[o.chapter]) void goChapter(o.chapter)
}
/** Visits to offer once this one is over: the tour's others, at most two. */
const nextVisits = computed(() => {
  if (kind.value !== 'visit' || adhoc.value || stopAfter.value !== null) return []
  return props.journeys.map((j, i) => ({ i, title: j.title, id: j.id }))
    .filter(n => n.i !== ji.value && (n.id ? n.id !== journey.value.id : true))
    .slice(0, 2)
})

function halt() {
  run++
  asking.value = null
  props.api.pauseVideo?.()
  clip?.pause()
  props.api.stopSpotlight?.()
  props.api.stopCamera()
}

function start(i: number) {
  unlockAudio()
  trackEnd(false)
  adhoc.value = null
  ji.value = i
  stopAfter.value = null
  beginTracking()
  void goChapter(0) // straight to the first step, facing its view
}

// ── Continue where you left off ────────────────────────────────────────────
// Where a visit was left (step + line), kept for this browser session, so the
// visit's intro can offer to carry on from there instead of the first step.
type LeftAt = { chapter: number; line: number }
const LEFT_KEY = 'vw-visit-left:'
const leftKey = (j: Journey | undefined) => (j ? LEFT_KEY + (j.id || j.title) : '')
const leftTick = ref(0) // re-reads storage after a save or clear
function leftAt(i: number): LeftAt | null {
  void leftTick.value
  const j = props.journeys[i]
  if (!j || props.preview) return null
  try {
    const v = JSON.parse(sessionStorage.getItem(leftKey(j)) || 'null') as LeftAt | null
    if (!v || !j.chapters[v.chapter] || (v.chapter === 0 && v.line === 0)) return null
    return v
  } catch { return null }
}
function leftAtLabel(i: number) {
  const v = leftAt(i)!
  const j = props.journeys[i]!
  const c = j.chapters[v.chapter]!
  const lines = c.actions.filter(speaks).length || 1
  return `Step ${v.chapter + 1}: ${c.title} · line ${Math.min(v.line, lines - 1) + 1} of ${lines}`
}
function saveLeftAt(v: LeftAt | null) {
  if (props.preview || adhoc.value || kind.value !== 'visit') return
  try {
    if (v) sessionStorage.setItem(leftKey(journey.value), JSON.stringify(v))
    else sessionStorage.removeItem(leftKey(journey.value))
  } catch { /* private mode: nothing to offer later */ }
  leftTick.value++
}
// Kept up to date as the visit goes (not "Play this step" from the editor).
watch([chapter, lineNow, state], () => {
  if (stopAfter.value !== null) return
  if (state.value === 'done') saveLeftAt(null) // finished: the next one starts fresh
  else if (state.value === 'playing' || state.value === 'paused') saveLeftAt({ chapter: chapter.value, line: lineNow.value })
})

/** "Continue where you left off": the step's photo, then that line, said again from its start. */
async function continueVisit(i: number) {
  const v = leftAt(i)
  if (!v) return start(i)
  unlockAudio()
  trackEnd(false)
  adhoc.value = null
  ji.value = i
  stopAfter.value = null
  beginTracking()
  if (v.line === 0) return goChapter(v.chapter)
  const c = journey.value.chapters[v.chapter]!
  halt()
  resumeAt = null
  props.api.closeCard()
  props.api.hidePin?.()
  void leaveVideo()
  chapter.value = v.chapter
  action.value = 0
  lineFrac.value = 0
  caption.value = ''
  setState('playing')
  const me = run
  await nextTick() // the box is on screen before the camera turns (views are framed above it)
  await props.api.jumpTo(c.scene, c.view ? view(c.view) : undefined)
  if (me === run) void goLine(Math.min(v.line, segAt.value.length - 1))
}

function pause(byUser: boolean) {
  if (state.value !== 'playing') return
  halt()
  pausedByUser.value = byUser
  setState('paused')
}

function resume() {
  if (state.value !== 'paused') return
  unlockAudio()
  void play() // the interrupted action starts over; a line picks up where it stopped
}

async function goChapter(i: number, only = false) {
  const c = journey.value.chapters[i]
  if (!c) return
  if (state.value === 'done' && i === 0 && !only) beginTracking() // Watch again
  unlockAudio() // Next, Back, Watch again: all taps
  halt()
  resumeAt = null
  stopAfter.value = only ? i : null
  props.api.closeCard()
  props.api.hidePin?.()
  void leaveVideo()
  lineFrac.value = 0
  chapter.value = i
  action.value = 0
  caption.value = ''
  setState('playing')
  const me = run
  await nextTick() // the box is on screen before the camera turns (views are framed above it)
  await props.api.jumpTo(c.scene, c.view ? view(c.view) : undefined)
  if (me === run) void play()
}

/**
 * ‹ / ›: play line n of this step. The camera first turns to where that line
 * is said (its own turn, or the last one before it), then the visit carries
 * on from there as usual.
 */
async function goLine(n: number) {
  const c = journey.value.chapters[chapter.value]
  const idx = segAt.value
  if (!c || n < 0 || n >= idx.length) return
  if (n === 0) return goChapter(chapter.value, stopAfter.value !== null) // from the top of the step
  unlockAudio()
  halt()
  resumeAt = null
  props.api.closeCard()
  props.api.hidePin?.()
  void leaveVideo()
  const start = idx[n - 1]! + 1 // right after the line before: includes this line's own turn
  action.value = start
  lineFrac.value = 0
  caption.value = ''
  setState('playing')
  const me = run
  const first = c.actions[start]
  // A turn, an info card or a spotlight moves the camera itself; otherwise face where the line is said.
  if (!(first && ('look' in first || 'card' in first || 'spot' in first))) {
    let face: JourneyView | undefined = c.view
    for (let i = start - 1; i >= 0; i--) {
      const a = c.actions[i]!
      if ('look' in a) { face = a.look; break }
      if ('walk' in a && a.face) { face = a.face; break }
    }
    if (face) await props.api.look(view(face), 700)
  }
  if (me === run) void play()
}

function toggleMute() {
  muted.value = !muted.value
  if (clip) clip.muted = muted.value // the line keeps its timing, just silent
  props.api.muteVideo?.(muted.value)
  if (!muted.value) videoSilent.value = false
}

/**
 * The visitor tapped one of this room's spotlights while the bar is up (the
 * tour sends it here on a phone, so it plays with its words in the bar, not
 * in a sheet over the view). Part of the visit: the visit goes to that step
 * and plays from that spotlight on, as if it had got there itself. Not part
 * of it: played once on its own, then the bar is as it was. False: the
 * visit can't take it (nothing showing), so the tour opens it as usual.
 */
async function playSpot(key: string): Promise<boolean> {
  if (state.value !== 'playing' && state.value !== 'paused' && state.value !== 'done') return false
  const chapters = journey.value.chapters
  // This step first, then the others in order.
  const order = [chapter.value, ...chapters.map((_, i) => i).filter(i => i !== chapter.value)]
  for (const ci of order) {
    const at = chapters[ci]?.actions.findIndex(a => 'spot' in a && a.spot === key) ?? -1
    if (at < 0) continue
    unlockAudio()
    halt()
    resumeAt = null
    props.api.closeCard()
    props.api.hidePin?.()
    void leaveVideo()
    stopAfter.value = null
    chapter.value = ci
    action.value = at
    lineFrac.value = 0
    caption.value = ''
    setState('playing')
    void play()
    return true
  }
  // Not in the visit: play it once in the bar, then back to where the visit was.
  const was = state.value
  const byUser = pausedByUser.value
  unlockAudio()
  halt()
  const me = run
  const stopped = () => me !== run
  setState('playing')
  try { await exec({ spot: key } as JourneyAction, stopped) } catch { /* nothing to undo */ }
  if (stopped()) return true // the visitor pressed something meanwhile: that wins
  if (was === 'done') setState('done')
  else { pausedByUser.value = byUser || was === 'playing'; setState('paused') }
  return true
}
defineExpose({ playSpot })

function end() {
  if (state.value !== 'done') trackEnd(false)
  halt()
  props.api.closeCard()
  props.api.hidePin?.()
  void leaveVideo()
  caption.value = ''
  if (props.preview) setState('idle')
  emit('end')
}

/** "Explore on my own": end, and tell the tour the visitor wants to look around freely. */
function explore() {
  end()
  emit('explore')
}

// Each new command plays from that step (or just that step), or an area's
// guide / directions. Immediate: the tour mounts the player with one when the
// visitor picks an area after closing the visit.
let mounting = true
watch(() => props.command?.nonce, () => {
  const initial = mounting
  mounting = false
  const c = props.command
  if (!c) return
  // On mount, only an area / directions plays at once (an editor command left
  // over from before a remount must not replay).
  if (initial && !c.adhoc) return
  unlockAudio()
  // Whatever was playing ends here (a visit left for an area counts as left).
  if (state.value === 'playing' || state.value === 'paused') trackEnd(false)
  adhoc.value = c.adhoc ?? null
  if (!c.adhoc) ji.value = Math.min(Math.max(0, c.journey), props.journeys.length - 1)
  stopAfter.value = c.only ? c.chapter : null
  if (c.adhoc || c.chapter === 0) beginTracking()
  void goChapter(c.chapter, !!c.only)
}, { immediate: true })

// Dragging, scrolling or tapping the view takes the camera back: pause.
// While a spotlight plays, a tap is the spotlight's (on a phone it folds the
// panel to show the object); a drag closes it and the visit pauses then.
// A 360° video is there to be looked around in: dragging it doesn't pause.
function onUserMove() { if (!spotOn.value && !videoOn.value) pause(true) }

// ── Tap the left / right edge to go back / forward a step (like a story) ──
// A press on an edge strip waits to see what it is: a quick tap skips, a
// drag looks around (and pauses, as anywhere else), a long hold pauses.
const EDGE_FRACTION = 0.18
const EDGE_MAX_PX = 110
const TAP_MS = 320
const MOVE_PX = 10
const edgeFlash = ref<'left' | 'right' | null>(null)
const edgeFlashKey = ref(0)
let flashTimer: ReturnType<typeof setTimeout> | null = null
let edgePress: { side: 'left' | 'right'; x: number; y: number; id: number; holdTimer: ReturnType<typeof setTimeout> } | null = null

function edgeOf(e: PointerEvent): 'left' | 'right' | null {
  if (state.value !== 'playing' && state.value !== 'paused') return null
  if (spotOn.value || journey.value.chapters.length < 2) return null
  const t = e.target as HTMLElement | null
  // The visit's own controls, hotspots and other buttons keep their taps.
  if (t?.closest?.('.jp, .psv-marker, button, a, input')) return null
  const view = watched
  if (!view) return null
  const r = view.getBoundingClientRect()
  // Not the strip the story overlay covers at the bottom.
  if (e.clientY > r.bottom - barInset()) return null
  const edge = Math.min(r.width * EDGE_FRACTION, EDGE_MAX_PX)
  if (e.clientX - r.left <= edge) return 'left'
  if (r.right - e.clientX <= edge) return 'right'
  return null
}
function clearEdgePress() {
  if (!edgePress) return
  clearTimeout(edgePress.holdTimer)
  edgePress = null
}
function onPress(e: PointerEvent) {
  const side = edgeOf(e)
  if (!side) { onUserMove(); return }
  clearEdgePress()
  edgePress = {
    side, x: e.clientX, y: e.clientY, id: e.pointerId,
    // Held down: pause, like holding a story.
    holdTimer: setTimeout(() => { if (edgePress) { clearEdgePress(); onUserMove() } }, TAP_MS),
  }
}
function onPressMove(e: PointerEvent) {
  if (!edgePress || e.pointerId !== edgePress.id) return
  if (Math.hypot(e.clientX - edgePress.x, e.clientY - edgePress.y) > MOVE_PX) { clearEdgePress(); onUserMove() }
}
function onPressUp(e: PointerEvent) {
  if (!edgePress || e.pointerId !== edgePress.id) return
  const side = edgePress.side
  clearEdgePress()
  const next = side === 'right' ? chapter.value + 1 : chapter.value - 1
  if (next < 0 || next >= journey.value.chapters.length) return
  edgeFlash.value = side
  edgeFlashKey.value++
  if (flashTimer) clearTimeout(flashTimer)
  flashTimer = setTimeout(() => { edgeFlash.value = null }, 450)
  void goChapter(next, stopAfter.value !== null)
}
function onPressCancel() { clearEdgePress() }
let watched: HTMLElement | null = null
// Nobody touches the phone while a visit narrates, so keep the screen on while
// it plays; paused, finished or closed, the phone's own timeout applies again.
let wake: ScreenWake | null = null
watch(state, (s) => wake?.set(s === 'playing'))
onMounted(() => {
  wake = screenWake()
  wake.set(state.value === 'playing')
  clip = new Audio()
  clip.preload = 'auto'
  clip.setAttribute('playsinline', '')
  try { captionsOn.value = localStorage.getItem(CAPTIONS_KEY) !== '0' } catch { /* private mode */ }
  watched = props.api.container()
  props.api.setCover?.(() => (state.value === 'idle' || state.value === 'intro' ? 0 : barInset()))
  watched?.addEventListener('pointerdown', onPress, true)
  watched?.addEventListener('pointermove', onPressMove, true)
  watched?.addEventListener('pointerup', onPressUp, true)
  watched?.addEventListener('pointercancel', onPressCancel, true)
  watched?.addEventListener('wheel', onUserMove, { capture: true, passive: true })
})
onBeforeUnmount(() => {
  wake?.dispose()
  wake = null
  props.api.setCover?.(null)
  if (state.value === 'playing' || state.value === 'paused') trackEnd(false)
  halt()
  props.api.hidePin?.()
  void leaveVideo()
  clip?.removeAttribute('src')
  clip = null
  for (const el of preloaded.values()) el.removeAttribute('src')
  preloaded.clear()
  watched?.removeEventListener('pointerdown', onPress, true)
  watched?.removeEventListener('pointermove', onPressMove, true)
  watched?.removeEventListener('pointerup', onPressUp, true)
  watched?.removeEventListener('pointercancel', onPressCancel, true)
  clearEdgePress()
  if (flashTimer) clearTimeout(flashTimer)
  watched?.removeEventListener('wheel', onUserMove, true)
})
</script>

<style scoped>
.jp { position: absolute; inset: 0; z-index: 45; pointer-events: none; font-family: inherit; }
.jp > * { pointer-events: auto; }
.jp--intro { pointer-events: auto; background: rgba(0, 0, 0, 0.22); display: grid; place-items: center; padding: 16px; }

/* ── Start card: a frosted sheet, like iOS. Centred, one main action. ── */
.jp-intro {
  width: min(340px, 100%); padding: 22px 18px 18px; box-sizing: border-box;
  border: 1px solid rgba(255, 255, 255, 0.16); border-radius: 28px;
  background: rgba(22, 24, 30, 0.48); color: #fff; text-align: center;
  backdrop-filter: blur(28px) saturate(170%); -webkit-backdrop-filter: blur(28px) saturate(170%);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.14), 0 10px 30px rgba(0, 0, 0, 0.22);
  letter-spacing: -0.01em;
}
@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) { .jp-intro { background: rgba(22, 24, 30, 0.9); } }
.jp-intro__eyebrow { margin: 0; font-size: 12px; font-weight: 600; letter-spacing: 0.02em; color: rgba(255, 255, 255, 0.6); font-variant-numeric: tabular-nums; }
.jp-intro__title { margin: 6px 0 0; font-size: 21px; font-weight: 700; line-height: 1.2; }
.jp-intro__sub { margin: 6px 0 0; font-size: 14px; color: rgba(255, 255, 255, 0.7); line-height: 1.4; }
.jp-intro__actions { display: grid; gap: 8px; margin-top: 20px; }
.jp-intro__row { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.jp-choices { display: grid; gap: 6px; margin: 16px 0 8px; }
.jp-choice {
  display: flex; align-items: center; gap: 12px; width: 100%; min-height: 56px; padding: 8px 14px 8px 8px;
  border: 0; border-radius: 18px; background: rgba(255, 255, 255, 0.10); color: #fff;
  font: inherit; text-align: left; cursor: pointer; transition: background 140ms ease, transform 100ms ease;
}
.jp-choice:hover { background: rgba(255, 255, 255, 0.18); }
.jp-choice:active { transform: scale(0.98); }
.jp-choice__play { flex-shrink: 0; display: grid; place-items: center; width: 36px; height: 36px; border-radius: 50%; background: #fff; color: #111; }
.jp-choice__text { flex: 1; min-width: 0; display: grid; gap: 1px; }
.jp-choice__title { font-size: 15px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.jp-choice__meta { font-size: 12px; color: rgba(255, 255, 255, 0.6); font-weight: 500; }

.jp-btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; width: 100%; height: 48px; padding: 0 16px; border: 0; border-radius: 999px; background: rgba(255,255,255,0.12); color: #fff; font: inherit; font-size: 15px; font-weight: 600; letter-spacing: -0.01em; white-space: nowrap; cursor: pointer; transition: background 140ms ease, transform 100ms ease; }
.jp-btn:hover { background: rgba(255,255,255,0.2); }
.jp-btn:active { transform: scale(0.97); }
.jp-btn--primary { background: #fff; color: #111; }
.jp-btn__meta { margin-left: -2px; font-weight: 500; opacity: 0.55; font-variant-numeric: tabular-nums; }
.jp-btn--primary:hover { background: #ececee; }
/* The way out: as easy to see and tap as the main button, just quieter. */
.jp-btn--glass { background: rgba(255, 255, 255, 0.14); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.12); }
.jp-btn--glass:hover { background: rgba(255, 255, 255, 0.22); }

/* ── The story: a slim strip on a dark fade, edge to edge, no box ── */
.jp-story { position: absolute; left: 0; right: 0; bottom: 0; pointer-events: none;
  padding: 40px 0 calc(12px + env(safe-area-inset-bottom, 0px));
  background: linear-gradient(to top, rgba(6, 8, 12, 0.82) 0%, rgba(6, 8, 12, 0.55) 55%, rgba(6, 8, 12, 0) 100%);
  color: #fff; letter-spacing: -0.01em; }
.jp-story__body { pointer-events: auto; padding: 0 16px; box-sizing: border-box; }
.jp-bars { display: flex; gap: 4px; margin: 0 0 8px; }
.jp-bars__seg { flex: 1; min-width: 0; height: 14px; padding: 5px 0; border: 0; background: none; cursor: pointer; }
.jp-bars__seg:disabled { cursor: default; }
.jp-bars__seg i { display: block; height: 4px; border-radius: 2px; background: rgba(255,255,255,0.28); overflow: hidden; }
.jp-bars__seg b { display: block; height: 100%; background: #fff; transform-origin: left center; transition: transform 0.12s linear; }
.jp-bars__seg:not(:disabled):hover i { background: rgba(255,255,255,0.45); }
.jp-bars__seg:focus-visible { outline: 2px solid #fff; outline-offset: 2px; border-radius: 4px; }

/* Phone: text on top, then play controls left and CC / sound / close right. */
.jp-story__grid { display: grid; grid-template-columns: auto 1fr; grid-template-areas: "text text" "ctl side"; align-items: center; column-gap: 12px; row-gap: 8px; }
.jp-story__text { grid-area: text; min-width: 0; }
.jp-story__ctl { grid-area: ctl; display: flex; align-items: center; gap: 6px; }
.jp-story__side { grid-area: side; justify-self: end; display: flex; align-items: center; gap: 6px; }
.jp-story__head { margin: 0; display: flex; align-items: baseline; gap: 8px; min-width: 0; }
.jp-story__eyebrow { flex-shrink: 0; font-size: 12px; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; color: rgba(255,255,255,0.6); font-variant-numeric: tabular-nums; }
.jp-story__title { min-width: 0; font-size: 18px; font-weight: 700; line-height: 1.25; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-shadow: 0 1px 2px rgba(0,0,0,0.35); }
.jp-caption { --lines: 3; position: relative; margin: 4px 0 0; max-height: calc(1.4em * var(--lines)); overflow: hidden; font-size: 16px; line-height: 1.4; }
.jp-caption--lyrics { height: 2.8em; max-height: none; }
.jp-lyrics { display: flex; flex-direction: column; transition: transform 180ms ease-out; }
.jp-lyric { display: block; height: 1.4em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; color: #fff; text-shadow: 0 1px 2px rgba(0,0,0,0.4); opacity: 0; transition: opacity 180ms ease-out; }
.jp-lyric.is-now { opacity: 1; }
.jp-lyric.is-next { opacity: 0.45; }
.jp-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.jp-caption__inner { margin: 0; font-weight: 500; color: rgba(255,255,255,0.94); text-shadow: 0 1px 2px rgba(0,0,0,0.4); }
.jp-caption--off { display: none; }
.jp-story--spot .jp-caption { display: none; }

.jp-round { display: grid; place-items: center; width: 40px; height: 40px; border: 0; border-radius: 50%; background: rgba(255,255,255,0.14); color: #fff; cursor: pointer; transition: background 140ms ease, transform 100ms ease; }
.jp-round::after { content: ''; position: absolute; inset: -4px; } /* 48 px to tap */
.jp-round { position: relative; }
.jp-round:hover:not(:disabled) { background: rgba(255,255,255,0.24); }
.jp-round:active:not(:disabled) { transform: scale(0.94); }
.jp-round:disabled { opacity: 0.35; cursor: default; }
.jp-round--x { background: transparent; }
.jp-round--cc { font-size: 11px; font-weight: 800; letter-spacing: 0.02em; color: rgba(255,255,255,0.7); }
.jp-round--cc.is-on { color: #fff; box-shadow: inset 0 0 0 1.5px #fff; }
.jp-play { position: relative; display: grid; place-items: center; width: 48px; height: 48px; border: 0; border-radius: 50%; background: #fff; color: #0f1115; cursor: pointer; transition: transform 100ms ease, background 140ms ease; }
.jp-play::after { content: ''; position: absolute; inset: -2px; }
.jp-play:hover { background: #e9eaec; }
.jp-play:active { transform: scale(0.94); }
.jp-pill { display: inline-flex; align-items: center; gap: 8px; height: 46px; padding: 0 20px; border: 0; border-radius: 999px; background: rgba(255,255,255,0.14); color: #fff; font: inherit; font-size: 15px; font-weight: 600; white-space: nowrap; cursor: pointer; transition: background 140ms ease; }
.jp-pill:hover { background: rgba(255,255,255,0.24); }
.jp-pill--light { background: #fff; color: #0f1115; }
.jp-pill--light:hover { background: #e9eaec; }
.jp-round:focus-visible, .jp-play:focus-visible, .jp-pill:focus-visible, .jp-btn:focus-visible, .jp-choice:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }

/* ── 360° video: a seek line and the time, in place of the caption ── */
.jp-vid { margin: 6px 0 0; min-height: 2.8em; }
.jp-vid__row { display: flex; align-items: center; gap: 12px; }
.jp-vid__seek { --p: 0%; flex: 1; min-width: 0; height: 24px; margin: 0; background: none; cursor: pointer; -webkit-appearance: none; appearance: none; }
.jp-vid__seek::-webkit-slider-runnable-track { height: 4px; border-radius: 2px; background: linear-gradient(to right, #fff var(--p), rgba(255,255,255,0.28) var(--p)); }
.jp-vid__seek::-moz-range-track { height: 4px; border-radius: 2px; background: rgba(255,255,255,0.28); }
.jp-vid__seek::-moz-range-progress { height: 4px; border-radius: 2px; background: #fff; }
.jp-vid__seek::-webkit-slider-thumb { -webkit-appearance: none; width: 14px; height: 14px; margin-top: -5px; border: 0; border-radius: 50%; background: #fff; box-shadow: 0 1px 3px rgba(0,0,0,0.4); }
.jp-vid__seek::-moz-range-thumb { width: 14px; height: 14px; border: 0; border-radius: 50%; background: #fff; }
.jp-vid__seek:focus-visible { outline: 2px solid #fff; outline-offset: 4px; border-radius: 4px; }
.jp-vid__time { flex: none; font-size: 13px; font-weight: 600; color: rgba(255,255,255,0.8); font-variant-numeric: tabular-nums; }
.jp-vid__hint { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 12px; margin: 4px 0 0; font-size: 13px; color: rgba(255,255,255,0.66); }
.jp-vid__sound { height: 30px; padding: 0 12px; border: 0; border-radius: 999px; background: #fff; color: #0f1115; font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; }
.jp-vid__sound:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
.jp-vid__wait { display: flex; align-items: center; gap: 10px; }
.jp-vid__spin { width: 14px; height: 14px; border-radius: 50%; border: 2px solid rgba(255,255,255,0.3); border-top-color: #fff; animation: jp-spin 0.9s linear infinite; }
@keyframes jp-spin { to { transform: rotate(360deg); } }

/* ── A step's question: answers as plain rows, numbered for the keyboard ── */
.jp-ask { margin: 0 0 14px; max-width: 520px; }
.jp-ask__q { margin: 0 0 10px; font-size: 17px; font-weight: 650; line-height: 1.3; text-shadow: 0 1px 2px rgba(0,0,0,0.4); }
.jp-ask__opts { display: grid; gap: 6px; }
.jp-ask__opt { display: flex; align-items: center; gap: 12px; min-height: 48px; padding: 0 16px 0 8px; border: 0; border-radius: 12px; background: rgba(16, 18, 24, 0.72); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.14); color: #fff; font: inherit; font-size: 15px; font-weight: 600; text-align: left; cursor: pointer; transition: background 140ms ease; }
.jp-ask__opt:hover { background: rgba(40, 43, 52, 0.85); }
.jp-ask__opt:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
.jp-ask__key { flex: none; display: grid; place-items: center; width: 28px; height: 28px; border-radius: 8px; background: rgba(255,255,255,0.12); font-size: 13px; font-variant-numeric: tabular-nums; }
.jp-story--done .jp-story__ctl { flex-wrap: wrap; }
.jp-stepsbtn { display: inline-flex; align-items: center; gap: 4px; padding: 4px 6px; margin: -4px -6px; border: 0; border-radius: 6px; background: none; color: rgba(255,255,255,0.6); font: inherit; cursor: pointer; }
.jp-stepsbtn:hover { color: #fff; background: rgba(255,255,255,0.08); }
.jp-stepsbtn:focus-visible { outline: 2px solid #fff; outline-offset: 1px; }
.jp-steps { margin: 0 0 12px; padding: 4px; list-style: none; max-width: 420px; max-height: min(46vh, 340px); overflow-y: auto; border-radius: 12px; background: rgba(16, 18, 24, 0.86); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.12); }
.jp-steps__row { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 44px; padding: 0 12px 0 8px; border: 0; border-radius: 8px; background: none; color: rgba(255,255,255,0.86); font: inherit; font-size: 15px; text-align: left; cursor: pointer; }
.jp-steps__row:hover { background: rgba(255,255,255,0.08); }
.jp-steps__row:focus-visible { outline: 2px solid #fff; outline-offset: -2px; }
.jp-steps__row.is-done { color: rgba(255,255,255,0.6); }
.jp-steps__row.is-now { color: #fff; font-weight: 650; background: rgba(255,255,255,0.1); }
.jp-steps__n { flex: none; display: grid; place-items: center; width: 24px; height: 24px; border-radius: 50%; box-shadow: inset 0 0 0 1.5px rgba(255,255,255,0.35); font-size: 12px; font-weight: 700; font-variant-numeric: tabular-nums; }
.jp-steps__row.is-done .jp-steps__n { background: rgba(255,255,255,0.18); box-shadow: none; }
.jp-steps__row.is-now .jp-steps__n { background: #fff; color: #0f1115; box-shadow: none; }
.jp-steps__title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.jp-steps__now { flex: none; font-size: 12px; font-weight: 600; color: rgba(255,255,255,0.6); }

/* Laptop: one row, edge to edge. */
@media (min-width: 760px) {
  .jp-story { padding-top: 72px; padding-bottom: calc(22px + env(safe-area-inset-bottom, 0px)); }
  .jp-story__body { padding: 0 32px; }
  .jp-bars { margin-bottom: 14px; }
  .jp-story__ctl, .jp-story__side { gap: 10px; }
  .jp-round { width: 46px; height: 46px; }
  .jp-round svg { width: 18px; height: 18px; }
  .jp-round--cc { font-size: 12px; }
  .jp-play { width: 58px; height: 58px; }
  .jp-play svg { width: 22px; height: 22px; }
  .jp-story__eyebrow { font-size: 13px; }
  .jp-story__grid { grid-template-columns: auto minmax(0, 1fr) auto; grid-template-areas: "ctl text side"; column-gap: 20px; }
  .jp-caption { --lines: 2; font-size: 18px; margin-top: 6px; max-width: 90ch; }
  .jp-story__title { font-size: 22px; }
}
@media (max-width: 480px) {
  .jp-story__body { padding: 0 14px; }
  .jp-story--done .jp-story__ctl { flex: 1; }
  .jp-story--done .jp-story__ctl .jp-pill { flex: 1 1 calc(50% - 8px); justify-content: center; padding: 0 10px; overflow: hidden; text-overflow: ellipsis; }
  .jp-ask__q { font-size: 16px; }
  /* Clear of the tour's own round buttons down the right edge. */
  .jp-ask, .jp-steps { max-width: calc(100% - 52px); }
}
.jp-edge-flash { position: absolute; top: 50%; display: grid; place-items: center; width: 56px; height: 56px; margin-top: -28px; border-radius: 50%;
  background: rgba(6, 8, 12, 0.55); color: #fff; pointer-events: none; animation: jp-edge 450ms ease-out forwards; }
.jp-edge-flash--left { left: 16px; }
.jp-edge-flash--right { right: 16px; }
@keyframes jp-edge { 0% { opacity: 0; transform: scale(0.85); } 25% { opacity: 1; transform: scale(1); } 100% { opacity: 0; } }
@media (prefers-reduced-motion: reduce) {
  .jp-edge-flash { animation: none; opacity: 0.9; }
  .jp-bars__seg b, .jp-round, .jp-play, .jp-pill, .jp-btn, .jp-choice, .jp-lyrics, .jp-lyric { transition: none; }
  .jp-round:active, .jp-play:active, .jp-btn:active, .jp-choice:active { transform: none; }
  .jp-vid__spin { animation-duration: 2.4s; }
}
</style>
