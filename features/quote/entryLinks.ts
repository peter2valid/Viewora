// Links into the quote form from elsewhere in the app (Phase D). Each entry
// point has its own source (app-upload, tour-viewer...), which the form saves
// on the lead, so the admin's "by source" report counts each one.

// A tour's type, as the create screen sets it, to the form's industry tile.
// Types that cover several industries (residential: homes, Airbnb, hotels)
// leave the choice to the visitor.
const INDUSTRY_FOR_SPACE_TYPE: Record<string, string> = {
  automotive: 'vehicles',
  hospital: 'healthcare',
  land: 'developers',
}

export function industryForSpaceType(spaceType: string | null | undefined): string {
  return (spaceType && INDUSTRY_FOR_SPACE_TYPE[spaceType]) || ''
}

/** /quote?src=…; `base` makes it absolute (a tour embedded on another site). */
export function quoteLink(opts: { source: string; industry?: string; fromApp?: boolean; base?: string }): string {
  const q = new URLSearchParams()
  if (opts.fromApp) q.set('from', 'app')
  q.set('src', opts.source)
  if (opts.industry) q.set('industry', opts.industry)
  return `${(opts.base ?? '').replace(/\/$/, '')}/quote?${q}`
}
