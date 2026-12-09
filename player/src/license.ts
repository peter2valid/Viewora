// Offline license check for self-hosted tours.
//
// license.json is signed by Viewora with an Ed25519 private key that never leaves the API
// server. This file only holds the public keys, so the check needs no network and keeps
// working if Viewora is down or gone.
//
// A failed check never stops the tour. It only means the "Powered by Viewora" badge stays.

export interface LicensePayload {
  v: 1
  license: string          // human number, e.g. VO-SH-000001
  customer: string
  tier: 'static' | 'connected'
  domains: string[]        // hostnames; a subdomain of a listed host also matches
  tours: string[]          // Viewora space ids this license covers
  white_label: boolean
  updates_until: string    // YYYY-MM-DD: player versions built after this day are not covered
  issued_at: string
}

export interface LicenseFile {
  format: 'viewora-license'
  v: 1
  kid: string
  payload: string          // base64url of the payload JSON bytes
  sig: string              // base64url Ed25519 signature over those bytes
}

export interface CheckInput {
  file: unknown
  spaceId: string | undefined
  hostname: string
  /** YYYY-MM-DD the player was built */
  playerBuiltOn: string
  /** kid → base64url raw 32-byte Ed25519 public key */
  keys: Record<string, string>
  /** Injected for tests; defaults to WebCrypto. */
  verify?: (publicKey: Uint8Array, sig: Uint8Array, data: Uint8Array) => Promise<boolean>
}

export interface CheckResult {
  valid: boolean
  reason?: string
  payload?: LicensePayload
}

export function b64urlToBytes(s: string): Uint8Array {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]', ''])

export function hostAllowed(hostname: string, domains: string[]): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '')
  if (LOCAL_HOSTS.has(host)) return true
  return domains.some((d) => {
    const dom = d.toLowerCase().replace(/^\*\./, '').replace(/\.$/, '')
    return host === dom || host.endsWith('.' + dom)
  })
}

// Built-in Ed25519 first (Chrome 137+, Firefox 129+, Safari 17+). Older browsers and
// WebViews fall back to the vendored pure-JS check, loaded only when needed.
async function browserVerify(publicKey: Uint8Array, sig: Uint8Array, data: Uint8Array): Promise<boolean> {
  const subtle = globalThis.crypto?.subtle
  if (subtle) {
    let key: CryptoKey | null = null
    try {
      key = await subtle.importKey('raw', publicKey as BufferSource, { name: 'Ed25519' }, false, ['verify'])
    } catch { /* no native Ed25519 here */ }
    if (key) return subtle.verify({ name: 'Ed25519' }, key, sig as BufferSource, data as BufferSource)
  }
  const ed = await import('../vendor/noble-ed25519.js')
  return ed.verifyAsync(sig, data, publicKey)
}

export async function checkLicense(input: CheckInput): Promise<CheckResult> {
  const f = input.file as Partial<LicenseFile> | null
  if (!f || typeof f !== 'object' || f.format !== 'viewora-license' || typeof f.payload !== 'string' || typeof f.sig !== 'string' || typeof f.kid !== 'string') {
    return { valid: false, reason: 'license.json is missing or not a Viewora license' }
  }
  const pub = input.keys[f.kid]
  if (!pub) return { valid: false, reason: `license key "${f.kid}" is not known to this player version` }

  let data: Uint8Array
  let ok = false
  try {
    data = b64urlToBytes(f.payload)
    ok = await (input.verify ?? browserVerify)(b64urlToBytes(pub), b64urlToBytes(f.sig), data)
  } catch (err: any) {
    return { valid: false, reason: `could not check the signature here (${err?.message || 'unsupported browser'})` }
  }
  if (!ok) return { valid: false, reason: 'the license signature does not match: the file was changed or is not from Viewora' }

  let payload: LicensePayload
  try {
    payload = JSON.parse(new TextDecoder().decode(data))
  } catch {
    return { valid: false, reason: 'the license content is unreadable' }
  }
  if (payload.v !== 1) return { valid: false, reason: 'this license format is newer than this player', payload }
  if (!input.spaceId || !payload.tours.includes(input.spaceId)) {
    return { valid: false, reason: 'this tour is not listed in the license', payload }
  }
  if (!hostAllowed(input.hostname, payload.domains)) {
    return { valid: false, reason: `this site (${input.hostname}) is not one of the licensed domains: ${payload.domains.join(', ') || 'none'}`, payload }
  }
  if (payload.updates_until < input.playerBuiltOn) {
    return { valid: false, reason: `this player was released on ${input.playerBuiltOn}, after the license's updates ended (${payload.updates_until}). Renew updates or keep an older player.`, payload }
  }
  return { valid: true, payload }
}
