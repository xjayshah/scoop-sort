import test from 'node:test'
import assert from 'node:assert/strict'
import { canMove, copyBoard, flavorCount, isDeadlocked, isWon, move, topRun } from './board.js'
import { generateLevel } from './generator.js'
import { freshSave, loadSave, STORAGE_KEY, storeSave } from './storage.js'

test('moves a contiguous run up to the available capacity without mutating the board', () => {
  const board = [[0, 1, 1, 1], [1, 1], []]
  assert.equal(topRun(board[0]), 3)
  assert.deepEqual(move(board, 0, 1), [[0, 1], [1, 1, 1, 1], []])
  assert.deepEqual(board, [[0, 1, 1, 1], [1, 1], []])
  assert.equal(canMove(board, 0, 2), true)
  assert.equal(move(board, 0, 0), null)
  assert.equal(move(board, 1, 0), null) // Destination is full.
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

test('difficulty curve and generated solutions are valid', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 18, 100].map(flavorCount), [3, 4, 4, 5, 5, 12, 12])
  for (const level of [1, 2, 4, 8, 12, 18, 50]) {
    const generated = generateLevel(level)
    let board = copyBoard(generated.board)
    assert.equal(board.length, flavorCount(level) + 2)
    assert.equal(isWon(board), false)
    for (const step of generated.solution) {
      const next = move(board, step.from, step.to)
      assert.ok(next, `illegal inverse at level ${level}`)
      board = next
    }
    assert.equal(isWon(board), true, `solution did not solve level ${level}`)
  }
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