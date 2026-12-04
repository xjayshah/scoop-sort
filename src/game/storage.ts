import { Board, CAPACITY, copyBoard, Snapshot } from './board.js'
import { generateLevel } from './generator.js'

export const STORAGE_KEY = 'scoop-sort-save-v1'
export type Save = { version: 1; level: number; board: Board; initialBoard: Board; moves: number; history: Snapshot[]; totalScoopsServed: number; muted: boolean; tutorialSeen: boolean; levelServed: number; showPossibleMoves: boolean }
const integer = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0
function validBoard(value: unknown, count: number): value is Board {
  if (!Array.isArray(value) || value.length !== count + 2) return false
  const totals = Array(count).fill(0)
  for (const cone of value) {
    if (!Array.isArray(cone) || cone.length > CAPACITY) return false
    for (const flavor of cone) {
      if (!integer(flavor) || flavor >= count) return false
      totals[flavor]++
    }
  }
  return totals.every(total => total === CAPACITY)
}
export function freshSave(level = 1, previous?: Save): Save {
  const board = generateLevel(level).board
  return { version: 1, level, board, initialBoard: copyBoard(board), moves: 0, history: [], totalScoopsServed: previous?.totalScoopsServed ?? 0, muted: previous?.muted ?? false, tutorialSeen: previous?.tutorialSeen ?? false, levelServed: 0, showPossibleMoves: previous?.showPossibleMoves ?? true }
}
export function validateSave(data: unknown): Save | null {
  try {
    if (!data || typeof data !== 'object') return null
    const s = data as Save
    if (s.version !== 1 || !integer(s.level) || s.level < 1 || !integer(s.moves) || !integer(s.totalScoopsServed) || !integer(s.levelServed) || typeof s.muted !== 'boolean' || typeof s.tutorialSeen !== 'boolean' || (s.showPossibleMoves !== undefined && typeof s.showPossibleMoves !== 'boolean') || !Array.isArray(s.history)) return null
    if (!Array.isArray(s.initialBoard)) return null
    const count = s.initialBoard.length - 2
    if (count < 3 || count > 12) return null
    if (!validBoard(s.board, count) || !validBoard(s.initialBoard, count) || !s.history.every(item => item && integer(item.moves) && integer(item.levelServed) && integer(item.totalScoopsServed) && validBoard(item.board, count))) return null
    return { ...s, showPossibleMoves: s.showPossibleMoves ?? true }
  } catch { return null }
}
export function loadSave(): Save | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? validateSave(JSON.parse(raw) as unknown) : null
  } catch { return null }
}
export function storeSave(save: Save): boolean {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(save)); return true } catch { return false }
}