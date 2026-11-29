export interface EmbedCodeOptions {
  embedUrl: string
  title: string
  posterUrl?: string | null
  brandingEnabled?: boolean
}

function attr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function publicImage(value: string | null | undefined): string {
  if (!value) return ''
  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : ''
  } catch {
    return ''
  }
}

/** Copied into a customer's website. It carries its own real poster so the
 * reserved embed area is useful before the iframe has returned its first byte. */
export function buildEmbedCode(options: EmbedCodeOptions): string {
  const embedUrl = attr(options.embedUrl)
  const title = attr(options.title || 'Virtual tour')
  const posterUrl = publicImage(options.posterUrl)
  const origin = (() => {
    try { return new URL(options.embedUrl).origin } catch { return 'https://app.viewora.software' }
  })()
  const poster = posterUrl
    ? `\n  <img data-viewora-poster src="${attr(posterUrl)}" alt="" aria-hidden="true" width="1200" height="630" loading="eager" fetchpriority="high" decoding="async" style="position:absolute;inset:0;z-index:2;width:100%;height:100%;object-fit:cover;display:block;">`
    : ''
  const backlink = options.brandingEnabled
    ? ''
    : `\n<div style="text-align:center;margin-top:6px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:11px;color:#64748b;">\n  Created with <a href="https://viewora.software/?utm_source=embed&utm_medium=virtual_tour&utm_campaign=platform_branding" target="_blank" rel="noopener" style="color:#3b82f6;text-decoration:none;font-weight:600;">Viewora Virtual Tour Software</a>\n</div>`

  return `<div data-viewora-shell style="position:relative;width:100%;height:600px;max-width:100%;overflow:hidden;border-radius:8px;background:#050505;">${poster}\n  <div data-viewora-status role="status" aria-live="polite" style="position:absolute;left:50%;top:50%;z-index:2;transform:translate(-50%,-50%);padding:8px 12px;border-radius:4px;background:rgba(0,0,0,.72);color:#fff;font:600 13px/1.2 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;white-space:nowrap;">Loading virtual tour…</div>\n  <iframe data-viewora-frame src="${embedUrl}" title="${title}" width="100%" height="100%" loading="eager" frameborder="0" allowfullscreen allow="fullscreen; clipboard-write; accelerometer; gyroscope; magnetometer; xr-spatial-tracking; screen-wake-lock" style="position:absolute;inset:0;z-index:1;width:100%;height:100%;border:none;max-width:100%;display:block;"></iframe>\n</div>\n<script async src="${attr(origin)}/embed.js"><\/script>${backlink}`
}
