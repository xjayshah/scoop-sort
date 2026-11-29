export const CAPACITY = 4
export type Flavor = number
export type Board = Flavor[][]
export type Move = { from: number; to: number }
export type Snapshot = { board: Board; moves: number; levelServed: number; totalScoopsServed: number }

export const copyBoard = (board: Board): Board => board.map(cone => [...cone])
/** The upper end of the difficulty pool grows gradually, rather than reaching Master immediately. */
export const maxFlavorCount = (level: number) => Math.min(12, 3 + Math.floor(Math.max(0, level - 1) / 20))
/** Bias toward the easier end of the unlocked pool, with a gentler bias later on. */
export function chooseFlavorCount(level: number, random: () => number = Math.random): number {
  const max = maxFlavorCount(level)
  if (max === 3) return 3
  const exponent = 2.4 - 1.2 * Math.min(1, Math.max(0, level - 1) / 240)
  return Math.min(max, 3 + Math.floor(Math.pow(random(), exponent) * (max - 2)))
}
export const difficulty = (count: number) => count <= 4 ? 'Sunny' : count <= 6 ? 'Classic' : count <= 8 ? 'Tricky' : count <= 10 ? 'Expert' : 'Master'
export const topRun = (cone: Flavor[]) => {
  if (!cone.length) return 0
  let count = 1
  while (count < cone.length && cone[cone.length - 1 - count] === cone[cone.length - 1]) count++
  return count
}
export const isCompleteCone = (cone: Flavor[]) => cone.length === CAPACITY && cone.every(flavor => flavor === cone[0])
export const canMove = (board: Board, from: number, to: number) => {
  const source = board[from], target = board[to]
  return from !== to && !!source?.length && !isCompleteCone(source) && !!target && target.length < CAPACITY && (!target.length || target[target.length - 1] === source[source.length - 1])
}
export function move(board: Board, from: number, to: number): Board | null {
  if (!canMove(board, from, to)) return null
  const next = copyBoard(board)
  const amount = Math.min(topRun(next[from]), CAPACITY - next[to].length)
  next[to].push(...next[from].splice(-amount))
  return next
}
export const isWon = (board: Board) => board.every(cone => !cone.length || isCompleteCone(cone))
export const isDeadlocked = (board: Board) => !board.some((_, from) => board.some((__, to) => canMove(board, from, to)))