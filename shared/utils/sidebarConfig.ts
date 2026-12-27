// Customizable branded navigation sidebar configuration stored inside
// property_360_settings.viewer_options.sidebar (no DB migration required).
// Pure helpers — zero Vue dependency so tests and backend stay aligned.

import { isValidHex, normalizeHex, readableTextColor } from './contrast'

export type SidebarPosition = 'left' | 'right'
export type SidebarDefaultState = 'open' | 'collapsed'
export type SidebarWidthPreset = 'compact' | 'standard' | 'wide'
export type SidebarBorderRadius = 'sharp' | 'rounded' | 'pill'
export type SidebarLogoBackdrop = 'none' | 'light' | 'dark'
export type SidebarNavStyle = 'accordion' | 'drilldown'

export const SIDEBAR_SECTIONS = [
  'logo',
  'search',
  'actions',
  'categories',
  'contact',
  'social',
  'cta',
  'footer',
] as const

export type SidebarSectionId = typeof SIDEBAR_SECTIONS[number]

export interface SidebarTheme {
  bg_color: string
  bg_opacity: number
  blur_px: number
  accent_color: string
  /** Optional override; omitted/null auto-computes WCAG-readable ink. */
  text_color?: string | null
  border_radius: SidebarBorderRadius
  logo_backdrop: SidebarLogoBackdrop
}

export interface SidebarBrand {
  show_logo: boolean
  display_name?: string | null
  tagline?: string | null
  website_url?: string | null
  credit_text?: string | null
}

export interface SidebarCategoryNode {
  id: string
  label: string
  parent_id?: string | null
  /** Links automatically to scenes sharing this group_name. */
  group_name?: string | null
  /** Explicit scene IDs assigned to this category node (ordered). */
  scene_ids?: string[]
  accent_color?: string | null
  default_expanded?: boolean
  tags?: string[]
}

export interface SidebarNavigation {
  style: SidebarNavStyle
  show_search: boolean
  show_floor_tabs: boolean
  show_counts: boolean
  show_thumbnails: boolean
  all_label: string
  categories: SidebarCategoryNode[]
}

export interface SidebarConfig {
  enabled: boolean
  position: SidebarPosition
  default_state: SidebarDefaultState
  width: SidebarWidthPreset
  visitor_can_move: boolean
  remember_visitor_state: boolean
  theme: SidebarTheme
  sections: SidebarSectionId[]
  hidden_sections: SidebarSectionId[]
  brand: SidebarBrand
  navigation: SidebarNavigation
}

export const SIDEBAR_WIDTH_PX: Record<SidebarWidthPreset, number> = {
  compact: 210,
  standard: 256,
  wide: 304,
}

export const SIDEBAR_SECTION_LABELS: Record<SidebarSectionId, string> = {
  logo: 'Logo & title',
  search: 'Search bar',
  actions: 'Guided visits & directions',
  categories: 'Categories & scenes',
  contact: 'Contact details',
  social: 'Social links',
  cta: 'Action button (CTA)',
  footer: 'Credit line',
}

export const DEFAULT_SIDEBAR_CONFIG: SidebarConfig = {
  enabled: false,
  position: 'left',
  default_state: 'open',
  width: 'standard',
  visitor_can_move: true,
  remember_visitor_state: true,
  theme: {
    bg_color: '#141a21',
    bg_opacity: 0.86,
    blur_px: 20,
    accent_color: '#c59b27',
    text_color: null,
    border_radius: 'rounded',
    logo_backdrop: 'none',
  },
  sections: ['logo', 'search', 'actions', 'categories', 'contact', 'social', 'cta', 'footer'],
  hidden_sections: [],
  brand: {
    show_logo: true,
    display_name: null,
    tagline: null,
    website_url: null,
    credit_text: null,
  },
  navigation: {
    style: 'drilldown',
    show_search: true,
    show_floor_tabs: true,
    show_counts: true,
    show_thumbnails: false,
    all_label: 'All areas',
    categories: [],
  },
}

export interface SidebarThemePreset {
  id: string
  label: string
  description: string
  theme: SidebarTheme
  recommendedFor?: string[]
}

export const SIDEBAR_THEME_PRESETS: SidebarThemePreset[] = [
  {
    id: 'pqr-gold',
    label: 'Dark & Gold',
    description: 'Luxury real estate & developments',
    theme: {
      bg_color: '#141a21',
      bg_opacity: 0.88,
      blur_px: 20,
      accent_color: '#c59b27',
      text_color: null,
      border_radius: 'sharp',
      logo_backdrop: 'none',
    },
    recommendedFor: ['residential', 'land'],
  },
  {
    id: 'dark-glass',
    label: 'Midnight Glass',
    description: 'Sleek translucent dark overlay',
    theme: {
      bg_color: '#12141a',
      bg_opacity: 0.68,
      blur_px: 24,
      accent_color: '#3b82f6',
      text_color: null,
      border_radius: 'rounded',
      logo_backdrop: 'none',
    },
    recommendedFor: ['commercial', 'automotive', 'other'],
  },
  {
    id: 'clean-light',
    label: 'Clean Light',
    description: 'Bright, crisp, high-legibility',
    theme: {
      bg_color: '#f8fafc',
      bg_opacity: 0.94,
      blur_px: 18,
      accent_color: '#0f766e',
      text_color: null,
      border_radius: 'rounded',
      logo_backdrop: 'none',
    },
    recommendedFor: ['hospital'],
  },
  {
    id: 'school-navy',
    label: 'Campus Navy',
    description: 'Clear institutional palette for schools',
    theme: {
      bg_color: '#0f1f3d',
      bg_opacity: 0.92,
      blur_px: 16,
      accent_color: '#f59e0b',
      text_color: null,
      border_radius: 'rounded',
      logo_backdrop: 'light',
    },
    recommendedFor: ['education'],
  },
  {
    id: 'warm-bistro',
    label: 'Warm Bistro',
    description: 'Inviting tone for restaurants & hotels',
    theme: {
      bg_color: '#1f1612',
      bg_opacity: 0.9,
      blur_px: 16,
      accent_color: '#d97745',
      text_color: null,
      border_radius: 'pill',
      logo_backdrop: 'none',
    },
    recommendedFor: ['hospitality'],
  },
]

export interface SidebarIndustryPreset {
  id: string
  label: string
  spaceType: string
  allLabel: string
  style: SidebarNavStyle
  position: SidebarPosition
  themePresetId: string
  sampleCategories: string[]
}

export const SIDEBAR_INDUSTRY_PRESETS: SidebarIndustryPreset[] = [
  {
    id: 'real-estate',
    label: 'Real Estate & Land',
    spaceType: 'residential',
    allLabel: 'Overview',
    style: 'drilldown',
    position: 'left',
    themePresetId: 'pqr-gold',
    sampleCategories: ['Overview', 'Living & Dining', 'Kitchen', 'Bedrooms', 'Amenities', 'Infrastructure'],
  },
  {
    id: 'school',
    label: 'School & Campus',
    spaceType: 'education',
    allLabel: 'All campus areas',
    style: 'accordion',
    position: 'left',
    themePresetId: 'school-navy',
    sampleCategories: ['Main Gate & Admissions', 'Academic Blocks', 'Library & Labs', 'Dining & Dorms', 'Sports & Outdoors', 'Health & Safety'],
  },
  {
    id: 'restaurant',
    label: 'Restaurant & Hospitality',
    spaceType: 'hospitality',
    allLabel: 'All spaces',
    style: 'drilldown',
    position: 'left',
    themePresetId: 'warm-bistro',
    sampleCategories: ['Main Dining', 'Outdoor Terrace', 'Private Rooms', 'Bar & Lounge', 'Events'],
  },
  {
    id: 'organization',
    label: 'Large Org / Hospital',
    spaceType: 'hospital',
    allLabel: 'All departments',
    style: 'accordion',
    position: 'left',
    themePresetId: 'clean-light',
    sampleCategories: ['Reception & Entry', 'Departments', 'Waiting Areas', 'Services', 'Exits & Safety'],
  },
]

export function sanitizeWebsiteUrl(raw: string | null | undefined): string | null {
  const s = (raw ?? '').trim()
  if (!s) return null
  const withScheme = /^https?:\/\//i.test(s) ? s : `https://${s}`
  try {
    const u = new URL(withScheme)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null
    return u.toString()
  } catch {
    return null
  }
}

export function normalizeSidebarConfig(raw: any): SidebarConfig {
  if (!raw || typeof raw !== 'object') {
    return cloneDefaultSidebar()
  }

  const position: SidebarPosition = raw.position === 'right' ? 'right' : 'left'
  const default_state: SidebarDefaultState = raw.default_state === 'collapsed' ? 'collapsed' : 'open'
  const width: SidebarWidthPreset = raw.width === 'compact' || raw.width === 'wide' ? raw.width : 'standard'

  const rawTheme = raw.theme && typeof raw.theme === 'object' ? raw.theme : {}
  const bg_color = normalizeHex(rawTheme.bg_color, DEFAULT_SIDEBAR_CONFIG.theme.bg_color)
  const bg_opacity = clampNumber(rawTheme.bg_opacity, 0.35, 1, DEFAULT_SIDEBAR_CONFIG.theme.bg_opacity)
  const blur_px = clampNumber(rawTheme.blur_px, 0, 32, DEFAULT_SIDEBAR_CONFIG.theme.blur_px)
  const accent_color = normalizeHex(rawTheme.accent_color, DEFAULT_SIDEBAR_CONFIG.theme.accent_color)
  const text_color = isValidHex(rawTheme.text_color) ? normalizeHex(rawTheme.text_color) : null
  const border_radius: SidebarBorderRadius =
    rawTheme.border_radius === 'sharp' || rawTheme.border_radius === 'pill' ? rawTheme.border_radius : 'rounded'
  const logo_backdrop: SidebarLogoBackdrop =
    rawTheme.logo_backdrop === 'light' || rawTheme.logo_backdrop === 'dark' ? rawTheme.logo_backdrop : 'none'

  // Preserve valid section order and append any missing built-in sections at the end.
  const validSet = new Set<string>(SIDEBAR_SECTIONS)
  const seen = new Set<SidebarSectionId>()
  const sections: SidebarSectionId[] = []
  if (Array.isArray(raw.sections)) {
    for (const s of raw.sections) {
      if (typeof s === 'string' && validSet.has(s) && !seen.has(s as SidebarSectionId)) {
        seen.add(s as SidebarSectionId)
        sections.push(s as SidebarSectionId)
      }
    }
  }
  for (const s of SIDEBAR_SECTIONS) {
    if (!seen.has(s)) sections.push(s)
  }

  const hidden_sections: SidebarSectionId[] = Array.isArray(raw.hidden_sections)
    ? [...new Set<SidebarSectionId>(raw.hidden_sections.filter((s: any): s is SidebarSectionId => typeof s === 'string' && validSet.has(s)))]
    : []

  const rawBrand = raw.brand && typeof raw.brand === 'object' ? raw.brand : {}
  const brand: SidebarBrand = {
    show_logo: rawBrand.show_logo !== false,
    display_name: trimOrNull(rawBrand.display_name, 80),
    tagline: trimOrNull(rawBrand.tagline, 100),
    website_url: trimOrNull(rawBrand.website_url, 300),
    credit_text: trimOrNull(rawBrand.credit_text, 80),
  }

  const rawNav = raw.navigation && typeof raw.navigation === 'object' ? raw.navigation : {}
  const categories = normalizeCategories(rawNav.categories)

  const navigation: SidebarNavigation = {
    style: rawNav.style === 'accordion' ? 'accordion' : 'drilldown',
    show_search: rawNav.show_search !== false,
    show_floor_tabs: rawNav.show_floor_tabs !== false,
    show_counts: rawNav.show_counts !== false,
    show_thumbnails: Boolean(rawNav.show_thumbnails),
    all_label: trimOrNull(rawNav.all_label, 40) ?? 'All areas',
    categories,
  }

  return {
    enabled: Boolean(raw.enabled),
    position,
    default_state,
    width,
    visitor_can_move: raw.visitor_can_move !== false,
    remember_visitor_state: raw.remember_visitor_state !== false,
    theme: {
      bg_color,
      bg_opacity,
      blur_px,
      accent_color,
      text_color,
      border_radius,
      logo_backdrop,
    },
    sections,
    hidden_sections,
    brand,
    navigation,
  }
}

export function cloneDefaultSidebar(): SidebarConfig {
  return {
    ...DEFAULT_SIDEBAR_CONFIG,
    theme: { ...DEFAULT_SIDEBAR_CONFIG.theme },
    sections: [...DEFAULT_SIDEBAR_CONFIG.sections],
    hidden_sections: [],
    brand: { ...DEFAULT_SIDEBAR_CONFIG.brand },
    navigation: { ...DEFAULT_SIDEBAR_CONFIG.navigation, categories: [] },
  }
}

export function applyIndustryPreset(base: SidebarConfig, preset: SidebarIndustryPreset, existingGroupNames: string[] = []): SidebarConfig {
  const themePreset = SIDEBAR_THEME_PRESETS.find(p => p.id === preset.themePresetId) ?? SIDEBAR_THEME_PRESETS[0]!
  const cats: SidebarCategoryNode[] = existingGroupNames.length
    ? existingGroupNames.map((g, i) => ({
        id: `cat_${i}_${slugifyId(g)}`,
        label: g,
        parent_id: null,
        group_name: g,
        scene_ids: [],
        accent_color: null,
        default_expanded: i === 0,
        tags: [],
      }))
    : preset.sampleCategories.map((label, i) => ({
        id: `cat_${i}_${slugifyId(label)}`,
        label,
        parent_id: null,
        group_name: label,
        scene_ids: [],
        accent_color: null,
        default_expanded: i === 0,
        tags: [],
      }))

  return {
    ...base,
    enabled: true,
    position: preset.position,
    theme: { ...themePreset.theme },
    navigation: {
      ...base.navigation,
      style: preset.style,
      all_label: preset.allLabel,
      categories: cats,
    },
  }
}

export function sidebarConfigOf(tourOrSpace: any): SidebarConfig | null {
  const space = tourOrSpace?.space ?? tourOrSpace
  const raw = space?.property_360_settings?.[0]?.viewer_options?.sidebar
  if (!raw || typeof raw !== 'object') return null
  return normalizeSidebarConfig(raw)
}

export function resolvedSidebarTextColor(theme: SidebarTheme): string {
  return theme.text_color && isValidHex(theme.text_color)
    ? normalizeHex(theme.text_color)
    : readableTextColor(theme.bg_color, theme.bg_opacity)
}

// ── Tree builder for Viewer & Live Editor Preview ────────────────────────────

export interface SidebarSceneInput {
  id: string
  name: string
  group?: string | null
  thumb?: string | null
  floorId?: string | null
  hasGuide?: boolean
}

export interface SidebarTreeNode {
  kind: 'category' | 'scene'
  id: string
  label: string
  sceneId?: string
  thumb?: string | null
  accentColor?: string | null
  defaultExpanded?: boolean
  tags?: string[]
  count: number
  children: SidebarTreeNode[]
}

/**
 * Turns scenes + optional custom nested categories into a clean display tree.
 * - Drops references to deleted scene IDs safely.
 * - Auto-groups scenes by `group_name` when no custom categories are defined.
 * - Unmatched scenes remain accessible at the root (never silently hidden!).
 */
export function buildSidebarTree(
  scenes: SidebarSceneInput[],
  customCategories: SidebarCategoryNode[] = [],
  query = '',
): SidebarTreeNode[] {
  const q = query.trim().toLowerCase()

  const matchesScene = (s: SidebarSceneInput, extraText = '') => {
    if (!q) return true
    return `${s.name} ${s.group ?? ''} ${extraText}`.toLowerCase().includes(q)
  }

  const sceneToNode = (s: SidebarSceneInput, tags: string[] = []): SidebarTreeNode => ({
    kind: 'scene',
    id: `scene:${s.id}`,
    sceneId: s.id,
    label: s.name || 'Untitled area',
    thumb: s.thumb ?? null,
    tags,
    count: 1,
    children: [],
  })

  // Case 1: No custom category tree — build straight from scenes.group_name.
  if (!customCategories.length) {
    const runs = new Map<string, SidebarSceneInput[]>()
    const singles: SidebarSceneInput[] = []
    const groupCounts = new Map<string, number>()
    for (const s of scenes) {
      const g = (s.group ?? '').trim()
      if (g) groupCounts.set(g, (groupCounts.get(g) ?? 0) + 1)
    }

    const out: SidebarTreeNode[] = []
    const emitted = new Set<string>()

    for (const s of scenes) {
      const g = (s.group ?? '').trim()
      if (g && (groupCounts.get(g) ?? 0) >= 2) {
        if (!runs.has(g)) runs.set(g, [])
        runs.get(g)!.push(s)
      }
    }

    for (const s of scenes) {
      const g = (s.group ?? '').trim()
      if (!g || (groupCounts.get(g) ?? 0) < 2) {
        if (matchesScene(s)) {
          singles.push(s)
          out.push(sceneToNode(s))
        }
        continue
      }
      if (emitted.has(g)) continue
      emitted.add(g)
      const members = runs.get(g) ?? []
      const filtered = q && !g.toLowerCase().includes(q) ? members.filter(m => matchesScene(m, g)) : members
      if (!filtered.length) continue
      out.push({
        kind: 'category',
        id: `grp:${g}`,
        label: g,
        thumb: filtered.find(m => m.thumb)?.thumb ?? null,
        count: filtered.length,
        children: filtered.map(m => sceneToNode(m)),
      })
    }
    return out
  }

  // Case 2: Owner defined custom categories (supports nesting via parent_id!).
  const validCatIds = new Set(customCategories.map(c => c.id))
  const childrenByParent = new Map<string, SidebarCategoryNode[]>()
  for (const c of customCategories) {
    const pid = c.parent_id && validCatIds.has(c.parent_id) && c.parent_id !== c.id ? c.parent_id : '__root'
    const list = childrenByParent.get(pid) ?? []
    list.push(c)
    childrenByParent.set(pid, list)
  }

  const assigned = new Set<string>()
  const placed = handPlaced(customCategories)

  const buildCategoryNode = (cat: SidebarCategoryNode, depth: number, visited: Set<string>): SidebarTreeNode | null => {
    if (depth > 4 || visited.has(cat.id)) return null
    visited.add(cat.id)

    const tagText = (cat.tags ?? []).join(' ')
    const catMatches = !q || `${cat.label} ${tagText}`.toLowerCase().includes(q)

    const subNodes: SidebarTreeNode[] = []
    for (const childCat of childrenByParent.get(cat.id) ?? []) {
      const built = buildCategoryNode(childCat, depth + 1, new Set(visited))
      if (built) subNodes.push(built)
    }

    const directScenes = scenesInCategory(cat, customCategories, scenes, placed)

    for (const sc of directScenes) assigned.add(sc.id)

    const sceneNodes = directScenes
      .filter(sc => catMatches || matchesScene(sc, `${cat.label} ${tagText}`))
      .map(sc => sceneToNode(sc, cat.tags ?? []))

    const allChildren = [...subNodes, ...sceneNodes]
    const totalCount = allChildren.reduce((sum, ch) => sum + ch.count, 0)

    // Hide empty categories when searching, or when no scenes match at all.
    if (q && !allChildren.length) return null
    if (!allChildren.length && !q) return null

    const firstThumb = allChildren.find(ch => ch.thumb)?.thumb ?? null

    return {
      kind: 'category',
      id: `cat:${cat.id}`,
      label: cat.label,
      thumb: firstThumb,
      accentColor: cat.accent_color ?? null,
      defaultExpanded: Boolean(cat.default_expanded || q),
      tags: cat.tags ?? [],
      count: totalCount,
      children: allChildren,
    }
  }

  const rootNodes: SidebarTreeNode[] = []
  for (const cat of childrenByParent.get('__root') ?? []) {
    const built = buildCategoryNode(cat, 0, new Set())
    if (built) rootNodes.push(built)
  }

  // Keep any unassigned scenes visible at root so nothing is ever lost.
  const leftovers = scenes.filter(s => !assigned.has(s.id) && matchesScene(s))
  for (const s of leftovers) {
    rootNodes.push(sceneToNode(s))
  }

  return rootNodes
}

// ── Editing the category tree (editor's sidebar panel) ───────────────────────

/** Which category each scene was put in by hand (the first one listing it). */
function handPlaced(categories: SidebarCategoryNode[]): Map<string, string> {
  const out = new Map<string, string>()
  for (const c of categories) for (const id of c.scene_ids ?? []) if (!out.has(id)) out.set(id, c.id)
  return out
}

/**
 * The scenes a category shows: those placed by hand, in that order, then the
 * rest of its linked scene group. A scene placed in another category by hand
 * leaves its group's category.
 */
export function scenesInCategory(
  cat: SidebarCategoryNode, categories: SidebarCategoryNode[], scenes: SidebarSceneInput[], placed = handPlaced(categories),
): SidebarSceneInput[] {
  const byId = new Map(scenes.map(s => [s.id, s]))
  const own = [...new Set(cat.scene_ids ?? [])]
  const out = own.map(id => byId.get(id)).filter((s): s is SidebarSceneInput => !!s)
  const group = (cat.group_name ?? '').trim().toLowerCase()
  if (group) {
    for (const s of scenes) {
      if (own.includes(s.id) || (s.group ?? '').trim().toLowerCase() !== group) continue
      if (placed.has(s.id) && placed.get(s.id) !== cat.id) continue
      out.push(s)
    }
  }
  return out
}

/** One category per scene group, linked to it, so scenes added to the group later appear too. */
export function categoriesFromGroups(scenes: SidebarSceneInput[]): SidebarCategoryNode[] {
  const names = [...new Set(scenes.map(s => (s.group ?? '').trim()).filter(Boolean))]
  return names.map((g, i) => ({
    id: `cat_${i}_${slugifyId(g)}`, label: g.slice(0, 60), parent_id: null, group_name: g.slice(0, 40), scene_ids: [],
    accent_color: null, default_expanded: i === 0, tags: [],
  }))
}

/** Puts a scene in a category at a position; null = in no category. */
export function placeScene(
  categories: SidebarCategoryNode[], scenes: SidebarSceneInput[], sceneId: string, categoryId: string | null, index = Infinity,
): SidebarCategoryNode[] {
  const placed = handPlaced(categories)
  return categories.map((c) => {
    const shown = scenesInCategory(c, categories, scenes, placed).map(s => s.id)
    if (c.id === categoryId) {
      const ids = shown.filter(id => id !== sceneId)
      ids.splice(Math.min(Math.max(0, index), ids.length), 0, sceneId)
      return { ...c, scene_ids: ids }
    }
    if (!shown.includes(sceneId) && !(c.scene_ids ?? []).includes(sceneId)) return c
    const rest = { ...c, scene_ids: (c.scene_ids ?? []).filter(id => id !== sceneId) }
    // Out of every category: its group link would pull it straight back, so keep the others by hand.
    return categoryId === null && c.group_name
      ? { ...rest, group_name: null, scene_ids: shown.filter(id => id !== sceneId) }
      : rest
  })
}

/** Moves a category to a position under a parent (null = top level). Two levels deep at most. */
export function placeCategory(
  categories: SidebarCategoryNode[], id: string, parentId: string | null, index: number,
): SidebarCategoryNode[] {
  const cat = categories.find(c => c.id === id)
  if (!cat || parentId === id) return categories
  if (parentId) {
    const parent = categories.find(c => c.id === parentId)
    if (!parent || parent.parent_id || categories.some(c => c.parent_id === id)) return categories
  }
  const rest = categories.filter(c => c.id !== id)
  const before = rest.filter(c => (c.parent_id ?? null) === parentId)[Math.max(0, index)]
  const at = before ? rest.indexOf(before) : rest.length
  return [...rest.slice(0, at), { ...cat, parent_id: parentId }, ...rest.slice(at)]
}

/** Removes a category; the ones inside it move up to the top level. */
export function removeCategory(categories: SidebarCategoryNode[], id: string): SidebarCategoryNode[] {
  return categories.filter(c => c.id !== id).map(c => c.parent_id === id ? { ...c, parent_id: null } : c)
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function clampNumber(value: any, min: number, max: number, fallback: number): number {
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.max(min, Math.min(max, n))
}

function trimOrNull(value: any, maxLen: number): string | null {
  if (typeof value !== 'string') return null
  const t = value.trim().slice(0, maxLen)
  return t ? t : null
}

function slugifyId(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'cat'
}

function normalizeCategories(raw: any): SidebarCategoryNode[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const out: SidebarCategoryNode[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const id = trimOrNull(item.id, 64)
    const label = trimOrNull(item.label, 60)
    if (!id || !label || seen.has(id)) continue
    seen.add(id)
    out.push({
      id,
      label,
      parent_id: trimOrNull(item.parent_id, 64),
      group_name: trimOrNull(item.group_name, 40),
      scene_ids: Array.isArray(item.scene_ids)
        ? [...new Set<string>(item.scene_ids.filter((x: any): x is string => typeof x === 'string' && x.length > 0))].slice(0, 500)
        : [],
      accent_color: isValidHex(item.accent_color) ? normalizeHex(item.accent_color) : null,
      default_expanded: Boolean(item.default_expanded),
      tags: Array.isArray(item.tags)
        ? [...new Set<string>(item.tags.filter((x: any): x is string => typeof x === 'string' && !!x.trim()).map((x: string) => x.trim().slice(0, 24)))].slice(0, 12)
        : [],
    })
    if (out.length >= 200) break
  }
  return out
}
