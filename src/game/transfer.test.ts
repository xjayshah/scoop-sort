import test from 'node:test'
import assert from 'node:assert/strict'
import LZString from 'lz-string'
import { canMove, copyBoard, isDeadlocked, isWon, move } from './board.js'
import { freshSave, validateSave } from './storage.js'
import { exportCode, exportLink, parseCode } from './transfer.js'

const save = freshSave()
save.level = 42; save.moves = 7; save.totalScoopsServed = 124; save.levelServed = 8; save.muted = true; save.tutorialSeen = true; save.showPossibleMoves = false
save.history = [{ board: copyBoard(save.board), moves: 6, levelServed: 4, totalScoopsServed: 120 }]
const envelope = (data: unknown) => `SCOOP1.${LZString.compressToEncodedURIComponent(JSON.stringify(data))}`

test('full transfer code preserves every field and undo history', () => {
  const parsed = parseCode(exportCode(save))
  assert.ok(parsed.ok); assert.deepEqual(parsed.save, save); assert.ok(parsed.exportedAt > 0)
})

test('link transfers the board and settings but not undo history', () => {
  const original = globalThis.location
  Object.defineProperty(globalThis, 'location', { configurable: true, value: { origin: 'https://example.org', pathname: '/fork/' } })
  try {
    const link = exportLink(save)
    assert.ok(link.startsWith('https://example.org/fork/#import=SCOOP1.'))
    const parsed = parseCode(link)
    assert.ok(parsed.ok); assert.deepEqual(parsed.save, { ...save, history: [] })
  } finally { Object.defineProperty(globalThis, 'location', { configurable: true, value: original }) }
})

test('accepts raw and full links wrapped across lines', () => {
  const code = exportCode(save)
  for (const input of [` \n${code.slice(0, 25)}\n${code.slice(25)}\n`, ` https://example.org/fork/#import=${code.slice(0, 40)}\n${code.slice(40)} `]) {
    const parsed = parseCode(input); assert.ok(parsed.ok); assert.deepEqual(parsed.save, save)
  }
  const encodedLineBreak = `https://example.org/fork/#import=${code.slice(0, 40)}%0A${code.slice(40)}`
  const parsed = parseCode(encodedLineBreak); assert.ok(parsed.ok); assert.deepEqual(parsed.save, save)
})

test('rejects malformed, truncated, wrong prefix and unsupported versions', () => {
  for (const input of ['garbage', 'WRONG.abc', 'SCOOP1.', 'https://example.com/#import=wrong', exportCode(save).slice(0, -8)]) assert.deepEqual(parseCode(input), { ok: false, reason: 'format' })
  assert.deepEqual(parseCode('SCOOP2.abc'), { ok: false, reason: 'format' })
  assert.deepEqual(parseCode(envelope({ v: 2, exportedAt: Date.now(), save })), { ok: false, reason: 'version' })
})

test('uses the shared save validator and normalizes older saves', () => {
  const bad = { ...save, board: copyBoard(save.board) }; bad.board[0].push(99)
  assert.deepEqual(parseCode(envelope({ v: 1, exportedAt: Date.now(), save: bad })), { ok: false, reason: 'invalid' })
  const legacy: Partial<typeof save> = { ...save }; delete legacy.showPossibleMoves
  const parsed = parseCode(envelope({ v: 1, exportedAt: Date.now(), save: legacy }))
  assert.ok(parsed.ok); assert.deepEqual(parsed.save, validateSave(legacy)); assert.equal(parsed.save.showPossibleMoves, true)
})

test('malformed timestamps and invalid save history are rejected', () => {
  assert.deepEqual(parseCode(envelope({ v: 1, exportedAt: -1, save })), { ok: false, reason: 'invalid' })
  const bad = { ...save, history: [{ ...save.history[0], board: [[], [], [], [], []] }] }
  assert.deepEqual(parseCode(envelope({ v: 1, exportedAt: 1, save: bad })), { ok: false, reason: 'invalid' })
})

test('level 699 Easter egg is a valid solvable board', () => {
  const code = 'SCOOP1.N4IgbiBcCMA0IFMAeAHA9gJwC4ICYEEspoB2ATgDYAWABgA4KKy6yBWeAZwEMwEpReGDgEs0AO2LwANgl5SoTMvABGaLhlxQA2lpqw9egMwBdWFrhKSprQCZYdqtcOw4FWBWtVYS9q2u-YOmsPMxJYMK8QrTpA+3DPb0DrI1hnMms4OBtjUxBhMWEsYS4pACE1DW1dfRqTMwt4szsHJxd3dwSfWD8zAKCzKLCIjrMYmLsrMy8lfurnNIy27NyAWzReDig9EAALYQ4sTABPbVzDrBKAZQBjNDQUDkuEDF5NSG2VgFccN4AzEo4CHgWG+mGKUieCAkkH+UkB0lkCAhz1eW04OzQAHcAApoDgiZQyACy6wQm0gWAwnwQAF8aUA'
  const parsed = parseCode(code)
  assert.ok(parsed.ok); assert.equal(parsed.save.level, 699)
  assert.equal(parsed.save.moves, 0); assert.equal(parsed.save.totalScoopsServed, 0); assert.equal(parsed.save.history.length, 0)
  assert.equal(isWon(parsed.save.board), false); assert.equal(isDeadlocked(parsed.save.board), false)
  const key = (board: number[][]) => board.map(cone => cone.join(',')).sort().join('|')
  const seen = new Set<string>()
  let visited = 0
  const solve = (board: number[][]): boolean => {
    if (isWon(board)) return true
    if (++visited > 250_000) return false
    const state = key(board)
    if (seen.has(state)) return false
    seen.add(state)
    const candidates: { from: number; to: number; rank: number }[] = []
    for (let from = 0; from < board.length; from++) for (let to = 0; to < board.length; to++) {
      if (canMove(board, from, to) && !(board[to].length === 0 && board[from].every(flavor => flavor === board[from][0]))) candidates.push({ from, to, rank: board[to].length ? 1 : 0 })
    }
    candidates.sort((a, b) => b.rank - a.rank)
    return candidates.some(step => { const next = move(board, step.from, step.to); return !!next && solve(next) })
  }
  assert.ok(solve(parsed.save.board), `Easter egg board must be solvable (searched ${visited} states)`)
})