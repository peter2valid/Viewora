<template>
  <li class="sc" :data-cat="cat.id">
    <div class="sc__head">
      <span class="sb-grip" title="Drag to move" aria-hidden="true">⠿</span>
      <button type="button" class="sc__open" :aria-expanded="open" :aria-label="`${open ? 'Hide' : 'Show'} the scenes in ${cat.label}`" @click="open = !open">
        <svg :class="{ 'is-open': open }" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
      </button>
      <input class="sc__name" :value="cat.label" maxlength="60" aria-label="Category name" @change="rename" @keydown.enter="($event.target as HTMLInputElement).blur()" />
      <span class="sc__n">{{ own.length }}</span>
      <button type="button" class="sb-mini" :disabled="index === 0" :aria-label="`Move ${cat.label} up`" @click="ops.placeCategory(cat.id, parentId, index - 1)">↑</button>
      <button type="button" class="sb-mini" :disabled="index >= siblingCount - 1" :aria-label="`Move ${cat.label} down`" @click="ops.placeCategory(cat.id, parentId, index + 1)">↓</button>
      <button type="button" class="sb-mini" :aria-label="`Remove ${cat.label}`" title="Remove (its scenes stay in the tour)" @click="ops.removeCategory(cat.id)">×</button>
    </div>

    <div v-show="open" class="sc__body">
      <label v-if="!children.length && parents.length" class="sc__inside">
        Inside
        <select :value="parentId ?? ''" @change="ops.placeCategory(cat.id, ($event.target as HTMLSelectElement).value || null, 999)">
          <option value="">Top level</option>
          <option v-for="p in parents" :key="p.id" :value="p.id">{{ p.label }}</option>
        </select>
      </label>
      <ul v-sidebar-sort="{ group: 'scenes', onDrop: ops.dropScene }" class="sc__scenes" :data-list="cat.id">
        <li v-for="(s, i) in own" :key="s.id" class="sc__scene" :data-scene="s.id">
          <span class="sb-grip" aria-hidden="true">⠿</span>
          <span class="sc__scene-name">{{ s.name }}</span>
          <button type="button" class="sb-mini" :disabled="i === 0" :aria-label="`Move ${s.name} up`" @click="ops.placeScene(s.id, cat.id, i - 1)">↑</button>
          <button type="button" class="sb-mini" :disabled="i === own.length - 1" :aria-label="`Move ${s.name} down`" @click="ops.placeScene(s.id, cat.id, i + 1)">↓</button>
          <select class="sc__move" :value="cat.id" :aria-label="`Category for ${s.name}`" @change="ops.placeScene(s.id, ($event.target as HTMLSelectElement).value || null)">
            <option v-for="c in categories" :key="c.id" :value="c.id">{{ c.label }}</option>
            <option value="">No category</option>
          </select>
        </li>
      </ul>
      <p v-if="!own.length && !children.length" class="sc__empty">Drag scenes here. Visitors don't see an empty category.</p>
    </div>

    <ul v-if="!parentId" v-sidebar-sort="{ group: 'categories', nested: true, onDrop: ops.dropCategory }" class="sc__children" :data-parent="cat.id">
      <SidebarCategoryRow
        v-for="(c, i) in children"
        :key="c.id"
        :cat="c"
        :categories="categories"
        :scenes="scenes"
        :parent-id="cat.id"
        :index="i"
        :sibling-count="children.length"
        :ops="ops"
      />
    </ul>
  </li>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { scenesInCategory, type SidebarCategoryNode, type SidebarSceneInput } from '~/shared/utils/sidebarConfig'
import { vSidebarSort, type SidebarTreeOps } from '~/features/editor/composables/sidebarSort'

defineOptions({ name: 'SidebarCategoryRow' })

const props = defineProps<{
  cat: SidebarCategoryNode
  categories: SidebarCategoryNode[]
  scenes: SidebarSceneInput[]
  parentId: string | null
  index: number
  siblingCount: number
  ops: SidebarTreeOps
}>()

const open = ref(false)
const own = computed(() => scenesInCategory(props.cat, props.categories, props.scenes))
const children = computed(() => props.categories.filter(c => c.parent_id === props.cat.id))
/** Categories this one can go inside: top-level ones other than itself. */
const parents = computed(() => props.categories.filter(c => !c.parent_id && c.id !== props.cat.id))

function rename(e: Event) {
  const el = e.target as HTMLInputElement
  const label = el.value.trim()
  if (label) props.ops.renameCategory(props.cat.id, label)
  else el.value = props.cat.label
}
</script>

<style scoped>
.sc { border: 1px solid rgba(255,255,255,0.09); border-radius: 9px; background: rgba(255,255,255,0.03); }
.sc__head, .sc__scene { display: flex; align-items: center; gap: 4px; padding: 4px 6px; }
.sc__open { display: grid; place-items: center; width: 24px; height: 28px; border: 0; background: none; color: rgba(255,255,255,0.6); cursor: pointer; }
.sc__open svg { transition: transform 140ms ease; }
.sc__open svg.is-open { transform: rotate(90deg); }
.sc__name { flex: 1; min-width: 0; height: 28px; padding: 0 6px; border: 1px solid transparent; border-radius: 6px; background: transparent; color: #fff; font: inherit; font-size: 12.5px; font-weight: 600; }
.sc__name:hover, .sc__name:focus { border-color: rgba(255,255,255,0.18); }
.sc__n { font-size: 11px; color: rgba(255,255,255,0.5); padding: 0 4px; }
.sc__body { padding: 0 8px 8px 30px; }
.sc__inside { display: flex; align-items: center; gap: 8px; padding: 4px 0; font-size: 11.5px; color: rgba(255,255,255,0.6); }
.sc select { min-width: 0; height: 26px; border: 1px solid rgba(255,255,255,0.14); border-radius: 6px; background: #17171d; color: #fff; font: inherit; font-size: 11.5px; }
.sc__inside select { flex: 1; }
.sc__move { width: 84px; }
.sc__scenes, .sc__children { list-style: none; margin: 0; padding: 0; }
.sc__scenes { min-height: 8px; }
.sc__children { display: grid; grid-template-columns: minmax(0, 1fr); gap: 4px; min-height: 6px; padding: 0 6px 4px 22px; }
.sc__scene { padding: 2px 0; }
.sc__scene-name { flex: 1; min-width: 0; font-size: 12px; color: rgba(255,255,255,0.8); overflow-wrap: anywhere; }
.sc__empty { margin: 4px 0 0; font-size: 11.5px; color: rgba(255,255,255,0.5); }
.sb-grip { flex-shrink: 0; width: 18px; text-align: center; color: rgba(255,255,255,0.4); cursor: grab; touch-action: none; user-select: none; }
.sb-mini { flex-shrink: 0; width: 24px; height: 24px; border: 0; border-radius: 6px; background: transparent; color: rgba(255,255,255,0.65); font-size: 13px; cursor: pointer; }
.sb-mini:hover:not(:disabled) { background: rgba(255,255,255,0.1); color: #fff; }
.sb-mini:disabled { opacity: 0.25; cursor: default; }
:is(button, input, select):focus-visible { outline: 2px solid #60a5fa; outline-offset: 1px; }
</style>
