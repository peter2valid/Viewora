<template>
  <aside class="ss" :class="`ss--${config.position === 'right' ? 'left' : 'right'}`" aria-label="Branded sidebar settings">
    <header class="ss__head">
      <strong>Branded sidebar</strong>
      <button type="button" class="ss__x" aria-label="Close sidebar settings" @click="emit('close')">×</button>
    </header>

    <div class="ss__body">
      <section>
        <label class="ss__row">
          <span>Show a sidebar in this tour<small>It takes the place of the scene list at the bottom.</small></span>
          <input type="checkbox" role="switch" :checked="config.enabled" @change="set({ enabled: checked($event) })" />
        </label>
      </section>

      <template v-if="config.enabled">
        <p class="ss__note ss__note--small-screen">The live preview needs a wider screen. Use Preview to see it here.</p>

        <section>
          <h3>Layout</h3>
          <div v-for="g in layoutChoices" :key="g.label" class="ss__field">
            <span>{{ g.label }}</span>
            <div class="ss__seg" role="group" :aria-label="g.label">
              <button v-for="o in g.options" :key="o.value" type="button" :aria-pressed="g.value === o.value" @click="g.pick(o.value)">{{ o.label }}</button>
            </div>
          </div>
          <label class="ss__row"><span>Visitors can move it to the other side</span>
            <input type="checkbox" :checked="config.visitor_can_move" @change="set({ visitor_can_move: checked($event) })" /></label>
          <label class="ss__row"><span>Remember each visitor's choice<small>Turn off for a shared screen, such as a reception kiosk.</small></span>
            <input type="checkbox" :checked="config.remember_visitor_state" @change="set({ remember_visitor_state: checked($event) })" /></label>
        </section>

        <section>
          <h3>Colours</h3>
          <div class="ss__presets">
            <button v-for="p in SIDEBAR_THEME_PRESETS" :key="p.id" type="button" :title="p.description" @click="set({ theme: { ...p.theme } })">
              <i :style="{ background: p.theme.bg_color, borderColor: p.theme.accent_color }" aria-hidden="true" />{{ p.label }}
            </button>
          </div>
          <label class="ss__row"><span>Background</span><input type="color" :value="config.theme.bg_color" @input="theme({ bg_color: text($event) })" /></label>
          <label class="ss__row"><span>Highlight</span><input type="color" :value="config.theme.accent_color" @input="theme({ accent_color: text($event) })" /></label>
          <label class="ss__row"><span>Choose text colour for me</span>
            <input type="checkbox" :checked="!config.theme.text_color" @change="theme({ text_color: checked($event) ? null : inkHex })" /></label>
          <label v-if="config.theme.text_color" class="ss__row"><span>Text</span><input type="color" :value="config.theme.text_color" @input="theme({ text_color: text($event) })" /></label>
          <p class="ss__contrast" :class="{ 'is-low': contrast < 4.5 }" role="status">
            {{ contrast < 4.5 ? 'Low contrast: this text may be hard to read' : 'Text is easy to read' }} ({{ contrast.toFixed(1) }}:1)
          </p>
          <label class="ss__field"><span>Opacity {{ Math.round(config.theme.bg_opacity * 100) }}%</span>
            <input type="range" min="0.35" max="1" step="0.01" :value="config.theme.bg_opacity" @input="theme({ bg_opacity: Number(text($event)) })" /></label>
          <label class="ss__field"><span>Blur {{ config.theme.blur_px }}px</span>
            <input type="range" min="0" max="32" step="1" :value="config.theme.blur_px" @input="theme({ blur_px: Number(text($event)) })" /></label>
        </section>

        <section>
          <h3>Sections</h3>
          <ul v-sidebar-sort="{ group: 'sections', onDrop: dropSection }" class="ss__list">
            <li v-for="(id, i) in config.sections" :key="id" class="ss__item" :class="{ 'is-off': hidden(id) }" :data-section="id">
              <span class="sb-grip" aria-hidden="true">⠿</span>
              <span class="ss__grow">{{ SIDEBAR_SECTION_LABELS[id] }}</span>
              <button type="button" class="sb-mini" :disabled="i === 0" :aria-label="`Move ${SIDEBAR_SECTION_LABELS[id]} up`" @click="moveSection(id, i - 1)">↑</button>
              <button type="button" class="sb-mini" :disabled="i === config.sections.length - 1" :aria-label="`Move ${SIDEBAR_SECTION_LABELS[id]} down`" @click="moveSection(id, i + 1)">↓</button>
              <input type="checkbox" :checked="!hidden(id)" :aria-label="`Show ${SIDEBAR_SECTION_LABELS[id]}`" @change="toggleSection(id)" />
            </li>
          </ul>
          <p class="ss__note">Contact, social links and the action button only show once they're filled in under Details.</p>
        </section>

        <section>
          <h3>Name and credit</h3>
          <label class="ss__row"><span>Show the logo</span><input type="checkbox" :checked="config.brand.show_logo" @change="brand({ show_logo: checked($event) })" /></label>
          <div class="ss__field">
            <span>Behind the logo</span>
            <div class="ss__seg" role="group" aria-label="Behind the logo">
              <button v-for="o in LOGO_BACKDROPS" :key="o.value" type="button" :aria-pressed="config.theme.logo_backdrop === o.value" @click="theme({ logo_backdrop: o.value })">{{ o.label }}</button>
            </div>
          </div>
          <label v-for="f in brandFields" :key="f.key" class="ss__field"><span>{{ f.label }}</span>
            <input type="text" :value="config.brand[f.key] ?? ''" :maxlength="f.max" :placeholder="f.placeholder" @input="brand({ [f.key]: text($event) || null })" /></label>
        </section>

        <section>
          <h3>Categories</h3>
          <div class="ss__field">
            <span>Opening a category</span>
            <div class="ss__seg" role="group" aria-label="Opening a category">
              <button v-for="o in NAV_STYLES" :key="o.value" type="button" :aria-pressed="config.navigation.style === o.value" @click="nav({ style: o.value })">{{ o.label }}</button>
            </div>
          </div>
          <label v-for="t in navToggles" :key="t.key" class="ss__row"><span>{{ t.label }}</span>
            <input type="checkbox" :checked="config.navigation[t.key]" @change="nav({ [t.key]: checked($event) })" /></label>

          <template v-if="!categories.length">
            <p class="ss__note">Right now the sidebar follows your scene categories.</p>
            <button type="button" class="ss__btn" @click="startCustom">Arrange them myself</button>
          </template>
          <template v-else>
            <ul v-sidebar-sort="{ group: 'categories', onDrop: ops.dropCategory }" class="ss__cats" data-parent="">
              <SidebarCategoryRow
                v-for="(c, i) in roots" :key="c.id" :cat="c" :categories="categories" :scenes="scenes"
                :parent-id="null" :index="i" :sibling-count="roots.length" :ops="ops"
              />
            </ul>
            <div class="ss__loose">
              <span>Not in a category<small>These show below the categories.</small></span>
              <ul v-sidebar-sort="{ group: 'scenes', onDrop: ops.dropScene }" data-list="">
                <li v-for="s in loose" :key="s.id" class="ss__item" :data-scene="s.id">
                  <span class="sb-grip" aria-hidden="true">⠿</span><span class="ss__grow">{{ s.name }}</span>
                  <select value="" :aria-label="`Category for ${s.name}`" @change="ops.placeScene(s.id, text($event) || null)">
                    <option value="">No category</option>
                    <option v-for="c in categories" :key="c.id" :value="c.id">{{ c.label }}</option>
                  </select>
                </li>
              </ul>
            </div>
            <div class="ss__btns">
              <button type="button" class="ss__btn" @click="addCategory">Add a category</button>
              <button type="button" class="ss__btn" @click="nav({ categories: [] })">Follow scene categories</button>
            </div>
          </template>
        </section>

        <section>
          <button type="button" class="ss__btn" @click="reset">Reset sidebar to defaults</button>
        </section>
      </template>
    </div>

    <footer class="ss__foot" aria-live="polite">{{ saving ? 'Saving…' : 'Changes save by themselves. Undo works here too.' }}</footer>
  </aside>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { contrastRatio, contrastRatioRgb, compositeRgb, hexToRgb } from '~/shared/utils/contrast'
import {
  SIDEBAR_SECTION_LABELS, SIDEBAR_THEME_PRESETS, categoriesFromGroups, cloneDefaultSidebar, placeCategory, placeScene,
  removeCategory, resolvedSidebarTextColor, scenesInCategory,
  type SidebarBrand, type SidebarConfig, type SidebarNavigation, type SidebarSceneInput, type SidebarSectionId, type SidebarTheme,
} from '~/shared/utils/sidebarConfig'
import { vSidebarSort, type SidebarDrop, type SidebarTreeOps } from '~/features/editor/composables/sidebarSort'
import SidebarCategoryRow from '~/features/editor/components/SidebarCategoryRow.vue'

const props = defineProps<{
  config: SidebarConfig
  scenes: SidebarSceneInput[]
  saving: boolean
  /** The plan lets the owner replace the Viewora credit with their own. */
  whiteLabel: boolean
}>()
const emit = defineEmits<{ (e: 'update', config: SidebarConfig): void; (e: 'close'): void }>()

const checked = (e: Event) => (e.target as HTMLInputElement).checked
const text = (e: Event) => (e.target as HTMLInputElement | HTMLSelectElement).value
const set = (patch: Partial<SidebarConfig>) => emit('update', { ...props.config, ...patch })
const theme = (patch: Partial<SidebarTheme>) => set({ theme: { ...props.config.theme, ...patch } })
const brand = (patch: Partial<SidebarBrand>) => set({ brand: { ...props.config.brand, ...patch } })
const nav = (patch: Partial<SidebarNavigation>) => set({ navigation: { ...props.config.navigation, ...patch } })

const layoutChoices = computed(() => [
  { label: 'Side', value: props.config.position, options: [{ value: 'left', label: 'Left' }, { value: 'right', label: 'Right' }], pick: (v: string) => set({ position: v as SidebarConfig['position'] }) },
  { label: 'Width', value: props.config.width, options: [{ value: 'compact', label: 'Compact' }, { value: 'standard', label: 'Standard' }, { value: 'wide', label: 'Wide' }], pick: (v: string) => set({ width: v as SidebarConfig['width'] }) },
  { label: 'When the tour opens (phones start closed)', value: props.config.default_state, options: [{ value: 'open', label: 'Open' }, { value: 'collapsed', label: 'Closed' }], pick: (v: string) => set({ default_state: v as SidebarConfig['default_state'] }) },
  { label: 'Corners', value: props.config.theme.border_radius, options: [{ value: 'sharp', label: 'Sharp' }, { value: 'rounded', label: 'Rounded' }, { value: 'pill', label: 'Pill' }], pick: (v: string) => theme({ border_radius: v as SidebarTheme['border_radius'] }) },
])
const LOGO_BACKDROPS = [{ value: 'none', label: 'Nothing' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }] as const
const NAV_STYLES = [{ value: 'drilldown', label: 'Own list' }, { value: 'accordion', label: 'Drops down' }] as const
const navToggles = [
  { key: 'show_counts', label: 'Show how many scenes are inside' },
  { key: 'show_thumbnails', label: 'Show small photos' },
  { key: 'show_floor_tabs', label: 'Show floors' },
] as const

type BrandText = 'display_name' | 'tagline' | 'website_url' | 'credit_text'
const brandFields = computed(() => {
  const fields: { key: BrandText; label: string; max: number; placeholder: string }[] = [
    { key: 'display_name', label: 'Name', max: 80, placeholder: 'The tour title' },
    { key: 'tagline', label: 'Tagline', max: 100, placeholder: '' },
    { key: 'website_url', label: 'Website', max: 300, placeholder: 'example.com' },
  ]
  if (props.whiteLabel) fields.push({ key: 'credit_text', label: 'Credit line', max: 80, placeholder: 'Created by…' })
  return fields
})

// ── Contrast, against the darkest and brightest photo that could be behind it ──
const inkHex = computed(() => resolvedSidebarTextColor(props.config.theme))
const contrast = computed(() => {
  const { bg_color, bg_opacity } = props.config.theme
  if (bg_opacity >= 1) return contrastRatio(inkHex.value, bg_color)
  const over = (v: number) => contrastRatioRgb(hexToRgb(inkHex.value), compositeRgb(hexToRgb(bg_color), bg_opacity, { r: v, g: v, b: v }))
  return Math.min(over(0), over(255))
})

// ── Sections ──
const hidden = (id: SidebarSectionId) => props.config.hidden_sections.includes(id)
function toggleSection(id: SidebarSectionId) {
  set({ hidden_sections: hidden(id) ? props.config.hidden_sections.filter(s => s !== id) : [...props.config.hidden_sections, id] })
}
function moveSection(id: SidebarSectionId, index: number) {
  const sections = props.config.sections.filter(s => s !== id)
  sections.splice(index, 0, id)
  set({ sections })
}
const dropSection = (d: SidebarDrop) => moveSection(d.item.dataset.section as SidebarSectionId, d.index)

// ── Categories ──
const categories = computed(() => props.config.navigation.categories)
const roots = computed(() => categories.value.filter(c => !c.parent_id || !categories.value.some(p => p.id === c.parent_id)))
const loose = computed(() => {
  const inside = new Set(categories.value.flatMap(c => scenesInCategory(c, categories.value, props.scenes).map(s => s.id)))
  return props.scenes.filter(s => !inside.has(s.id))
})
const setCategories = (next: SidebarNavigation['categories']) => nav({ categories: next })
const ops: SidebarTreeOps = {
  renameCategory: (id, label) => setCategories(categories.value.map(c => c.id === id ? { ...c, label } : c)),
  removeCategory: id => setCategories(removeCategory(categories.value, id)),
  placeCategory: (id, parentId, index) => setCategories(placeCategory(categories.value, id, parentId, index)),
  placeScene: (id, categoryId, index) => setCategories(placeScene(categories.value, props.scenes, id, categoryId, index)),
  dropCategory: d => ops.placeCategory(d.item.dataset.cat!, d.to.dataset.parent || null, d.index),
  dropScene: d => ops.placeScene(d.item.dataset.scene!, d.to.dataset.list || null, d.index),
}
const newCategory = () => ({ id: `cat_${Date.now().toString(36)}`, label: 'New category', parent_id: null, group_name: null, scene_ids: [], accent_color: null, default_expanded: false, tags: [] })
const addCategory = () => setCategories([...categories.value, newCategory()])
function startCustom() {
  const fromGroups = categoriesFromGroups(props.scenes)
  setCategories(fromGroups.length ? fromGroups : [newCategory()])
}

const reset = () => emit('update', { ...cloneDefaultSidebar(), enabled: true })
</script>

<style scoped>
.ss { position: fixed; top: 76px; bottom: 16px; z-index: 60; width: 360px; display: flex; flex-direction: column; border: 1px solid rgba(255,255,255,0.1); border-radius: 14px; background: #0e0e12; color: #fff; font-size: 12.5px; box-shadow: 0 24px 70px rgba(0,0,0,0.55); }
.ss--right { right: 16px; }
.ss--left { left: 16px; }
.ss__head { display: flex; align-items: center; justify-content: space-between; padding: 12px 16px; border-bottom: 1px solid rgba(255,255,255,0.07); font-size: 14px; }
.ss__x { width: 30px; height: 30px; border: 0; border-radius: 8px; background: none; color: rgba(255,255,255,0.7); font-size: 20px; cursor: pointer; }
.ss__x:hover { background: rgba(255,255,255,0.08); }
.ss__body { flex: 1; min-height: 0; overflow-y: auto; }
.ss section { display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; padding: 14px 16px; border-bottom: 1px solid rgba(255,255,255,0.06); }
.ss h3 { margin: 0; font-size: 12.5px; font-weight: 700; }
.ss small { display: block; margin-top: 2px; font-size: 11.5px; color: rgba(255,255,255,0.55); }
.ss__row { display: flex; align-items: center; justify-content: space-between; gap: 12px; color: rgba(255,255,255,0.85); cursor: pointer; }
.ss__field { display: grid; gap: 5px; color: rgba(255,255,255,0.75); }
.ss input[type="checkbox"] { flex-shrink: 0; width: 18px; height: 18px; accent-color: #3b82f6; cursor: pointer; }
.ss input[type="color"] { width: 44px; height: 28px; padding: 2px; border: 1px solid rgba(255,255,255,0.16); border-radius: 7px; background: none; cursor: pointer; }
.ss input[type="range"] { width: 100%; accent-color: #3b82f6; }
.ss input[type="text"] { width: 100%; height: 34px; padding: 0 10px; border: 1px solid rgba(255,255,255,0.14); border-radius: 8px; background: rgba(255,255,255,0.05); color: #fff; font: inherit; }
.ss__seg { display: flex; gap: 2px; padding: 2px; border-radius: 9px; background: rgba(255,255,255,0.06); }
.ss__seg button { flex: 1; min-height: 30px; border: 0; border-radius: 7px; background: none; color: rgba(255,255,255,0.65); font: inherit; font-weight: 600; cursor: pointer; }
.ss__seg button[aria-pressed="true"] { background: rgba(255,255,255,0.16); color: #fff; }
.ss__presets, .ss__btns { display: flex; flex-wrap: wrap; gap: 6px; }
.ss__presets button, .ss__btn { display: inline-flex; align-items: center; justify-content: center; gap: 7px; min-height: 32px; padding: 0 11px; border: 1px solid rgba(255,255,255,0.14); border-radius: 8px; background: rgba(255,255,255,0.05); color: rgba(255,255,255,0.88); font: inherit; font-weight: 600; cursor: pointer; }
.ss__presets button:hover, .ss__btn:hover { background: rgba(255,255,255,0.11); }
.ss__presets i { width: 14px; height: 14px; border: 3px solid; border-radius: 50%; }
.ss__contrast { margin: 0; color: #86efac; }
.ss__contrast.is-low { color: #fbbf24; }
.ss__note { margin: 0; color: rgba(255,255,255,0.55); line-height: 1.45; }
.ss__note--small-screen { display: none; }
.ss__list, .ss__cats, .ss__loose ul { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: 4px; }
.ss__loose { display: grid; grid-template-columns: minmax(0, 1fr); gap: 6px; }
.ss__loose ul { min-height: 14px; }
.ss__item { display: flex; align-items: center; gap: 4px; min-height: 34px; padding: 2px 8px 2px 4px; border: 1px solid rgba(255,255,255,0.09); border-radius: 8px; background: rgba(255,255,255,0.03); }
.ss__item.is-off .ss__grow { opacity: 0.45; }
.ss__grow { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.ss select { width: 104px; height: 26px; border: 1px solid rgba(255,255,255,0.14); border-radius: 6px; background: #17171d; color: #fff; font: inherit; font-size: 11.5px; }
.sb-grip { flex-shrink: 0; width: 18px; text-align: center; color: rgba(255,255,255,0.4); cursor: grab; touch-action: none; user-select: none; }
.sb-mini { width: 24px; height: 24px; border: 0; border-radius: 6px; background: none; color: rgba(255,255,255,0.65); cursor: pointer; }
.sb-mini:hover:not(:disabled) { background: rgba(255,255,255,0.1); }
.sb-mini:disabled { opacity: 0.25; cursor: default; }
.ss__foot { padding: 10px 16px; border-top: 1px solid rgba(255,255,255,0.07); font-size: 11.5px; color: rgba(255,255,255,0.55); }
.ss :is(button, input, select):focus-visible { outline: 2px solid #60a5fa; outline-offset: 1px; }
@media (max-width: 900px), (max-height: 520px) {
  .ss { inset: auto 0 0 0; width: auto; max-height: 82vh; border-radius: 16px 16px 0 0; padding-bottom: env(safe-area-inset-bottom, 0px); }
  .ss__note--small-screen { display: block; padding: 12px 16px 0; }
}
</style>
