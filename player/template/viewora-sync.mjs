#!/usr/bin/env node
// Viewora sync: keeps self-hosted tours up to date from Viewora, with checks and rollback.
// Needs Node.js 18 or newer and nothing else. Runs on your machine or server; it only
// downloads, and the tours keep working if it, or Viewora, is unavailable.
//
//   node viewora-sync.mjs pull                 download or update every tour in the license
//   node viewora-sync.mjs pull --tour <slug>   one tour
//   node viewora-sync.mjs status               what the license covers, what you have
//   node viewora-sync.mjs verify [folder]      check every file against manifest.json
//   node viewora-sync.mjs rollback <slug>      go back to the version before the last pull
//   node viewora-sync.mjs preview [folder]     serve a tour folder on http://localhost:8080
//
// Settings (flags win over environment variables):
//   --token  / VIEWORA_SYNC_TOKEN   the sync token (connected licenses). Keep it secret:
//                                   never put it in a web folder or in a git repository.
//   --out    / VIEWORA_SYNC_OUT     where tours go (default ./tours); each tour in <out>/<slug>/
//   --api    / VIEWORA_API_URL      default https://api.viewora.software
//   --full                          download everything again instead of reusing files
//
// Each pull builds the new version next to the live one, checks every file, and only then
// swaps folders, keeping the previous version for `rollback`. Your viewora.config.json is
// never overwritten.

import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'

const SYNC_VERSION = '1.0.0'
const args = process.argv.slice(2)
const cmd = args[0]
const flag = (name) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? args[i + 1] : undefined
}
const has = (name) => args.includes(`--${name}`)
const VALUE_FLAGS = new Set(['--token', '--out', '--api', '--tour', '--port'])
const positional = args.slice(1).filter((a, i, all) => !a.startsWith('--') && !VALUE_FLAGS.has(all[i - 1]))

const API = (flag('api') || process.env.VIEWORA_API_URL || 'https://api.viewora.software').replace(/\/+$/, '')
const OUT = path.resolve(flag('out') || process.env.VIEWORA_SYNC_OUT || 'tours')
const TOKEN = flag('token') || process.env.VIEWORA_SYNC_TOKEN || ''

const say = (...m) => console.log(...m)
const fail = (msg) => { console.error(`\n${msg}\n`); process.exit(1) }
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// A path from the plan, made safe: relative, no "..", stays inside the tour folder.
function safeJoin(root, rel) {
  if (typeof rel !== 'string' || !rel || rel.startsWith('/') || rel.includes('\\') || rel.split('/').some((p) => !p || p === '.' || p === '..')) {
    throw new Error(`Refusing unsafe path in plan: ${JSON.stringify(rel)}`)
  }
  const full = path.resolve(root, ...rel.split('/'))
  if (!full.startsWith(path.resolve(root) + path.sep)) throw new Error(`Refusing path outside the folder: ${rel}`)
  return full
}

async function api(method, route) {
  if (!TOKEN) fail('No sync token. Set VIEWORA_SYNC_TOKEN or pass --token. The tour owner finds it in Viewora under Self-hosting.')
  const res = await fetch(`${API}/self-host/sync${route}`, {
    method,
    headers: { Authorization: `Bearer ${TOKEN}`, 'User-Agent': `viewora-sync/${SYNC_VERSION}` },
    signal: AbortSignal.timeout(60_000),
  }).catch((err) => fail(`Could not reach Viewora (${err.message}). Your tours are unchanged and still work.`))
  const body = await res.json().catch(() => ({}))
  if (!res.ok) fail(`Viewora said: ${body.statusMessage || res.status}. Your tours are unchanged and still work.`)
  return body
}

async function download(url, attempts = 4) {
  let last
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': `viewora-sync/${SYNC_VERSION}` }, signal: AbortSignal.timeout(120_000) })
      if (res.ok) return Buffer.from(await res.arrayBuffer())
      last = new Error(`${res.status} for ${url}`)
      if (res.status === 404 || res.status === 403) break
    } catch (err) {
      last = err
    }
    await sleep(500 * 2 ** i)
  }
  throw last
}

async function pool(items, size, fn) {
  let next = 0
  let done = 0
  const total = items.length
  const tick = () => { if (process.stdout.isTTY) process.stdout.write(`\r  ${done}/${total} files`) }
  await Promise.all(Array.from({ length: Math.min(size, total) }, async () => {
    while (next < total) {
      const item = items[next++]
      await fn(item)
      done++
      if (done % 25 === 0 || done === total) tick()
    }
  }))
  if (process.stdout.isTTY) process.stdout.write('\n')
}

async function writeFile(full, data) {
  await fsp.mkdir(path.dirname(full), { recursive: true })
  await fsp.writeFile(full, data)
}

async function readJson(file) {
  try { return JSON.parse(await fsp.readFile(file, 'utf8')) } catch { return null }
}

// ── pull ──────────────────────────────────────────────────────────────────────

async function buildTour(plan) {
  const slug = plan.export.slug.replace(/[^a-z0-9-]/gi, '-')
  const live = path.join(OUT, slug)
  const staging = path.join(OUT, `.${slug}.staging`)
  const previous = path.join(OUT, `.${slug}.previous`)
  const liveManifest = await readJson(path.join(live, 'manifest.json'))
  const reuse = new Map(has('full') ? [] : (liveManifest?.files ?? []).map((f) => [f.path, f]))

  await fsp.rm(staging, { recursive: true, force: true })
  await fsp.mkdir(staging, { recursive: true })
  const files = []
  const record = (rel, buf) => files.push({ path: rel, size: buf.length, sha256: sha256(buf) })

  // Player: checked against the release's published checksums.
  say(`  player ${plan.player.version}`)
  await pool(plan.player.files.filter((f) => !f.path.startsWith('template.') && f.path !== 'release.json'), 6, async (f) => {
    const buf = await download(new URL(f.path, plan.player.base_url).toString())
    if (sha256(buf) !== f.sha256) throw new Error(`Player file ${f.path} does not match its checksum: stopping, nothing changed.`)
    await writeFile(safeJoin(staging, `player/${f.path}`), buf)
    record(`player/${f.path}`, buf)
  })

  // Media: files already in the live copy are reused (media addresses never change content).
  let reused = 0
  say(`  ${plan.media.length} media files`)
  await pool(plan.media, 8, async (m) => {
    const dest = safeJoin(staging, m.path)
    const old = reuse.get(m.path)
    if (old) {
      const buf = await fsp.readFile(safeJoin(live, m.path)).catch(() => null)
      if (buf && sha256(buf) === old.sha256) {
        await writeFile(dest, buf)
        record(m.path, buf)
        reused++
        return
      }
    }
    const buf = await download(m.url)
    await writeFile(dest, buf)
    record(m.path, buf)
  })
  if (reused) say(`  reused ${reused} unchanged files`)

  // Page, tour, license and settings. Starter files come from the player release.
  const template = async (name) => {
    const f = plan.player.files.find((x) => x.path === `template.${name}`)
    if (!f) throw new Error(`The player release has no template.${name}`)
    const buf = await download(new URL(f.path, plan.player.base_url).toString())
    if (sha256(buf) !== f.sha256) throw new Error(`template.${name} does not match its checksum`)
    return buf
  }
  const put = async (rel, buf) => { await writeFile(safeJoin(staging, rel), buf); record(rel, buf) }
  const title = String(plan.tour?.space?.title || 'Virtual tour').replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]))
  await put('index.html', Buffer.from((await template('index.html')).toString('utf8').replace('<title></title>', `<title>${title}</title>`)))
  await put('tour.json', Buffer.from(JSON.stringify({ tour: plan.tour })))
  await put('license.json', Buffer.from(JSON.stringify(plan.license, null, 2) + '\n'))
  await put('README.md', await template('README.md'))
  await put('viewora-sync.mjs', await template('viewora-sync.mjs'))
  // Your settings win: keep the live file if there is one.
  const liveConfig = await fsp.readFile(path.join(live, 'viewora.config.json')).catch(() => null)
  await put('viewora.config.json', liveConfig ?? Buffer.from(JSON.stringify(plan.config, null, 2) + '\n'))

  const manifest = {
    format: 'viewora-export',
    v: 1,
    export: plan.export,
    player: { version: plan.player.version, built_on: plan.player.built_on },
    tour_sha256: plan.tour_sha256,
    external: plan.external,
    made_by: `viewora-sync/${SYNC_VERSION}`,
    made_at: new Date().toISOString(),
    files: files.sort((a, b) => a.path.localeCompare(b.path)),
  }
  await writeFile(path.join(staging, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')

  const problems = await verifyFolder(staging)
  if (problems.length) throw new Error(`The new copy failed its own check (${problems[0]}). Nothing changed.`)

  // Swap: live → previous, staging → live. Two renames on one disk.
  await fsp.rm(previous, { recursive: true, force: true })
  if (fs.existsSync(live)) await fsp.rename(live, previous)
  await fsp.rename(staging, live)
  return { slug, live, files: files.length, reused }
}

async function pull() {
  const info = await api('GET', '/license')
  const only = flag('tour')
  const tours = info.tours.filter((t) => !only || t.id === only || t.slug === only)
  if (!tours.length) fail(only ? `No tour "${only}" in license ${info.license.license_number}.` : 'This license lists no tours.')
  await fsp.mkdir(OUT, { recursive: true })
  say(`License ${info.license.license_number} (${info.license.customer_name}) → ${OUT}`)
  let failed = 0
  for (const t of tours) {
    if (!t.is_published) { say(`\n${t.title || t.id}: not published on Viewora, skipped`); continue }
    say(`\n${t.title || t.slug}`)
    try {
      const plan = await api('POST', `/plan/${t.id}`)
      const current = await readJson(path.join(OUT, plan.export.slug, 'manifest.json'))
      if (current && current.tour_sha256 === plan.tour_sha256 && current.player?.version === plan.player.version && !has('full')) {
        say('  already up to date')
        continue
      }
      const r = await buildTour(plan)
      say(`  done: ${r.files} files in ${path.relative(process.cwd(), r.live) || '.'} (export ${plan.export.number}, player ${plan.player.version})`)
      if (!plan.player.covered) say('  note: this license\'s update period has ended, so you keep the last player it covered.')
    } catch (err) {
      failed++
      console.error(`  failed: ${err.message}\n  The live copy of this tour was not changed.`)
    }
  }
  if (failed) process.exit(2)
}

// ── verify / rollback / status / preview ─────────────────────────────────────

async function verifyFolder(dir) {
  const manifest = await readJson(path.join(dir, 'manifest.json'))
  if (!manifest?.files) return ['manifest.json is missing or unreadable']
  const problems = []
  for (const f of manifest.files) {
    let buf
    try { buf = await fsp.readFile(safeJoin(dir, f.path)) } catch { problems.push(`missing: ${f.path}`); continue }
    if (buf.length !== f.size || sha256(buf) !== f.sha256) {
      // viewora.config.json is yours to edit: a change there is expected.
      if (f.path !== 'viewora.config.json') problems.push(`changed: ${f.path}`)
    }
  }
  return problems
}

async function verify() {
  const dir = path.resolve(positional[0] || '.')
  const problems = await verifyFolder(dir)
  if (problems.length) {
    console.error(`${problems.length} problem(s) in ${dir}:\n  ${problems.slice(0, 20).join('\n  ')}`)
    process.exit(2)
  }
  const m = await readJson(path.join(dir, 'manifest.json'))
  say(`OK: ${m.files.length} files match manifest.json (export ${m.export.number} of ${m.export.title}, player ${m.player.version}).`)
}

async function rollback() {
  const slug = positional[0]
  if (!slug) fail('Usage: node viewora-sync.mjs rollback <slug> [--out tours]')
  const live = path.join(OUT, slug)
  const previous = path.join(OUT, `.${slug}.previous`)
  if (!fs.existsSync(previous)) fail(`There is no earlier version of ${slug} to go back to.`)
  const swap = path.join(OUT, `.${slug}.swap`)
  await fsp.rm(swap, { recursive: true, force: true })
  if (fs.existsSync(live)) await fsp.rename(live, swap)
  await fsp.rename(previous, live)
  if (fs.existsSync(swap)) await fsp.rename(swap, previous)
  const m = await readJson(path.join(live, 'manifest.json'))
  say(`${slug} is back on export ${m?.export?.number ?? '?'} (run rollback again to undo).`)
}

async function status() {
  const info = await api('GET', '/license')
  const l = info.license
  say(`License ${l.license_number}: ${l.customer_name}`)
  say(`  domains: ${l.domains.join(', ') || 'none'}   white-label: ${l.white_label ? 'yes' : 'no'}   updates until: ${l.updates_until}`)
  for (const t of info.tours) {
    const m = await readJson(path.join(OUT, t.slug || t.id, 'manifest.json'))
    const have = m ? `you have export ${m.export.number} (${m.made_at.slice(0, 10)})` : 'not downloaded'
    const fresh = m && t.last_export && m.tour_sha256 === t.last_export.tour_sha256 ? ', up to date' : ''
    say(`  ${t.title || t.id} [${t.slug}]: ${t.is_published ? 'published' : 'not published'}; ${have}${fresh}`)
  }
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.ktx2': 'image/ktx2', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.webm': 'video/webm', '.glb': 'model/gltf-binary' }

function preview() {
  const dir = path.resolve(positional[0] || '.')
  const port = Number(flag('port') || 8080)
  createServer(async (req, res) => {
    try {
      let rel = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '')
      if (!rel || rel.endsWith('/')) rel += 'index.html'
      const file = rel.split('/').every((p) => p && p !== '..') ? path.join(dir, ...rel.split('/')) : null
      if (!file || !file.startsWith(dir) || rel.endsWith('.mjs')) throw new Error('no')
      const buf = await fsp.readFile(file)
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache' })
      res.end(buf)
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found')
    }
  }).listen(port, '127.0.0.1', () => say(`Previewing ${dir}\nOpen http://localhost:${port}/  (Ctrl+C to stop)`))
}

const commands = { pull, status, verify, rollback, preview }
if (!commands[cmd]) {
  say('Viewora sync ' + SYNC_VERSION + '\n\nUsage:\n  node viewora-sync.mjs pull [--tour <slug>] [--out tours] [--full]\n  node viewora-sync.mjs status\n  node viewora-sync.mjs verify [folder]\n  node viewora-sync.mjs rollback <slug>\n  node viewora-sync.mjs preview [folder] [--port 8080]\n\nToken: VIEWORA_SYNC_TOKEN or --token. See README.md.')
  process.exit(cmd ? 1 : 0)
}
await commands[cmd]()
