// When the opening animation plays (shared/utils/viewerAdapters/introAnimation.ts).
// Kept apart from the viewer so it can be tested on its own.

export type IntroEnv = {
  /** viewer_options.intro */
  style: 'planet' | null
  reducedMotion: boolean
  saveData: boolean
  liteMode: boolean
  /** Opened on a shared #scene= link, the aerial map, a guided visit or inside another page. */
  deepLink: boolean
  guided: boolean
  aerial: boolean
  hosted: boolean
}

/** Why the opening animation won't play, or null when it will. */
export function introSkipReason(env: IntroEnv): string | null {
  if (env.style !== 'planet') return 'off'
  if (env.reducedMotion) return 'reduced-motion'
  if (env.saveData || env.liteMode) return 'lite'
  if (env.deepLink) return 'deep-link'
  if (env.guided) return 'guided'
  if (env.aerial) return 'aerial'
  if (env.hosted) return 'hosted'
  return null
}
