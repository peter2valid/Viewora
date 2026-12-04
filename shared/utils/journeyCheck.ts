// Checks a visit before it goes live, in the words the editor shows: what is
// wrong, on which step, and whether it stops the visit working (error) or is
// only worth a look (warning). Pure, so it is tested on plain data.
//
// Errors are things a visitor would hit: a step with no photo, a question
// whose answers lead nowhere, a video that isn't ours. Warnings are gaps an
// owner may mean to fill later: a silent step, lines without a voice yet.

import { freshAudio, normalizeLine, type JourneyDoc } from './journey'

export type JourneyIssueLevel = 'error' | 'warning'
export interface JourneyIssue {
  level: JourneyIssueLevel
  /** The step it is about (absent: the whole visit). */
  stepId?: string
  /** 1-based, for "Step 3". */
  stepNo?: number
  message: string
}

export interface JourneyCheckContext {
  /** Photos the tour has. */
  sceneIds: Set<string>
  /** Info hotspots per photo (a card a line opens). Unknown photo = skip the check. */
  hotspotsByScene?: Map<string, Set<string>>
  /** The tour's other visits: id → title. */
  journeys?: Map<string, string>
  /** Where uploaded videos live (the viewer plays only these). */
  videoUrl?: RegExp
}

const DEFAULT_VIDEO = /^https:\/\/media\.viewora\.software\/spaces\/[0-9a-f-]{36}\/journey-videos\/[\w-]+\.(mp4|webm)$/

export function checkJourney(doc: JourneyDoc, ctx: JourneyCheckContext): JourneyIssue[] {
  const out: JourneyIssue[] = []
  const steps = Array.isArray(doc.steps) ? doc.steps : []
  if (!steps.length) {
    out.push({ level: 'error', message: 'This visit has no steps yet. Add the first place visitors arrive.' })
    return out
  }
  // Answers can only go to steps the visit keeps (ones with a photo).
  const stepIds = new Set(steps.filter(s => s.scene_id && ctx.sceneIds.has(s.scene_id)).map(s => s.id))
  if (!stepIds.size) out.push({ level: 'error', message: 'No step has a photo yet. Pick a photo for the first step.' })
  const videoUrl = ctx.videoUrl ?? DEFAULT_VIDEO
  let unvoiced = 0
  let lines = 0

  steps.forEach((s, i) => {
    const at = { stepId: s.id, stepNo: i + 1 }
    const name = s.title?.trim() || `Step ${i + 1}`
    if (!s.scene_id) out.push({ level: 'warning', ...at, message: `${name} has no photo yet, so the visit skips it.` })
    else if (!ctx.sceneIds.has(s.scene_id)) out.push({ level: 'warning', ...at, message: `${name}'s photo was removed from the tour, so the visit skips it. Pick another.` })

    const sentences = Array.isArray(s.sentences) ? s.sentences : []
    const said = sentences.filter(x => normalizeLine(x.text ?? '') || x.spotlight || x.hotspot_id || x.video?.url)
    if (!said.length) out.push({ level: 'warning', ...at, message: `${name} says nothing. Visitors will pause here for 3 seconds.` })

    const cards = s.scene_id ? ctx.hotspotsByScene?.get(s.scene_id) : undefined
    sentences.forEach((x, k) => {
      const text = normalizeLine(x.text ?? '')
      if (text) { lines++; if (!freshAudio(x)) unvoiced++ }
      if (x.hotspot_id && cards && !cards.has(x.hotspot_id)) {
        out.push({ level: 'warning', ...at, message: `${name}, line ${k + 1}: its info card was deleted, so nothing opens.` })
      }
      if (x.video?.url && !videoUrl.test(x.video.url)) {
        out.push({ level: 'error', ...at, message: `${name}, line ${k + 1}: the video isn't one uploaded to this tour, so it can't play. Upload it again.` })
      }
    })

    const c = s.choice
    if (c) {
      const prompt = normalizeLine(c.prompt ?? '')
      const options = Array.isArray(c.options) ? c.options : []
      if (!prompt) out.push({ level: 'error', ...at, message: `${name}: the question has no wording.` })
      if (!options.length) out.push({ level: 'error', ...at, message: `${name}: the question has no answers.` })
      options.forEach((o, n) => {
        const label = normalizeLine(o.label ?? '') || `Answer ${n + 1}`
        if (!normalizeLine(o.label ?? '')) out.push({ level: 'error', ...at, message: `${name}: answer ${n + 1} has no wording.` })
        if (o.step_id) {
          if (!stepIds.has(o.step_id)) out.push({ level: 'error', ...at, message: `${name}: "${label}" goes to a step that was deleted or has no photo.` })
          else if (o.step_id === s.id) out.push({ level: 'warning', ...at, message: `${name}: "${label}" plays this step again, then asks the same question.` })
        } else if (o.journey_id) {
          if (ctx.journeys && !ctx.journeys.has(o.journey_id)) out.push({ level: 'error', ...at, message: `${name}: "${label}" starts a visit that was deleted.` })
          if (o.journey_id === doc.id) out.push({ level: 'warning', ...at, message: `${name}: "${label}" starts this same visit from the top.` })
        } else {
          out.push({ level: 'error', ...at, message: `${name}: "${label}" doesn't lead anywhere. Pick a step or a visit.` })
        }
      })
    }
  })

  if (unvoiced && lines) {
    out.push({
      level: 'warning',
      message: unvoiced === lines
        ? 'No line has a voice yet. Visitors will read captions only. Use "Generate voice" to add them.'
        : `${unvoiced} of ${lines} lines have no voice yet (new or edited). Use "Generate voice" to update them.`,
    })
  }
  return out
}

/** True when nothing would break for a visitor (warnings are fine). */
export const canPublish = (issues: JourneyIssue[]) => !issues.some(i => i.level === 'error')
