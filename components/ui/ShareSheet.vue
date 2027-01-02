<template>
  <Teleport to="body" :disabled="!teleport">
    <Transition name="ss" @after-leave="view = 'main'">
      <div v-if="open" class="ss-overlay" @click.self="close">
        <div
          ref="panelEl"
          class="ss-panel"
          :class="{ 'is-dragging': dragY > 0 }"
          :style="dragY > 0 ? { transform: `translateY(${dragY}px)` } : undefined"
          role="dialog"
          aria-modal="true"
          :aria-label="dialogLabel"
          tabindex="-1"
          @keydown="onKeydown"
        >
          <!-- Phones: the handle and header drag the sheet down to close it. -->
          <div class="ss-head" @pointerdown="onDragStart">
            <span class="ss-grip" aria-hidden="true" />
            <div class="ss-head__row">
              <button v-if="view !== 'main'" type="button" class="ss-icon-btn" aria-label="Back" @click="go('main')">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18 9 12l6-6" /></svg>
              </button>
              <h2 class="ss-title">{{ viewTitle }}</h2>
              <button type="button" class="ss-icon-btn ss-icon-btn--close" aria-label="Close" @click="close">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
              </button>
            </div>
          </div>

          <div class="ss-body">
            <Transition :name="view === 'main' ? 'ss-back' : 'ss-fwd'" mode="out-in">
              <!-- ── Main: what is being shared, the link, then where to send it ── -->
              <div v-if="view === 'main'" key="main" class="ss-view">
                <slot />

                <div class="ss-card ss-preview">
                  <div class="ss-preview__media">
                    <img v-if="image && !imageFailed" :src="image" alt="" loading="eager" decoding="async" @error="imageFailed = true" />
                    <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></svg>
                  </div>
                  <div class="ss-preview__text">
                    <p class="ss-preview__title">{{ title || 'Virtual tour' }}</p>
                    <p v-if="subtitle" class="ss-preview__sub">{{ subtitle }}</p>
                    <a :href="url" target="_blank" rel="noopener" class="ss-preview__host" title="Open in a new tab">
                      {{ host }}
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9" /></svg>
                    </a>
                  </div>
                </div>

                <div class="ss-link" :class="{ 'is-copied': copied }">
                  <span class="ss-link__url" :class="{ 'is-selectable': copyFailed }">{{ url }}</span>
                  <button type="button" class="ss-link__copy" @click="copyLink">
                    <svg v-if="copied" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
                    <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2.5" /><path d="M5 15H4.5A1.5 1.5 0 0 1 3 13.5v-9A1.5 1.5 0 0 1 4.5 3h9A1.5 1.5 0 0 1 15 4.5V5" /></svg>
                    <span>{{ copied ? 'Copied' : 'Copy link' }}</span>
                  </button>
                </div>
                <p v-if="copyFailed" class="ss-hint" role="status">Couldn't copy automatically. Press and hold the link to copy it.</p>

                <div class="ss-card ss-apps" role="group" aria-label="Share to an app">
                  <component
                    :is="app.href ? 'a' : 'button'"
                    v-for="app in apps"
                    :key="app.id"
                    class="ss-app"
                    :href="app.href"
                    :type="app.href ? undefined : 'button'"
                    :target="app.external ? '_blank' : undefined"
                    :rel="app.external ? 'noopener' : undefined"
                    @click="onApp(app.id)"
                  >
                    <span class="ss-app__icon" :class="`ss-app__icon--${app.id}`" aria-hidden="true" v-html="APP_ICONS[app.id]" />
                    <span class="ss-app__label">{{ app.label }}</span>
                  </component>
                </div>

                <div class="ss-card ss-list">
                  <button type="button" class="ss-row" @click="go('qr')">
                    <span class="ss-row__icon" aria-hidden="true">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3" /></svg>
                    </span>
                    <span class="ss-row__text">
                      <span class="ss-row__title">QR code</span>
                      <span class="ss-row__sub">For flyers and signboards</span>
                    </span>
                    <svg class="ss-row__chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>
                  </button>
                  <button v-if="showEmbed" type="button" class="ss-row" @click="go('embed')">
                    <span class="ss-row__icon" aria-hidden="true">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m16 18 6-6-6-6M8 6l-6 6 6 6" /></svg>
                    </span>
                    <span class="ss-row__text">
                      <span class="ss-row__title">Embed on a website <span v-if="embedLocked" class="ss-badge">Pro</span></span>
                      <span class="ss-row__sub">Paste one line of code into your site</span>
                    </span>
                    <svg class="ss-row__chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>
                  </button>
                </div>
              </div>

              <!-- ── QR code ── -->
              <div v-else-if="view === 'qr'" key="qr" class="ss-view">
                <div class="ss-card ss-qr">
                  <div class="ss-qr__frame">
                    <img v-if="qrDataUrl" :src="qrDataUrl" alt="QR code for the link" class="ss-qr__img" />
                    <span v-else class="ss-spinner" aria-label="Making the QR code" />
                  </div>
                  <p class="ss-qr__title">{{ title || 'Virtual tour' }}</p>
                  <p class="ss-qr__sub">Point a phone camera at the code to open it.</p>
                </div>
                <button type="button" class="ss-btn ss-btn--primary" :disabled="!qrDataUrl" @click="downloadQr">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14" /></svg>
                  Download PNG
                </button>
              </div>

              <!-- ── Embed ── -->
              <div v-else key="embed" class="ss-view">
                <div v-if="embedLocked" class="ss-card ss-lock">
                  <span class="ss-lock__icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
                  </span>
                  <p class="ss-lock__title">Embeds come with a paid plan</p>
                  <p class="ss-lock__body">Upgrade to put this tour on any website with a single line of code.</p>
                  <a :href="upgradeHref" class="ss-btn ss-btn--primary" @click="emit('upgrade', $event)">See plans</a>
                </div>
                <template v-else>
                  <div class="ss-code">
                    <code>{{ embedCode }}</code>
                  </div>
                  <button type="button" class="ss-btn ss-btn--primary" :class="{ 'is-done': embedCopied }" @click="copyEmbed">
                    <svg v-if="embedCopied" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5" /></svg>
                    {{ embedCopied ? 'Code copied' : 'Copy embed code' }}
                  </button>
                  <div v-if="embedPreviewUrl" class="ss-embed-preview">
                    <iframe :src="embedPreviewUrl" title="Embed preview" loading="lazy" referrerpolicy="no-referrer" />
                  </div>
                </template>
              </div>
            </Transition>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
/**
 * The one share dialog: a preview of what is being shared, the link, apps to send it to,
 * then QR code and embed as their own screens. A bottom sheet on phones, a card on desktop.
 * It holds no tour logic; the parent hands it the link, text and embed code.
 */
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import QRCode from 'qrcode'
import { copyText, warmSharePreview } from '~/shared/utils/copyText'

type AppId = 'whatsapp' | 'email' | 'facebook' | 'x' | 'linkedin' | 'more'
export type ShareMethod = 'link' | 'embed' | 'qr' | AppId

const props = withDefaults(defineProps<{
  open: boolean
  url: string
  title?: string
  subtitle?: string
  image?: string
  /** Text sent ahead of the link in WhatsApp, X and email. */
  message?: string
  emailSubject?: string
  showEmbed?: boolean
  embedCode?: string
  embedPreviewUrl?: string
  /** Embed is on the plan's paywall: the embed screen shows the upgrade card. */
  embedLocked?: boolean
  upgradeHref?: string
  /** QR download file name, without extension. */
  fileName?: string
  /** Off inside the tour viewer, so the sheet stays inside a fullscreen player. */
  teleport?: boolean
}>(), {
  title: '',
  subtitle: '',
  image: '',
  message: 'Take a look at this virtual tour:',
  emailSubject: 'Virtual tour',
  showEmbed: false,
  embedCode: '',
  embedPreviewUrl: '',
  embedLocked: false,
  upgradeHref: '/app/billing',
  fileName: 'viewora-tour',
  teleport: true,
})
const emit = defineEmits<{ close: []; shared: [method: ShareMethod]; upgrade: [event: MouseEvent] }>()

const view = ref<'main' | 'qr' | 'embed'>('main')
const panelEl = ref<HTMLElement | null>(null)
const copied = ref(false)
const copyFailed = ref(false)
const embedCopied = ref(false)
const imageFailed = ref(false)
const qrDataUrl = ref('')
const canNativeShare = ref(false)
const touch = ref(false)

onMounted(() => {
  canNativeShare.value = typeof navigator !== 'undefined' && typeof navigator.share === 'function'
  touch.value = !!window.matchMedia?.('(pointer: coarse)').matches
})

const dialogLabel = computed(() => (props.title ? `Share ${props.title}` : 'Share'))
const viewTitle = computed(() => ({ main: 'Share', qr: 'QR code', embed: 'Embed' })[view.value])
const host = computed(() => {
  try { return new URL(props.url).host.replace(/^www\./, '') } catch { return props.url }
})
const fullText = computed(() => `${props.message} ${props.url}`.trim())

const APP_ICONS: Record<AppId, string> = {
  whatsapp: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12.04 2C6.49 2 2 6.48 2 12c0 1.89.52 3.66 1.42 5.18L2 22l4.98-1.39A9.96 9.96 0 0 0 12.04 22C17.56 22 22 17.52 22 12S17.56 2 12.04 2Zm5.8 14.16c-.24.68-1.44 1.32-1.98 1.39-.52.07-1.2.1-1.95-.12-.46-.14-1.05-.33-1.81-.66-3.18-1.38-5.24-4.6-5.39-4.81-.14-.21-1.3-1.73-1.3-3.3s.79-2.34 1.07-2.66c.28-.32.61-.4.82-.4h.58c.19 0 .45-.07.7.53.24.6.82 2.07.89 2.22.07.15.12.33.02.54-.1.21-.15.34-.3.52-.15.18-.31.4-.45.53-.15.16-.3.33-.13.63.16.31.71 1.17 1.52 1.9 1.04.92 1.9 1.21 2.22 1.37.31.16.49.14.67-.08.18-.22.77-.9.98-1.2.2-.31.4-.26.67-.16.28.1 1.74.82 2.04.97.3.14.5.22.58.34.08.12.08.74-.17 1.42Z"/></svg>',
  email: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m4 7 8 6 8-6"/></svg>',
  facebook: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M24 12.073C24 5.405 18.627 0 12 0S0 5.405 0 12.073C0 18.1 4.388 23.094 10.125 24v-8.437H7.078v-3.49h3.047V9.41c0-3.025 1.792-4.697 4.533-4.697 1.312 0 2.686.236 2.686.236v2.97h-1.513c-1.491 0-1.956.93-1.956 1.885v2.269h3.328l-.532 3.49h-2.796V24C19.612 23.094 24 18.1 24 12.073z"/></svg>',
  x: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M18.9 2H22l-6.78 7.72L23.2 22h-6.4l-5-6.58L5.98 22H2.84l7.2-8.2L.8 2h6.55l4.53 5.98L18.9 2Zm-1.12 18h1.72L6.42 3.94H4.58L17.78 20Z"/></svg>',
  linkedin: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 0 1-2.063-2.065 2.064 2.064 0 1 1 2.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z"/></svg>',
  more: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>',
}

const apps = computed(() => {
  const text = encodeURIComponent(fullText.value)
  const url = encodeURIComponent(props.url)
  const subject = encodeURIComponent(props.emailSubject)
  // Phones open their own mail app; desktops rarely have one set up, so Gmail in a tab.
  const email = touch.value
    ? `mailto:?subject=${subject}&body=${text}`
    : `https://mail.google.com/mail/?view=cm&fs=1&su=${subject}&body=${text}`
  const list: Array<{ id: AppId; label: string; href?: string; external?: boolean }> = [
    { id: 'whatsapp', label: 'WhatsApp', href: `https://wa.me/?text=${text}`, external: true },
    { id: 'email', label: 'Email', href: email, external: !touch.value },
    { id: 'facebook', label: 'Facebook', href: `https://www.facebook.com/sharer/sharer.php?u=${url}`, external: true },
    { id: 'x', label: 'X', href: `https://twitter.com/intent/tweet?text=${text}`, external: true },
    { id: 'linkedin', label: 'LinkedIn', href: `https://www.linkedin.com/sharing/share-offsite/?url=${url}`, external: true },
  ]
  if (canNativeShare.value) list.push({ id: 'more', label: 'More' })
  return list
})

async function onApp(id: AppId) {
  if (id !== 'more') { emit('shared', id); return }
  try {
    await navigator.share({ title: props.title || undefined, text: props.message, url: props.url })
    emit('shared', 'more')
  } catch { /* cancelled */ }
}

async function copyLink() {
  if (await copyText(props.url)) {
    copied.value = true
    copyFailed.value = false
    setTimeout(() => { copied.value = false }, 2000)
    emit('shared', 'link')
  } else {
    copyFailed.value = true
  }
}

async function copyEmbed() {
  if (!(await copyText(props.embedCode))) return
  embedCopied.value = true
  setTimeout(() => { embedCopied.value = false }, 2000)
  emit('shared', 'embed')
}

function downloadQr() {
  if (!qrDataUrl.value) return
  const a = document.createElement('a')
  a.href = qrDataUrl.value
  a.download = `${props.fileName}-qr.png`
  a.click()
  emit('shared', 'qr')
}

async function makeQr(url: string) {
  qrDataUrl.value = ''
  try {
    const data = await QRCode.toDataURL(url, {
      width: 640, margin: 2, errorCorrectionLevel: 'M',
      color: { dark: '#0a0a0a', light: '#ffffff' },
    })
    // The link changed while this was drawing: the newer one wins.
    if (url === props.url) qrDataUrl.value = data
  } catch { /* leaves the spinner; the link still works */ }
}

function go(next: 'main' | 'qr' | 'embed') {
  view.value = next
  nextTick(() => panelEl.value?.focus({ preventScroll: true }))
}

function close() { emit('close') }

function onKeydown(e: KeyboardEvent) {
  if (e.key !== 'Escape') return
  e.stopPropagation()
  if (view.value !== 'main') go('main')
  else close()
}

// ── Open / close: focus, scroll lock, link preview warm-up ──
let lastFocus: HTMLElement | null = null
let prevOverflow = ''
watch(() => props.open, (open) => {
  if (typeof document === 'undefined') return
  if (open) {
    lastFocus = document.activeElement as HTMLElement | null
    prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    copied.value = false
    copyFailed.value = false
    imageFailed.value = false
    nextTick(() => panelEl.value?.focus({ preventScroll: true }))
  } else {
    document.body.style.overflow = prevOverflow
    lastFocus?.focus?.({ preventScroll: true })
  }
}, { immediate: true })
watch(() => [props.open, props.url] as const, ([open, url]) => {
  if (!open || !url || typeof window === 'undefined') return
  warmSharePreview(url)
  makeQr(url)
}, { immediate: true })
onBeforeUnmount(() => { if (props.open) document.body.style.overflow = prevOverflow })

// ── Drag the sheet down to close (phones) ──
const dragY = ref(0)
let dragStart = 0
let dragT0 = 0
function onDragStart(e: PointerEvent) {
  if (e.pointerType === 'mouse' || !window.matchMedia('(max-width: 639px)').matches) return
  if ((e.target as HTMLElement).closest('button')) return
  dragStart = e.clientY
  dragT0 = performance.now()
  window.addEventListener('pointermove', onDragMove)
  window.addEventListener('pointerup', onDragEnd, { once: true })
  window.addEventListener('pointercancel', onDragEnd, { once: true })
}
function onDragMove(e: PointerEvent) {
  dragY.value = Math.max(0, e.clientY - dragStart)
}
function onDragEnd() {
  window.removeEventListener('pointermove', onDragMove)
  const speed = dragY.value / Math.max(1, performance.now() - dragT0)
  if (dragY.value > 120 || (dragY.value > 30 && speed > 0.6)) close()
  dragY.value = 0
}
</script>

<style scoped>
.ss-overlay {
  position: fixed; inset: 0; z-index: 200;
  display: flex; align-items: center; justify-content: center; padding: 20px;
  background: rgba(10, 12, 16, 0.42);
  -webkit-tap-highlight-color: transparent;
}
@media (pointer: fine) { .ss-overlay { backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px); } }

.ss-panel {
  --ss-ink: #0a0a0a;
  --ss-text: #1f2329;
  --ss-muted: #5f6670;
  --ss-line: #e4e7ec;
  --ss-surface: #ffffff;
  --ss-bg: #f2f4f7;
  --ss-accent: #00dc82;
  position: relative; width: 100%; max-width: 460px; max-height: min(720px, calc(100dvh - 40px));
  display: flex; flex-direction: column;
  background: var(--ss-bg); color: var(--ss-text);
  border-radius: 28px;
  box-shadow: 0 24px 64px rgba(10, 12, 16, 0.28), 0 2px 6px rgba(10, 12, 16, 0.08);
  font-family: Inter, system-ui, sans-serif;
  outline: none; overflow: hidden;
  transition: transform 0.28s cubic-bezier(0.2, 0.9, 0.3, 1);
}
.ss-panel.is-dragging { transition: none; }

/* ── Header ── */
.ss-head { flex-shrink: 0; padding: 18px 18px 6px 24px; touch-action: none; }
.ss-grip { display: none; }
.ss-head__row { display: flex; align-items: center; gap: 8px; min-height: 40px; }
.ss-title { flex: 1; font-family: Outfit, Inter, system-ui, sans-serif; font-size: 22px; font-weight: 500; letter-spacing: -0.01em; color: var(--ss-ink); }
.ss-icon-btn {
  width: 40px; height: 40px; flex-shrink: 0; border-radius: 50%;
  display: inline-flex; align-items: center; justify-content: center;
  border: none; background: transparent; color: var(--ss-text); cursor: pointer;
  transition: background 0.15s;
}
.ss-icon-btn svg { width: 22px; height: 22px; }
.ss-icon-btn:hover { background: rgba(10, 12, 16, 0.06); }
.ss-icon-btn:first-child { margin-left: -10px; }
.ss-icon-btn--close { border: 1.5px solid var(--ss-line); background: var(--ss-surface); }
.ss-icon-btn--close svg { width: 18px; height: 18px; }

.ss-body { flex: 1; min-height: 0; overflow-x: hidden; overflow-y: auto; overscroll-behavior: contain; padding: 8px 18px 20px; }
.ss-view { display: flex; flex-direction: column; gap: 12px; }
.ss-card { background: var(--ss-surface); border-radius: 20px; }

/* ── Preview ── */
.ss-preview { display: flex; align-items: stretch; overflow: hidden; box-shadow: 0 1px 2px rgba(10, 12, 16, 0.06); }
.ss-preview__media {
  width: 132px; min-height: 104px; flex-shrink: 0;
  display: flex; align-items: center; justify-content: center;
  background: linear-gradient(135deg, #e7ebf0, #d9dee6); color: #9aa3ae;
}
.ss-preview__media img { width: 100%; height: 100%; object-fit: cover; display: block; }
.ss-preview__media svg { width: 34px; height: 34px; }
.ss-preview__text { flex: 1; min-width: 0; display: flex; flex-direction: column; justify-content: center; gap: 3px; padding: 14px 16px; }
.ss-preview__title { font-size: 16px; font-weight: 600; color: var(--ss-ink); line-height: 1.3; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.ss-preview__sub { font-size: 13px; color: var(--ss-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ss-preview__host { align-self: flex-start; display: inline-flex; align-items: center; gap: 3px; margin-top: 2px; font-size: 13px; font-weight: 500; color: #0a7f52; text-decoration: none; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ss-preview__host svg { width: 13px; height: 13px; flex-shrink: 0; }
.ss-preview__host:hover { text-decoration: underline; }

/* ── Link + copy ── */
.ss-link {
  display: flex; align-items: center; gap: 8px; height: 52px; padding: 0 6px 0 16px;
  background: var(--ss-surface); border: 1.5px solid var(--ss-line); border-radius: 999px;
  transition: border-color 0.2s;
}
.ss-link.is-copied { border-color: var(--ss-accent); }
.ss-link__url { flex: 1; min-width: 0; font-size: 14px; color: var(--ss-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; user-select: none; }
.ss-link__url.is-selectable { user-select: all; -webkit-user-select: all; color: var(--ss-text); }
.ss-link__copy {
  display: inline-flex; align-items: center; gap: 6px; height: 40px; padding: 0 16px; flex-shrink: 0;
  border: none; border-radius: 999px; background: var(--ss-ink); color: #fff;
  font-size: 14px; font-weight: 600; cursor: pointer;
  transition: background 0.2s, transform 0.1s;
}
.ss-link__copy svg { width: 16px; height: 16px; }
.ss-link__copy:active { transform: scale(0.96); }
.ss-link.is-copied .ss-link__copy { background: var(--ss-accent); color: var(--ss-ink); }
.ss-hint { margin-top: -4px; padding: 0 16px; font-size: 12.5px; color: #b42318; }

/* ── Apps ── */
.ss-apps {
  display: flex; gap: 2px; padding: 16px 8px 14px;
  overflow-x: auto; scrollbar-width: none; scroll-snap-type: x proximity;
}
.ss-apps::-webkit-scrollbar { display: none; }
.ss-app {
  flex: 1 0 68px; max-width: 84px; display: flex; flex-direction: column; align-items: center; gap: 8px;
  padding: 4px 0; border: none; background: none; color: var(--ss-text); text-decoration: none;
  cursor: pointer; scroll-snap-align: start; -webkit-tap-highlight-color: transparent;
}
.ss-app__icon {
  width: 54px; height: 54px; border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
  transition: transform 0.15s ease, box-shadow 0.15s ease;
}
.ss-app__icon :deep(svg) { width: 26px; height: 26px; }
.ss-app:hover .ss-app__icon { transform: translateY(-2px); box-shadow: 0 6px 14px rgba(10, 12, 16, 0.12); }
.ss-app:active .ss-app__icon { transform: scale(0.94); }
.ss-app__label { font-size: 12.5px; font-weight: 500; }
.ss-app__icon--whatsapp { background: #25d366; color: #fff; }
.ss-app__icon--email { background: #ea4335; color: #fff; }
.ss-app__icon--facebook { background: #1877f2; color: #fff; }
.ss-app__icon--x { background: #0a0a0a; color: #fff; }
.ss-app__icon--x :deep(svg) { width: 22px; height: 22px; }
.ss-app__icon--linkedin { background: #0a66c2; color: #fff; }
.ss-app__icon--linkedin :deep(svg) { width: 23px; height: 23px; }
.ss-app__icon--more { background: var(--ss-bg); color: var(--ss-text); border: 1.5px solid var(--ss-line); }

/* ── Other ways ── */
.ss-list { padding: 6px; }
.ss-row {
  width: 100%; display: flex; align-items: center; gap: 14px; padding: 12px 10px 12px 12px;
  border: none; background: none; border-radius: 14px; text-align: left; color: var(--ss-text); cursor: pointer;
  transition: background 0.15s;
}
.ss-row:hover { background: var(--ss-bg); }
.ss-row + .ss-row { position: relative; }
.ss-row + .ss-row::before { content: ''; position: absolute; top: 0; left: 64px; right: 12px; height: 1px; background: var(--ss-line); }
.ss-row__icon { width: 40px; height: 40px; flex-shrink: 0; border-radius: 12px; display: flex; align-items: center; justify-content: center; background: var(--ss-bg); color: var(--ss-ink); }
.ss-row__icon svg { width: 20px; height: 20px; }
.ss-row__text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.ss-row__title { display: flex; align-items: center; gap: 6px; font-size: 15px; font-weight: 600; color: var(--ss-ink); }
.ss-row__sub { font-size: 13px; color: var(--ss-muted); }
.ss-row__chev { width: 18px; height: 18px; flex-shrink: 0; color: #a0a7b1; }
.ss-badge { padding: 2px 7px; border-radius: 999px; background: rgba(0, 220, 130, 0.14); color: #067a4b; font-size: 10.5px; font-weight: 700; letter-spacing: 0.02em; }

/* ── Buttons ── */
.ss-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 8px; height: 50px; padding: 0 22px;
  border: none; border-radius: 999px; font-size: 15px; font-weight: 600; cursor: pointer; text-decoration: none;
  transition: background 0.2s, transform 0.1s, opacity 0.2s;
}
.ss-btn svg { width: 18px; height: 18px; }
.ss-btn:active { transform: scale(0.98); }
.ss-btn:disabled { opacity: 0.45; cursor: default; }
.ss-btn--primary { background: var(--ss-ink); color: #fff; }
.ss-btn--primary.is-done { background: var(--ss-accent); color: var(--ss-ink); }

/* ── QR ── */
.ss-qr { display: flex; flex-direction: column; align-items: center; padding: 24px 20px 22px; text-align: center; }
.ss-qr__frame { width: 220px; height: 220px; display: flex; align-items: center; justify-content: center; border-radius: 18px; border: 1.5px solid var(--ss-line); margin-bottom: 16px; }
.ss-qr__img { width: 204px; height: 204px; image-rendering: pixelated; }
.ss-qr__title { font-size: 16px; font-weight: 600; color: var(--ss-ink); }
.ss-qr__sub { margin-top: 4px; font-size: 13px; color: var(--ss-muted); }

/* ── Embed ── */
.ss-code { max-height: 132px; overflow: auto; padding: 14px 16px; border-radius: 16px; background: #0f1115; }
.ss-code code { display: block; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; line-height: 1.55; color: #c9f7e2; white-space: pre-wrap; word-break: break-all; }
.ss-embed-preview { border-radius: 18px; overflow: hidden; background: var(--ss-surface); border: 1.5px solid var(--ss-line); }
.ss-embed-preview iframe { display: block; width: 100%; height: 240px; border: 0; }
.ss-lock { display: flex; flex-direction: column; align-items: center; padding: 28px 24px 24px; text-align: center; }
.ss-lock__icon { width: 52px; height: 52px; border-radius: 16px; display: flex; align-items: center; justify-content: center; background: rgba(0, 220, 130, 0.14); color: #067a4b; margin-bottom: 14px; }
.ss-lock__icon svg { width: 24px; height: 24px; }
.ss-lock__title { font-size: 16px; font-weight: 600; color: var(--ss-ink); }
.ss-lock__body { margin: 6px 0 18px; font-size: 13.5px; line-height: 1.5; color: var(--ss-muted); max-width: 300px; }

.ss-spinner { width: 30px; height: 30px; border-radius: 50%; border: 3px solid var(--ss-line); border-top-color: var(--ss-ink); animation: ss-spin 0.8s linear infinite; }
@keyframes ss-spin { to { transform: rotate(360deg); } }

button:focus-visible, a:focus-visible { outline: 2px solid var(--ss-ink); outline-offset: 2px; }

/* ── Open / close ── */
.ss-enter-active, .ss-leave-active { transition: opacity 0.22s ease; }
.ss-enter-active .ss-panel { transition: transform 0.32s cubic-bezier(0.2, 0.9, 0.3, 1.05), opacity 0.22s ease; }
.ss-leave-active .ss-panel { transition: transform 0.2s ease-in, opacity 0.2s ease-in; }
.ss-enter-from, .ss-leave-to { opacity: 0; }
.ss-enter-from .ss-panel, .ss-leave-to .ss-panel { transform: scale(0.94) translateY(10px); opacity: 0; }

/* ── Screen changes ── */
.ss-fwd-enter-active, .ss-fwd-leave-active, .ss-back-enter-active, .ss-back-leave-active { transition: transform 0.18s ease, opacity 0.18s ease; }
.ss-fwd-enter-from, .ss-back-leave-to { transform: translateX(24px); opacity: 0; }
.ss-fwd-leave-to, .ss-back-enter-from { transform: translateX(-24px); opacity: 0; }

/* ── Phones: bottom sheet ── */
@media (max-width: 639px) {
  .ss-overlay { align-items: flex-end; padding: 0; }
  .ss-panel {
    max-width: none; max-height: calc(100dvh - 24px);
    border-radius: 28px 28px 0 0;
    padding-bottom: env(safe-area-inset-bottom);
  }
  .ss-head { padding: 8px 14px 2px 20px; cursor: grab; }
  .ss-grip { display: block; width: 36px; height: 4px; margin: 0 auto 10px; border-radius: 999px; background: #c8cdd4; }
  .ss-title { font-size: 20px; }
  .ss-body { padding: 6px 14px 18px; }
  .ss-preview__media { width: 108px; min-height: 92px; }
  .ss-apps { justify-content: flex-start; }
  .ss-app { flex: 0 0 72px; }
  .ss-enter-from .ss-panel, .ss-leave-to .ss-panel { transform: translateY(100%); opacity: 1; }
}

@media (prefers-reduced-motion: reduce) {
  .ss-panel, .ss-enter-active .ss-panel, .ss-leave-active .ss-panel,
  .ss-fwd-enter-active, .ss-fwd-leave-active, .ss-back-enter-active, .ss-back-leave-active { transition-duration: 0.01ms !important; }
}
</style>
