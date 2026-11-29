import test from 'node:test'
import assert from 'node:assert/strict'
import { canMove, chooseFlavorCount, copyBoard, isDeadlocked, isWon, maxFlavorCount, move, topRun } from './board.js'
import { generateLevel } from './generator.js'
import { freshSave, loadSave, STORAGE_KEY, storeSave } from './storage.js'

function randomForCount(count: number): () => number {
  let first = true
  return () => {
    if (first) { first = false; return Math.pow((count - 3 + .5) / 10, 1 / 1.2) }
    return Math.random()
  }
}

test('moves a contiguous run up to the available capacity without mutating the board', () => {
  const board = [[0, 1, 1, 1], [1, 1], []]
  assert.equal(topRun(board[0]), 3)
  assert.deepEqual(move(board, 0, 1), [[0, 1], [1, 1, 1, 1], []])
  assert.deepEqual(board, [[0, 1, 1, 1], [1, 1], []])
  assert.equal(canMove(board, 0, 2), true)
  assert.equal(move(board, 0, 0), null)
  assert.equal(move(board, 1, 0), null) // Destination is full.
})

test('completed cones cannot be lifted, while full mixed cones remain movable', () => {
  const board = [[0, 0, 0, 0], [1, 0, 1, 1], [1], []]
  assert.equal(canMove(board, 0, 3), false)
  assert.equal(move(board, 0, 3), null)
  assert.equal(canMove(board, 1, 2), true)
  assert.deepEqual(move(board, 1, 2), [[0, 0, 0, 0], [1, 0], [1, 1, 1], []])
  assert.equal(isDeadlocked([[0, 0, 0, 0], []]), true, 'completed cones are not counted as available moves')
})

test('a level is won only when each nonempty cone holds all four matching scoops', () => {
  assert.equal(isWon([[0, 0], [0, 0], [1, 1, 1, 1], []]), false)
  assert.equal(isWon([[0, 0, 0, 0], [1, 1, 1, 1], []]), true)
  assert.equal(isWon([[0, 0, 0], [1], []]), false)
  assert.equal(isWon([[0, 1], []]), false)
})

test('hard deadlock follows the move rules', () => {
  assert.equal(isDeadlocked([[0, 1, 0, 1], [1, 0, 1, 0]]), true)
  assert.equal(isDeadlocked([[0, 1], []]), false)
})

test('difficulty unlocks gradually and retains easier puzzles at high levels', () => {
  assert.deepEqual([1, 20, 21, 41, 101, 181, 500].map(maxFlavorCount), [3, 3, 4, 5, 8, 12, 12])
  for (const level of [1, 10, 50, 100, 200, 500]) {
    const counts = Array.from({ length: 1000 }, (_, i) => chooseFlavorCount(level, () => (i + .5) / 1000))
    assert.ok(counts.every(count => count >= 3 && count <= maxFlavorCount(level)))
    if (level >= 181) {
      assert.ok(counts.some(count => count <= 4), 'late levels should include Sunny puzzles')
      assert.ok(counts.some(count => count >= 11), 'late levels should include Master puzzles')
      assert.ok(counts.filter(count => count >= 11).length < counts.length / 2, 'late levels must not be mostly Master')
    }
  }
  const average = (level: number) => Array.from({ length: 1000 }, (_, i) => chooseFlavorCount(level, () => (i + .5) / 1000)).reduce((a, b) => a + b, 0) / 1000
  assert.ok(average(50) < average(100) && average(100) < average(200) && average(200) < average(500))
})

test('generated solutions are legal across every difficulty', () => {
  for (let count = 3; count <= 12; count++) {
    const level = 250
    const generated = generateLevel(level, randomForCount(count))
    let board = copyBoard(generated.board)
    assert.equal(board.length, count + 2)
    assert.equal(isWon(board), false)
    for (const step of generated.solution) {
      const next = move(board, step.from, step.to)
      assert.ok(next, `illegal inverse at level ${level}`)
      board = next
    }
    assert.equal(isWon(board), true, `solution did not solve level ${level}`)
  }
})

test('existing high-level saves and mixed-difficulty saves resume without migration', () => {
  const original = globalThis.localStorage
  let value = ''
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => value, setItem: (_key: string, next: string) => { value = next } } })
  try {
    for (const count of [3, 5, 8, 12]) {
      const board = generateLevel(500, randomForCount(count)).board
      const save = { ...freshSave(), level: 500, board, initialBoard: copyBoard(board), moves: 1, history: [{ board: copyBoard(board), moves: 0, levelServed: 0, totalScoopsServed: 0 }] }
      storeSave(save)
      assert.deepEqual(loadSave(), save)
      const wrongHistory = JSON.parse(value)
      wrongHistory.history[0].board = generateLevel(1).board
      if (count !== 3) { value = JSON.stringify(wrongHistory); assert.equal(loadSave(), null, 'history must match the current puzzle size') }
      storeSave(save)
      const corrupt = JSON.parse(value)
      corrupt.board[0].push(99)
      value = JSON.stringify(corrupt)
      assert.equal(loadSave(), null)
    }
  } finally { Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: original }) }
})

test('randomized levels stay solvable across hundreds of levels', () => {
  let seed = 0x51c0ffee
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 0x100000000 }
  const counts = new Set<number>()
  for (let level = 1; level <= 300; level++) {
    const generated = generateLevel(level, random)
    let board = copyBoard(generated.board)
    counts.add(board.length - 2)
    assert.ok(!isWon(board), `level ${level} must start unsolved`)
    for (const step of generated.solution) {
      const next = move(board, step.from, step.to)
      assert.ok(next, `level ${level} contains an illegal solution step`)
      board = next
    }
    assert.ok(isWon(board), `level ${level} must be solvable`)
  }
  assert.ok(counts.size >= 8, `expected varied difficulty, got ${[...counts]}`)
})

test('scramble fallback is playable when the random source never chooses a candidate', () => {
  const generated = generateLevel(1, () => 1)
  let board = copyBoard(generated.board)
  assert.equal(isWon(board), false)
  for (const step of generated.solution) {
    const next = move(board, step.from, step.to)
    assert.ok(next)
    board = next
  }
  assert.ok(isWon(board))
})

test('legacy solved cones stay locked and undo history can restore an earlier board', () => {
  const before = [[0, 0], [0, 0], [1, 1, 2], [1, 2, 2, 2], [1]]
  const completed = move(before, 0, 1)
  assert.ok(completed)
  assert.equal(canMove(completed, 1, 0), false)
  assert.ok(canMove(before, 0, 1))
})


test('corrupt storage is ignored', () => {
  const original = globalThis.localStorage
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => key === STORAGE_KEY ? '{broken' : null } })
  assert.equal(loadSave(), null)
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: original })
})

test('saves resume with history and reject invalid snapshots', () => {
  const original = globalThis.localStorage
  let value = ''
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: () => value,
    setItem: (_key: string, next: string) => { value = next },
  } })
  try {
    const save = freshSave()
    save.history.push({ board: copyBoard(save.board), moves: 0, levelServed: 0, totalScoopsServed: 0 })
    save.moves = 1
    save.muted = true
    storeSave(save)
    assert.deepEqual(loadSave(), save)
    const legacy = JSON.parse(value)
    delete legacy.showPossibleMoves
    value = JSON.stringify(legacy)
    assert.deepEqual(loadSave(), { ...save, showPossibleMoves: true }, 'older saves retain their progress and default to showing moves')
    legacy.showPossibleMoves = false
    value = JSON.stringify(legacy)
    assert.equal(loadSave()?.showPossibleMoves, false)
    legacy.showPossibleMoves = 'no'
    value = JSON.stringify(legacy)
    assert.equal(loadSave(), null, 'invalid preferences are rejected')
    storeSave(save)
    const corrupt = JSON.parse(value)
    corrupt.history[0].levelServed = -1
    value = JSON.stringify(corrupt)
    assert.equal(loadSave(), null)
  } finally {
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: original })
  }
})