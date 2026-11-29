import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { chromium, devices } from 'playwright'
import { generateLevel } from '../.test-build/generator.js'
import { isWon, move } from '../.test-build/board.js'

const root = new URL('../', import.meta.url)
const origin = 'http://127.0.0.1:4173'
const base = '/scoop-sort/'
const url = origin + base
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4173', '--strictPort'], { cwd: root, stdio: 'ignore' })
let browser
let installProfile
let installabilityContext
let fixtureRoot
const output = []
function build(cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [fileURLToPath(new URL('../node_modules/vite/bin/vite.js', import.meta.url)), 'build', cwd, '--config', fileURLToPath(new URL('../vite.config.ts', import.meta.url)), '--outDir', fileURLToPath(new URL('../dist', import.meta.url)), '--emptyOutDir'], { cwd: root, stdio: 'pipe' })
    let log = ''
    child.stdout.on('data', chunk => { log += chunk })
    child.stderr.on('data', chunk => { log += chunk })
    child.on('error', reject)
    child.on('exit', code => code === 0 ? resolve(log) : reject(new Error(`Build failed: ${log}`)))
  })
}
try {
  let ready = false
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch(url)).ok) { ready = true; break } } catch {}
    await delay(200)
  }
  assert.ok(ready, 'npm run preview must serve the project subpath')
  assert.equal(await readFile(new URL('../dist/404.html', import.meta.url), 'utf8'), await readFile(new URL('../dist/index.html', import.meta.url), 'utf8'), 'Pages fallback must match the built index')
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true })
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' })
  const page = await context.newPage()
  const errors = [], badRequests = [], sameOriginUrls = []
  let offline = false
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => { if ((message.type() === 'error' || message.type() === 'warning') && !(offline && message.text().includes('net::ERR_FAILED'))) errors.push(message.text()) })
  page.on('requestfailed', request => { if (offline && request.url().startsWith(origin)) errors.push(`Offline app request failed: ${request.url()}`) })
  page.on('response', response => { if (response.url().startsWith(origin)) { sameOriginUrls.push(response.url()); if (response.status() >= 400) badRequests.push(`${response.status()} ${response.url()}`) } })
  await page.goto(url)
  await page.getByRole('heading', { name: /a little scoop/i }).waitFor()
  const installTest = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const installPage = await installTest.newPage()
  await installPage.goto(url)
  await installPage.getByRole('heading', { name: /a little scoop/i }).waitFor()
  await installPage.evaluate(() => {
    const event = new Event('beforeinstallprompt', { cancelable: true })
    Object.assign(event, { prompt: async () => {}, userChoice: Promise.resolve({ outcome: 'dismissed', platform: 'web' }) })
    window.dispatchEvent(event)
  })
  await installPage.getByRole('button', { name: 'Install', exact: true }).waitFor()
  await installPage.setViewportSize({ width: 320, height: 568 })
  await installPage.getByRole('button', { name: 'Continue' }).click()
  const installHeader = await installPage.locator('.game-header').evaluate(header => {
    const items = [...header.querySelectorAll('.hud, .pwa-install, .sound-button')].map(item => item.getBoundingClientRect())
    const bounds = header.getBoundingClientRect()
    return items.every(item => item.left >= bounds.left && item.right <= bounds.right && item.top >= bounds.top && item.bottom <= bounds.bottom)
  })
  assert.ok(installHeader, 'install chip and sound must fit beside the HUD on small screens')
  await installPage.getByRole('button', { name: 'Dismiss install option' }).click()
  assert.equal(await installPage.getByRole('button', { name: 'Install', exact: true }).count(), 0)
  assert.equal(await installPage.evaluate(() => JSON.parse(localStorage.getItem('scoop-sort-pwa-ui-v1')).installDismissed), true)
  await installPage.reload()
  await installPage.evaluate(() => {
    const event = new Event('beforeinstallprompt', { cancelable: true })
    Object.assign(event, { prompt: async () => {}, userChoice: Promise.resolve({ outcome: 'dismissed', platform: 'web' }) })
    window.dispatchEvent(event)
  })
  assert.equal(await installPage.getByRole('button', { name: 'Install', exact: true }).count(), 0, 'install dismissal should persist')
  await installTest.close()
  const promptContext = await browser.newContext()
  const promptPage = await promptContext.newPage()
  await promptPage.goto(url)
  await promptPage.getByRole('heading', { name: /a little scoop/i }).waitFor()
  await promptPage.evaluate(() => {
    const event = new Event('beforeinstallprompt', { cancelable: true })
    Object.assign(event, { prompt: async () => {}, userChoice: Promise.resolve({ outcome: 'dismissed', platform: 'web' }) })
    window.dispatchEvent(event)
  })
  await promptPage.getByRole('button', { name: 'Install', exact: true }).click()
  await promptPage.waitForFunction(() => JSON.parse(localStorage.getItem('scoop-sort-pwa-ui-v1') ?? '{}').installDismissed === true)
  await promptContext.close()
  const iosContext = await browser.newContext({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  const iosPage = await iosContext.newPage()
  await iosPage.goto(url)
  await iosPage.getByText('Share → Add to Home Screen to install').waitFor()
  await iosPage.getByRole('button', { name: 'Dismiss install hint' }).click()
  await iosPage.reload()
  assert.equal(await iosPage.getByText('Share → Add to Home Screen to install').count(), 0, 'iOS hint dismissal should persist')
  await iosContext.close()
  const ipadContext = await browser.newContext({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15', viewport: { width: 768, height: 1024 }, hasTouch: true })
  await ipadContext.addInitScript(() => { Object.defineProperty(navigator, 'platform', { value: 'MacIntel' }); Object.defineProperty(navigator, 'maxTouchPoints', { value: 5 }) })
  const ipadPage = await ipadContext.newPage()
  await ipadPage.goto(url)
  await ipadPage.getByText('Share → Add to Home Screen to install').waitFor()
  await ipadContext.close()
  const standaloneContext = await browser.newContext()
  await standaloneContext.addInitScript(() => {
    const original = window.matchMedia.bind(window)
    window.matchMedia = query => query === '(display-mode: standalone)' ? { ...original(query), matches: true, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true }, onchange: null } : original(query)
    Object.defineProperty(navigator, 'standalone', { value: true })
  })
  const standalonePage = await standaloneContext.newPage()
  await standalonePage.goto(url)
  await standalonePage.getByRole('heading', { name: /a little scoop/i }).waitFor()
  await standalonePage.evaluate(() => {
    const event = new Event('beforeinstallprompt', { cancelable: true })
    Object.assign(event, { prompt: async () => {}, userChoice: Promise.resolve({ outcome: 'dismissed', platform: 'web' }) })
    window.dispatchEvent(event)
  })
  assert.equal(await standalonePage.locator('.pwa-install, .pwa-ios-hint').count(), 0, 'standalone mode must not show install prompts')
  await standaloneContext.close()
  installProfile = await mkdtemp(join(tmpdir(), 'scoop-sort-install-'))
  installabilityContext = await chromium.launchPersistentContext(installProfile, { ...devices['Pixel 7'], executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true })
  const installabilityPage = await installabilityContext.newPage()
  await installabilityPage.goto(url)
  await installabilityPage.evaluate(() => navigator.serviceWorker.ready)
  await installabilityPage.waitForFunction(() => navigator.serviceWorker.controller !== null)
  const cdp = await installabilityContext.newCDPSession(installabilityPage)
  const installability = await cdp.send('Page.getInstallabilityErrors')
  assert.deepEqual(installability.installabilityErrors, [], 'Chrome should consider the app installable')
  await installabilityContext.close()
  output.push('Install chip, persistent dismissal, iOS hint and standalone suppression: OK (simulated browser events)')
  output.push('Chromium mobile installability criteria: OK')
  const manifestUrl = await page.locator('link[rel="manifest"]').getAttribute('href')
  assert.equal(manifestUrl, `${base}manifest.webmanifest`)
  const response = await context.request.get(origin + manifestUrl)
  assert.equal(response.status(), 200)
  const manifest = await response.json()
  assert.equal(manifest.start_url, './'); assert.equal(manifest.scope, './'); assert.equal(manifest.id, './')
  assert.equal(manifest.icons.length, 3)
  for (const icon of manifest.icons) {
    const iconUrl = new URL(icon.src, origin + manifestUrl)
    assert.ok(iconUrl.pathname.startsWith(base))
    const iconResponse = await context.request.get(iconUrl.toString())
    assert.equal(iconResponse.status(), 200)
    assert.match(iconResponse.headers()['content-type'], /image\/png/)
  }
  const assetLinks = await page.locator('link[rel="apple-touch-icon"], link[rel="icon"], link[rel="stylesheet"], script[src]').evaluateAll(nodes => nodes.map(node => node.getAttribute('href') || node.getAttribute('src')))
  for (const href of assetLinks) {
    assert.ok(href.startsWith(base)); assert.equal((await context.request.get(origin + href)).status(), 200)
  }
  const pngs = [['pwa-192x192.png', 192], ['pwa-512x512.png', 512], ['pwa-maskable-512x512.png', 512], ['apple-touch-icon.png', 180], ['favicon-32.png', 32]]
  for (const [name, size] of pngs) {
    const data = await readFile(new URL(`../public/${name}`, import.meta.url))
    assert.equal(data.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
    assert.equal(data.readUInt32BE(16), size); assert.equal(data.readUInt32BE(20), size)
  }
  const sharp = (await import('sharp')).default
  const maskable = await sharp(fileURLToPath(new URL('../public/pwa-maskable-512x512.png', import.meta.url))).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) {
    if (Math.hypot(x - 255.5, y - 255.5) <= 204.8) continue
    const offset = (y * 512 + x) * maskable.info.channels
    assert.deepEqual([...maskable.data.subarray(offset, offset + 3)], [255, 243, 224], 'maskable artwork must remain inside the central safe zone')
  }
  output.push('Manifest and five PNG icons: OK')
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
  const cached = await page.evaluate(async () => {
    const names = await caches.keys()
    const urls = []
    for (const name of names) for (const request of await (await caches.open(name)).keys()) urls.push(new URL(request.url).pathname)
    return urls
  })
  assert.ok(cached.includes(`${base}index.html`) && cached.includes(`${base}manifest.webmanifest`) && cached.some(path => path.startsWith(`${base}assets/`) && path.endsWith('.js')), 'application shell must be precached')
  for (const name of ['pickup', 'landing', 'invalid', 'click', 'win']) assert.ok(cached.some(path => path.includes(`/assets/${name}-`) && path.endsWith('.mp3')), `${name} sound must be precached`)
  const worker = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready
    return { scope: registration.scope, script: registration.active?.scriptURL, controller: navigator.serviceWorker.controller?.scriptURL }
  })
  assert.equal(worker.scope, url); assert.equal(worker.script, `${url}sw.js`); assert.equal(worker.controller, `${url}sw.js`)
  assert.ok(sameOriginUrls.every(request => new URL(request).pathname.startsWith(base)), `root-absolute request: ${sameOriginUrls.join(', ')}`)
  assert.deepEqual(badRequests, [])
  output.push('Service-worker registration, control, subpath requests and 404 fallback: OK')

  const audioContext = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' })
  const audioPage = await audioContext.newPage()
  await audioPage.addInitScript(() => {
    window.__audioStarts = 0
    const original = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) { window.__audioStarts++; return original.apply(this, args) }
  })
  await audioPage.goto(url)
  await audioPage.evaluate(() => navigator.serviceWorker.ready)
  await audioPage.waitForFunction(() => navigator.serviceWorker.controller !== null)
  await audioContext.setOffline(true)
  await audioPage.reload()
  await audioPage.getByRole('button', { name: 'Continue' }).click()
  await audioPage.waitForFunction(() => window.__audioStarts > 0)
  const offlineSamples = await audioPage.evaluate(() => performance.getEntriesByType('resource').filter(entry => /\/(pickup|landing|invalid|click|win)-[^/]+\.mp3/.test(entry.name)).map(entry => entry.name))
  assert.equal(offlineSamples.length, 5, 'all sound samples should load on first gesture while offline')
  await audioContext.close()
  output.push('Offline first-gesture MP3 decoding and playback: OK')

  // Solve a generated level completely offline, then verify persisted progression.
  const generated = generateLevel(1)
  const existing = await page.evaluate(() => JSON.parse(localStorage.getItem('scoop-sort-save-v1')))
  const fixture = { ...existing, level: 1, board: generated.board, initialBoard: generated.board, moves: 0, history: [], levelServed: 0, totalScoopsServed: 0, muted: false }
  await page.evaluate(save => localStorage.setItem('scoop-sort-save-v1', JSON.stringify(save)), fixture)
  await context.setOffline(true)
  offline = true
  await page.goto(url, { waitUntil: 'load' })
  await page.getByRole('button', { name: 'Continue' }).click()
  let board = generated.board
  let turns = 0
  for (const step of generated.solution) {
    const next = move(board, step.from, step.to)
    assert.ok(next)
    await page.locator(`[data-cone="${step.from}"]`).click()
    await page.locator(`[data-cone="${step.to}"]`).click()
    turns++
    await page.waitForFunction(expected => JSON.parse(localStorage.getItem('scoop-sort-save-v1')).moves === expected, turns)
    board = next
    if (isWon(board)) break
  }
  assert.ok(isWon(board)); assert.ok(turns > 1)
  await page.getByRole('heading', { name: 'Level 1 cleared!' }).waitFor()
  await page.getByRole('button', { name: /next level/i }).click()
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('scoop-sort-save-v1')).level === 2)
  const levelTwo = await page.evaluate(() => JSON.parse(localStorage.getItem('scoop-sort-save-v1')))
  let legal
  for (let from = 0; from < levelTwo.board.length && !legal; from++) for (let to = 0; to < levelTwo.board.length; to++) if (move(levelTwo.board, from, to)) { legal = { from, to }; break }
  assert.ok(legal)
  await page.locator(`[data-cone="${legal.from}"]`).click()
  await page.locator(`[data-cone="${legal.to}"]`).click()
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('scoop-sort-save-v1')).moves === 1)
  await page.getByRole('button', { name: 'Undo' }).click()
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('scoop-sort-save-v1')).moves === 0)
  assert.deepEqual((await page.evaluate(() => JSON.parse(localStorage.getItem('scoop-sort-save-v1')))).board, levelTwo.board)
  await page.locator(`[data-cone="${legal.from}"]`).click()
  await page.locator(`[data-cone="${legal.to}"]`).click()
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('scoop-sort-save-v1')).moves === 1)
  await page.getByRole('button', { name: 'Restart' }).click()
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('scoop-sort-save-v1')).moves === 0)
  assert.deepEqual((await page.evaluate(() => JSON.parse(localStorage.getItem('scoop-sort-save-v1')))).board, levelTwo.initialBoard)
  const progressed = await page.evaluate(() => localStorage.getItem('scoop-sort-save-v1'))
  const progressShape = JSON.parse(progressed)
  assert.deepEqual(Object.keys(progressShape).sort(), Object.keys(existing).sort(), 'PWA must not alter the game save schema')
  await page.reload()
  await page.getByRole('button', { name: 'Continue' }).click()
  assert.equal(await page.evaluate(() => localStorage.getItem('scoop-sort-save-v1')), progressed)
  output.push(`Offline hard reload, full level (${turns} moves), next level, undo, restart and persisted save: OK`)

  // A real second build changes app content and service-worker precache revisions.
  await context.setOffline(false)
  offline = false
  fixtureRoot = await mkdtemp(fileURLToPath(new URL('../.pwa-update-test-', import.meta.url)))
  await cp(new URL('../src', import.meta.url), join(fixtureRoot, 'src'), { recursive: true })
  await cp(new URL('../public', import.meta.url), join(fixtureRoot, 'public'), { recursive: true })
  await cp(new URL('../index.html', import.meta.url), join(fixtureRoot, 'index.html'))
  const appPath = join(fixtureRoot, 'src', 'App.tsx')
  const originalSource = await readFile(appPath, 'utf8')
  const oldText = 'A little scoop<br/>of <em>happiness.</em>'
  assert.ok(originalSource.includes(oldText))
  await writeFile(appPath, originalSource.replace(oldText, 'A fresh scoop<br/>of <em>happiness.</em>'))
  await build(fixtureRoot)
  await page.evaluate(async () => { const registration = await navigator.serviceWorker.ready; await registration.update() })
  await page.getByRole('button', { name: /fresh scoops ready/i }).waitFor({ timeout: 30000 })
  assert.equal(await page.locator('.game-panel').count(), 1, 'an update must not force a reload during play')
  const updateLayout = await page.evaluate(() => {
    const pill = document.querySelector('.pwa-update').getBoundingClientRect()
    const panel = document.querySelector('.app-shell').getBoundingClientRect()
    const board = document.querySelector('.board-area').getBoundingClientRect()
    const hud = document.querySelector('.game-header').getBoundingClientRect()
    const controls = document.querySelector('.controls').getBoundingClientRect()
    return { pill: { top: pill.top, bottom: pill.bottom }, panel: { bottom: panel.bottom }, board: { bottom: board.bottom }, hud: { bottom: hud.bottom }, controls: { bottom: controls.bottom } }
  })
  assert.ok(updateLayout.pill.top >= updateLayout.board.bottom && updateLayout.pill.top >= updateLayout.hud.bottom && updateLayout.pill.top >= updateLayout.controls.bottom, `update pill must not cover gameplay: ${JSON.stringify(updateLayout)}`)
  await page.getByRole('button', { name: 'Main Menu' }).click()
  await page.getByRole('button', { name: 'New Game' }).click()
  await page.getByRole('heading', { name: 'Start a new game?' }).waitFor()
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.pwa-update')).visibility === 'hidden')
  await page.getByRole('button', { name: 'Keep my game' }).click()
  await page.getByRole('button', { name: /fresh scoops ready/i }).waitFor()
  await page.setViewportSize({ width: 320, height: 568 })
  const pillFits = await page.locator('.pwa-update').evaluate(element => { const r = element.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight })
  assert.ok(pillFits, 'update pill must fit on a small phone')
  assert.equal(await page.evaluate(() => localStorage.getItem('scoop-sort-save-v1')), progressed)
  await page.getByRole('button', { name: /fresh scoops ready/i }).click()
  await page.getByRole('heading', { name: /a fresh scoop/i }).waitFor()
  assert.equal(await page.evaluate(() => localStorage.getItem('scoop-sort-save-v1')), progressed)
  output.push('Real rebuild, update pill, activation and save preservation: OK')
  assert.deepEqual(errors, [], `browser errors/warnings: ${errors.join('\n')}`)
  assert.deepEqual(badRequests, [])
  console.log(output.join('\n'))
} finally {
  try { if (fixtureRoot) await build(fileURLToPath(root)) } finally {
    await browser?.close()
    await installabilityContext?.close()
    server.kill()
    if (installProfile) await rm(installProfile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {})
    if (fixtureRoot) await rm(fixtureRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {})
  }
}