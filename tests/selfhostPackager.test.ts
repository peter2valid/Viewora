import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { crc32 as nodeCrc32 } from 'node:zlib'
import { ZipWriter, crc32, canZip, packagePlan, safePath, type ExportPlan } from '../shared/selfhost/packager.ts'

// Reads a stored-only zip back: name → bytes, checking each CRC.
function readZip(buf: Buffer): Map<string, Buffer> {
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]))
  assert.ok(eocd >= 0, 'end of central directory present')
  const count = buf.readUInt16LE(eocd + 10)
  let p = buf.readUInt32LE(eocd + 16)
  const out = new Map<string, Buffer>()
  for (let i = 0; i < count; i++) {
    assert.equal(buf.readUInt32LE(p), 0x02014b50)
    const crc = buf.readUInt32LE(p + 16), size = buf.readUInt32LE(p + 20), nameLen = buf.readUInt16LE(p + 28), off = buf.readUInt32LE(p + 42)
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString('utf8')
    assert.equal(buf.readUInt32LE(off), 0x04034b50)
    const localName = buf.readUInt16LE(off + 26), extra = buf.readUInt16LE(off + 28)
    const data = buf.subarray(off + 30 + localName + extra, off + 30 + localName + extra + size)
    assert.equal(nodeCrc32(data), crc, `crc of ${name}`)
    out.set(name, data)
    p += 46 + nameLen
  }
  return out
}

test('crc32 matches zlib', () => {
  for (const s of ['', 'a', 'Viewora self-hosted tour', 'x'.repeat(10_000)]) {
    const b = new TextEncoder().encode(s)
    assert.equal(crc32(b), nodeCrc32(Buffer.from(b)))
  }
})

test('the zip writer makes a valid archive with UTF-8 names', async () => {
  const z = new ZipWriter(new Date('2026-12-09T10:00:00'))
  z.add('tour/ñame.txt', new TextEncoder().encode('habari'))
  z.add('tour/empty.bin', new Uint8Array())
  const files = readZip(Buffer.from(await z.finish().arrayBuffer()))
  assert.equal(files.get('tour/ñame.txt')?.toString(), 'habari')
  assert.equal(files.get('tour/empty.bin')?.length, 0)
  assert.equal(canZip(70_000, 10), false)
  assert.equal(canZip(10, 5 * 1024 ** 3), false)
})

test('unsafe plan paths are refused', () => {
  assert.equal(safePath('media/a/b.webp'), true)
  for (const bad of ['', '/etc/passwd', 'media/../x', 'media//x', 'media/./x', 'a\\b', 'media/<x>']) assert.equal(safePath(bad), false, bad)
})

const sha = (s: string | Uint8Array) => createHash('sha256').update(s).digest('hex')
const TEMPLATE = { 'index.html': '<html><head><title></title></head></html>', 'README.md': '# readme', 'viewora-sync.mjs': '// sync' }
const PLAYER = { 'viewora-player.js': 'console.log(1)', 'viewora-player.css': 'body{}' }

function plan(over: Partial<ExportPlan> = {}): ExportPlan {
  return {
    format: 'viewora-export-plan', v: 1,
    export: { id: 'e1', number: 3, created_at: '2026-12-09T10:00:00Z', license: 'VO-SH-000001', space_id: 's1', slug: 'acme-house', title: 'Acme <House>' },
    player: {
      version: '1.0.0', built_on: '2026-12-09', base_url: 'https://app.test/self-host/player/1.0.0/', covered: true,
      files: [
        ...Object.entries(PLAYER).map(([p, c]) => ({ path: p, size: c.length, sha256: sha(c) })),
        ...Object.entries(TEMPLATE).map(([p, c]) => ({ path: `template.${p}`, size: c.length, sha256: sha(c) })),
      ],
    },
    tour: { space: { title: 'Acme <House>' }, scenes: [] },
    tour_sha256: 'abc',
    license: { format: 'viewora-license', v: 1, kid: 'k1', payload: 'p', sig: 's' },
    config: { leads: { mode: 'client', endpoint: 'https://acme.test/leads', email: '' }, shareUrl: '' },
    media: [{ path: 'media/a/tile.webp', url: 'https://media.test/a/tile.webp' }],
    external: [],
    ...over,
  }
}

function fakeFetch(map: Record<string, string>, failFirst = new Set<string>()): typeof fetch {
  return (async (input: any, init?: RequestInit) => {
    assert.equal(init?.referrerPolicy, 'no-referrer') // the media CDN refuses some files to outside referrers
    const url = String(input)
    if (failFirst.has(url)) { failFirst.delete(url); return new Response('busy', { status: 503 }) }
    const key = Object.keys(map).find(k => url.endsWith(k))
    return key ? new Response(map[key]) : new Response('nope', { status: 404 })
  }) as typeof fetch
}

const files = { ...PLAYER, ...Object.fromEntries(Object.entries(TEMPLATE).map(([k, v]) => [`template.${k}`, v])), 'a/tile.webp': 'TILE' }

test('a plan packages into the same layout the sync script makes, with checksums', async () => {
  const steps: string[] = []
  const res = await packagePlan(plan(), {
    fetchImpl: fakeFetch(files, new Set(['https://media.test/a/tile.webp'])), // one retry
    onProgress: p => steps.push(p.phase),
  })
  assert.equal(res.fileName, 'acme-house-export-3.zip')
  const zip = readZip(Buffer.from(await res.blob.arrayBuffer()))
  const names = [...zip.keys()].sort()
  assert.deepEqual(names, [
    'acme-house/README.md', 'acme-house/index.html', 'acme-house/license.json', 'acme-house/manifest.json',
    'acme-house/media/a/tile.webp', 'acme-house/player/viewora-player.css', 'acme-house/player/viewora-player.js',
    'acme-house/tour.json', 'acme-house/viewora-sync.mjs', 'acme-house/viewora.config.json',
  ])
  assert.match(zip.get('acme-house/index.html')!.toString(), /<title>Acme &lt;House&gt;<\/title>/)
  const manifest = JSON.parse(zip.get('acme-house/manifest.json')!.toString())
  for (const f of manifest.files) assert.equal(sha(zip.get(`acme-house/${f.path}`)!), f.sha256, f.path)
  assert.equal(JSON.parse(zip.get('acme-house/viewora.config.json')!.toString()).leads.endpoint, 'https://acme.test/leads')
  assert.ok(steps.includes('player') && steps.includes('media') && steps.at(-1) === 'finishing')
})

test('a player file that does not match its checksum stops the download', async () => {
  await assert.rejects(packagePlan(plan(), { fetchImpl: fakeFetch({ ...files, 'viewora-player.js': 'tampered' }) }), /checksum/)
})

test('a missing media file fails with an honest message, and cancelling stops it', async () => {
  const { 'a/tile.webp': _gone, ...rest } = files
  await assert.rejects(packagePlan(plan(), { fetchImpl: fakeFetch(rest) }), /404/)
  const ctl = new AbortController()
  ctl.abort()
  await assert.rejects(packagePlan(plan(), { fetchImpl: fakeFetch(files), signal: ctl.signal }), /Cancelled|abort/i)
})

test('plans with unsafe paths or a newer format are refused before downloading', async () => {
  await assert.rejects(packagePlan(plan({ media: [{ path: 'media/../../x', url: 'https://media.test/x' }] }), { fetchImpl: fakeFetch(files) }), /Unsafe/)
  await assert.rejects(packagePlan({ ...plan(), v: 2 as any }, { fetchImpl: fakeFetch(files) }), /newer version/)
})
