<template>
  <div class="tour-assistant" :class="{ 'tour-assistant--open': open }" @click.stop>
    <button
      v-if="!open"
      ref="launcherEl"
      class="tour-assistant__launcher"
      type="button"
      aria-haspopup="dialog"
      :aria-label="copy.launcher"
      @click="openAssistant"
    >
      <span class="tour-assistant__mark" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round">
          <circle cx="12" cy="12" r="9" />
          <ellipse cx="12" cy="12" rx="4" ry="9" />
          <path d="M3 12h18M5 7h14M5 17h14" />
        </svg>
      </span>
      <span>{{ copy.launcher }}</span>
    </button>

    <div v-else class="tour-assistant__backdrop" @click.self="closeAssistant">
      <section
        ref="dialogEl"
        class="tour-assistant__dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-assistant-title"
      >
        <header class="tour-assistant__header">
          <div>
            <p class="tour-assistant__eyebrow">Viewora 360° tours</p>
            <h2 id="tour-assistant-title">{{ copy.title }}</h2>
          </div>
          <button class="tour-assistant__close" type="button" :aria-label="copy.close" @click="closeAssistant">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </header>

        <div class="tour-assistant__body">
          <p class="tour-assistant__intro">{{ copy.intro }}</p>

          <div class="tour-assistant__suggestions" role="group" :aria-label="copy.suggestedLabel">
            <button
              v-for="prompt in copy.prompts"
              :key="prompt.id"
              type="button"
              @click="askSuggested(prompt.id, prompt.label)"
            >{{ prompt.label }}</button>
          </div>

          <div v-if="answer" class="tour-assistant__answer" role="status" aria-live="polite" aria-atomic="true">
            <p v-if="askedQuestion" class="tour-assistant__question">{{ askedQuestion }}</p>
            <p class="tour-assistant__answer-label">{{ copy.answerLabel }}</p>
            <h3>{{ answer.title }}</h3>
            <p>{{ answer.body }}</p>
          </div>

          <div class="tour-assistant__actions">
            <a
              v-if="quoteHref"
              :href="quoteHref"
              class="tour-assistant__primary"
              target="_blank"
              rel="noopener"
              @click="trackAction('quote')"
            >{{ copy.quoteCta }}</a>
            <a
              v-if="salesHref"
              :href="salesHref"
              class="tour-assistant__secondary"
              target="_blank"
              rel="noopener noreferrer"
              @click="trackAction('sales')"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.4 8.4 0 0 1-9 8.5 9.5 9.5 0 0 1-4-.9L3 21l1.8-4.7A8.4 8.4 0 1 1 21 11.5Z" /></svg>
              {{ copy.salesCta }}
            </a>
          </div>
        </div>

        <form class="tour-assistant__composer" @submit.prevent="askTypedQuestion">
          <label class="sr-only" for="tour-assistant-input">{{ copy.inputLabel }}</label>
          <input
            id="tour-assistant-input"
            ref="inputEl"
            v-model="question"
            type="text"
            maxlength="220"
            autocomplete="off"
            :placeholder="dictation.recording.value ? copy.listening : copy.inputPlaceholder"
          />
          <button
            v-if="dictation.supported.value"
            class="tour-assistant__voice"
            :class="{ 'tour-assistant__voice--active': dictation.recording.value }"
            type="button"
            :aria-label="dictation.recording.value ? copy.voiceStop : copy.voiceStart"
            :aria-pressed="dictation.recording.value"
            @click="toggleDictation"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M9 21h6"/></svg>
          </button>
          <button class="tour-assistant__send" type="submit" :aria-label="copy.send" :disabled="!question.trim()">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 14-7-5 14-2.5-5.5L5 12Z"/><path d="m11.5 13.5 3-3"/></svg>
          </button>
        </form>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref } from 'vue'
import { useNuxtApp, useRuntimeConfig } from '#imports'
import { useDictation } from '~/composables/useDictation'
import { TOUR_ASSISTANT_EN, type TourAssistantIntent } from '~/features/viewer/tourAssistant.en'
import { matchTourAssistantIntent, tourAssistantAnswer } from '~/features/viewer/tourAssistant'

const props = defineProps<{
  quoteHref?: string
  tourTitle?: string
  tourUrl?: string
  spaceType?: string
  source?: 'direct' | 'embed'
}>()

const copy = TOUR_ASSISTANT_EN
const open = ref(false)
const question = ref('')
const askedQuestion = ref('')
const answerIntent = ref<TourAssistantIntent | null>(null)
const launcherEl = ref<HTMLButtonElement | null>(null)
const dialogEl = ref<HTMLElement | null>(null)
const inputEl = ref<HTMLInputElement | null>(null)
const dictation = useDictation()
const posthog = useNuxtApp().$posthog as any
const runtimeConfig = useRuntimeConfig()

const answer = computed(() => answerIntent.value ? tourAssistantAnswer(answerIntent.value) : null)
const salesHref = computed(() => {
  const digits = String(runtimeConfig.public.quoteWhatsapp || '').replace(/\D/g, '')
  if (!digits) return ''
  const message = copy.salesMessage(props.tourTitle, props.tourUrl)
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`
})

function analyticsProperties(extra: Record<string, unknown> = {}) {
  return { placement: 'tour-assistant', source: props.source || 'direct', space_type: props.spaceType || null, ...extra }
}

async function openAssistant() {
  open.value = true
  posthog?.capture('tour_assistant_opened', analyticsProperties())
  document.addEventListener('keydown', onDialogKeydown)
  await nextTick()
  inputEl.value?.focus()
}

function closeAssistant() {
  if (!open.value) return
  open.value = false
  document.removeEventListener('keydown', onDialogKeydown)
  nextTick(() => launcherEl.value?.focus())
}

function recordQuestion(intent: TourAssistantIntent, method: 'suggestion' | 'typed' | 'voice') {
  answerIntent.value = intent
  posthog?.capture('tour_assistant_question_answered', analyticsProperties({ intent, method, matched: intent !== 'fallback' }))
}

function askSuggested(intent: Exclude<TourAssistantIntent, 'fallback'>, label: string) {
  askedQuestion.value = label
  recordQuestion(intent, 'suggestion')
}

function askTypedQuestion() {
  const value = question.value.trim()
  if (!value) return
  askedQuestion.value = value
  recordQuestion(matchTourAssistantIntent(value), dictation.recording.value ? 'voice' : 'typed')
  question.value = ''
  dictation.recording.value = false
}

function toggleDictation() {
  dictation.toggle((text) => {
    question.value = [question.value.trim(), text].filter(Boolean).join(' ')
    nextTick(() => inputEl.value?.focus())
  })
}

function trackAction(action: 'quote' | 'sales') {
  posthog?.capture(`tour_assistant_${action}_clicked`, analyticsProperties({ intent: answerIntent.value }))
}

function onDialogKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') { event.preventDefault(); closeAssistant(); return }
  if (event.key !== 'Tab' || !dialogEl.value) return
  const focusable = Array.from(dialogEl.value.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], input:not([disabled])'))
  if (!focusable.length) return
  const first = focusable[0]
  const last = focusable[focusable.length - 1]
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
}

onBeforeUnmount(() => document.removeEventListener('keydown', onDialogKeydown))
</script>

<style scoped>
.tour-assistant { position: absolute; inset: 0; z-index: 72; pointer-events: none; font-family: var(--font-sans, Inter, system-ui, sans-serif); color: #161816; }
.tour-assistant__launcher { pointer-events: auto; position: absolute; top: calc(16px + env(safe-area-inset-top, 0px)); left: 50%; transform: translateX(-50%); min-height: 48px; padding: 7px 18px 7px 8px; display: inline-flex; align-items: center; gap: 10px; border: 1px solid rgba(255,255,255,.18); border-radius: 999px; background: #171a18; color: #fff; box-shadow: 0 4px 18px rgba(0,0,0,.28); font-size: 14px; font-weight: 700; letter-spacing: -.01em; white-space: nowrap; cursor: pointer; transition: transform 140ms ease, background 140ms ease; }
.tour-assistant__launcher:hover { background: #222623; transform: translateX(-50%) translateY(-1px); }
.tour-assistant__launcher:active { transform: translateX(-50%) scale(.98); }
.tour-assistant__launcher:focus-visible, .tour-assistant__dialog :focus-visible { outline: 3px solid #00a963; outline-offset: 3px; }
.tour-assistant__mark { width: 34px; height: 34px; display: grid; place-items: center; border-radius: 50%; background: #00b86b; color: #062d1d; }
.tour-assistant__mark svg { width: 21px; height: 21px; }
.tour-assistant__backdrop { pointer-events: auto; position: absolute; inset: 0; display: flex; justify-content: flex-end; background: rgba(5,7,6,.28); }
.tour-assistant__dialog { width: min(410px, calc(100% - 32px)); height: 100%; display: flex; flex-direction: column; background: #fbfbf8; border-left: 1px solid #d7d9d5; box-shadow: -12px 0 36px rgba(0,0,0,.2); }
.tour-assistant__header { min-height: 84px; padding: 18px 18px 16px 22px; display: flex; align-items: center; justify-content: space-between; gap: 16px; border-bottom: 1px solid #dedfdb; }
.tour-assistant__eyebrow { margin: 0 0 3px; color: #526058; font-size: 11px; font-weight: 800; letter-spacing: .07em; text-transform: uppercase; }
.tour-assistant__header h2 { margin: 0; font-family: var(--font-display, Inter, system-ui, sans-serif); font-size: 21px; line-height: 1.15; letter-spacing: -.025em; }
.tour-assistant__close { width: 44px; height: 44px; flex: 0 0 44px; display: grid; place-items: center; border: 0; border-radius: 10px; background: transparent; color: #303530; cursor: pointer; }
.tour-assistant__close:hover { background: #eceeea; }
.tour-assistant__close svg { width: 21px; height: 21px; }
.tour-assistant__body { flex: 1; min-height: 0; overflow-y: auto; padding: 22px; overscroll-behavior: contain; }
.tour-assistant__intro { margin: 0 0 18px; color: #39433d; font-size: 15px; line-height: 1.55; }
.tour-assistant__suggestions { display: flex; flex-wrap: wrap; gap: 8px; }
.tour-assistant__suggestions button { min-height: 42px; padding: 9px 12px; border: 1px solid #cfd3ce; border-radius: 999px; background: #fff; color: #263129; font: inherit; font-size: 13px; font-weight: 650; text-align: left; cursor: pointer; }
.tour-assistant__suggestions button:hover { border-color: #7d8a82; background: #f1f3ef; }
.tour-assistant__answer { margin-top: 22px; padding: 18px; border: 1px solid #d7dad5; border-radius: 12px; background: #fff; }
.tour-assistant__question { margin: 0 0 14px; color: #667069; font-size: 12px; font-weight: 650; }
.tour-assistant__answer-label { margin: 0 0 5px; color: #00864f; font-size: 10px; font-weight: 850; letter-spacing: .08em; text-transform: uppercase; }
.tour-assistant__answer h3 { margin: 0 0 8px; font-size: 16px; line-height: 1.35; letter-spacing: -.015em; }
.tour-assistant__answer p:last-child { margin: 0; color: #414a44; font-size: 14px; line-height: 1.55; }
.tour-assistant__actions { display: grid; gap: 10px; margin-top: 18px; }
.tour-assistant__actions a { min-height: 48px; padding: 12px 16px; display: flex; align-items: center; justify-content: center; gap: 8px; border-radius: 10px; font-size: 14px; font-weight: 800; text-align: center; text-decoration: none; }
.tour-assistant__primary { background: #087a4d; color: #fff; }
.tour-assistant__primary:hover { background: #06643f; }
.tour-assistant__secondary { border: 1px solid #b9c1bb; background: #fff; color: #1f3025; }
.tour-assistant__secondary:hover { background: #edf2ee; }
.tour-assistant__secondary svg { width: 19px; height: 19px; }
.tour-assistant__composer { padding: 14px 16px calc(14px + env(safe-area-inset-bottom, 0px)); display: flex; align-items: center; gap: 7px; border-top: 1px solid #d9dbd7; background: #fff; }
.tour-assistant__composer input { min-width: 0; height: 48px; flex: 1; padding: 0 13px; border: 1px solid #bfc4bf; border-radius: 10px; background: #fff; color: #171a18; font: inherit; font-size: 14px; }
.tour-assistant__composer input::placeholder { color: #767e78; }
.tour-assistant__voice, .tour-assistant__send { width: 44px; height: 44px; flex: 0 0 44px; display: grid; place-items: center; border: 0; border-radius: 10px; cursor: pointer; }
.tour-assistant__voice { background: #eef0ed; color: #28312b; }
.tour-assistant__voice--active { background: #f5ddd9; color: #9d2f23; }
.tour-assistant__send { background: #087a4d; color: #fff; }
.tour-assistant__send:disabled { background: #d9ddd9; color: #89908b; cursor: default; }
.tour-assistant__voice svg, .tour-assistant__send svg { width: 20px; height: 20px; }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0,0,0,0); white-space: nowrap; border: 0; }

@media (max-width: 640px) {
  .tour-assistant__launcher { top: calc(10px + env(safe-area-inset-top, 0px)); min-height: 46px; font-size: 13px; }
  .tour-assistant__mark { width: 32px; height: 32px; }
  .tour-assistant__backdrop { align-items: flex-end; }
  .tour-assistant__dialog { width: 100%; height: min(88dvh, 720px); border-left: 0; border-top: 1px solid #d7d9d5; border-radius: 16px 16px 0 0; box-shadow: 0 -12px 30px rgba(0,0,0,.22); }
  .tour-assistant__header { min-height: 76px; padding: 14px 12px 12px 18px; }
  .tour-assistant__body { padding: 18px; }
  .tour-assistant__suggestions { display: grid; grid-template-columns: 1fr; }
  .tour-assistant__suggestions button { min-height: 46px; border-radius: 10px; }
  .tour-assistant__composer { padding-left: 10px; padding-right: 10px; }
}

@media (prefers-reduced-motion: reduce) {
  .tour-assistant__launcher { transition: none; }
}
</style>

