#!/usr/bin/env node
// Acceptance test for a self-hosted export: the tour must work with EVERY outside address
// blocked (Viewora's API, app and media CDN included), served from a subfolder.
//
//   node player/tests/offline-export.e2e.mjs <tours-folder> <slug> [screenshots-folder]
//
// <tours-folder>/<slug>/ is an export made by viewora-sync.mjs. Needs Google Chrome and
// playwright-core (found in viewora-marketing/node_modules, or set PLAYWRIGHT_CORE).
//
// Checks, each in a fresh browser page:
//  1. loads under /tours/<slug>/ with all non-local requests blocked, and no request
//     goes to any viewora.software host
//  2. the 360 view draws (tiles come from ./media)
//  3. a valid license on localhost removes the "Powered by Viewora" badge (white-label)
//  4. a tampered license keeps the tour working but shows the badge
//  5. the license still checks out when the browser has no built-in Ed25519 (fallback)
//  6. a guided visit starts and plays its narration from ./media
//  7. the contact form posts to the client's endpoint from viewora.config.json
// and saves screenshots at 360 px and 1280 px.

import { createServer } from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const [toursDir, slug, shotsDir] = process.argv.slice(2)
if (!toursDir || !slug) {
  console.error('Usage: node player/tests/offline-export.e2e.mjs <tours-folder> <slug> [screenshots-folder]')
  process.exit(1)
}
const root = path.resolve(toursDir)
const pwPath = process.env.PLAYWRIGHT_CORE || path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '../../../viewora-marketing/node_modules/playwright-core/index.mjs')
const { chromium } = await import(pathToFileURL(fs.existsSync(pwPath) ? pwPath : 'D:/Viewora/viewora-marketing/node_modules/playwright-core/index.mjs').href)
const chromePath = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe'

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.ktx2': 'image/ktx2', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg' }
const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://x')
  let rel = decodeURIComponent(url.pathname)
  if (!rel.startsWith('/tours/')) { res.writeHead(404).end(); return }
  rel = rel.slice('/tours/'.length)
  if (rel.endsWith('/') || rel === slug) rel = rel.replace(/\/?$/, '/index.html')
  const file = path.join(root, ...rel.split('/'))
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404).end(); return }
  const headers = { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' }
  // Audio needs byte ranges for seeking in Chrome
  const size = fs.statSync(file).size
  const range = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '')
  if (range) {
    const start = Number(range[1]); const end = range[2] ? Number(range[2]) : size - 1
    res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1 })
    fs.createReadStream(file, { start, end }).pipe(res)
    return
  }
  res.writeHead(200, { ...headers, 'Accept-Ranges': 'bytes', 'Content-Length': size })
  fs.createReadStream(file).pipe(res)
})
await new Promise(r => server.listen(0, '127.0.0.1', r))
const base = `http://localhost:${server.address().port}/tours/${slug}/`

const browser = await chromium.launch({ executablePath: chromePath, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] })
const results = []
const check = (name, ok, detail = '') => { results.push({ name, ok, detail }); console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? ` (${detail})` : ''}`) }

async function openTour({ width = 1280, height = 800, licenseOverride, noNativeEd25519 = false, leadEndpointHits } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 })
  const page = await context.newPage()
  const blocked = []
  const local = []
  const consoleLines = []
  page.on('console', m => consoleLines.push(m.text()))
  if (noNativeEd25519) {
    await page.addInitScript(() => {
      const orig = crypto.subtle.importKey.bind(crypto.subtle)
      crypto.subtle.importKey = (fmt, key, alg, ...rest) => (alg && (alg === 'Ed25519' || alg.name === 'Ed25519')
        ? Promise.reject(new DOMException('Unrecognized name', 'NotSupportedError'))
        : orig(fmt, key, alg, ...rest))
    })
  }
  await context.route('**/*', async (route) => {
    const u = new URL(route.request().url())
    if (u.hostname === 'localhost' || u.hostname === '127.0.0.1') {
      local.push(u.pathname)
      if (licenseOverride && u.pathname.endsWith('/license.json')) return route.fulfill({ status: 200, contentType: 'application/json', body: licenseOverride })
      return route.continue()
    }
    if (leadEndpointHits && route.request().method() !== 'GET' && route.request().url() === leadEndpointHits.url) {
      leadEndpointHits.bodies.push(route.request().postData())
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}', headers: { 'Access-Control-Allow-Origin': '*' } })
    }
    if (leadEndpointHits && route.request().method() === 'OPTIONS' && route.request().url() === leadEndpointHits.url) {
      return route.fulfill({ status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Methods': 'POST' } })
    }
    blocked.push(route.request().url())
    return route.abort('blockedbyclient')
  })
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.vo-player canvas, .vo-player__error', { timeout: 60_000 })
  await page.waitForTimeout(6000)
  return { context, page, blocked, local, consoleLines }
}

try {
  // 1–3: plain load, desktop
  {
    const { context, page, blocked, local, consoleLines } = await openTour()
    const vieworaHits = blocked.filter(u => /viewora\.software/.test(new URL(u).hostname))
    check('no request to any viewora.software host', vieworaHits.length === 0, vieworaHits.slice(0, 3).join(', '))
    check('outside requests (all blocked) are only optional extras', blocked.every(u => !/\.(js|css|json|webp|ktx2|wasm|woff2)(\?|$)/.test(new URL(u).pathname)), [...new Set(blocked.map(u => new URL(u).hostname))].join(', ') || 'none')
    check('served from a subfolder', local.every(p => p.startsWith(`/tours/${slug}/`)), local.find(p => !p.startsWith(`/tours/${slug}/`)) || '')
    check('the 360 view draws', await page.locator('.vo-player canvas').count() > 0 && local.some(p => /\/media\/.+\.(webp|ktx2|jpg)$/.test(p)))
    check('no error screen', await page.locator('.vo-player__error').count() === 0)
    const badge = await page.locator('.vo-powered, .vo-player__badge').count()
    check('valid license on localhost: white-label, no badge', badge === 0, consoleLines.find(l => l.includes('[Viewora]')) || '')
    if (shotsDir) { fs.mkdirSync(shotsDir, { recursive: true }); await page.screenshot({ path: path.join(shotsDir, `${slug}-1280.png`) }) }
    await context.close()
  }
  // 4: tampered license
  {
    const lic = JSON.parse(fs.readFileSync(path.join(root, slug, 'license.json'), 'utf8'))
    const p = JSON.parse(Buffer.from(lic.payload, 'base64url').toString())
    p.domains = ['evil.example']
    const forged = JSON.stringify({ ...lic, payload: Buffer.from(JSON.stringify(p)).toString('base64url') })
    const { context, page, consoleLines } = await openTour({ licenseOverride: forged })
    check('tampered license: tour still works', await page.locator('.vo-player canvas').count() > 0)
    check('tampered license: badge shown', await page.locator('.vo-powered, .vo-player__badge').count() === 1, consoleLines.find(l => l.includes('License not applied')) || '')
    await context.close()
  }
  // 5: no built-in Ed25519 (older browsers): the bundled check takes over
  {
    const { context, page, local } = await openTour({ noNativeEd25519: true })
    check('license checks out without built-in Ed25519', await page.locator('.vo-powered, .vo-player__badge').count() === 0 && local.some(p => /noble-ed25519/.test(p)))
    await context.close()
  }
  // 6: guided visit with narration, on a phone
  {
    const { context, page, local } = await openTour({ width: 360, height: 740 })
    if (shotsDir) await page.screenshot({ path: path.join(shotsDir, `${slug}-360.png`) })
    const start = page.getByRole('button', { name: 'Start the visit' })
    if (await start.count()) {
      await start.first().click()
      await page.waitForTimeout(5000)
      check('guided visit plays narration from ./media', local.some(p => /\/media\/.+\.(mp3|m4a|ogg|wav)$/.test(p)))
      if (shotsDir) await page.screenshot({ path: path.join(shotsDir, `${slug}-360-guided.png`) })
    } else {
      console.log('skip guided visit: this tour has none')
    }
    await context.close()
  }
  // 7: contact form → the client's endpoint
  {
    const cfg = JSON.parse(fs.readFileSync(path.join(root, slug, 'viewora.config.json'), 'utf8'))
    if (cfg.leads?.mode === 'client' && cfg.leads.endpoint) {
      const hits = { url: cfg.leads.endpoint, bodies: [] }
      const { context, page } = await openTour({ leadEndpointHits: hits })
      const wa = page.locator('button[aria-label*="WhatsApp" i], a[aria-label*="WhatsApp" i]').first()
      const enquire = page.getByRole('button', { name: /enquire|contact|send a message|ask/i }).first()
      if (await enquire.count()) {
        await enquire.click().catch(() => {})
        await page.waitForTimeout(800)
        const name = page.getByLabel(/name/i).first()
        if (await name.count()) {
          await name.fill('Test Visitor')
          await page.getByLabel(/email/i).first().fill('visitor@example.com')
          await page.getByRole('button', { name: /^send/i }).first().click()
          await page.waitForTimeout(1500)
          check('contact form posts to the client endpoint', hits.bodies.length > 0 && hits.bodies.some(b => b?.includes('visitor@example.com')), `${hits.bodies.length} post(s)`)
        } else console.log('skip contact form: no form fields on this tour')
      } else if (await wa.count()) {
        console.log('skip contact form: this tour uses WhatsApp only')
      } else console.log('skip contact form: no contact button on this tour')
      await context.close()
    }
  }
} finally {
  await browser.close()
  server.close()
}
const failed = results.filter(r => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
process.exit(failed.length ? 1 : 0)
