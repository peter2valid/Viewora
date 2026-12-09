// Lead form submissions from a self-hosted tour. They go to the client, never to Viewora:
//  - mode 'client': POST the same JSON body Viewora's own API accepts, to the client's endpoint
//  - mode 'email': open the visitor's mail app addressed to the client
//  - mode 'off': WhatsApp-click counts and form posts are dropped
// A failed post rejects with the HTTP status so the form shows its own honest error text.

import { playerState } from './state'

export interface LeadBody {
  spaceId?: string
  name?: string
  email?: string
  phone?: string
  message?: string
  source?: string
}

export async function sendLead(body: LeadBody): Promise<{ ok: true }> {
  const { leads } = playerState.config
  const isClickOnly = body.source === 'whatsapp' && !body.name && !body.email
  if (leads.mode === 'client' && leads.endpoint) {
    const res = await fetch(leads.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, tourUrl: location.href, sentAt: new Date().toISOString() }),
      keepalive: isClickOnly,
    })
    if (!res.ok) throw Object.assign(new Error(`Lead endpoint answered ${res.status}`), { statusCode: res.status })
    return { ok: true }
  }
  if (isClickOnly) return { ok: true }
  if (leads.mode === 'email' && leads.email) {
    const lines = [body.message, '', body.name, body.email, body.phone, '', location.href].filter(v => v !== undefined)
    location.href = `mailto:${leads.email}?subject=${encodeURIComponent('Enquiry from your virtual tour')}&body=${encodeURIComponent(lines.join('\n'))}`
    return { ok: true }
  }
  throw Object.assign(new Error('Enquiries are switched off for this tour'), { statusCode: 403 })
}
