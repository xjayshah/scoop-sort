import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { generateLevel } from '../.test-build/generator.js'
import { isWon, move as applyMove } from '../.test-build/board.js'

const origin = 'http://127.0.0.1:4173/scoop-sort/'
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4173', '--strictPort'], { stdio: 'ignore' })
let browser
try {
  let ready = false
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch(origin)).ok) { ready = true; break } } catch {}
    await delay(200)
  }
  if (!ready) throw new Error('Preview server did not start')
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true })
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true })
  const page = await context.newPage()
  await page.addInitScript(() => {
    window.__sampleStarts = 0
    window.__oscillatorStarts = []
    window.__audioRates = []
    window.__sourceBuffers = []
    window.__sourceGains = []
    const start = AudioBufferSourceNode.prototype.start
    const oscillatorStart = OscillatorNode.prototype.start
    const setFrequency = AudioParam.prototype.setValueAtTime
    AudioParam.prototype.setValueAtTime = function (...args) { window.__audioRates.push(args[0]); return setFrequency.apply(this, args) }
    OscillatorNode.prototype.start = function (...args) { window.__oscillatorStarts.push(args[0] ?? 0); return oscillatorStart.apply(this, args) }
    const connect = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (...args) { if (this instanceof AudioBufferSourceNode && args[0] instanceof GainNode) window.__sourceGains.push(args[0].gain.value); return connect.apply(this, args) }
    AudioBufferSourceNode.prototype.start = function (...args) {
      window.__sampleStarts++
      window.__sourceBuffers.push(this.buffer)
      return start.apply(this, args)
    }
  })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(origin)
  await page.getByRole('heading', { name: /a little scoop/i }).waitFor()
  await page.getByRole('button', { name: 'Sound credits' }).click()
  await page.getByRole('heading', { name: 'Sound credits' }).waitFor()
  assert.equal(await page.getByRole('dialog').getByRole('link', { name: /Debsound/ }).getAttribute('href'), 'https://freesound.org/people/Debsound/sounds/320549/')
  assert.equal(await page.getByRole('dialog').getByRole('link', { name: /heyheytheree/ }).getAttribute('href'), 'https://freesound.org/people/heyheytheree/sounds/871919/')
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  assert.equal(await page.locator('.menu-cherry .cherry-art path[fill="#ed3151"]').getAttribute('stroke'), '#26191a', 'menu cherry should have a dark outline')
  assert.equal(await page.locator('.menu-sparkle-three svg').count(), 1, 'green menu sparkle should use an SVG instead of an emoji glyph')
  assert.match(await page.locator('.app-shell').evaluate(el => getComputedStyle(el).backgroundImage), /^repeating-linear-gradient\(90deg/, 'page should have vertical stripes')
  assert.equal(await page.locator('.menu-panel').evaluate(el => getComputedStyle(el).backgroundImage), 'none', 'menu should not introduce a separate background')
  assert.equal(await page.locator('[data-cone]').count(), 0, 'game should not appear before starting')
  assert.equal(await page.locator('.menu-how span, .menu-note').count(), 0, 'menu instructions should not contain numbering or a redundant bottom line')
  const assertSideBySide = async locator => {
    const boxes = await locator.evaluateAll(elements => elements.map(element => {
      const r = element.getBoundingClientRect()
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }
    }))
    assert.equal(boxes.length, 2)
    assert.ok(boxes[0].right <= boxes[1].left && Math.abs(boxes[0].top - boxes[1].top) < 2 && boxes.every(box => box.width >= 44 && box.height >= 44), `buttons must be side by side and tappable: ${JSON.stringify(boxes)}`)
  }
  await assertSideBySide(page.locator('.menu-actions button'))
  await page.setViewportSize({ width: 320, height: 568 })
  await assertSideBySide(page.locator('.menu-actions button'))
  await page.setViewportSize({ width: 390, height: 844 })
  await page.screenshot({ path: join(tmpdir(), 'scoop-sort-menu.png') })
  for (const viewport of [{ width: 768, height: 1024 }, { width: 1024, height: 768 }, { width: 1024, height: 1366 }, { width: 1366, height: 1024 }]) {
    await page.setViewportSize(viewport)
    await page.waitForTimeout(100)
    const menu = await page.locator('.menu-panel').evaluate(panel => {
      const bounds = element => { const r = element.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height } }
      return { panel: bounds(panel), art: bounds(panel.querySelector('.menu-art')), copy: bounds(panel.querySelector('.menu-copy')), actions: bounds(panel.querySelector('.menu-actions')), how: bounds(panel.querySelector('.menu-how')), buttons: [...panel.querySelectorAll('button')].map(bounds) }
    })
    assert.ok(menu.panel.width >= Math.min(viewport.width * .9, 1040), 'tablet menu should use the screen width')
    assert.ok(menu.art.width >= 260 && menu.actions.width >= 390, 'tablet menu artwork and buttons should be larger')
    for (const item of [menu.art, menu.copy, menu.actions, menu.how, ...menu.buttons]) {
      assert.ok(item.left >= menu.panel.left && item.right <= menu.panel.right && item.top >= menu.panel.top && item.bottom <= menu.panel.bottom, `menu content must fit at ${viewport.width}x${viewport.height}: ${JSON.stringify(menu)}`)
    }
    if (viewport.width > viewport.height) assert.ok(menu.art.right < menu.copy.left, 'landscape menu should use a side-by-side layout')
    assert.ok(menu.buttons.every(button => button.height >= 44), 'menu buttons must remain tappable')
    await assertSideBySide(page.locator('.menu-actions button'))
    await page.screenshot({ path: join(tmpdir(), `scoop-sort-menu-${viewport.width}x${viewport.height}.png`) })
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'New Game' }).click()
  await page.locator('[data-cone]').first().waitFor()
  assert.equal(await page.locator('.cone-number, .outside-footer, .panel-footer').count(), 0, 'decorative numbering and footer lines should be removed')
  assert.equal(await page.locator('.game-header .brand, .game-header .hud, .game-header .sound-button').count(), 3, 'branding, HUD and sound should share one header')
  assert.equal(await page.getByRole('button', { name: 'Main Menu' }).locator('svg').count(), 1, 'main menu button should use a proper icon')
  const checkHeader = async () => {
    const bounds = await page.locator('.game-header').evaluate(header => {
      const rect = el => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom } }
      return { header: rect(header), items: [...header.querySelectorAll('.brand, .hud, .sound-button')].map(rect) }
    })
    assert.ok(bounds.items.every(item => item.left >= bounds.header.left && item.right <= bounds.header.right && item.top >= bounds.header.top && item.bottom <= bounds.header.bottom), `header content must fit in one bar: ${JSON.stringify(bounds)}`)
    assert.ok(bounds.items.every(item => item.top < bounds.items[0].bottom && item.bottom > bounds.items[0].top), 'header items must remain on the same row')
  }
  await checkHeader()
  await page.setViewportSize({ width: 320, height: 568 })
  await page.waitForTimeout(200)
  await checkHeader()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForTimeout(200)
  const buttonStyle = await page.locator('.controls .control-button').first().evaluate(button => getComputedStyle(button).backgroundImage)
  assert.match(buttonStyle, /linear-gradient/, 'game buttons should use the pink gradient')
  assert.equal(await page.locator('.controls .control-button').last().evaluate(button => getComputedStyle(button).backgroundImage), buttonStyle)
  assert.equal(await page.locator('.board-area').evaluate(el => getComputedStyle(el).backgroundImage), 'none', 'board should use the page background')
  const scrollIndicators = await page.locator('.board-area').evaluate(el => ({ standard: getComputedStyle(el).scrollbarWidth, webkit: getComputedStyle(el, '::-webkit-scrollbar').display, overflow: getComputedStyle(el).overflowY }))
  assert.equal(scrollIndicators.standard, 'none', 'selection must not flash scroll indicators')
  assert.equal(scrollIndicators.webkit, 'none', 'WebKit scroll indicators must remain hidden during selection')
  assert.equal(scrollIndicators.overflow, 'auto', 'board must still scroll when necessary')
  assert.equal(await page.locator('.game-panel').evaluate(el => getComputedStyle(el).backgroundImage), 'none', 'game should use the page background')
  await page.setViewportSize({ width: 768, height: 1024 })
  await page.waitForTimeout(200)
  await checkHeader()
  const firstLevelTablet = await page.locator('.cone-grid').evaluate(grid => ({
    scoop: parseFloat(getComputedStyle(grid).getPropertyValue('--scoop-size')),
    cones: [...grid.querySelectorAll('[data-cone]')].map(cone => {
      const r = cone.getBoundingClientRect(), board = grid.parentElement.getBoundingClientRect()
      return { fits: r.left >= board.left && r.right <= board.right && r.top >= board.top && r.bottom <= board.bottom, width: r.width, height: r.height }
    }),
  }))
  assert.ok(firstLevelTablet.scoop >= 100, `early-level tablet scoops should use the available space: ${firstLevelTablet.scoop}px`)
  assert.ok(firstLevelTablet.cones.every(cone => cone.fits && cone.width >= 44 && cone.height >= 44), 'tablet cones must fit inside the board and remain tappable')
  await page.screenshot({ path: join(tmpdir(), 'scoop-sort-ipad-portrait.png') })
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.waitForTimeout(200)
  await checkHeader()
  const landscapeTabletScoop = await page.locator('.cone-grid').evaluate(grid => parseFloat(getComputedStyle(grid).getPropertyValue('--scoop-size')))
  assert.ok(landscapeTabletScoop >= 100, `landscape tablet scoops should use the available space: ${landscapeTabletScoop}px`)
  const landscapeTabletFits = await page.locator('[data-cone]').evaluateAll(cones => cones.every(cone => {
    const r = cone.getBoundingClientRect(), board = cone.closest('.board-area').getBoundingClientRect()
    return r.left >= board.left && r.right <= board.right && r.top >= board.top && r.bottom <= board.bottom && r.width >= 44 && r.height >= 44
  }))
  assert.ok(landscapeTabletFits, 'landscape tablet cones must fit inside the board')
  await page.screenshot({ path: join(tmpdir(), 'scoop-sort-ipad-landscape.png') })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForTimeout(200)
  const readSave = () => page.evaluate(() => JSON.parse(localStorage.getItem('scoop-sort-save-v1')))
  const assertNoGroundShadows = async () => {
    assert.equal(await page.locator('.cone-shadow').count(), 0, 'cones should not have ground shadows')
  }
  const initial = await readSave()
  assert.equal(initial.level, 1)
  assert.equal(await page.locator('[data-cone]').count(), 5)
  await assertNoGroundShadows()

  const geometry = await page.locator('[data-cone]').evaluateAll(cones => cones.map(cone => {
    const rimElement = cone.querySelector('.cone-rim')
    const rim = rimElement.getBoundingClientRect()
    const waffle = cone.querySelector('.waffle').getBoundingClientRect()
    const opening = cone.querySelector('.cone-opening')
    const button = cone.getBoundingClientRect()
    const scoops = [...cone.querySelectorAll('.scoop')].map(scoop => {
      const rect = scoop.getBoundingClientRect()
      const shape = scoop.querySelector('.scoop-shape').getBoundingClientRect()
      return { top: rect.top, bottom: rect.bottom, height: rect.height, shapeBottom: shape.bottom }
    })
    return { rimTop: rim.top, rimBottom: rim.bottom, rimLeft: rim.left, rimRight: rim.right, rimVisible: getComputedStyle(rimElement).visibility === 'visible', openingVisible: getComputedStyle(opening).visibility === 'visible', waffleTop: waffle.top, waffleLeft: waffle.left, waffleRight: waffle.right, scoops, button: { left: button.left, right: button.right, top: button.top, bottom: button.bottom, width: button.width, height: button.height } }
  }))
  for (const cone of geometry) {
    assert.ok(cone.button.left >= 0 && cone.button.right <= 390 && cone.button.top >= 0 && cone.button.bottom <= 844 && cone.button.width >= 44, 'cone must fit on phone')
    assert.ok(cone.rimVisible && cone.rimTop < cone.waffleTop && cone.rimBottom > cone.waffleTop, 'rim should connect to the cone opening')
    assert.ok(Math.abs(cone.rimLeft - cone.waffleLeft) < 2 && Math.abs(cone.rimRight - cone.waffleRight) < 2, 'rim should align with the waffle')
    if (cone.scoops.length) assert.ok(cone.scoops[0].shapeBottom >= cone.rimTop && cone.scoops[0].shapeBottom <= cone.rimBottom + 2, 'bottom scoop should visibly overlap the cone rim')
    else assert.ok(cone.openingVisible, 'empty cones should show their opening')
    for (let i = 1; i < cone.scoops.length; i++) {
      const spacing = cone.scoops[i - 1].top - cone.scoops[i].top
      assert.ok(spacing >= cone.scoops[i].height * .5 && spacing <= cone.scoops[i].height * .65, 'scoops should overlap smoothly while remaining distinct')
    }
  }
  await page.screenshot({ path: join(tmpdir(), 'scoop-sort-game.png') })

  const findMove = board => {
    for (let from = 0; from < board.length; from++) for (let to = 0; to < board.length; to++) {
      const a = board[from], b = board[to]
      if (from !== to && a.length && !(a.length === 4 && a.every(flavor => flavor === a[0])) && b.length < 4 && (!b.length || a.at(-1) === b.at(-1))) return { from, to }
    }
  }
  const move = findMove(initial.board)
  assert.ok(move)
  await page.waitForFunction(() => performance.getEntriesByType('resource').filter(entry => /\/(pickup|landing|invalid|click)-[^/]+\.mp3/.test(entry.name)).length === 4)
  const audioBeforePickup = await page.evaluate(() => window.__sampleStarts)
  await page.locator(`[data-cone="${move.from}"]`).click()
  await page.waitForFunction(count => window.__sampleStarts > count, audioBeforePickup)
  assert.equal(await page.evaluate(() => window.__sourceGains.at(-1)), 1, 'pickup audio must play at maximum gain')
  assert.ok(await page.evaluate(() => Math.max(...window.__sourceBuffers.at(-1).getChannelData(0).map(Math.abs)) > .75), 'pickup sample must be amplified close to full scale')
  assert.equal(await page.locator(`[data-cone="${move.from}"] .selected-scooper`).count(), 1, 'selection should show the scooper')
  for (const viewport of [{ width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 1024, height: 768 }]) {
    await page.setViewportSize(viewport)
    for (const index of [0, 1, 2, 3, 4]) {
      const contents = await page.locator(`[data-cone="${index}"] .scoop`).count()
      if (!contents) continue
      await page.evaluate(index => { const cone = document.querySelector(`[data-cone="${index}"]`); if (cone.classList.contains('selected')) cone.click() }, index)
      await page.locator(`[data-cone="${index}"]`).click()
      const indicator = await page.locator('.board-area').evaluate(el => ({ standard: getComputedStyle(el).scrollbarWidth, webkit: getComputedStyle(el, '::-webkit-scrollbar').display }))
      assert.equal(indicator.standard, 'none'); assert.equal(indicator.webkit, 'none')
      await page.locator(`[data-cone="${index}"]`).click()
    }
  }
  await page.setViewportSize({ width: 390, height: 844 })
  const overflowFixture = await page.locator('.board-area').evaluate(el => {
    const marker = document.createElement('div')
    marker.style.cssText = 'position:absolute;width:1px;height:1px;left:0;top:2000px'
    el.style.position = 'relative'; el.appendChild(marker)
    const canScroll = el.scrollHeight > el.clientHeight
    el.scrollTop = el.scrollHeight
    const scrolled = el.scrollTop > 0
    marker.remove(); el.style.removeProperty('position'); el.scrollTop = 0
    return { canScroll, scrolled }
  })
  assert.ok(overflowFixture.canScroll && overflowFixture.scrolled, 'hiding scroll indicators must not disable overflow scrolling')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator(`[data-cone="${move.from}"]`).click()
  assert.ok(await page.locator('.valid-target').count() > 0, 'possible moves should be shown by default')
  const hintsToggle = page.getByRole('checkbox', { name: 'Show possible moves' })
  await hintsToggle.uncheck()
  assert.equal(await page.locator('.valid-target').count(), 0, 'turning off hints should hide target circles immediately')
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('scoop-sort-save-v1')).showPossibleMoves === false)
  await hintsToggle.check()
  assert.ok(await page.locator('.valid-target').count() > 0, 'turning on hints should show target circles immediately')
  await hintsToggle.uncheck()
  await page.waitForTimeout(360)
  const pickupGeometry = await page.locator(`[data-cone="${move.from}"]`).evaluate(cone => {
    const scoops = [...cone.querySelectorAll('.lifted')]
    const bottomScoop = scoops[0].querySelector('.scoop-shape').getBoundingClientRect()
    const bowl = cone.querySelector('.scooper-bowl').getBoundingClientRect()
    return { scoopBottom: bottomScoop.bottom, scoopCenter: bottomScoop.left + bottomScoop.width / 2, bowlTop: bowl.top, bowlBottom: bowl.bottom, bowlCenter: bowl.left + bowl.width / 2, scoopWidth: bottomScoop.width }
  })
  assert.ok(Math.abs(pickupGeometry.bowlCenter - pickupGeometry.scoopCenter) < pickupGeometry.scoopWidth * .12, 'scooper bowl should be centered under the selected scoop')
  assert.ok(Math.abs(pickupGeometry.bowlTop - pickupGeometry.scoopBottom) < pickupGeometry.scoopWidth * .12, `selected scoop should rest on the bowl: ${JSON.stringify(pickupGeometry)}`)
  for (const viewport of [{ width: 768, height: 1024 }, { width: 1024, height: 768 }]) {
    await page.setViewportSize(viewport); await page.waitForTimeout(500)
    const alignment = await page.locator(`[data-cone="${move.from}"]`).evaluate(cone => {
      const scoop = cone.querySelector('.lifted .scoop-shape').getBoundingClientRect()
      const bowl = cone.querySelector('.scooper-bowl').getBoundingClientRect()
      return { deltaX: Math.abs(scoop.left + scoop.width / 2 - bowl.left - bowl.width / 2), deltaY: Math.abs(scoop.bottom - bowl.top), width: scoop.width }
    })
    assert.ok(alignment.deltaX < alignment.width * .12 && alignment.deltaY < alignment.width * .12, `scoop should rest on utensil at ${viewport.width}x${viewport.height}: ${JSON.stringify(alignment)}`)
  }
  await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(200)
  await page.screenshot({ path: join(tmpdir(), 'scoop-sort-scooper.png') })
  await page.locator(`[data-cone="${move.from}"]`).click()
  assert.equal(await page.locator('.selected-scooper').count(), 0, 'cancelling selection should remove the scooper')
  await page.locator(`[data-cone="${move.from}"]`).click()
  const audioBeforeLanding = await page.evaluate(() => window.__sampleStarts)
  await page.locator(`[data-cone="${move.to}"]`).click()
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('scoop-sort-save-v1')).moves === 1)
  assert.equal(await page.locator('.flying-scooper').count(), 1, 'scooper should travel with the scoops')
  const flightAlignment = await page.evaluate(() => {
    const scoop = document.querySelector('.flying-scoop .scoop-shape').getBoundingClientRect()
    const bowl = document.querySelector('.flying-scooper .scooper-bowl').getBoundingClientRect()
    return { deltaX: Math.abs(scoop.left + scoop.width / 2 - bowl.left - bowl.width / 2), deltaY: Math.abs(scoop.bottom - bowl.top), width: scoop.width }
  })
  assert.ok(flightAlignment.deltaX < flightAlignment.width * .12 && flightAlignment.deltaY < flightAlignment.width * .12, `scoop should stay on utensil during flight: ${JSON.stringify(flightAlignment)}`)
  await page.waitForTimeout(700)
  assert.equal(await page.locator('.flying-scooper').count(), 0, 'scooper should be removed after landing')
  const afterMove = await readSave()
  assert.equal(afterMove.tutorialSeen, true)
  assert.equal(afterMove.showPossibleMoves, false, 'moves must remain legal with hints disabled')
  assert.ok(await page.evaluate(count => window.__sampleStarts > count, audioBeforeLanding), 'landing should play the decoded audio sample')
  await page.getByRole('button', { name: 'Main Menu' }).click()
  assert.deepEqual((await readSave()).board, afterMove.board, 'returning to menu must preserve the board')
  await page.getByRole('button', { name: 'New Game' }).click()
  await page.getByRole('heading', { name: 'Start a new game?' }).waitFor()
  await page.getByRole('button', { name: 'Keep my game' }).click()
  assert.deepEqual((await readSave()).board, afterMove.board, 'cancelling a new game must preserve progress')
  await page.getByRole('button', { name: 'Continue' }).click()
  assert.deepEqual((await readSave()).board, afterMove.board, 'continue must restore progress')
  await page.locator(`[data-cone="${move.from}"]`).click()
  await page.getByRole('button', { name: 'Main Menu' }).click()
  await page.getByRole('button', { name: 'Continue' }).click()
  assert.equal(await page.locator('.selected-scooper').count(), 0, 'returning to menu should clear selection')
  await page.reload()
  await page.getByRole('button', { name: 'Continue' }).click()
  assert.deepEqual((await readSave()).board, afterMove.board)
  assert.equal(await page.getByRole('checkbox', { name: 'Show possible moves' }).isChecked(), false, 'hint preference must persist across reloads')
  await page.getByRole('button', { name: 'Undo' }).click()
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('scoop-sort-save-v1')).moves === 0)
  assert.deepEqual((await readSave()).board, initial.board)
  await page.getByRole('button', { name: /sound on/i }).click()
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('scoop-sort-save-v1')).muted)
  const plopsBeforeMutedMove = await page.evaluate(() => window.__sampleStarts)
  await page.locator(`[data-cone="${move.from}"]`).click()
  await page.locator(`[data-cone="${move.to}"]`).click()
  await page.waitForTimeout(700)
  assert.equal(await page.evaluate(() => window.__sampleStarts), plopsBeforeMutedMove, 'muted landings must not play audio')
  await page.getByRole('button', { name: 'Restart' }).click()
  assert.deepEqual((await readSave()).board, initial.initialBoard)

  // A second move can begin before the first flight lands, even from its destination.
  const rapidBoard = [[0, 1], [1], [0, 0, 0], [1, 1], [2, 2, 2, 2]]
  const rapidFixture = { ...initial, board: rapidBoard, initialBoard: rapidBoard, moves: 0, history: [], levelServed: 0, totalScoopsServed: 0, muted: true, showPossibleMoves: false }
  await page.evaluate(save => localStorage.setItem('scoop-sort-save-v1', JSON.stringify(save)), rapidFixture)
  await page.reload()
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.locator('[data-cone="0"]').click()
  await page.locator('[data-cone="1"]').click()
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('scoop-sort-save-v1')).moves === 1)
  assert.equal(await page.locator('.flying-scooper').count(), 1, 'first move should still be animating')
  await page.locator('[data-cone="1"]').click()
  assert.equal(await page.locator('[data-cone="1"].selected').count(), 1, 'next source should be selectable during flight')
  await page.locator('[data-cone="3"]').click()
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('scoop-sort-save-v1')).moves === 2)
  const rapidResult = await readSave()
  assert.deepEqual(rapidResult.board, [[0], [], [0, 0, 0], [1, 1, 1, 1], [2, 2, 2, 2]])
  await page.getByRole('button', { name: 'Undo' }).click()
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('scoop-sort-save-v1')).moves === 1)
  assert.deepEqual((await readSave()).board, [[0], [1, 1], [0, 0, 0], [1, 1], [2, 2, 2, 2]], 'undo should work during flight')
  await page.waitForTimeout(700)
  assert.equal(await page.locator('.flying-scoop, .flying-scooper').count(), 0, 'interrupted animations must be cleaned up')
  assert.equal(await page.locator('[data-cone] .scoop').evaluateAll(scoops => scoops.filter(scoop => getComputedStyle(scoop).visibility !== 'visible').length), 0, 'no scoop should remain hidden after interruption')
  await page.locator('[data-cone="1"]').click()
  await page.locator('[data-cone="3"]').click()
  await page.getByRole('button', { name: 'Restart' }).click()
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('scoop-sort-save-v1')).moves === 0)
  assert.deepEqual((await readSave()).board, rapidBoard, 'restart should work during flight')
  // Exercise immediate taps before the next animation frame, including the previous target.
  await page.evaluate(async () => {
    const click = index => document.querySelector(`[data-cone="${index}"]`).click()
    click(0); await new Promise(resolve => setTimeout(resolve, 0)); click(1)
    await new Promise(resolve => setTimeout(resolve, 0)); click(1)
    await new Promise(resolve => setTimeout(resolve, 0)); click(3)
  })
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('scoop-sort-save-v1')).moves === 2)
  assert.deepEqual((await readSave()).board, rapidResult.board, 'rapid taps must apply both moves to the current board')
  await page.waitForTimeout(700)
  assert.equal(await page.locator('[data-cone] .scoop').evaluateAll(scoops => scoops.filter(scoop => getComputedStyle(scoop).visibility !== 'visible').length), 0, 'rapid chained moves must reveal all scoops')
  // Pointer drags use the same move/undo pipeline, including partial runs and cancellation.
  const dragBoard = [[0, 1, 1], [1, 1], [0, 0, 0], [2, 2, 2, 2], []]
  const dragFixture = { ...rapidFixture, board: dragBoard, initialBoard: dragBoard }
  const loadDragFixture = async () => {
    await page.evaluate(save => localStorage.setItem('scoop-sort-save-v1', JSON.stringify(save)), dragFixture)
    await page.reload(); await page.getByRole('button', { name: 'Continue' }).click()
  }
  const coneCenter = async index => {
    const box = await page.locator(`[data-cone="${index}"]`).boundingBox()
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  }
  const beginDrag = async (from, to) => {
    const start = await coneCenter(from), end = typeof to === 'number' ? await coneCenter(to) : to
    await page.mouse.move(start.x, start.y); await page.mouse.down()
    await page.mouse.move(end.x, end.y, { steps: 12 }); await page.waitForTimeout(100)
  }
  const assertScooperAttached = async (scoopSelector, utensilSelector, label) => {
    const geometry = await page.evaluate(({ scoopSelector, utensilSelector }) => {
      const scoop = document.querySelector(`${scoopSelector} .scoop-shape`).getBoundingClientRect()
      const bowl = document.querySelector(`${utensilSelector} .scooper-bowl`).getBoundingClientRect()
      return { dx: Math.abs(scoop.left + scoop.width / 2 - bowl.left - bowl.width / 2), dy: Math.abs(scoop.bottom - bowl.top), width: scoop.width }
    }, { scoopSelector, utensilSelector })
    assert.ok(geometry.dx < geometry.width * .12 && geometry.dy < geometry.width * .12, `${label}: ${JSON.stringify(geometry)}`)
  }
  await loadDragFixture()
  await page.locator('[data-cone="2"]').click()
  await beginDrag(0, 1)
  assert.equal(await page.locator('[data-cone].selected').count(), 0, 'dragging clears a previous tap selection')
  assert.equal(await page.locator('.drag-scoop').count(), 2, 'the whole top run is carried')
  assert.equal(await page.locator('.drag-utensil .scooper-bowl').count(), 1, 'the scooper carries the run')
  await assertScooperAttached('.drag-scoop', '.drag-utensil', 'scooper stays under the bottom scoop while dragging')
  await page.mouse.move((await coneCenter(0)).x, (await coneCenter(0)).y, { steps: 2 })
  await page.waitForTimeout(40)
  await assertScooperAttached('.drag-scoop', '.drag-utensil', 'scooper stays attached while the carrier tilts')
  await page.mouse.move((await coneCenter(1)).x, (await coneCenter(1)).y, { steps: 5 }); await page.waitForTimeout(100)
  assert.equal(await page.locator('[data-cone="1"].drop-hover').count(), 1, 'valid hover is highlighted even with hints off')
  assert.equal(await page.locator('[data-cone="1"] .ghost-scoop').count(), 2, 'hover preview shows the carried run')
  await page.mouse.up()
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('scoop-sort-save-v1')).moves === 1)
  assert.deepEqual((await readSave()).board, applyMove(dragBoard, 0, 1), 'valid drop moves the full run')
  await assertScooperAttached('.flying-scoop', '.flying-scooper', 'scooper stays attached during the drop flight')
  await page.waitForTimeout(700)
  assert.equal(await page.locator('.drag-scoop, .drag-utensil, .ghost-scoop').count(), 0, 'drop and partial spring-back leave no clones')
  await page.getByRole('button', { name: 'Undo' }).click()
  assert.deepEqual((await readSave()).board, dragBoard, 'undo restores the exact board after dragging')
  await beginDrag(0, 2); await page.mouse.up(); await page.waitForTimeout(500)
  assert.deepEqual((await readSave()).board, dragBoard, 'invalid drop leaves the board unchanged')
  await beginDrag(0, { x: 5, y: 5 }); await page.mouse.up(); await page.waitForTimeout(500)
  assert.deepEqual((await readSave()).board, dragBoard, 'empty-space drop leaves the board unchanged')
  assert.equal(await page.locator('.drag-scoop, .drag-utensil').count(), 0, 'cancelled drags clean up their carrier')
  await page.locator('[data-cone="0"]').click(); await page.waitForTimeout(100)
  await beginDrag(0, { x: 5, y: 5 })
  await assertScooperAttached('.drag-scoop', '.drag-utensil', 'dragging a selected cone keeps the scoop on the scooper')
  await page.mouse.up(); await page.waitForTimeout(120)
  await assertScooperAttached('.drag-scoop', '.drag-utensil', 'scooper remains attached during spring-back')
  await page.waitForTimeout(400)
  await beginDrag(0, 4); await page.mouse.up()
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('scoop-sort-save-v1')).moves === 1)
  assert.deepEqual((await readSave()).board, applyMove(dragBoard, 0, 4), 'valid drag moves the whole run')
  await page.getByRole('button', { name: 'Undo' }).click()
  const partialDragBoard = [[0, 1, 1], [0, 0, 1], [0, 2, 2, 2], [1, 2], []]
  await page.evaluate(save => localStorage.setItem('scoop-sort-save-v1', JSON.stringify(save)), { ...dragFixture, board: partialDragBoard, initialBoard: partialDragBoard })
  await page.reload(); await page.getByRole('button', { name: 'Continue' }).click()
  await beginDrag(0, 1)
  assert.equal(await page.locator('[data-cone="1"] .ghost-scoop').count(), 1, 'partial-fit preview shows only available slots')
  await page.mouse.up(); await page.waitForFunction(() => JSON.parse(localStorage.getItem('scoop-sort-save-v1')).moves === 1)
  assert.deepEqual((await readSave()).board, applyMove(partialDragBoard, 0, 1), 'partial drop moves only the scoops that fit')
  await page.waitForTimeout(700)
  assert.equal(await page.locator('.drag-scoop, .drag-utensil').count(), 0, 'partial spring-back removes its clones')
  await page.getByRole('button', { name: 'Undo' }).click()
  assert.deepEqual((await readSave()).board, partialDragBoard, 'undo restores a partial drag')
  await loadDragFixture()
  for (const source of [3, 4]) {
    await beginDrag(source, 0); await page.mouse.up(); await page.waitForTimeout(100)
    assert.equal(await page.locator('.drag-scoop').count(), 0, 'empty and completed cones cannot be grabbed')
    assert.deepEqual((await readSave()).board, dragBoard)
  }
  await page.locator('[data-cone="0"]').click(); await page.locator('[data-cone="4"]').click()
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('scoop-sort-save-v1')).moves === 1)
  await beginDrag(4, 1); await page.mouse.up()
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('scoop-sort-save-v1')).moves === 2)
  assert.deepEqual((await readSave()).board, applyMove(applyMove(dragBoard, 0, 4), 4, 1), 'dragging during flight fast-finishes and uses the current board')
  await loadDragFixture()
  await beginDrag(0, 4); await page.keyboard.press('Escape'); await page.mouse.up(); await page.waitForTimeout(500)
  assert.deepEqual((await readSave()).board, dragBoard, 'Escape cancels a drag')
  await beginDrag(0, 4); await page.evaluate(() => window.dispatchEvent(new Event('blur'))); await page.mouse.up(); await page.waitForTimeout(500)
  assert.deepEqual((await readSave()).board, dragBoard, 'window blur cancels a drag')
  await page.locator('[data-cone="0"]').focus(); await page.keyboard.press('Enter')
  assert.equal(await page.locator('[data-cone="0"].selected').count(), 1, 'keyboard activation still selects a cone')
  await page.keyboard.press('Enter')
  await beginDrag(0, 4); await page.setViewportSize({ width: 400, height: 844 }); await page.waitForTimeout(150)
  const resizedTarget = await coneCenter(4)
  await page.mouse.move(resizedTarget.x, resizedTarget.y, { steps: 5 }); await page.waitForTimeout(100); await page.mouse.up()
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('scoop-sort-save-v1')).moves === 1)
  assert.deepEqual((await readSave()).board, applyMove(dragBoard, 0, 4), 'drag hit testing updates after resize')
  await page.getByRole('button', { name: 'Undo' }).click(); await page.setViewportSize({ width: 390, height: 844 })
  await beginDrag(0, 4); await page.getByRole('button', { name: 'Restart' }).evaluate(button => button.click()); await page.mouse.up()
  assert.equal(await page.locator('.drag-scoop, .drag-utensil').count(), 0, 'restart cleans up an active drag')
  assert.deepEqual((await readSave()).board, dragBoard)
  await beginDrag(0, 4); await page.getByRole('button', { name: 'Main Menu' }).evaluate(button => button.click()); await page.mouse.up()
  assert.equal(await page.locator('.drag-scoop, .drag-utensil').count(), 0, 'main menu cleans up an active drag')
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await beginDrag(0, { x: 5, y: 5 }); await page.mouse.up()
  assert.equal(await page.locator('.drag-scoop, .drag-utensil').count(), 0, 'reduced motion makes spring-back instant')
  await beginDrag(0, 4); await page.mouse.up()
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('scoop-sort-save-v1')).moves === 1)
  assert.equal(await page.locator('.flying-scoop, .flying-scooper').count(), 0, 'reduced motion makes drag drops instant')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  // Restore the rapid-tap fixture for the remaining existing assertions.
  await page.evaluate(save => localStorage.setItem('scoop-sort-save-v1', JSON.stringify(save)), rapidResult)
  await page.reload(); await page.getByRole('button', { name: 'Continue' }).click()
  // A finishing move should show the win only after landing, or immediately when undone.
  await page.locator('[data-cone="0"]').click()
  await page.locator('[data-cone="2"]').click()
  await page.getByRole('button', { name: 'Undo' }).click()
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('scoop-sort-save-v1')).moves === 2)
  await page.waitForTimeout(700)
  assert.equal(await page.locator('.modal').count(), 0, 'undoing a winning flight must not show a stale win overlay')
  assert.deepEqual((await readSave()).board, rapidResult.board)

  const restarted = await readSave()
  const split = [[0, 0], [0, 0], [1, 1, 1, 1], [2, 2, 2, 2], []]
  const fixture = { ...restarted, board: split, initialBoard: split, moves: 0, history: [], levelServed: 0, totalScoopsServed: 0, muted: false }
  await page.evaluate(save => localStorage.setItem('scoop-sort-save-v1', JSON.stringify(save)), fixture)
  await page.reload()
  await page.getByRole('button', { name: 'Continue' }).click()
  assert.equal(await page.locator('.cherry .cherry-art path[fill="#ed3151"]').first().getAttribute('stroke'), '#26191a', 'served cherry should have a dark outline')
  const cherryGeometry = await page.locator('[data-cone="2"]').evaluate(cone => {
    const scoop = cone.querySelector('.top-scoop .scoop-shape').getBoundingClientRect()
    const cherry = cone.querySelector('.cherry-art path[fill="#ed3151"]').getBoundingClientRect()
    return { scoopTop: scoop.top, scoopWidth: scoop.width, scoopCenter: scoop.left + scoop.width / 2, cherryBottom: cherry.bottom, cherryCenter: cherry.left + cherry.width / 2, cherryWidth: cherry.width }
  })
  assert.ok(Math.abs(cherryGeometry.cherryCenter - cherryGeometry.scoopCenter) < cherryGeometry.scoopWidth * .1, 'cherry should be centered on the scoop')
  assert.ok(Math.abs(cherryGeometry.cherryBottom - cherryGeometry.scoopTop) < cherryGeometry.scoopWidth * .1, `cherry should sit on the scoop: ${JSON.stringify(cherryGeometry)}`)
  await page.screenshot({ path: join(tmpdir(), 'scoop-sort-cherry.png') })
  for (const viewport of [{ width: 768, height: 1024 }, { width: 1024, height: 768 }]) {
    await page.setViewportSize(viewport); await page.waitForTimeout(500)
    const alignment = await page.locator('[data-cone="2"]').evaluate(cone => {
      const scoop = cone.querySelector('.top-scoop .scoop-shape').getBoundingClientRect()
      const cherry = cone.querySelector('.cherry-art path[fill="#ed3151"]').getBoundingClientRect()
      return { deltaX: Math.abs(scoop.left + scoop.width / 2 - cherry.left - cherry.width / 2), deltaY: Math.abs(scoop.top - cherry.bottom), width: scoop.width }
    })
    assert.ok(alignment.deltaX < alignment.width * .1 && alignment.deltaY < alignment.width * .1, `cherry should sit on scoop at ${viewport.width}x${viewport.height}: ${JSON.stringify(alignment)}`)
  }
  await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(200)
  assert.equal(await page.locator('.modal').count(), 0, 'split flavours must not count as a win')
  await page.locator('[data-cone="2"]').click()
  assert.equal(await page.locator('[data-cone="2"].selected').count(), 0, 'completed cone must not be selectable')
  assert.equal(await page.locator('[data-cone="2"] .selected-scooper').count(), 0)
  await page.locator('[data-cone="2"].shake').waitFor()
  const shakeStart = await page.locator('[data-cone="2"]').evaluate(cone => cone.getAnimations().find(animation => animation.animationName === 'shake')?.currentTime)
  const invalidFirst = await page.evaluate(() => window.__sampleStarts)
  await page.locator('[data-cone="2"]').click()
  await page.waitForFunction(count => window.__sampleStarts > count, invalidFirst)
  assert.equal(await page.evaluate(() => window.__sourceGains.at(-1)), 1, 'invalid audio must play at maximum gain')
  assert.ok(await page.evaluate(() => Math.max(...window.__sourceBuffers.at(-1).getChannelData(0).map(Math.abs)) > .65), 'invalid sample must be amplified close to full scale')
  await page.locator('[data-cone="2"].shake').waitFor()
  const shakeRestart = await page.locator('[data-cone="2"]').evaluate(cone => cone.getAnimations().find(animation => animation.animationName === 'shake')?.currentTime)
  assert.ok(typeof shakeStart === 'number' && typeof shakeRestart === 'number', 'full-cone invalid feedback should animate')
  assert.equal((await readSave()).moves, 0)
  await page.locator('[data-cone="0"]').click()
  await page.locator('[data-cone="2"]').click()
  assert.equal(await page.locator('[data-cone="0"].selected').count(), 1, 'tapping a completed destination must keep the current selection')
  assert.equal((await readSave()).moves, 0)
  await page.locator('[data-cone="0"]').click()
  const emptyOpening = page.locator('[data-cone="4"] .cone-opening')
  assert.equal(await emptyOpening.isVisible(), true, 'empty cone opening must be visible')
  const emptyRim = await page.locator('[data-cone="4"] .cone-rim').boundingBox()
  const emptyWaffle = await page.locator('[data-cone="4"] .waffle').boundingBox()
  assert.ok(emptyRim.y < emptyWaffle.y && emptyRim.y + emptyRim.height > emptyWaffle.y, 'empty opening must meet the waffle')
  await page.screenshot({ path: join(tmpdir(), 'scoop-sort-empty-cone.png') })
  await page.locator('[data-cone="0"]').click()
  const winningStart = Date.now()
  await page.locator('[data-cone="1"]').click()
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('scoop-sort-save-v1')).moves === 1)
  assert.equal(await page.locator('[data-cone="1"] .cherry').count(), 0, 'cherry must not appear while scoops are in flight')
  await page.getByRole('heading', { name: 'Level 1 cleared!' }).waitFor()
  assert.ok(Date.now() - winningStart < 2000, 'win screen should appear immediately after landing')
  assert.equal(await page.locator('[data-cone="1"] .cherry').count(), 1, 'cherry should appear on landing without waiting for the splash')
  const sounds = await page.evaluate(() => window.__oscillatorStarts)
  const chimeTimes = sounds.slice(0, 2)
  assert.equal(chimeTimes.length, 2, 'cone-completion chime should still use two synthesized notes')
  assert.ok(Math.abs(chimeTimes[1] - chimeTimes[0] - .12) < .03, 'completion chime note timing should remain unchanged')
  assert.equal(sounds.length, 6, 'old four-note level jingle should play after the completion chime')
  assert.deepEqual((await page.evaluate(() => window.__audioRates)).filter(rate => [523, 659, 784, 1047].includes(rate)).slice(-4), [523, 659, 784, 1047], 'old level-finish notes should be restored')
  const winButtonStyles = await page.getByRole('dialog').locator('button').evaluateAll(buttons => buttons.map(button => getComputedStyle(button).backgroundImage))
  assert.equal(winButtonStyles.length, 3)
  assert.ok(winButtonStyles.every(style => style === buttonStyle), 'all level-complete buttons should use the same pink gradient')
  await assertSideBySide(page.getByRole('dialog').locator('.modal-links button'))
  await page.setViewportSize({ width: 320, height: 568 })
  await assertSideBySide(page.getByRole('dialog').locator('.modal-links button'))
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('dialog').getByRole('button', { name: 'Main Menu' }).click()
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('heading', { name: 'Level 1 cleared!' }).waitFor()
  await page.getByRole('button', { name: /next level/i }).click()
  assert.equal((await readSave()).level, 2)
  assert.equal((await readSave()).showPossibleMoves, false, 'hint preference should persist into the next level')
  assert.equal(await page.locator('[data-cone]').count(), 5)
  assert.match(await page.locator('.difficulty').innerText(), /Sunny/, 'early levels should stay easy')

  await page.getByRole('button', { name: 'Main Menu' }).click()
  const levelTwoFixtureBoard = generateLevel(1).board
  await page.evaluate(save => localStorage.setItem('scoop-sort-save-v1', JSON.stringify(save)), { ...fixture, level: 2, board: levelTwoFixtureBoard, initialBoard: levelTwoFixtureBoard })
  await page.reload(); await page.getByRole('button', { name: 'Continue' }).click()

  // Rapidly finishing two different cones should show the win without an extra delay.
  const doubleBoard = [[0], [0, 0, 0], [1], [1, 1, 1], [2, 2, 2, 2]]
  await page.evaluate(save => localStorage.setItem('scoop-sort-save-v1', JSON.stringify(save)), { ...fixture, board: doubleBoard, initialBoard: doubleBoard })
  await page.reload(); await page.getByRole('button', { name: 'Continue' }).click()
  await page.locator('[data-cone="0"]').click(); await page.locator('[data-cone="1"]').click()
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('scoop-sort-save-v1')).moves === 1)
  await page.locator('[data-cone="2"]').click(); await page.locator('[data-cone="3"]').click()
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('scoop-sort-save-v1')).moves === 2)
  assert.equal(await page.locator('[data-cone="3"] .cherry').count(), 0)
  await page.getByRole('heading', { name: 'Level 1 cleared!' }).waitFor()
  assert.equal(await page.locator('[data-cone="1"] .cherry, [data-cone="3"] .cherry').count(), 2)
  await page.getByRole('dialog').getByRole('button', { name: 'Main Menu' }).click()
  await page.evaluate(save => localStorage.setItem('scoop-sort-save-v1', JSON.stringify(save)), { ...fixture, level: 2, board: levelTwoFixtureBoard, initialBoard: levelTwoFixtureBoard })
  await page.reload(); await page.getByRole('button', { name: 'Continue' }).click()

  // Dense iPad layouts must keep the notification above every scoop and cone.
  let denseFirstRoll = true
  const denseGenerated = generateLevel(500, () => { if (denseFirstRoll) { denseFirstRoll = false; return .999 } return Math.random() })
  let denseBefore = denseGenerated.board, denseStep
  for (const step of denseGenerated.solution) {
    const next = applyMove(denseBefore, step.from, step.to)
    if (next[step.to].length === 4 && next[step.to].every(flavor => flavor === next[step.to][0])) { denseStep = step; break }
    denseBefore = next
  }
  assert.ok(denseStep)
  await page.evaluate(save => localStorage.setItem('scoop-sort-save-v1', JSON.stringify(save)), { ...fixture, level: 500, board: denseBefore, initialBoard: denseGenerated.board })
  await page.reload(); await page.getByRole('button', { name: 'Continue' }).click()
  await page.locator(`[data-cone="${denseStep.from}"]`).click(); await page.locator(`[data-cone="${denseStep.to}"]`).click()
  await page.locator('.served-toast').waitFor()
  for (const viewport of [{ width: 768, height: 1024 }, { width: 1024, height: 768 }]) {
    await page.setViewportSize(viewport); await page.waitForTimeout(100)
    const layout = await page.evaluate(() => {
      const toast = document.querySelector('.served-toast').getBoundingClientRect()
      const board = document.querySelector('.board-area').getBoundingClientRect()
      const art = [...document.querySelectorAll('[data-cone] .scoop-shape, [data-cone] .waffle')].map(el => el.getBoundingClientRect()).filter(rect => rect.bottom > board.top && rect.top < board.bottom)
      const controls = document.querySelector('.controls').getBoundingClientRect()
      return { toastBottom: toast.bottom, artTop: Math.min(...art.map(rect => rect.top)), boardTop: board.top, controlsBottom: controls.bottom }
    })
    assert.ok(layout.toastBottom <= Math.max(layout.boardTop, layout.artTop), `dense iPad toast must not cover visible ice cream: ${JSON.stringify(layout)}`)
    assert.ok(layout.controlsBottom <= viewport.height, 'controls must remain on screen while the served message is visible')
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'Main Menu' }).click()
  await page.evaluate(save => localStorage.setItem('scoop-sort-save-v1', JSON.stringify(save)), { ...fixture, level: 2, board: levelTwoFixtureBoard, initialBoard: levelTwoFixtureBoard })
  await page.reload(); await page.getByRole('button', { name: 'Continue' }).click()

  // The reserved message slot must keep board and controls stationary during a non-winning serve.
  const partialBoard = [[0], [0, 0, 0], [1, 2], [1, 2], [1, 1, 2, 2]]
  await page.evaluate(save => localStorage.setItem('scoop-sort-save-v1', JSON.stringify(save)), { ...fixture, board: partialBoard, initialBoard: partialBoard })
  await page.reload(); await page.getByRole('button', { name: 'Continue' }).click()
  for (const viewport of [{ width: 320, height: 480 }, { width: 320, height: 568 }, { width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 1024, height: 768 }]) {
    await page.setViewportSize(viewport); await page.waitForTimeout(150)
    const before = await page.evaluate(() => { const board = document.querySelector('.board-area').getBoundingClientRect(), controls = document.querySelector('.controls').getBoundingClientRect(); return { boardTop: board.top, boardHeight: board.height, controlsTop: controls.top, controlsBottom: controls.bottom } })
    await page.locator('[data-cone="2"]').click(); await page.waitForTimeout(350)
    const stacking = await page.locator('[data-cone="2"]').evaluate(cone => { const scoops = [...cone.querySelectorAll('.scoop')]; return { lower: Number(getComputedStyle(scoops[0]).zIndex), scooper: Number(getComputedStyle(cone.querySelector('.scooper-holder')).zIndex), selected: Number(getComputedStyle(scoops[1]).zIndex) } })
    assert.ok(stacking.lower < stacking.scooper && stacking.scooper < stacking.selected, `scooper must be in front of lower scoops and behind lifted scoops: ${JSON.stringify(stacking)}`)
    await page.locator('[data-cone="2"]').click()
    await page.locator('[data-cone="0"]').click(); await page.locator('[data-cone="1"]').click()
    await page.locator('.served-toast').waitFor()
    const during = await page.evaluate(() => { const board = document.querySelector('.board-area').getBoundingClientRect(), controls = document.querySelector('.controls').getBoundingClientRect(), toast = document.querySelector('.served-toast').getBoundingClientRect(), slot = document.querySelector('.served-slot').getBoundingClientRect(); return { boardTop: board.top, boardHeight: board.height, controlsTop: controls.top, controlsBottom: controls.bottom, toastBottom: toast.bottom, slotBottom: slot.bottom } })
    assert.ok(Math.abs(before.boardTop - during.boardTop) < 1 && Math.abs(before.boardHeight - during.boardHeight) < 1 && Math.abs(before.controlsTop - during.controlsTop) < 1, `served message must not shift layout: ${JSON.stringify({ viewport, before, during })}`)
    assert.ok(during.controlsBottom <= viewport.height && during.toastBottom <= during.slotBottom, 'controls and message must remain within their allotted space')
    if (viewport.width === 320 && viewport.height === 480) {
      await page.locator('.served-toast').waitFor({ state: 'detached' })
      const after = await page.evaluate(() => { const board = document.querySelector('.board-area').getBoundingClientRect(), controls = document.querySelector('.controls').getBoundingClientRect(); return { boardTop: board.top, boardHeight: board.height, controlsTop: controls.top } })
      assert.ok(Math.abs(before.boardTop - after.boardTop) < 1 && Math.abs(before.boardHeight - after.boardHeight) < 1 && Math.abs(before.controlsTop - after.controlsTop) < 1, 'layout must remain fixed after the message disappears')
    }
    await page.getByRole('button', { name: 'Undo' }).click()
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'Main Menu' }).click()
  await page.evaluate(save => localStorage.setItem('scoop-sort-save-v1', JSON.stringify(save)), { ...fixture, level: 2, board: levelTwoFixtureBoard, initialBoard: levelTwoFixtureBoard })
  await page.reload(); await page.getByRole('button', { name: 'Continue' }).click()


  // With two spare cones, a valid board always has a legal move: exercise the
  // defensive deadlock UI by intercepting only its move-availability query.
  await page.evaluate(() => {
    window.__nativeSome = Array.prototype.some
    Array.prototype.some = function (...args) {
      if (this.length === 5 && this.every(item => Array.isArray(item)) && args[0].length === 2) return false
      return window.__nativeSome.apply(this, args)
    }
  })
  await page.getByRole('button', { name: 'Main Menu' }).click()
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('heading', { name: 'No moves left' }).waitFor()
  const stuckBoard = (await readSave()).board
  await page.getByRole('button', { name: 'View board' }).click()
  assert.equal(await page.getByRole('dialog').count(), 0)
  assert.equal(await page.locator('[data-cone]').count(), 5)
  const noticeLayout = await page.evaluate(() => {
    const notice = document.querySelector('.stuck-notice').getBoundingClientRect()
    const board = document.querySelector('.board-area').getBoundingClientRect()
    return { noticeBottom: notice.bottom, boardTop: board.top }
  })
  assert.ok(noticeLayout.noticeBottom <= noticeLayout.boardTop, 'collapsed notice should not cover the board')
  assert.deepEqual((await readSave()).board, stuckBoard)
  await page.getByRole('button', { name: 'Show no moves left options' }).click()
  await page.getByRole('heading', { name: 'No moves left' }).waitFor()
  await page.getByRole('button', { name: 'View board' }).click()
  await page.getByRole('button', { name: 'Restart' }).click()
  assert.equal(await page.getByRole('button', { name: 'Show no moves left options' }).count(), 0, 'restart clears collapsed state')
  await page.evaluate(() => { Array.prototype.some = window.__nativeSome })

  const generated = generateLevel(1)
  let nearWin = generated.board
  let last
  for (const step of generated.solution) {
    const next = applyMove(nearWin, step.from, step.to)
    if (isWon(next)) { last = step; break }
    nearWin = next
  }
  assert.ok(last, 'generated solution must reach a win')
  const nearFixture = { ...fixture, board: nearWin, initialBoard: generated.board }
  await page.evaluate(save => localStorage.setItem('scoop-sort-save-v1', JSON.stringify(save)), nearFixture)
  await page.reload()
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.locator(`[data-cone="${last.from}"]`).click()
  await page.locator(`[data-cone="${last.to}"]`).click()
  await page.getByRole('heading', { name: 'Level 1 cleared!' }).waitFor()

  let firstDifficultyRoll = true
  const large = generateLevel(500, () => { if (firstDifficultyRoll) { firstDifficultyRoll = false; return .999 } return Math.random() }).board
  await page.evaluate(save => localStorage.setItem('scoop-sort-save-v1', JSON.stringify(save)), { ...fixture, level: 200, board: large, initialBoard: large, muted: true })
  await page.reload()
  await page.getByRole('button', { name: 'Continue' }).click()
  assert.equal(await page.locator('[data-cone]').count(), 14)
  assert.match(await page.locator('.difficulty').innerText(), /Master/, 'difficulty should match the stored board')
  const fits = await page.locator('[data-cone]').evaluateAll(cones => cones.every(cone => {
    const r = cone.getBoundingClientRect()
    return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight && r.width >= 44 && r.height >= 44
  }))
  assert.ok(fits, '14-cone board must fit on mobile')
  await assertNoGroundShadows()
  await page.setViewportSize({ width: 844, height: 390 })
  await page.waitForTimeout(200)
  const landscape = await page.locator('[data-cone]').evaluateAll(cones => cones.map(cone => {
    const r = cone.getBoundingClientRect()
    return { left:r.left, right:r.right, top:r.top, bottom:r.bottom, width:r.width, height:r.height }
  }))
  assert.ok(landscape.every(r => r.left >= 0 && r.right <= 844 && r.top >= 0 && r.bottom <= 390 && r.width >= 44 && r.height >= 44), `14-cone board must fit in landscape: ${JSON.stringify(landscape)}`)
  await assertNoGroundShadows()
  await page.setViewportSize({ width: 768, height: 1024 })
  await page.waitForTimeout(200)
  const tabletFits = await page.locator('[data-cone]').evaluateAll(cones => cones.every(cone => {
    const r = cone.getBoundingClientRect(), board = cone.closest('.board-area').getBoundingClientRect()
    return r.left >= board.left && r.right <= board.right && r.top >= board.top && r.bottom <= board.bottom && r.width >= 44 && r.height >= 44
  }))
  assert.ok(tabletFits, '14-cone board must fit inside the tablet board')
  assert.ok(await page.locator('.cone-grid').evaluate(grid => parseFloat(getComputedStyle(grid).getPropertyValue('--scoop-size'))) > 68, 'dense tablet board should still use larger-than-phone scoops when space allows')
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.waitForTimeout(200)
  const denseLandscapeFits = await page.locator('[data-cone]').evaluateAll(cones => cones.every(cone => {
    const r = cone.getBoundingClientRect(), board = cone.closest('.board-area').getBoundingClientRect()
    return r.left >= board.left && r.right <= board.right && r.top >= board.top && r.bottom <= board.bottom && r.width >= 44 && r.height >= 44
  }))
  assert.ok(denseLandscapeFits, '14-cone board must fit inside the landscape tablet board')
  await page.setViewportSize({ width: 768, height: 1024 })
  await page.waitForTimeout(200)
  await assertNoGroundShadows()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const reducedSave = await readSave()
  const reducedMove = findMove(reducedSave.board)
  await page.locator(`[data-cone="${reducedMove.from}"]`).click()
  assert.equal(await page.locator('.selected-scooper').count(), 1, 'reduced motion should still show the scooper')
  await page.locator(`[data-cone="${reducedMove.to}"]`).click()
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('scoop-sort-save-v1')).moves === 1)
  assert.equal(await page.locator('.flying-scooper').count(), 0, 'reduced motion should skip the flight')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.evaluate(save => localStorage.setItem('scoop-sort-save-v1', JSON.stringify(save)), fixture)
  await page.reload(); await page.getByRole('button', { name: 'Continue' }).click()
  await page.locator('[data-cone="0"]').click(); await page.locator('[data-cone="1"]').click()
  await page.getByRole('heading', { name: 'Level 1 cleared!' }).waitFor()
  assert.equal(await page.locator('[data-cone="1"] .cherry').count(), 1, 'reduced motion should reveal the cherry without a splash')
  await page.getByRole('dialog').getByRole('button', { name: 'Main Menu' }).click()
  await page.evaluate(save => localStorage.setItem('scoop-sort-save-v1', JSON.stringify(save)), { ...fixture, level: 200, board: large, initialBoard: large, muted: true })
  await page.reload(); await page.getByRole('button', { name: 'Continue' }).click()
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
  await context.setOffline(true)
  await page.reload()
  await page.getByRole('button', { name: 'Continue' }).click()
  assert.equal(await page.locator('[data-cone]').count(), 14)
  assert.equal((await readSave()).muted, true)
  assert.equal((await readSave()).showPossibleMoves, false, 'hint preference must persist offline')
  const easyLate = generateLevel(1).board
  await page.evaluate(save => localStorage.setItem('scoop-sort-save-v1', JSON.stringify(save)), { ...fixture, level: 500, board: easyLate, initialBoard: easyLate, muted: true })
  await page.reload()
  await page.getByRole('button', { name: 'Continue' }).click()
  assert.equal(await page.locator('[data-cone]').count(), 5, 'late levels can contain easier boards')
  assert.match(await page.locator('.difficulty').innerText(), /Sunny/, 'late-level difficulty must follow the saved layout')
  await page.getByRole('button', { name: 'Main Menu' }).click()
  await page.getByRole('button', { name: 'New Game' }).click()
  await page.getByRole('button', { name: /start new game/i }).click()
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('scoop-sort-save-v1')).level === 1)
  const newGame = await readSave()
  assert.equal(newGame.moves, 0)
  assert.equal(newGame.totalScoopsServed, 0)
  assert.equal(newGame.history.length, 0)
  assert.equal(newGame.muted, true, 'new game should preserve sound preference')
  assert.equal(newGame.showPossibleMoves, false, 'new game should preserve the hint preference')
  assert.deepEqual(errors, [])
  console.log('Playwright passed: menu, scoop geometry, mobile layouts, move, resume, undo, restart, mute, full-cone win, next level, and offline reload.')
} finally {
  await browser?.close()
  server.kill()
}