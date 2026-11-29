import { Board, CAPACITY, chooseFlavorCount, copyBoard, isCompleteCone, isWon, Move, move, topRun } from './board.js'

type Candidate = { board: Board; inverse: Move }
const sameBoard = (a: Board, b: Board) => a.every((cone, i) => cone.length === b[i].length && cone.every((flavor, j) => flavor === b[i][j]))
const score = (board: Board) => board.filter(cone => new Set(cone).size > 1).length - board.filter(isCompleteCone).length * 2

/** Each reverse step is explicitly checked against the actual forward move rule. */
export function generateLevel(level: number, random: () => number = Math.random): { board: Board; solution: Move[] } {
  const count = chooseFlavorCount(level, random)
  const steps = Math.min(260, 40 + count * 14 + Math.min(level, 80))
  let best: { board: Board; solution: Move[] } | null = null
  let bestScore = -Infinity
  for (let attempt = 0; attempt < 3; attempt++) {
    let board: Board = Array.from({ length: count }, (_, flavor) => Array(CAPACITY).fill(flavor))
    board.push([], [])
    let solution: Move[] = []
    let previous: Move | null = null
    for (let step = 0; step < steps + 80; step++) {
      let candidate: Candidate | null = null
      let candidateCount = 0
      for (let from = 0; from < board.length; from++) {
        const source = board[from]
        const run = topRun(source)
        if (!run) continue
        for (let to = 0; to < board.length; to++) {
          const target = board[to]
          if (from === to || (previous && previous.from === to && previous.to === from) || target.length === CAPACITY || target[target.length - 1] === source[source.length - 1]) continue
          for (let amount = 1; amount <= Math.min(run, CAPACITY - target.length); amount++) {
            if (amount === run && source.length !== run) continue
            const next = copyBoard(board)
            next[to].push(...next[from].splice(-amount))
            // Reverse scrambling starts with completed cones, but any cone that
            // appears in the resulting puzzle must be movable by the player.
            const inverse = move(next, to, from)
            if (inverse && sameBoard(inverse, board)) {
              candidateCount++
              if (random() < 1 / candidateCount) candidate = { board: next, inverse: { from: to, to: from } }
            }
          }
        }
      }
      if (!candidate) break
      board = candidate.board
      solution = [candidate.inverse, ...solution]
      previous = { from: candidate.inverse.to, to: candidate.inverse.from }
      const currentScore = score(board)
      if (!isWon(board) && currentScore > bestScore) {
        best = { board: copyBoard(board), solution: [...solution] }
        bestScore = currentScore
      }
      if (step >= steps && !board.some(isCompleteCone) && board.filter(cone => new Set(cone).size > 1).length >= Math.ceil(board.length * .6)) return { board, solution }
    }
  }
  if (!best) {
    // A deterministic reversible fallback avoids blocking play if random scrambling stalls.
    const solved: Board = Array.from({ length: count }, (_, flavor) => Array(CAPACITY).fill(flavor))
    solved.push([], [])
    const board = copyBoard(solved)
    board[count].push(board[0].pop()!)
    board[count + 1].push(board[1].pop()!)
    board[count].push(board[1].pop()!)
    const solution = [{ from: count, to: 1 }, { from: count + 1, to: 1 }, { from: count, to: 0 }]
    let check: Board | null = board
    for (const step of solution) check = check && move(check, step.from, step.to)
    if (!check || !sameBoard(check, solved)) throw new Error('Could not generate a playable level')
    return { board, solution }
  }
  return best
}