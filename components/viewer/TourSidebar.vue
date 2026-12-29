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
        'tsb-host--editor': isEditorPreview,
      },
    ]"
    :style="themeStyle"
  >
    <!-- Live region for screen readers when navigating between areas -->
    <span class="tsb-sr-only" aria-live="polite">{{ announcement }}</span>

    <!-- The room's name over the photo -->
    <Transition name="tsb-title" mode="out-in" @enter="placeTitle">
      <p v-if="titleShown" ref="titleEl" :key="activeSceneId ?? ''" class="tsb-scene-title" aria-hidden="true">{{ activeSceneName }}</p>
    </Transition>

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
        {
          'tsb--drawer': compact,
          'tsb--collapsed': !isOpen,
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
      <button v-if="compact" type="button" class="tsb-close" aria-label="Close navigation menu" @click="setOpen(false)">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
      </button>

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
            <p v-if="nameInBrand" class="tsb-brand__name">{{ displayTitle }}</p>
            <p v-if="config.brand.tagline" class="tsb-brand__tagline">{{ config.brand.tagline }}</p>
          </div>

          <!-- ── SEARCH ─────────────────────────────────────────────────── -->
          <div
            v-else-if="sectionId === 'search' && config.navigation.show_search && scenes.length > SEARCH_FROM"
            class="tsb-sec tsb-search"
          >
            <svg class="tsb-search__icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
            </svg>
            <input
              v-model="searchQuery"
              type="search"
              class="tsb-search__input"
              placeholder="Search"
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
            class="tsb-sec"
          >
            <button v-if="hasVisits" type="button" class="tsb-item" @click="onVisits">
              <span class="tsb-item__label">Guided visits</span>
              <svg class="tsb-item__icon" width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>
            </button>
            <button v-if="canRoute" type="button" class="tsb-item" :aria-expanded="showRoute" @click="toggleRoute">
              <span class="tsb-item__label">Directions</span>
              <svg class="tsb-chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="showRoute ? 'm6 15 6-6 6 6' : 'm9 6 6 6-6 6'" /></svg>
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
              class="tsb-item tsb-back"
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
          <div v-else-if="sectionId === 'contact' && hasContactInfo" class="tsb-sec tsb-contact" :class="{ 'tsb-push': sectionId === pushedSection }">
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
          <div v-else-if="sectionId === 'social' && socialIconsList.length" class="tsb-sec tsb-social" :class="{ 'tsb-push': sectionId === pushedSection }">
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
          <div v-else-if="sectionId === 'cta' && ctaEnabled && ctaHref && ctaText" class="tsb-sec" :class="{ 'tsb-push': sectionId === pushedSection }">
            <a :href="ctaHref" target="_blank" rel="noopener noreferrer" class="tsb-item tsb-cta" @click="emit('cta')">
              <span class="tsb-item__label">{{ ctaText }}</span>
            </a>
          </div>

          <!-- ── CREDIT / ATTRIBUTION FOOTER ────────────────────────────── -->
          <div
            v-else-if="sectionId === 'footer' && whiteLabel && config.brand.credit_text"
            class="tsb-sec tsb-footer"
            :class="{ 'tsb-push': sectionId === pushedSection }"
          >
            {{ config.brand.credit_text }}
          </div>
        </template>
      </div>

      <!-- Desktop: hide the panel, or move it to the other side -->
      <div v-if="!compact" class="tsb-bar">
        <button type="button" class="tsb-round" :aria-expanded="true" aria-controls="tour-sidebar-panel" aria-label="Collapse navigation menu" title="Hide menu" @click="setOpen(false)">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="effectivePosition === 'left' ? 'm14.5 18-6-6 6-6' : 'm9.5 18 6-6-6-6'" /></svg>
        </button>
        <button v-if="config.visitor_can_move && !isEditorPreview" type="button" class="tsb-flip" :title="flipLabel" :aria-label="flipLabel" @click="flipSide">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3 4 7l4 4" /><path d="M4 7h16" /><path d="m16 21 4-4-4-4" /><path d="M20 17H4" /></svg>
        </button>
      </div>
    </aside>

    <!-- Desktop re-expand handle when collapsed -->
    <button
      v-if="!compact && !isOpen"
      type="button"
      class="tsb-round tsb-expand-btn"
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
import { hexToRgba, readableTextColor } from '~/shared/utils/contrast'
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
  /** The room's name is on the photo already: no need for the passing one. */
  showsTitle: boolean
  /** Phones: the menu is open over the photo. */
  drawer: boolean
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
  /** Changes when a button at the top of the photo comes, goes or changes size. */
  topKey?: string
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
  topKey: '',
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

// ── The room's name makes way for whatever else is at the top of the photo ──
// Nothing in its way: it stays as designed. Something is: it wraps beside it,
// or, when that leaves too little room, goes below it. Worked out when the room,
// the window or those buttons change, never while the visitor looks around.
const TITLE_BLOCKERS = '.mode-switch, .version-switch, .interior-back, .venue-map-btn, .plot-map-btn, .map3d-btn, .plot-legend'
const TITLE_GAP_PX = 24
const titleEl = ref<HTMLElement | null>(null)

function placeTitle(entering?: Element) {
  const title = (entering ?? titleEl.value) as HTMLElement | null
  const root = hostEl.value?.parentElement
  if (!title || !root) return
  title.style.maxWidth = title.style.top = ''
  const blockers = [...root.querySelectorAll<HTMLElement>(TITLE_BLOCKERS)]
    .filter(el => !/-leave-(active|to)/.test(el.className)) // on its way out
    .map(el => el.getBoundingClientRect())
    .filter(r => r.width && r.height)
  if (!blockers.length) return
  // The words themselves: a wrapped line leaves its box wider than the text.
  const range = document.createRange()
  range.selectNodeContents(title)
  const hit = () => {
    const t = range.getBoundingClientRect()
    return blockers.filter(r => r.left < t.right + TITLE_GAP_PX && r.right > t.left - TITLE_GAP_PX && r.top < t.bottom && r.bottom > t.top)
  }
  const inWay = hit()
  if (!inWay.length) return
  const beside = Math.min(...inWay.map(r => r.left)) - TITLE_GAP_PX - title.getBoundingClientRect().left
  if (beside > 0) {
    title.style.maxWidth = `${Math.floor(beside)}px`
    const lines = title.clientHeight / parseFloat(getComputedStyle(title).lineHeight)
    if (lines < 2.5 && title.scrollWidth <= title.clientWidth && !hit().length) return
  }
  title.style.maxWidth = ''
  // Going below one button may meet the next one down.
  for (let i = 0, below = inWay; below.length && i < 4; i++, below = hit()) {
    title.style.top = `${Math.round(Math.max(...below.map(r => r.bottom)) - root.getBoundingClientRect().top + 14)}px`
  }
}
watch(() => props.topKey, () => placeTitle(), { flush: 'post' })

function onResize() {
  updateCompact()
  placeTitle()
}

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
    ro = new ResizeObserver(onResize)
    ro.observe(hostEl.value.parentElement)
  }
  updateCompact()
  loadVisitorState()
  emitLayout()
  void nextTick(() => placeTitle())
  void document.fonts?.ready.then(() => placeTitle())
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
const RADIUS_PX = { sharp: '0px', rounded: '8px', pill: '24px' } as const
const widthPx = computed(() => SIDEBAR_WIDTH_PX[props.config.width] ?? SIDEBAR_WIDTH_PX.standard)
const bgHex = computed(() => props.config.theme.bg_color)
const textHex = computed(() => resolvedSidebarTextColor(props.config.theme))
const accentHex = computed(() => props.config.theme.accent_color)
const accentInk = computed(() => readableTextColor(accentHex.value, 1))
const flipLabel = computed(() => effectivePosition.value === 'left' ? 'Move menu to right' : 'Move menu to left')

const themeStyle = computed(() => {
  const op = props.lowMemory ? Math.max(0.94, props.config.theme.bg_opacity) : props.config.theme.bg_opacity
  const solidOp = Math.max(0.92, op)
  return {
    '--tsb-w': `${widthPx.value}px`,
    '--tsb-bg': hexToRgba(bgHex.value, op),
    '--tsb-bg-solid': hexToRgba(bgHex.value, solidOp),
    '--tsb-blur': props.lowMemory ? '0px' : `${props.config.theme.blur_px}px`,
    '--tsb-text': textHex.value,
    '--tsb-muted': hexToRgba(textHex.value, 0.78),
    '--tsb-hover': hexToRgba(textHex.value, 0.1),
    '--tsb-line': hexToRgba(textHex.value, 0.38),
    '--tsb-r': RADIUS_PX[props.config.theme.border_radius] ?? '0px',
    '--tsb-nav-h': `${props.scenes.length * 40}px`,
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
/** Fewer scenes than this are quicker to read than to search. */
const SEARCH_FROM = 12
/** The contact details carry the name; without them, or without a logo, it goes on top. */
const nameInBrand = computed(() => Boolean(displayTitle.value)
  && (!(props.config.brand.show_logo && props.logoUrl) || !hasContactInfo.value || !visibleSections.value.includes('contact')))
/** Whether a section has anything in it for this tour. */
function sectionShown(id: string): boolean {
  if (id === 'cta') return Boolean(props.ctaEnabled && props.ctaHref && props.ctaText)
  if (id === 'contact') return hasContactInfo.value
  if (id === 'social') return socialIconsList.value.length > 0
  if (id === 'footer') return Boolean(props.whiteLabel && props.config.brand.credit_text)
  return false
}
/** The first details block under the menu, pushed down to the bottom of the panel. */
const pushedSection = computed(() => {
  const list = visibleSections.value
  return list.slice(list.indexOf('categories') + 1).find(id => id !== 'cta' && sectionShown(id)) ?? null
})
const activeSceneName = computed(() => props.scenes.find(s => s.id === props.activeSceneId)?.name ?? '')
const titleShown = computed(() => props.config.navigation.show_scene_title && isOpen.value && !compact.value && Boolean(activeSceneName.value))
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
    showsTitle: titleShown.value,
    drawer: isOpen.value && compact.value,
  })
}

watch(
  [isOpen, compact, effectivePosition, widthPx, () => props.config.hidden_sections, hasContactInfo, () => socialIconsList.value.length, () => props.ctaEnabled, titleShown],
  emitLayout,
  { deep: true },
)
</script>

<style scoped>
/* A flat panel in the owner's colour: one text size, one highlighted row, air instead of boxes. */
.tsb-sr-only {
  position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; border: 0;
  overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap;
}

.tsb-host {
  --tsb-inset: 16px;   /* panel edge → highlighted row */
  --tsb-pad: 16px;     /* row edge → its text */
  position: absolute;
  inset: 0;
  z-index: 47;
  pointer-events: none;
  font-family: inherit;
}

/* The room's name, large over the photo */
.tsb-scene-title {
  position: absolute;
  top: calc(30px + env(safe-area-inset-top, 0px));
  left: 38px;
  z-index: 46;
  max-width: min(46%, 640px);
  margin: 0;
  color: #fff;
  font-family: var(--font-display);
  font-size: clamp(26px, 2.7vw, 42px);
  font-weight: 600;
  line-height: 1.12;
  letter-spacing: 0.01em;
  text-transform: uppercase;
  text-wrap: balance;
  text-shadow: 0 2px 4px rgba(0, 0, 0, 0.45), 0 2px 22px rgba(0, 0, 0, 0.45);
}
.tsb-host--left .tsb-scene-title { left: calc(var(--tsb-w) + 38px + env(safe-area-inset-left, 0px)); }
.tsb-host--editor .tsb-scene-title { top: 140px; }
.tsb-title-enter-active { transition: opacity 320ms ease, transform 420ms cubic-bezier(0.22, 1, 0.36, 1); }
.tsb-title-leave-active { transition: opacity 140ms ease; }
.tsb-title-enter-from { opacity: 0; transform: translateY(8px); }
.tsb-title-leave-to { opacity: 0; }

.tsb-scrim { position: absolute; inset: 0; z-index: 59; background: rgba(0, 0, 0, 0.45); pointer-events: auto; }

/* Phones: the button that opens the menu */
.tsb-open-pill {
  position: absolute;
  top: calc(12px + env(safe-area-inset-top, 0px));
  inset-inline-end: 12px;
  z-index: 47;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding-inline: 16px;
  border: 0;
  border-radius: var(--tsb-r);
  background: var(--tsb-bg-solid);
  color: var(--tsb-text);
  font: inherit;
  font-size: 15px;
  font-weight: 600;
  cursor: pointer;
  pointer-events: auto;
  box-shadow: 0 4px 18px rgba(0, 0, 0, 0.28);
}

/* The panel */
.tsb {
  position: absolute;
  top: 0;
  bottom: 0;
  width: var(--tsb-w);
  display: flex;
  flex-direction: column;
  background: var(--tsb-bg);
  color: var(--tsb-text);
  backdrop-filter: blur(var(--tsb-blur));
  -webkit-backdrop-filter: blur(var(--tsb-blur));
  pointer-events: auto;
  will-change: transform;
  transition: transform 320ms cubic-bezier(0.22, 1, 0.36, 1), visibility 0s;
  padding-top: env(safe-area-inset-top, 0px);
  padding-bottom: env(safe-area-inset-bottom, 0px);
}
.tsb--left { left: 0; padding-left: env(safe-area-inset-left, 0px); }
.tsb--right { right: 0; padding-right: env(safe-area-inset-right, 0px); }
.tsb--collapsed { visibility: hidden; pointer-events: none; transition: transform 260ms cubic-bezier(0.4, 0, 0.6, 1), visibility 0s 260ms; }
.tsb--left.tsb--collapsed { transform: translateX(-100%); }
.tsb--right.tsb--collapsed { transform: translateX(100%); }
.tsb--drawer { z-index: 60; width: min(320px, 86vw); background: var(--tsb-bg-solid); box-shadow: 0 0 50px rgba(0, 0, 0, 0.4); }

/* No blur where it costs too much, or was asked not to be there */
@media (hover: none) and (pointer: coarse), (prefers-reduced-transparency: reduce) {
  .tsb { backdrop-filter: none; -webkit-backdrop-filter: none; background: var(--tsb-bg-solid); }
}
.tsb-host--low-mem .tsb { backdrop-filter: none; -webkit-backdrop-filter: none; background: var(--tsb-bg-solid); }

.tsb-close {
  position: absolute;
  top: calc(14px + env(safe-area-inset-top, 0px));
  right: 12px;
  z-index: 1;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border: 0;
  background: none;
  color: inherit;
  cursor: pointer;
}

/* The menu scrolls by itself; the logo, booking and contact details stay in sight. */
.tsb-scroll {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding: 32px var(--tsb-inset) 8px;
  overflow-y: auto;
  overscroll-behavior: contain;
}
.tsb-sec { flex-shrink: 0; display: flex; flex-direction: column; }
.tsb-nav {
  flex: 0 1 auto;
  padding-bottom: 18px;
  margin-bottom: -4px;
  -webkit-mask-image: linear-gradient(to top, transparent, #000 26px);
  mask-image: linear-gradient(to top, transparent, #000 26px);
  min-height: min(var(--tsb-nav-h, 220px), 220px);
  overflow-y: auto;
  overscroll-behavior: contain;
}
.tsb-nav, .tsb-scroll { scrollbar-width: thin; scrollbar-color: var(--tsb-line) transparent; }
/* The first block after the menu sinks to the bottom of the panel */
.tsb-push { margin-top: auto; }

/* Logo */
.tsb-brand { align-items: flex-start; gap: 10px; padding: 0 var(--tsb-pad) 28px; }
.tsb-logo-wrap { display: inline-flex; max-width: 100%; }
.tsb-logo-wrap--light { background: #fff; padding: 10px 12px; }
.tsb-logo-wrap--dark { background: #14181f; padding: 10px 12px; }
.tsb-logo { display: block; max-width: min(200px, 100%); max-height: 84px; width: auto; object-fit: contain; object-position: left center; }
.tsb-brand__name { margin: 0; font-size: 22px; font-weight: 600; line-height: 1.2; }
.tsb-brand__tagline { margin: 0; font-size: 14px; line-height: 1.4; color: var(--tsb-muted); }

/* One row style for everything you can press */
.tsb-item {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: 44px;
  padding: 9px var(--tsb-pad);
  border: 0;
  border-radius: var(--tsb-r);
  background: transparent;
  color: var(--tsb-text);
  font: inherit;
  font-size: 17.5px;
  font-weight: 400;
  line-height: 1.3;
  text-align: start;
  text-decoration: none;
  cursor: pointer;
  transition: background 160ms ease, color 160ms ease;
}
.tsb-item:hover { background: var(--tsb-hover); }
.tsb-item.is-active { background: var(--tsb-accent); color: var(--tsb-accent-ink); }
.tsb-item__label { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.tsb-item__icon { flex-shrink: 0; }
.tsb-dot { width: 9px; height: 9px; border-radius: 50%; flex-shrink: 0; }
.tsb-thumb { width: 32px; height: 32px; margin-block: -4px; overflow: hidden; flex-shrink: 0; border-radius: min(var(--tsb-r), 8px); background: var(--tsb-hover); }
.tsb-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
.tsb-count { flex-shrink: 0; font-size: 14px; font-variant-numeric: tabular-nums; opacity: 0.7; }
.tsb-chev { width: 18px; height: 18px; flex-shrink: 0; transition: transform 200ms ease; }
.tsb-chev--acc.is-open { transform: rotate(180deg); }

.tsb-list, .tsb-sub { list-style: none; margin: 0; padding: 0; }
.tsb-sub { padding-bottom: 8px; }
.tsb-sub .tsb-item { min-height: 40px; padding-inline-start: calc(var(--tsb-pad) + 16px); font-size: 16px; }
.tsb-sub--deep .tsb-item { padding-inline-start: calc(var(--tsb-pad) + 32px); }
.tsb-back { margin-bottom: 4px; font-weight: 600; }
.tsb-back svg { margin-inline-start: -4px; }
.tsb-empty { margin: 0; padding: 10px var(--tsb-pad); font-size: 15px; color: var(--tsb-muted); }

/* Search: a quiet line, not a box */
.tsb-search { position: relative; margin: 0 var(--tsb-pad) 12px; }
.tsb-search__icon { position: absolute; left: 0; top: 50%; transform: translateY(-50%); color: var(--tsb-muted); pointer-events: none; }
.tsb-search__input {
  width: 100%;
  height: 44px;
  padding: 0 32px 0 28px;
  border: 0;
  border-bottom: 1px solid var(--tsb-line);
  border-radius: 0;
  background: none;
  color: var(--tsb-text);
  font: inherit;
  font-size: 16px;
  appearance: none;
}
.tsb-search__input::-webkit-search-cancel-button { display: none; }
.tsb-search__input::placeholder { color: var(--tsb-muted); opacity: 1; }
.tsb .tsb-search__input:focus { outline: none; border-bottom-color: var(--tsb-text); }
.tsb-search__clear { position: absolute; right: -8px; top: 50%; transform: translateY(-50%); width: 36px; height: 36px; border: 0; background: none; color: inherit; font-size: 20px; cursor: pointer; }

/* Directions form */
.tsb-route { display: grid; gap: 12px; padding: 8px var(--tsb-pad) 16px; }
.tsb-route__field { display: grid; gap: 4px; }
.tsb-route__label { font-size: 14px; color: var(--tsb-muted); }
.tsb-route__select { width: 100%; height: 44px; padding: 0 10px; border: 0; border-radius: var(--tsb-r); background: #fff; color: #14181f; font: inherit; font-size: 16px; }
.tsb-route__go { min-height: 44px; border: 0; border-radius: var(--tsb-r); background: var(--tsb-accent); color: var(--tsb-accent-ink); font: inherit; font-size: 16px; font-weight: 600; cursor: pointer; }
.tsb-route__go:disabled { opacity: 0.5; cursor: default; }

.tsb-floors { display: flex; flex-wrap: wrap; gap: 4px; padding: 8px var(--tsb-pad); }
.tsb-floor-chip { min-height: 36px; padding: 0 12px; border: 0; border-radius: var(--tsb-r); background: var(--tsb-hover); color: inherit; font: inherit; font-size: 15px; cursor: pointer; }
.tsb-floor-chip.is-on { background: var(--tsb-accent); color: var(--tsb-accent-ink); }

/* Contact */
.tsb-contact { padding: 24px var(--tsb-pad) 8px; }
.tsb-divider { width: 40px; height: 4px; margin-bottom: 10px; background: var(--tsb-accent); }
.tsb-contact__title { margin: 0 0 6px; font-size: 17.5px; font-weight: 600; line-height: 1.3; text-transform: uppercase; }
.tsb-contact__row {
  display: flex; align-items: center; gap: 8px; min-height: 32px; padding: 3px 0; border: 0; background: none;
  color: var(--tsb-text); font: inherit; font-size: 15px; line-height: 1.35; text-align: start;
  text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 3px; overflow-wrap: anywhere; cursor: pointer;
}
.tsb-contact__row:hover { text-decoration-thickness: 2px; }
.tsb-contact__row svg { flex-shrink: 0; }

.tsb-social { flex-direction: row; flex-wrap: wrap; gap: 4px; padding: 4px calc(var(--tsb-pad) - 10px); }
.tsb-social__btn { display: grid; place-items: center; width: 40px; height: 40px; border-radius: var(--tsb-r); color: var(--tsb-text); transition: background 160ms ease; }
.tsb-social__btn:hover { background: var(--tsb-hover); }
.tsb-social__btn svg { width: 19px; height: 19px; }

.tsb-footer { padding: 12px var(--tsb-pad) 4px; font-size: 14px; line-height: 1.5; color: var(--tsb-text); }

/* Close and reopen */
.tsb-bar { display: flex; align-items: center; justify-content: space-between; padding: 8px 16px 16px; }
.tsb--right .tsb-bar { flex-direction: row-reverse; }
.tsb-round {
  display: grid; place-items: center; width: 46px; height: 46px; border: 2px solid var(--tsb-text); border-radius: 50%;
  background: var(--tsb-accent); color: var(--tsb-accent-ink); cursor: pointer; transition: transform 160ms ease;
}
.tsb-round:hover { transform: scale(1.06); }
.tsb-round:active { transform: scale(0.96); }
.tsb-flip { display: grid; place-items: center; width: 44px; height: 44px; border: 0; background: none; color: var(--tsb-muted); cursor: pointer; }
.tsb-flip:hover { color: var(--tsb-text); }
.tsb-expand-btn { position: absolute; bottom: calc(16px + env(safe-area-inset-bottom, 0px)); z-index: 47; pointer-events: auto; }
.tsb-expand-btn--left { left: calc(16px + env(safe-area-inset-left, 0px)); }
.tsb-expand-btn--right { right: calc(16px + env(safe-area-inset-right, 0px)); }

/* Keyboard focus: text colour, so it shows on the highlighted row too */
.tsb :focus-visible { outline: 2px solid var(--tsb-text); outline-offset: -2px; }
.tsb-round:focus-visible, .tsb-open-pill:focus-visible { outline: 3px solid #fff; outline-offset: 2px; }

/* Phones and small frames: the whole panel scrolls as one */
.tsb--drawer .tsb-nav { flex-shrink: 0; margin-bottom: 0; padding-bottom: 0; overflow: visible; -webkit-mask-image: none; mask-image: none; }
.tsb--drawer .tsb-scroll { padding-top: 24px; padding-bottom: 24px; }
.tsb--drawer .tsb-brand { padding-right: 48px; }

.tsb-fade-enter-active, .tsb-fade-leave-active { transition: opacity 200ms ease; }
.tsb-fade-enter-from, .tsb-fade-leave-to { opacity: 0; }

@media (max-height: 700px) {
  .tsb-scroll { padding-top: 22px; }
  .tsb-brand { padding-bottom: 18px; }
  .tsb-logo { max-height: 60px; }
}
@media (prefers-reduced-motion: reduce) {
  .tsb, .tsb *, .tsb-round, .tsb-title-enter-active, .tsb-title-leave-active, .tsb-fade-enter-active, .tsb-fade-leave-active { transition: none !important; }
}
</style>
