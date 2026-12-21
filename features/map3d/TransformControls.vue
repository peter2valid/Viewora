<template>
  <div class="m3t" :class="{ 'm3t--off': disabled }">
    <p class="m3t__label">Orientation</p>
    <div class="m3t__row">
      <button type="button" class="m3t__btn" :disabled="disabled" title="Fixes models exported lying on their back (Z-up)" @click="refit(rot(0, -90), 'Stand model upright')">Stand upright</button>
      <button type="button" class="m3t__btn" :disabled="disabled" @click="refit(rot(0, 90), 'Tip model over')">Tip over</button>
      <button type="button" class="m3t__btn" :disabled="disabled" @click="refit(rot(2, 90), 'Roll model')">Roll 90°</button>
    </div>
    <label class="m3t__field">
      <span>Turn <b>{{ Math.round(transform.rotation[1]) }}°</b></span>
      <input type="range" min="-180" max="180" step="1" :value="transform.rotation[1]" :disabled="disabled"
        @input="preview({ rotation: [transform.rotation[0], num($event), transform.rotation[2]] })"
        @change="refit({ ...transform, rotation: [transform.rotation[0], num($event), transform.rotation[2]] }, 'Turn model')" />
    </label>
    <label class="m3t__field">
      <span>North on the plan <b>{{ Math.round(transform.north_deg) }}°</b></span>
      <input type="range" min="0" max="359" step="1" :value="transform.north_deg" :disabled="disabled"
        @input="preview({ north_deg: num($event) })" @change="$emit('commit', 'Set north')" />
    </label>

    <p class="m3t__label">Size</p>
    <label class="m3t__field">
      <span>Model units</span>
      <select :value="unitKey" :disabled="disabled" @change="setUnits(($event.target as HTMLSelectElement).value)">
        <option v-for="u in UNITS" :key="u.key" :value="u.key">{{ u.label }}</option>
        <option v-if="unitKey === 'custom'" value="custom">Detected ({{ transform.unit_scale.toPrecision(3) }} m per unit)</option>
      </select>
    </label>
    <label class="m3t__field">
      <span>Scale <b>{{ transform.scale.toFixed(2) }}×</b></span>
      <input type="range" min="-2" max="2" step="0.01" :value="Math.log10(transform.scale)" :disabled="disabled"
        @input="preview({ scale: round(10 ** num($event)) })" @change="$emit('commit', 'Scale model')" />
    </label>

    <p class="m3t__label">Position</p>
    <label class="m3t__field">
      <span>Height above ground <b>{{ transform.offset_y.toFixed(2) }} m</b></span>
      <input type="range" min="-10" max="10" step="0.05" :value="transform.offset_y" :disabled="disabled"
        @input="preview({ offset_y: num($event) })" @change="$emit('commit', 'Move model up or down')" />
    </label>
    <button type="button" class="m3t__btn" :disabled="disabled" @click="refit({ ...transform, offset_y: 0 }, 'Re-centre model')">Re-centre on the ground</button>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import type { MapTransform, Vec3 } from '~/shared/utils/map3d/doc'

const props = defineProps<{ transform: MapTransform; disabled?: boolean }>()
const emit = defineEmits<{
  (e: 'preview', t: MapTransform): void
  (e: 'commit', label: string, t?: MapTransform): void
  (e: 'refit', t: MapTransform, label?: string): void
}>()

const UNITS = [
  { key: 'm', label: 'Metres', v: 1 },
  { key: 'cm', label: 'Centimetres', v: 0.01 },
  { key: 'mm', label: 'Millimetres', v: 0.001 },
  { key: 'ft', label: 'Feet', v: 0.3048 },
  { key: 'in', label: 'Inches', v: 0.0254 },
]
const unitKey = computed(() => UNITS.find(u => Math.abs(u.v - props.transform.unit_scale) < 1e-9)?.key ?? 'custom')

const num = (e: Event) => Number((e.target as HTMLInputElement).value)
const round = (v: number) => Math.round(v * 100) / 100
const wrap = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180

function rot(axis: 0 | 2, by: number): MapTransform {
  const r = [...props.transform.rotation] as Vec3
  r[axis] = wrap(r[axis] + by)
  return { ...props.transform, rotation: r }
}
function preview(patch: Partial<MapTransform>) {
  emit('preview', { ...props.transform, ...patch })
}
function refit(t: MapTransform, label: string) {
  emit('refit', t, label)
}
function setUnits(key: string) {
  const u = UNITS.find(x => x.key === key)
  if (u) emit('commit', 'Change model units', { ...props.transform, unit_scale: u.v })
}
</script>

<style scoped>
.m3t { display: grid; gap: 8px; }
.m3t--off { opacity: 0.6; }
.m3t__label { margin: 6px 0 0; font-size: 11px; font-weight: 750; letter-spacing: .06em; text-transform: uppercase; color: rgba(255,255,255,0.5); }
.m3t__row { display: flex; flex-wrap: wrap; gap: 6px; }
.m3t__btn { min-height: 36px; padding: 0 10px; border-radius: 9px; border: 1px solid rgba(255,255,255,0.14); background: rgba(255,255,255,0.07); color: #fff; font: inherit; font-size: 12px; font-weight: 700; cursor: pointer; }
.m3t__btn:hover:not(:disabled) { background: rgba(255,255,255,0.13); }
.m3t__btn:disabled { opacity: 0.45; cursor: not-allowed; }
.m3t__btn:focus-visible, .m3t__field input:focus-visible, .m3t__field select:focus-visible { outline: 2px solid #22c55e; outline-offset: 2px; }
.m3t__field { display: grid; gap: 4px; font-size: 12px; color: rgba(255,255,255,0.65); }
.m3t__field span { display: flex; justify-content: space-between; }
.m3t__field b { color: #fff; font-weight: 650; font-variant-numeric: tabular-nums; }
.m3t__field input[type=range] { width: 100%; min-height: 32px; accent-color: #22c55e; }
.m3t__field select { min-height: 40px; padding: 0 10px; border-radius: 9px; border: 1px solid rgba(255,255,255,0.14); background: rgba(255,255,255,0.05); color: #fff; font: inherit; font-size: 13px; }
.m3t__field select option { color: #111; }
</style>
