// 3D floor map: the editable document of one model version (map_models.doc).
// Same shape as viewora-backend src/utils/mapDoc.ts — keep the two in step.
//
// Marker positions are in the model's own local coordinates (raw glTF scene
// space). The transform is applied on top when the model is drawn, so moving
// the camera, rotating or rescaling the model never moves a marker relative
// to the building, and a replacement model exported from the same source
// file keeps every marker where it was.

export const MAP_DOC_SCHEMA_VERSION = 1
export const MAX_MAP_MARKERS = 500
export const MAX_MAP_FLOORS = 20
export const MAX_CAMERA_PRESETS = 12

export type Vec3 = [number, number, number]
export type MarkerCategory = 'room' | 'facility' | 'pathway' | 'entrance' | 'outdoor'
export type CameraMode = 'perspective' | 'top' | 'iso'

export const MARKER_CATEGORIES: { id: MarkerCategory; label: string }[] = [
  { id: 'room', label: 'Room' },
  { id: 'facility', label: 'Facility' },
  { id: 'pathway', label: 'Pathway' },
  { id: 'entrance', label: 'Entrance' },
  { id: 'outdoor', label: 'Outdoor area' },
]

export interface MapTransform {
  /** Centre (x, z) and lowest point (y) of the rotated model at scale 1. */
  fit_center: Vec3
  fit_min_y: number
  /** Local units → metres (auto-detected on import, editable). */
  unit_scale: number
  scale: number
  /** Degrees, applied X then Y then Z (three.js 'XYZ'). */
  rotation: Vec3
  offset_y: number
  /** Which way is north in the top-down view, degrees clockwise. */
  north_deg: number
}

export interface MapCameraPreset { id: string; name: string; mode: CameraMode; position: Vec3; target: Vec3; aspect?: number }
/** y_min / y_max: band of height above the model's ground, in metres (null = open-ended). */
export interface MapFloor { id: string; name: string; order: number; y_min: number | null; y_max: number | null; visible: boolean }
export interface MapMarker {
  id: string
  scene_id: string | null
  floor_id: string | null
  category: MarkerCategory
  label: string
  position: Vec3
  normal: Vec3 | null
  hidden: boolean
}

export interface MapDoc {
  schema_version: typeof MAP_DOC_SCHEMA_VERSION
  transform: MapTransform
  camera: { default_preset_id: string | null; presets: MapCameraPreset[] }
  floors: MapFloor[]
  markers: MapMarker[]
}

/** A map model version as the API returns it. */
export interface MapModelRow {
  id: string
  space_id?: string
  version: number
  status: 'uploading' | 'ready' | 'failed'
  is_active?: boolean
  format: 'glb' | 'gltf'
  model_url: string | null
  preview_url: string | null
  total_bytes: number
  stats?: { triangles?: number; extensionsUsed?: string[] } | null
  error?: string | null
  revision?: number
  doc: MapDoc | null
  doc_error?: string | null
  updated_at?: string
}

/** What the public tour payload carries (hidden/unlinked markers removed). */
export interface PublicMapModel {
  id: string
  version: number
  format: 'glb' | 'gltf'
  model_url: string
  preview_url: string | null
  total_bytes: number
  triangles: number
  updated_at?: string
  doc: MapDoc
}

export function defaultTransform(): MapTransform {
  return { fit_center: [0, 0, 0], fit_min_y: 0, unit_scale: 1, scale: 1, rotation: [0, 0, 0], offset_y: 0, north_deg: 0 }
}

export function emptyDoc(): MapDoc {
  return { schema_version: 1, transform: defaultTransform(), camera: { default_preset_id: null, presets: [] }, floors: [], markers: [] }
}

const finite = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d)
const vec3 = (v: unknown, d: Vec3): Vec3 =>
  Array.isArray(v) && v.length === 3 && v.every(n => typeof n === 'number' && Number.isFinite(n)) ? [v[0], v[1], v[2]] : d
const str = (v: unknown, max: number, d = '') => (typeof v === 'string' ? v.trim().slice(0, max) : d)
const isId = (v: unknown): v is string => typeof v === 'string' && /^[\w-]{1,40}$/.test(v)
const CATS = new Set(MARKER_CATEGORIES.map(c => c.id))

/**
 * Bring a stored doc of any older (or partial) shape up to the current
 * schema, dropping what can't be repaired. Returns null for a doc from a
 * newer schema, which this build can't read safely.
 */
export function migrateMapDoc(raw: unknown): MapDoc | null {
  const src: any = raw && typeof raw === 'object' ? raw : {}
  const v = Number(src.schema_version ?? 0)
  if (!Number.isFinite(v) || v > MAP_DOC_SCHEMA_VERSION) return null
  const t = src.transform ?? {}
  const d = defaultTransform()
  const transform: MapTransform = {
    fit_center: vec3(t.fit_center, d.fit_center),
    fit_min_y: finite(t.fit_min_y, 0),
    unit_scale: Math.min(1e6, Math.max(1e-6, finite(t.unit_scale, 1))),
    scale: Math.min(100, Math.max(0.01, finite(t.scale, 1))),
    rotation: vec3(t.rotation, d.rotation),
    offset_y: Math.min(1000, Math.max(-1000, finite(t.offset_y, 0))),
    north_deg: ((finite(t.north_deg, 0) % 360) + 360) % 360,
  }
  const floors: MapFloor[] = []
  const seenF = new Set<string>()
  for (const f of Array.isArray(src.floors) ? src.floors : []) {
    if (!isId(f?.id) || seenF.has(f.id) || floors.length >= MAX_MAP_FLOORS) continue
    seenF.add(f.id)
    floors.push({
      id: f.id,
      name: str(f.name, 80) || `Floor ${floors.length + 1}`,
      order: Math.round(finite(f.order, floors.length)),
      y_min: typeof f.y_min === 'number' && Number.isFinite(f.y_min) ? f.y_min : null,
      y_max: typeof f.y_max === 'number' && Number.isFinite(f.y_max) ? f.y_max : null,
      visible: f.visible !== false,
    })
  }
  const markers: MapMarker[] = []
  const seenM = new Set<string>()
  for (const m of Array.isArray(src.markers) ? src.markers : []) {
    if (!isId(m?.id) || seenM.has(m.id) || markers.length >= MAX_MAP_MARKERS) continue
    const position = vec3(m.position, [NaN, NaN, NaN])
    if (!position.every(Number.isFinite)) continue
    seenM.add(m.id)
    markers.push({
      id: m.id,
      scene_id: typeof m.scene_id === 'string' && /^[0-9a-f-]{36}$/i.test(m.scene_id) ? m.scene_id : null,
      floor_id: isId(m.floor_id) && seenF.has(m.floor_id) ? m.floor_id : null,
      category: CATS.has(m.category) ? m.category : 'room',
      label: str(m.label, 80),
      position,
      normal: m.normal ? vec3(m.normal, [0, 1, 0]) : null,
      hidden: m.hidden === true,
    })
  }
  const presets: MapCameraPreset[] = []
  for (const p of Array.isArray(src.camera?.presets) ? src.camera.presets : []) {
    if (!isId(p?.id) || presets.length >= MAX_CAMERA_PRESETS || presets.some(x => x.id === p.id)) continue
    const position = vec3(p.position, [NaN, 0, 0])
    const target = vec3(p.target, [NaN, 0, 0])
    if (!position.every(Number.isFinite) || !target.every(Number.isFinite)) continue
    const aspect = Number.isFinite(p.aspect) && p.aspect >= 0.2 && p.aspect <= 5 ? Number(p.aspect) : undefined
    presets.push({ id: p.id, name: str(p.name, 80) || 'View', mode: ['perspective', 'top', 'iso'].includes(p.mode) ? p.mode : 'perspective', position, target, ...(aspect ? { aspect } : {}) })
  }
  const def = src.camera?.default_preset_id
  return {
    schema_version: 1,
    transform,
    camera: { default_preset_id: presets.some(p => p.id === def) ? def : null, presets },
    floors,
    markers,
  }
}

/** Stable JSON for saving and for "has anything changed?" checks. */
export function serializeDoc(doc: MapDoc): string {
  return JSON.stringify(doc)
}

export function newId(prefix: string): string {
  const rnd = typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
    : Math.random().toString(36).slice(2, 14)
  return `${prefix}_${rnd}`
}

// ── Marker edits (pure: each returns a new doc) ────────────────────────────

export function addMarker(doc: MapDoc, m: Partial<MapMarker> & { position: Vec3 }): { doc: MapDoc; marker: MapMarker } {
  const marker: MapMarker = {
    id: m.id ?? newId('m'),
    scene_id: m.scene_id ?? null,
    floor_id: m.floor_id ?? null,
    category: m.category ?? 'room',
    label: (m.label ?? '').slice(0, 80),
    position: m.position,
    normal: m.normal ?? null,
    hidden: m.hidden ?? false,
  }
  return { doc: { ...doc, markers: [...doc.markers, marker] }, marker }
}

export function updateMarker(doc: MapDoc, id: string, patch: Partial<Omit<MapMarker, 'id'>>): MapDoc {
  return { ...doc, markers: doc.markers.map(m => (m.id === id ? { ...m, ...patch, label: (patch.label ?? m.label).slice(0, 80) } : m)) }
}

export function removeMarker(doc: MapDoc, id: string): MapDoc {
  return { ...doc, markers: doc.markers.filter(m => m.id !== id) }
}

/** Copy of a marker, nudged so it doesn't sit exactly on the original. */
export function duplicateMarker(doc: MapDoc, id: string, nudge: number): { doc: MapDoc; marker: MapMarker } | null {
  const src = doc.markers.find(m => m.id === id)
  if (!src) return null
  return addMarker(doc, {
    ...src,
    id: newId('m'),
    label: src.label ? `${src.label} copy`.slice(0, 80) : '',
    position: [src.position[0] + nudge, src.position[1], src.position[2] + nudge],
  })
}

/** Which floor a height above ground (metres) belongs to (first band, in floor order, that contains it). */
export function floorForHeight(floors: MapFloor[], y: number): string | null {
  const sorted = [...floors].sort((a, b) => a.order - b.order)
  for (const f of sorted) {
    if ((f.y_min == null || y >= f.y_min) && (f.y_max == null || y < f.y_max)) return f.id
  }
  return null
}

/** Markers the viewer may show: not hidden, linked to a scene that exists, on a visible floor. */
export function visibleMarkers(doc: MapDoc, sceneIds: Set<string> | null, hiddenFloors: Set<string> = new Set()): MapMarker[] {
  return doc.markers.filter(m =>
    !m.hidden
    && (!m.floor_id || !hiddenFloors.has(m.floor_id))
    && (!sceneIds || (m.scene_id != null && sceneIds.has(m.scene_id))))
}
