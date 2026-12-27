<template>
  <div
    ref="hostEl"
    class="tsb-host"
    :class="[
      `tsb-host--${effectivePosition}`,
      {
        'tsb-host--compact': compact,
        'tsb-host--open': isOpen,
        'tsb-host--low-mem': lowMemory,
      },
    ]"
    :style="themeStyle"
  >
    <!-- Live region for screen readers when navigating between areas -->
    <span class="tsb-sr-only" aria-live="polite">{{ announcement }}</span>

    <!-- Compact / Mobile / Narrow-embed trigger pill -->
    <button
      v-if="compact && !isOpen"
      ref="openBtn"
      type="button"
      class="tsb-open-pill"
      :style="openPillTop !== null ? { top: `${openPillTop}px` } : undefined"
      :aria-expanded="false"
      aria-controls="tour-sidebar-panel"
      @click.stop="setOpen(true)"
    >
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" aria-hidden="true">
        <path d="M4 6h16M4 12h16M4 18h10" />
      </svg>
      <span>{{ compactTriggerLabel }}</span>
    </button>

    <!-- Backdrop scrim when drawer is open on phones/tablets/narrow embeds -->
    <Transition name="tsb-fade">
      <div
        v-if="compact && isOpen"
        class="tsb-scrim"
        aria-hidden="true"
        @click.stop="setOpen(false)"
      />
    </Transition>

    <!-- Main Sidebar Panel (GPU transform slide — zero WebGL resize lag!) -->
    <aside
      id="tour-sidebar-panel"
      ref="panelEl"
      class="tsb"
      :class="[
        `tsb--${effectivePosition}`,
        `tsb--radius-${config.theme.border_radius}`,
        {
          'tsb--drawer': compact,
          'tsb--collapsed': !isOpen,
          'tsb--light': isLightBg,
          'tsb--editor': isEditorPreview,
        },
      ]"
      :aria-hidden="!isOpen"
      :inert="!isOpen ? true : undefined"
      aria-label="Tour navigation"
      @click.stop
      @pointerdown.stop
      @wheel.stop
      @keydown="onPanelKeydown"
    >
      <!-- Top utility row (mobile close + optional move left/right + skip link) -->
      <div class="tsb-util">
        <button
          v-if="!compact && config.visitor_can_move && !isEditorPreview"
          type="button"
          class="tsb-util__btn"
          :title="effectivePosition === 'left' ? 'Move menu to right' : 'Move menu to left'"
          :aria-label="effectivePosition === 'left' ? 'Move menu to right' : 'Move menu to left'"
          @click="flipSide"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M8 3 4 7l4 4" /><path d="M4 7h16" /><path d="m16 21 4-4-4-4" /><path d="M20 17H4" />
          </svg>
        </button>
        <span v-else class="tsb-util__spacer" />

        <button
          v-if="compact"
          type="button"
          class="tsb-util__btn tsb-util__btn--close"
          aria-label="Close navigation menu"
          @click="setOpen(false)"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
      </div>

      <!-- Scrollable body rendering sections in owner's exact drag-and-drop order -->
      <div class="tsb-scroll">
        <template v-for="sectionId in visibleSections" :key="sectionId">
          <!-- ── LOGO & BRAND ───────────────────────────────────────────── -->
          <div v-if="sectionId === 'logo'" class="tsb-sec tsb-brand">
            <div
              v-if="config.brand.show_logo && logoUrl"
              class="tsb-logo-wrap"
              :class="`tsb-logo-wrap--${config.theme.logo_backdrop}`"
            >
              <img :src="logoUrl" :alt="displayTitle || 'Logo'" class="tsb-logo" decoding="async" />
            </div>
            <p v-if="displayTitle" class="tsb-brand__name">{{ displayTitle }}</p>
            <p v-if="config.brand.tagline" class="tsb-brand__tagline">{{ config.brand.tagline }}</p>
          </div>

          <!-- ── SEARCH ─────────────────────────────────────────────────── -->
          <div
            v-else-if="sectionId === 'search' && config.navigation.show_search && scenes.length > 1"
            class="tsb-sec tsb-search"
          >
            <svg class="tsb-search__icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
            </svg>
            <input
              v-model="searchQuery"
              type="search"
              class="tsb-search__input"
              placeholder="Search areas…"
              aria-label="Search areas"
            />
            <button
              v-if="searchQuery"
              type="button"
              class="tsb-search__clear"
              aria-label="Clear search"
              @click="searchQuery = ''"
            >×</button>
          </div>

          <!-- ── ACTIONS (Guided visits, Directions, Floor tabs) ───────── -->
          <div
            v-else-if="sectionId === 'actions' && hasAnyAction"
            class="tsb-sec tsb-actions"
          >
            <button
              v-if="hasVisits"
              type="button"
              class="tsb-action tsb-action--primary"
              @click="onVisits"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>
              <span>Guided visits</span>
            </button>
            <button
              v-if="canRoute"
              type="button"
              class="tsb-action"
              :class="{ 'is-on': showRoute }"
              :aria-expanded="showRoute"
              @click="toggleRoute"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M3 11l18-8-8 18-2-8z" />
              </svg>
              <span>Directions</span>
            </button>

            <!-- Directions picker ("From A → To B") -->
            <form v-if="showRoute" class="tsb-route" @submit.prevent="submitRoute">
              <div v-for="f in routeFields" :key="f.key" class="tsb-route__field">
                <label :for="`tsb-route-${f.key}`" class="tsb-route__label">{{ f.label }}</label>
                <select
                  :id="`tsb-route-${f.key}`"
                  v-model="routeState[f.key]"
                  class="tsb-route__select"
                >
                  <option v-for="opt in f.options" :key="opt.id" :value="opt.id" :disabled="opt.disabled">
                    {{ opt.title }}
                  </option>
                </select>
              </div>
              <button
                type="submit"
                class="tsb-route__go"
                :disabled="!routeState.to || routeState.to === effectiveFromId"
              >
                Walk me there
              </button>
            </form>

            <!-- Floor filter tabs -->
            <div
              v-if="config.navigation.show_floor_tabs && floors.length > 1"
              class="tsb-floors"
              role="tablist"
              aria-label="Filter by floor"
            >
              <button
                type="button"
                role="tab"
                class="tsb-floor-chip"
                :class="{ 'is-on': activeFloor === ALL_FLOORS }"
                :aria-selected="activeFloor === ALL_FLOORS"
                @click="activeFloor = ALL_FLOORS"
              >All</button>
              <button
                v-for="fl in floors"
                :key="fl.id"
                type="button"
                role="tab"
                class="tsb-floor-chip"
                :class="{ 'is-on': activeFloor === fl.id }"
                :aria-selected="activeFloor === fl.id"
                @click="activeFloor = fl.id"
              >{{ fl.name }}</button>
            </div>
          </div>

          <!-- ── CATEGORIES & SCENES ────────────────────────────────────── -->
          <nav
            v-else-if="sectionId === 'categories' && scenes.length > 0"
            class="tsb-sec tsb-nav"
            aria-label="Areas and categories"
          >
            <!-- Drilldown header when inside a category (PQR-style back bar) -->
            <button
              v-if="config.navigation.style === 'drilldown' && drillStack.length > 0 && !searchQuery"
              type="button"
              class="tsb-back"
              @click="popDrill"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="m15 18-6-6 6-6" />
              </svg>
              <span>{{ currentDrillParentLabel }}</span>
            </button>

            <p v-if="!displayedNodes.length" class="tsb-empty">No matching areas.</p>

            <!-- DRILL-DOWN MODE (like PQR Phú Quốc screenshot) -->
            <ul v-else-if="config.navigation.style === 'drilldown' || searchQuery" class="tsb-list">
              <!-- Overview / All shortcut when at root and more than 1 item -->
              <li v-if="!drillStack.length && !searchQuery && scenes.length > 0 && config.navigation.all_label && firstSceneId">
                <button
                  type="button"
                  class="tsb-item tsb-item--all"
                  @click="selectScene(firstSceneId, true)"
                >
                  <span class="tsb-item__label">{{ config.navigation.all_label }}</span>
                </button>
              </li>

              <li v-for="node in displayedNodes" :key="node.id">
                <button
                  v-if="node.kind === 'category'"
                  type="button"
                  class="tsb-item tsb-item--cat"
                  :class="{ 'is-active': categoryContainsActive(node) }"
                  :aria-expanded="false"
                  @click="pushDrill(node)"
                >
                  <span v-if="node.accentColor" class="tsb-dot" :style="{ background: node.accentColor }" aria-hidden="true" />
                  <span v-if="config.navigation.show_thumbnails && node.thumb" class="tsb-thumb">
                    <img :src="node.thumb" alt="" loading="lazy" decoding="async" />
                  </span>
                  <span class="tsb-item__label">{{ node.label }}</span>
                  <span v-if="config.navigation.show_counts" class="tsb-count">{{ node.count }}</span>
                  <svg class="tsb-chev" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="m9 6 6 6-6 6" />
                  </svg>
                </button>

                <button
                  v-else-if="node.sceneId"
                  type="button"
                  class="tsb-item tsb-item--scene"
                  :class="{ 'is-active': node.sceneId === activeSceneId }"
                  :aria-current="node.sceneId === activeSceneId ? 'location' : undefined"
                  @click="selectScene(node.sceneId)"
                >
                  <span v-if="config.navigation.show_thumbnails && node.thumb" class="tsb-thumb">
                    <img :src="node.thumb" alt="" loading="lazy" decoding="async" />
                  </span>
                  <span class="tsb-item__label">{{ node.label }}</span>
                </button>
              </li>
            </ul>

            <!-- ACCORDION MODE (smooth drop-down categories) -->
            <ul v-else class="tsb-list">
              <li v-for="node in treeNodes" :key="node.id">
                <template v-if="node.kind === 'category'">
                  <button
                    type="button"
                    class="tsb-item tsb-item--cat"
                    :class="{ 'is-active': categoryContainsActive(node) && !isExpanded(node) }"
                    :aria-expanded="isExpanded(node)"
                    @click="toggleExpand(node.id, node.defaultExpanded)"
                  >
                    <span v-if="node.accentColor" class="tsb-dot" :style="{ background: node.accentColor }" aria-hidden="true" />
                    <span class="tsb-item__label">{{ node.label }}</span>
                    <span v-if="config.navigation.show_counts" class="tsb-count">{{ node.count }}</span>
                    <svg
                      class="tsb-chev tsb-chev--acc"
                      :class="{ 'is-open': isExpanded(node) }"
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="2.4"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      aria-hidden="true"
                    >
                      <path d="m6 9 6 6 6-6" />
                    </svg>
                  </button>

                  <div v-if="isExpanded(node)" class="tsb-sub">
                    <template v-for="child in node.children" :key="child.id">
                      <template v-if="child.kind === 'category'">
                        <button
                          type="button"
                          class="tsb-item tsb-item--subcat"
                          :aria-expanded="isExpanded(child)"
                          @click="toggleExpand(child.id, child.defaultExpanded)"
                        >
                          <span v-if="child.accentColor" class="tsb-dot" :style="{ background: child.accentColor }" aria-hidden="true" />
                          <span class="tsb-item__label">{{ child.label }}</span>
                          <span v-if="config.navigation.show_counts" class="tsb-count">{{ child.count }}</span>
                          <svg
                            class="tsb-chev tsb-chev--acc"
                            :class="{ 'is-open': isExpanded(child) }"
                            width="12"
                            height="12"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            stroke-width="2.4"
                            stroke-linecap="round"
                            stroke-linejoin="round"
                            aria-hidden="true"
                          >
                            <path d="m6 9 6 6 6-6" />
                          </svg>
                        </button>
                        <ul v-if="isExpanded(child)" class="tsb-sub tsb-sub--deep">
                          <li v-for="leaf in flattenLeaves(child)" :key="leaf.id">
                            <button
                              type="button"
                              class="tsb-item tsb-item--scene tsb-item--deep"
                              :class="{ 'is-active': leaf.sceneId === activeSceneId }"
                              :aria-current="leaf.sceneId === activeSceneId ? 'location' : undefined"
                              @click="leaf.sceneId && selectScene(leaf.sceneId)"
                            >
                              <span v-if="config.navigation.show_thumbnails && leaf.thumb" class="tsb-thumb">
                                <img :src="leaf.thumb" alt="" loading="lazy" decoding="async" />
                              </span>
                              <span class="tsb-item__label">{{ leaf.label }}</span>
                            </button>
                          </li>
                        </ul>
                      </template>
                      <button
                        v-else-if="child.sceneId"
                        type="button"
                        class="tsb-item tsb-item--scene tsb-item--sub"
                        :class="{ 'is-active': child.sceneId === activeSceneId }"
                        :aria-current="child.sceneId === activeSceneId ? 'location' : undefined"
                        @click="selectScene(child.sceneId)"
                      >
                        <span v-if="config.navigation.show_thumbnails && child.thumb" class="tsb-thumb">
                          <img :src="child.thumb" alt="" loading="lazy" decoding="async" />
                        </span>
                        <span class="tsb-item__label">{{ child.label }}</span>
                      </button>
                    </template>
                  </div>
                </template>

                <button
                  v-else-if="node.sceneId"
                  type="button"
                  class="tsb-item tsb-item--scene"
                  :class="{ 'is-active': node.sceneId === activeSceneId }"
                  :aria-current="node.sceneId === activeSceneId ? 'location' : undefined"
                  @click="selectScene(node.sceneId)"
                >
                  <span v-if="config.navigation.show_thumbnails && node.thumb" class="tsb-thumb">
                    <img :src="node.thumb" alt="" loading="lazy" decoding="async" />
                  </span>
                  <span class="tsb-item__label">{{ node.label }}</span>
                </button>
              </li>
            </ul>
          </nav>

          <!-- ── CONTACT DETAILS ────────────────────────────────────────── -->
          <div v-else-if="sectionId === 'contact' && hasContactInfo" class="tsb-sec tsb-contact">
            <span class="tsb-divider" aria-hidden="true" />
            <p v-if="displayTitle" class="tsb-contact__title">{{ displayTitle }}</p>
            <a
              v-if="websiteHref"
              :href="websiteHref"
              target="_blank"
              rel="noopener noreferrer"
              class="tsb-contact__row"
              @click="emit('contact', 'website')"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
                <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
              </svg>
              <span>{{ websiteLabel }}</span>
            </a>
            <a
              v-if="emailHref"
              :href="emailHref"
              class="tsb-contact__row"
              @click="emit('contact', 'email')"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" />
              </svg>
              <span>{{ email }}</span>
            </a>
            <a
              v-if="phoneHref"
              :href="phoneHref"
              class="tsb-contact__row"
              @click="emit('contact', 'call')"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2Z" />
              </svg>
              <span>{{ phone }}</span>
            </a>
            <a
              v-if="whatsappHref"
              :href="whatsappHref"
              target="_blank"
              rel="noopener noreferrer"
              class="tsb-contact__row"
              @click="emit('contact', 'whatsapp')"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12.04 2C6.49 2 2 6.48 2 12c0 1.89.52 3.66 1.42 5.18L2 22l4.98-1.39A9.96 9.96 0 0 0 12.04 22C17.56 22 22 17.52 22 12S17.56 2 12.04 2Z" />
              </svg>
              <span>WhatsApp</span>
            </a>
            <button
              v-if="leadFormOn"
              type="button"
              class="tsb-contact__row tsb-contact__row--btn"
              @click="emit('enquiry')"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z" />
              </svg>
              <span>Send an enquiry</span>
            </button>
          </div>

          <!-- ── SOCIAL ICONS ───────────────────────────────────────────── -->
          <div v-else-if="sectionId === 'social' && socialIconsList.length" class="tsb-sec tsb-social">
            <a
              v-for="sl in socialIconsList"
              :key="sl.key"
              :href="sl.href"
              target="_blank"
              rel="noopener noreferrer"
              class="tsb-social__btn"
              :aria-label="sl.label"
              :title="sl.label"
              @click="emit('social', sl.key)"
            >
              <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path :d="sl.path" /></svg>
            </a>
          </div>

          <!-- ── CTA BUTTON ─────────────────────────────────────────────── -->
          <div v-else-if="sectionId === 'cta' && ctaEnabled && ctaHref && ctaText" class="tsb-sec">
            <a
              :href="ctaHref"
              target="_blank"
              rel="noopener noreferrer"
              class="tsb-cta"
              @click="emit('cta')"
            >
              {{ ctaText }}
            </a>
          </div>

          <!-- ── CREDIT / ATTRIBUTION FOOTER ────────────────────────────── -->
          <div
            v-else-if="sectionId === 'footer' && whiteLabel && config.brand.credit_text"
            class="tsb-sec tsb-footer"
          >
            {{ config.brand.credit_text }}
          </div>
        </template>
      </div>

      <!-- Desktop collapse circle button pinned cleanly at the bottom (like PQR `<`) -->
      <div v-if="!compact" class="tsb-collapse-bar">
        <button
          type="button"
          class="tsb-collapse-btn"
          :aria-expanded="true"
          aria-controls="tour-sidebar-panel"
          aria-label="Collapse navigation menu"
          title="Collapse menu"
          @click="setOpen(false)"
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.4"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path v-if="effectivePosition === 'left'" d="m15 18-6-6 6-6" />
            <path v-else d="m9 18 6-6-6-6" />
          </svg>
        </button>
      </div>
    </aside>

    <!-- Desktop re-expand handle when collapsed -->
    <button
      v-if="!compact && !isOpen"
      type="button"
      class="tsb-expand-btn"
      :class="`tsb-expand-btn--${effectivePosition}`"
      :aria-expanded="false"
      aria-controls="tour-sidebar-panel"
      aria-label="Expand navigation menu"
      title="Open menu"
      @click.stop="setOpen(true)"
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2.4"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path v-if="effectivePosition === 'left'" d="m9 18 6-6-6-6" />
        <path v-else d="m15 18-6-6 6-6" />
      </svg>
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useBesideBrandHeading } from '~/composables/useBesideBrandHeading'
import { hexToRgba, isLightColor, readableTextColor } from '~/shared/utils/contrast'
import { socialIcons } from '~/shared/utils/socialLinks'
import {
  SIDEBAR_WIDTH_PX,
  buildSidebarTree,
  resolvedSidebarTextColor,
  sanitizeWebsiteUrl,
  type SidebarConfig,
  type SidebarPosition,
  type SidebarSceneInput,
  type SidebarTreeNode,
} from '~/shared/utils/sidebarConfig'

export interface SidebarFloor {
  id: string
  name: string
  sceneIds: string[]
}

export interface SidebarLayoutReport {
  open: boolean
  compact: boolean
  position: SidebarPosition
  widthPx: number
  hidesBrand: boolean
  hidesContact: boolean
  hidesCta: boolean
}

const props = withDefaults(defineProps<{
  spaceId: string
  config: SidebarConfig
  scenes: SidebarSceneInput[]
  activeSceneId: string | null
  title?: string | null
  logoUrl?: string | null
  phone?: string | null
  email?: string | null
  whatsappHref?: string | null
  socialLinks?: Record<string, string | null | undefined> | null
  leadFormOn?: boolean
  ctaEnabled?: boolean
  ctaText?: string | null
  ctaHref?: string | null
  whiteLabel?: boolean
  hasVisits?: boolean
  floors?: SidebarFloor[]
  lowMemory?: boolean
  isEditorPreview?: boolean
}>(), {
  title: null,
  logoUrl: null,
  phone: null,
  email: null,
  whatsappHref: null,
  socialLinks: null,
  leadFormOn: false,
  ctaEnabled: false,
  ctaText: null,
  ctaHref: null,
  whiteLabel: false,
  hasVisits: false,
  floors: () => [],
  lowMemory: false,
  isEditorPreview: false,
})

const emit = defineEmits<{
  (e: 'select', sceneId: string): void
  (e: 'visits'): void
  (e: 'route', from: string | null, to: string): void
  (e: 'enquiry'): void
  (e: 'contact', kind: 'website' | 'email' | 'call' | 'whatsapp'): void
  (e: 'social', key: string): void
  (e: 'cta'): void
  (e: 'layout-change', state: SidebarLayoutReport): void
}>()

const ALL_FLOORS = '__all'
const hostEl = ref<HTMLElement | null>(null)
const panelEl = ref<HTMLElement | null>(null)
const openBtn = ref<HTMLElement | null>(null)

// Responsive container check (works inside narrow iframes / embeds, not just window!)
const compact = ref(false)
let ro: ResizeObserver | null = null
let mq: MediaQueryList | null = null

function updateCompact() {
  const parent = hostEl.value?.parentElement
  if (parent) {
    const w = parent.clientWidth
    const h = parent.clientHeight
    compact.value = w <= 900 || h <= 520
  } else {
    compact.value = !!mq?.matches
  }
}

onMounted(() => {
  mq = window.matchMedia('(max-width: 900px), (max-height: 520px)')
  mq.addEventListener?.('change', updateCompact)
  if ('ResizeObserver' in window && hostEl.value?.parentElement) {
    ro = new ResizeObserver(updateCompact)
    ro.observe(hostEl.value.parentElement)
  }
  updateCompact()
  loadVisitorState()
  emitLayout()
})
onBeforeUnmount(() => {
  mq?.removeEventListener?.('change', updateCompact)
  ro?.disconnect()
})

const { top: openPillTop } = useBesideBrandHeading(openBtn, '(max-width: 900px), (max-height: 520px)')

// ── Visitor state (collapsed / side) with optional kiosk override ───────────
const storageKey = computed(() => `vo-sidebar-state:${props.spaceId}`)
const isOpen = ref(props.config.default_state === 'open')
const visitorPosition = ref<SidebarPosition | null>(null)

const effectivePosition = computed<SidebarPosition>(() => {
  if (props.config.visitor_can_move && !props.isEditorPreview && visitorPosition.value) {
    return visitorPosition.value
  }
  return props.config.position
})

function loadVisitorState() {
  if (props.isEditorPreview) {
    isOpen.value = true
    visitorPosition.value = null
    return
  }
  if (!props.config.remember_visitor_state) {
    isOpen.value = compact.value ? false : props.config.default_state === 'open'
    return
  }
  try {
    const raw = localStorage.getItem(storageKey.value)
    if (!raw) {
      isOpen.value = compact.value ? false : props.config.default_state === 'open'
      return
    }
    const parsed = JSON.parse(raw)
    if (!compact.value && typeof parsed.open === 'boolean') isOpen.value = parsed.open
    else if (compact.value) isOpen.value = false
    if (props.config.visitor_can_move && (parsed.position === 'left' || parsed.position === 'right')) {
      visitorPosition.value = parsed.position
    }
  } catch {
    isOpen.value = compact.value ? false : props.config.default_state === 'open'
  }
}

function saveVisitorState() {
  if (props.isEditorPreview || !props.config.remember_visitor_state) return
  try {
    localStorage.setItem(storageKey.value, JSON.stringify({
      open: isOpen.value,
      position: visitorPosition.value,
    }))
  } catch { /* private mode */ }
}

watch(() => props.config.default_state, (st) => {
  if (!props.isEditorPreview && !compact.value && !props.config.remember_visitor_state) {
    isOpen.value = st === 'open'
  }
})
watch(() => props.config.position, () => {
  if (props.isEditorPreview) visitorPosition.value = null
})
watch(compact, (isSmall, wasSmall) => {
  if (isSmall && !wasSmall && !props.isEditorPreview) isOpen.value = false
  if (!isSmall && wasSmall && !props.isEditorPreview) isOpen.value = props.config.default_state === 'open'
})

function setOpen(next: boolean) {
  isOpen.value = next
  saveVisitorState()
  if (!next && compact.value) {
    nextTick(() => openBtn.value?.focus?.())
  }
}

function flipSide() {
  visitorPosition.value = effectivePosition.value === 'left' ? 'right' : 'left'
  saveVisitorState()
}

// ── Theme CSS Variables + Auto-contrast ─────────────────────────────────────
const widthPx = computed(() => SIDEBAR_WIDTH_PX[props.config.width] ?? 256)
const bgHex = computed(() => props.config.theme.bg_color)
const isLightBg = computed(() => isLightColor(bgHex.value, props.config.theme.bg_opacity))
const textHex = computed(() => resolvedSidebarTextColor(props.config.theme))
const accentHex = computed(() => props.config.theme.accent_color)
const accentInk = computed(() => readableTextColor(accentHex.value, 1))

const themeStyle = computed(() => {
  const op = props.lowMemory ? Math.max(0.94, props.config.theme.bg_opacity) : props.config.theme.bg_opacity
  const solidOp = Math.max(0.92, op)
  return {
    '--tsb-w': `${widthPx.value}px`,
    '--tsb-bg': hexToRgba(bgHex.value, op),
    '--tsb-bg-solid': hexToRgba(bgHex.value, solidOp),
    '--tsb-blur': props.lowMemory ? '0px' : `${props.config.theme.blur_px}px`,
    '--tsb-text': textHex.value,
    '--tsb-muted': isLightBg.value ? 'rgba(15, 23, 42, 0.68)' : 'rgba(255, 255, 255, 0.72)',
    '--tsb-subtle': isLightBg.value ? 'rgba(15, 23, 42, 0.08)' : 'rgba(255, 255, 255, 0.1)',
    '--tsb-border': isLightBg.value ? 'rgba(15, 23, 42, 0.14)' : 'rgba(255, 255, 255, 0.14)',
    '--tsb-accent': accentHex.value,
    '--tsb-accent-ink': accentInk.value,
  }
})

// ── Visible sections in owner's order ───────────────────────────────────────
const visibleSections = computed(() => {
  const hidden = new Set(props.config.hidden_sections ?? [])
  return props.config.sections.filter(s => !hidden.has(s))
})

const displayTitle = computed(() => props.config.brand.display_name || props.title || '')
const compactTriggerLabel = computed(() => props.scenes.length > 1 ? 'Areas' : 'Menu')
const websiteHref = computed(() => sanitizeWebsiteUrl(props.config.brand.website_url))
const websiteLabel = computed(() => {
  if (!websiteHref.value) return ''
  return websiteHref.value.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '')
})
const emailHref = computed(() => props.email?.trim() ? `mailto:${props.email.trim()}` : null)
const phoneHref = computed(() => props.phone?.trim() ? `tel:${props.phone.replace(/[^\d+]/g, '')}` : null)
const socialIconsList = computed(() => socialIcons(props.socialLinks ?? undefined))

const hasContactInfo = computed(() =>
  Boolean(websiteHref.value || emailHref.value || phoneHref.value || props.whatsappHref || props.leadFormOn),
)
const canRoute = computed(() => props.scenes.length > 1)
const hasAnyAction = computed(() =>
  props.hasVisits || canRoute.value || (props.config.navigation.show_floor_tabs && props.floors.length > 1),
)

// ── Search, Floor filter, Tree & Drill-down/Accordion ───────────────────────
const searchQuery = ref('')
const activeFloor = ref<string>(ALL_FLOORS)

const floorFilteredScenes = computed(() => {
  if (activeFloor.value === ALL_FLOORS) return props.scenes
  const floor = props.floors.find(f => f.id === activeFloor.value)
  if (!floor) return props.scenes
  const allowed = new Set(floor.sceneIds)
  return props.scenes.filter(s => allowed.has(s.id))
})

const treeNodes = computed(() =>
  buildSidebarTree(floorFilteredScenes.value, props.config.navigation.categories, searchQuery.value),
)

const firstSceneId = computed(() => props.scenes[0]?.id ?? null)

// Drill-down stack of category IDs
const drillStack = ref<string[]>([])

function findNodeById(nodes: SidebarTreeNode[], id: string): SidebarTreeNode | null {
  for (const n of nodes) {
    if (n.id === id) return n
    if (n.children.length) {
      const hit = findNodeById(n.children, id)
      if (hit) return hit
    }
  }
  return null
}

const currentDrillNode = computed(() => {
  const lastId = drillStack.value[drillStack.value.length - 1]
  return lastId ? findNodeById(treeNodes.value, lastId) : null
})

const currentDrillParentLabel = computed(() => {
  if (!drillStack.value.length) return ''
  return currentDrillNode.value?.label || props.config.navigation.all_label || 'Back'
})

const displayedNodes = computed(() => {
  if (searchQuery.value.trim()) {
    return flattenSearchResults(treeNodes.value)
  }
  return currentDrillNode.value ? currentDrillNode.value.children : treeNodes.value
})

function flattenSearchResults(nodes: SidebarTreeNode[]): SidebarTreeNode[] {
  const out: SidebarTreeNode[] = []
  const seen = new Set<string>()
  const walk = (list: SidebarTreeNode[]) => {
    for (const n of list) {
      if (n.kind === 'scene' && n.sceneId && !seen.has(n.sceneId)) {
        seen.add(n.sceneId)
        out.push(n)
      }
      if (n.children.length) walk(n.children)
    }
  }
  walk(nodes)
  return out
}

function pushDrill(node: SidebarTreeNode) {
  drillStack.value = [...drillStack.value, node.id]
}
function popDrill() {
  drillStack.value = drillStack.value.slice(0, -1)
}

watch([activeFloor, () => props.config.navigation.style], () => {
  drillStack.value = []
})

// Accordion expand state
const expandedMap = ref<Record<string, boolean>>({})
function isExpanded(node: SidebarTreeNode): boolean {
  if (node.id in expandedMap.value) return Boolean(expandedMap.value[node.id])
  if (categoryContainsActive(node)) return true
  return Boolean(node.defaultExpanded)
}
function toggleExpand(id: string, fallback = false) {
  const cur = id in expandedMap.value ? expandedMap.value[id] : fallback
  expandedMap.value = { ...expandedMap.value, [id]: !cur }
}
function categoryContainsActive(node: SidebarTreeNode): boolean {
  if (!props.activeSceneId) return false
  if (node.kind === 'scene') return node.sceneId === props.activeSceneId
  return node.children.some(categoryContainsActive)
}
function flattenLeaves(node: SidebarTreeNode): SidebarTreeNode[] {
  const out: SidebarTreeNode[] = []
  for (const ch of node.children) {
    if (ch.kind === 'scene') out.push(ch)
    else out.push(...flattenLeaves(ch))
  }
  return out
}

// ── Directions form ─────────────────────────────────────────────────────────
const showRoute = ref(false)
const routeState = ref<{ from: string; to: string }>({ from: '__here', to: '' })
const effectiveFromId = computed(() =>
  routeState.value.from === '__here' ? props.activeSceneId : routeState.value.from,
)
const routeFields = computed(() => [
  {
    key: 'from' as const,
    label: 'From',
    options: [
      ...(props.activeSceneId ? [{ id: '__here', title: 'Where I am now', disabled: false }] : []),
      ...props.scenes.map(s => ({ id: s.id, title: s.name, disabled: false })),
    ],
  },
  {
    key: 'to' as const,
    label: 'To',
    options: props.scenes.map(s => ({
      id: s.id,
      title: s.name,
      disabled: s.id === effectiveFromId.value,
    })),
  },
])

function toggleRoute() {
  showRoute.value = !showRoute.value
  if (showRoute.value && !routeState.value.to) {
    routeState.value.to = props.scenes.find(s => s.id !== effectiveFromId.value)?.id ?? ''
  }
}

function submitRoute() {
  if (!routeState.value.to || routeState.value.to === effectiveFromId.value) return
  emit('route', routeState.value.from === '__here' ? null : routeState.value.from, routeState.value.to)
  showRoute.value = false
  if (compact.value) setOpen(false)
}

// ── Selection & Screen reader announcement ──────────────────────────────────
const announcement = ref('')
function selectScene(sceneId: string, resetDrill = false) {
  if (resetDrill) drillStack.value = []
  emit('select', sceneId)
  const sc = props.scenes.find(s => s.id === sceneId)
  if (sc) announcement.value = `Now viewing: ${sc.name}`
  if (compact.value && !props.isEditorPreview) setOpen(false)
}

function onVisits() {
  emit('visits')
  if (compact.value && !props.isEditorPreview) setOpen(false)
}

function onPanelKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && compact.value && isOpen.value) {
    e.preventDefault()
    setOpen(false)
    return
  }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    const items = Array.from(panelEl.value?.querySelectorAll<HTMLButtonElement>('.tsb-item, .tsb-back') ?? [])
    const idx = items.indexOf(document.activeElement as HTMLButtonElement)
    if (idx === -1) return
    e.preventDefault()
    const nextIdx = e.key === 'ArrowDown' ? (idx + 1) % items.length : (idx - 1 + items.length) % items.length
    items[nextIdx]?.focus()
  }
}

// ── Report layout state to parent PsvViewer so HUD avoids ALL overlaps ──────
function emitLayout() {
  const hidden = new Set(props.config.hidden_sections ?? [])
  const openDesktop = isOpen.value && !compact.value
  emit('layout-change', {
    open: openDesktop,
    compact: compact.value,
    position: effectivePosition.value,
    widthPx: openDesktop ? widthPx.value : 0,
    hidesBrand: openDesktop && !hidden.has('logo'),
    // The floating column holds contact and social links: hide it only when the panel shows all of it.
    hidesContact: openDesktop && (!hasContactInfo.value || !hidden.has('contact')) && (!socialIconsList.value.length || !hidden.has('social')),
    hidesCta: openDesktop && !hidden.has('cta') && props.ctaEnabled,
  })
}

watch(
  [isOpen, compact, effectivePosition, widthPx, () => props.config.hidden_sections, hasContactInfo, () => socialIconsList.value.length, () => props.ctaEnabled],
  emitLayout,
  { deep: true },
)
</script>

<style scoped>
.tsb-sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

.tsb-host {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 47;
  font-family: inherit;
}

.tsb-scrim {
  position: absolute;
  inset: 0;
  z-index: 59;
  background: rgba(0, 0, 0, 0.42);
  pointer-events: auto;
}

/* Mobile / narrow-embed pill button */
.tsb-open-pill {
  position: absolute;
  top: calc(12px + env(safe-area-inset-top, 0px));
  inset-inline-end: 12px;
  z-index: 47;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-height: 40px;
  padding-inline: 15px;
  border: 1px solid var(--tsb-border);
  border-radius: 999px;
  background: var(--tsb-bg);
  color: var(--tsb-text);
  font: inherit;
  font-size: 13.5px;
  font-weight: 700;
  cursor: pointer;
  pointer-events: auto;
  backdrop-filter: blur(var(--tsb-blur));
  -webkit-backdrop-filter: blur(var(--tsb-blur));
  box-shadow: 0 4px 18px rgba(0, 0, 0, 0.28);
}

/* Main sliding panel */
.tsb {
  position: absolute;
  top: 0;
  bottom: 0;
  width: var(--tsb-w);
  max-width: min(var(--tsb-w), 88vw);
  display: flex;
  flex-direction: column;
  background: var(--tsb-bg);
  color: var(--tsb-text);
  backdrop-filter: blur(var(--tsb-blur)) saturate(160%);
  -webkit-backdrop-filter: blur(var(--tsb-blur)) saturate(160%);
  box-shadow: 0 10px 40px rgba(0, 0, 0, 0.34);
  pointer-events: auto;
  will-change: transform;
  transform: translateX(0);
  transition: transform 260ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease;
  padding-top: env(safe-area-inset-top, 0px);
  padding-bottom: env(safe-area-inset-bottom, 0px);
}

.tsb--left {
  left: 0;
  border-right: 1px solid var(--tsb-border);
  padding-left: env(safe-area-inset-left, 0px);
}
.tsb--right {
  right: 0;
  border-left: 1px solid var(--tsb-border);
  padding-right: env(safe-area-inset-right, 0px);
}

.tsb--left.tsb--collapsed {
  transform: translateX(-102%);
  opacity: 0;
  pointer-events: none;
}
.tsb--right.tsb--collapsed {
  transform: translateX(102%);
  opacity: 0;
  pointer-events: none;
}

.tsb--drawer {
  z-index: 60;
  width: min(304px, 84vw);
  background: var(--tsb-bg-solid);
}
.tsb--drawer.tsb--left {
  border-top-right-radius: 18px;
  border-bottom-right-radius: 18px;
}
.tsb--drawer.tsb--right {
  border-top-left-radius: 18px;
  border-bottom-left-radius: 18px;
}

/* Radius presets */
.tsb--radius-sharp { --tsb-item-r: 2px; --tsb-ctl-r: 4px; }
.tsb--radius-rounded { --tsb-item-r: 10px; --tsb-ctl-r: 10px; }
.tsb--radius-pill { --tsb-item-r: 999px; --tsb-ctl-r: 999px; }

/* Performance: disable blur on touch / low-memory / reduced-transparency */
@media (hover: none) and (pointer: coarse), (prefers-reduced-transparency: reduce) {
  .tsb,
  .tsb-open-pill,
  .tsb-expand-btn {
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
    background: var(--tsb-bg-solid);
  }
}
@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  .tsb,
  .tsb-open-pill,
  .tsb-expand-btn {
    background: var(--tsb-bg-solid);
  }
}
.tsb-host--low-mem .tsb,
.tsb-host--low-mem .tsb-open-pill,
.tsb-host--low-mem .tsb-expand-btn {
  backdrop-filter: none;
  -webkit-backdrop-filter: none;
  background: var(--tsb-bg-solid);
}

.tsb-util {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
  padding: 10px 12px 0;
  min-height: 28px;
}
.tsb-util__spacer { flex: 1; }
.tsb-util__btn {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border: 1px solid var(--tsb-border);
  border-radius: 50%;
  background: var(--tsb-subtle);
  color: var(--tsb-text);
  cursor: pointer;
}
.tsb-util__btn--close { width: 38px; height: 38px; }
.tsb-util__btn:hover { border-color: var(--tsb-accent); }

.tsb-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 6px 14px 14px;
  scrollbar-width: thin;
  scrollbar-color: var(--tsb-border) transparent;
}
.tsb-scroll::-webkit-scrollbar { width: 4px; }
.tsb-scroll::-webkit-scrollbar-thumb { background: var(--tsb-border); border-radius: 999px; }

.tsb-sec { display: flex; flex-direction: column; gap: 6px; }

/* Logo & Brand */
.tsb-brand { align-items: flex-start; padding-bottom: 4px; }
.tsb-logo-wrap { display: inline-flex; max-width: 100%; border-radius: 8px; }
.tsb-logo-wrap--light { background: rgba(255, 255, 255, 0.94); padding: 6px 10px; }
.tsb-logo-wrap--dark { background: rgba(15, 23, 42, 0.85); padding: 6px 10px; }
.tsb-logo { display: block; max-width: 160px; max-height: 58px; width: auto; object-fit: contain; object-position: left center; }
.tsb-brand__name { margin: 2px 0 0; font-size: 14px; font-weight: 800; line-height: 1.25; letter-spacing: 0.01em; }
.tsb-brand__tagline { margin: 0; font-size: 10.5px; letter-spacing: 0.06em; text-transform: uppercase; color: var(--tsb-muted); }

/* Search */
.tsb-search { position: relative; }
.tsb-search__icon { position: absolute; left: 10px; top: 50%; transform: translateY(-50%); color: var(--tsb-muted); pointer-events: none; }
.tsb-search__input {
  width: 100%;
  min-height: 36px;
  padding: 6px 30px 6px 32px;
  border: 1px solid var(--tsb-border);
  border-radius: var(--tsb-ctl-r);
  background: var(--tsb-subtle);
  color: var(--tsb-text);
  font: inherit;
  font-size: 13px;
}
.tsb-search__input::placeholder { color: var(--tsb-muted); }
.tsb-search__clear {
  position: absolute;
  right: 6px;
  top: 50%;
  transform: translateY(-50%);
  width: 24px;
  height: 24px;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--tsb-muted);
  font-size: 16px;
  cursor: pointer;
}

/* Actions */
.tsb-action {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: 36px;
  padding: 6px 12px;
  border: 1px solid var(--tsb-border);
  border-radius: var(--tsb-ctl-r);
  background: var(--tsb-subtle);
  color: var(--tsb-text);
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition: background 140ms ease, border-color 140ms ease;
}
.tsb-action:hover { border-color: var(--tsb-accent); }
.tsb-action--primary,
.tsb-action.is-on {
  background: var(--tsb-accent);
  border-color: var(--tsb-accent);
  color: var(--tsb-accent-ink);
}

.tsb-route {
  display: grid;
  gap: 8px;
  padding: 10px;
  border: 1px solid var(--tsb-border);
  border-radius: var(--tsb-ctl-r);
  background: var(--tsb-subtle);
}
.tsb-route__field { display: grid; gap: 3px; }
.tsb-route__label { font-size: 11px; font-weight: 600; color: var(--tsb-muted); }
.tsb-route__select {
  width: 100%;
  min-height: 34px;
  padding: 4px 8px;
  border: 1px solid var(--tsb-border);
  border-radius: 8px;
  background: #fff;
  color: #111827;
  font: inherit;
  font-size: 12.5px;
}
.tsb-route__go {
  min-height: 36px;
  border: 0;
  border-radius: var(--tsb-ctl-r);
  background: var(--tsb-accent);
  color: var(--tsb-accent-ink);
  font: inherit;
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;
}
.tsb-route__go:disabled { opacity: 0.45; cursor: default; }

.tsb-floors { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 2px; }
.tsb-floor-chip {
  min-height: 28px;
  padding: 0 10px;
  border: 1px solid var(--tsb-border);
  border-radius: 999px;
  background: transparent;
  color: var(--tsb-muted);
  font: inherit;
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
}
.tsb-floor-chip.is-on {
  background: var(--tsb-accent);
  border-color: var(--tsb-accent);
  color: var(--tsb-accent-ink);
}

/* Menu List */
.tsb-back {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  min-height: 34px;
  padding: 4px 8px;
  border: 0;
  border-bottom: 1px solid var(--tsb-border);
  background: transparent;
  color: var(--tsb-muted);
  font: inherit;
  font-size: 12px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  cursor: pointer;
}
.tsb-back:hover { color: var(--tsb-text); }

.tsb-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; }
.tsb-empty { margin: 8px 4px; font-size: 12.5px; color: var(--tsb-muted); }

.tsb-item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: 40px;
  padding: 8px 12px;
  border: 0;
  border-radius: var(--tsb-item-r);
  background: transparent;
  color: var(--tsb-text);
  font: inherit;
  font-size: 13.5px;
  font-weight: 500;
  line-height: 1.3;
  text-align: start;
  cursor: pointer;
  transition: background 140ms ease, color 140ms ease;
}
.tsb-item:hover { background: var(--tsb-subtle); }
.tsb-item.is-active {
  background: var(--tsb-accent);
  color: var(--tsb-accent-ink);
  font-weight: 700;
}
.tsb-item__label { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.tsb-dot { width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; }
.tsb-thumb {
  width: 30px;
  height: 30px;
  border-radius: 6px;
  overflow: hidden;
  flex-shrink: 0;
  background: var(--tsb-subtle);
}
.tsb-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
.tsb-count { font-size: 11px; font-weight: 600; opacity: 0.7; flex-shrink: 0; }
.tsb-chev { flex-shrink: 0; opacity: 0.8; transition: transform 180ms ease; }
.tsb-chev--acc.is-open { transform: rotate(180deg); }

.tsb-sub {
  list-style: none;
  margin: 2px 0 6px;
  padding-inline-start: 12px;
  border-inline-start: 1px solid var(--tsb-border);
  display: grid;
  gap: 2px;
}
.tsb-sub--deep { padding-inline-start: 10px; }
.tsb-item--subcat { min-height: 34px; font-size: 12.5px; font-weight: 600; }
.tsb-item--sub,
.tsb-item--deep { min-height: 34px; font-size: 12.5px; }

/* Contact */
.tsb-divider {
  display: block;
  width: 36px;
  height: 2px;
  background: var(--tsb-accent);
  margin: 4px 0 6px;
}
.tsb-contact__title {
  margin: 0 0 2px;
  font-size: 12.5px;
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}
.tsb-contact__row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 3px 0;
  color: var(--tsb-muted);
  text-decoration: none;
  font-size: 12px;
  line-height: 1.35;
  overflow-wrap: anywhere;
}
.tsb-contact__row--btn {
  border: 0;
  background: transparent;
  padding: 3px 0;
  font: inherit;
  font-size: 12px;
  text-align: start;
  cursor: pointer;
}
.tsb-contact__row:hover { color: var(--tsb-text); }
.tsb-contact__row svg { flex-shrink: 0; opacity: 0.85; }

/* Social */
.tsb-social { flex-direction: row; flex-wrap: wrap; gap: 6px; }
.tsb-social__btn {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border: 1px solid var(--tsb-border);
  border-radius: 50%;
  background: var(--tsb-subtle);
  color: var(--tsb-text);
  transition: border-color 140ms ease, transform 120ms ease;
}
.tsb-social__btn:hover { border-color: var(--tsb-accent); transform: translateY(-1px); }
.tsb-social__btn svg { width: 14px; height: 14px; }

/* CTA */
.tsb-cta {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 40px;
  padding: 8px 14px;
  border-radius: var(--tsb-ctl-r);
  background: var(--tsb-accent);
  color: var(--tsb-accent-ink);
  font-size: 13px;
  font-weight: 700;
  text-decoration: none;
  text-align: center;
  transition: filter 140ms ease;
}
.tsb-cta:hover { filter: brightness(1.08); }

/* Footer */
.tsb-footer {
  padding-top: 6px;
  font-size: 11px;
  color: var(--tsb-muted);
}

/* Desktop collapse / expand handles */
.tsb-collapse-bar {
  display: flex;
  align-items: center;
  padding: 8px 14px 14px;
}
.tsb--right .tsb-collapse-bar { justify-content: flex-end; }
.tsb-collapse-btn,
.tsb-expand-btn {
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  border: 1px solid var(--tsb-border);
  border-radius: 50%;
  background: var(--tsb-subtle);
  color: var(--tsb-text);
  cursor: pointer;
  transition: border-color 140ms ease, background 140ms ease, transform 140ms ease;
}
.tsb-collapse-btn:hover,
.tsb-expand-btn:hover {
  border-color: var(--tsb-accent);
}
.tsb-expand-btn {
  position: absolute;
  bottom: 16px;
  z-index: 47;
  background: var(--tsb-bg);
  backdrop-filter: blur(var(--tsb-blur));
  -webkit-backdrop-filter: blur(var(--tsb-blur));
  pointer-events: auto;
  box-shadow: 0 4px 18px rgba(0, 0, 0, 0.3);
}
.tsb-expand-btn--left { left: 16px; }
.tsb-expand-btn--right { right: 16px; }

/* Keyboard focus clarity (WCAG 2.2 AA) */
.tsb :focus-visible,
.tsb-open-pill:focus-visible,
.tsb-expand-btn:focus-visible {
  outline: 2px solid var(--tsb-accent);
  outline-offset: 2px;
}

/* Larger touch targets on drawer/mobile */
.tsb--drawer .tsb-item,
.tsb--drawer .tsb-action,
.tsb--drawer .tsb-cta {
  min-height: 44px;
  font-size: 14.5px;
}

.tsb-fade-enter-active,
.tsb-fade-leave-active { transition: opacity 180ms ease; }
.tsb-fade-enter-from,
.tsb-fade-leave-to { opacity: 0; }

@media (prefers-reduced-motion: reduce) {
  .tsb,
  .tsb-chev,
  .tsb-action,
  .tsb-item,
  .tsb-fade-enter-active,
  .tsb-fade-leave-active {
    transition: none !important;
  }
}
</style>
