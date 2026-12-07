import { TOUR_ASSISTANT_EN, type TourAssistantIntent } from './tourAssistant.en.ts'

const INTENT_TERMS: ReadonlyArray<readonly [Exclude<TourAssistantIntent, 'fallback'>, readonly string[]]> = [
  ['vehicles', ['vehicle', 'vehicles', 'car', 'cars', 'dealership', 'showroom', 'spin', 'automotive', 'interior view']],
  ['pricing', ['price', 'prices', 'pricing', 'cost', 'costs', 'quote', 'quotation', 'how much', 'budget', 'rate', 'rates', 'pay']],
  ['turnaround', ['how long', 'turnaround', 'delivery', 'deliver', 'ready', 'timeline', 'time frame', 'when can', 'availability', 'available']],
  ['preparation', ['prepare', 'preparation', 'ready for the shoot', 'before the shoot', 'clean', 'declutter', 'clutter', 'checklist', 'stage', 'staging']],
  ['quality', ['quality', 'sharp', 'sharpen', 'lighting', 'enhance', 'enhancement', 'resolution', 'crispy', 'clear', 'seam', 'colour', 'color']],
  ['features', ['feature', 'features', 'hotspot', 'hotspots', 'floor plan', 'plot map', 'map', 'guided tour', 'gallery', 'navigation', 'embed', 'website']],
  ['hosting', ['host', 'hosting', 'online', 'publish', 'published', 'subscription', 'keep the tour', 'link']],
  ['coverage', ['cover', 'property type', 'type of space', 'hotel', 'hospital', 'school', 'land', 'home', 'house', 'apartment', 'airbnb', 'commercial', 'office', 'shop', 'restaurant', 'warehouse']],
  ['contact', ['contact', 'sales', 'speak to', 'talk to', 'call', 'whatsapp', 'book', 'get started', 'start a tour']],
]

function normaliseQuestion(value: string): string {
  return value
    .toLocaleLowerCase('en-KE')
    .normalize('NFKD')
    .replace(/[^a-z0-9°]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function matchTourAssistantIntent(question: string): TourAssistantIntent {
  const normalised = normaliseQuestion(question)
  if (!normalised) return 'fallback'

  let best: { intent: Exclude<TourAssistantIntent, 'fallback'>; score: number } | null = null
  for (const [intent, terms] of INTENT_TERMS) {
    const score = terms.reduce((total, term) => total + (normalised.includes(term) ? Math.max(1, term.split(' ').length) : 0), 0)
    if (score > 0 && (!best || score > best.score)) best = { intent, score }
  }
  return best?.intent ?? 'fallback'
}

export function tourAssistantAnswer(intent: TourAssistantIntent) {
  return TOUR_ASSISTANT_EN.answers[intent]
}

