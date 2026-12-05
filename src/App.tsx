import { CSSProperties, PointerEvent as ReactPointerEvent, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { CAPACITY, canMove, copyBoard, difficulty, isCompleteCone, isDeadlocked, isWon, move, topRun } from './game/board'
import { freshSave, loadSave, Save, storeSave } from './game/storage'
import { FLAVORS } from './flavors'
import { Particles } from './particles'
import { sound } from './sound'
import { InstallChip } from './pwa/PwaProvider'
import { parseCode, type ParseResult } from './game/transfer'
import { BACKUP_KEY, TransferModal } from './transfer/TransferModal'

type IconName = 'sound' | 'mute' | 'undo' | 'restart' | 'sparkle' | 'home'
type Drag = {
  pointerId: number; button: HTMLButtonElement; from: number; startX: number; startY: number; x: number; y: number; validSource: boolean; rectsDirty: boolean
  sourceRects: DOMRect[]; coneRects: DOMRect[]; elements: HTMLElement[]; scoops: HTMLElement[]; utensil: HTMLElement | null
  positions: { x: number; y: number }[]; carrier: { x: number; y: number }; hover: number | null
  started: boolean; frame: number | null; reduced: boolean
}
type FlightSource = { elements: HTMLElement[]; rects: DOMRect[]; scooper: SVGElement | null; scooperRect?: DOMRect; aligned?: boolean }
function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  const paths: Record<IconName, JSX.Element> = {
    sound: <><path d="M4 9v6h4l5 4V5L8 9H4Z"/><path d="M17 9a5 5 0 0 1 0 6M19.5 6a9 9 0 0 1 0 12"/></>,
    mute: <><path d="M4 9v6h4l5 4V5L8 9H4Z"/><path d="m17 9 5 6m0-6-5 6"/></>,
    undo: <><path d="M9 7 4 12l5 5"/><path d="M5 12h9a6 6 0 0 1 6 6"/></>,
    restart: <><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></>,
    home: <><path d="m3 10 9-7 9 7"/><path d="M5 9v11h14V9M9 20v-6h6v6"/></>,
    sparkle: <><path d="m12 2 1.8 6.2L20 10l-6.2 1.8L12 18l-1.8-6.2L4 10l6.2-1.8L12 2ZM20 16l.8 2.2L23 19l-2.2.8L20 22l-.8-2.2L17 19l2.2-.8L20 16Z"/></>,
  }
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>
}

function Scoop({ flavor, className = '', style }: { flavor: number; className?: string; style?: CSSProperties }) {
  return <span className={`scoop flavor-${flavor} ${className}`} style={{ '--flavor': FLAVORS[flavor].color, ...style } as CSSProperties}>
    <svg className="scoop-illustration" viewBox="0 0 100 82" preserveAspectRatio="none" aria-hidden="true">
      <path className="scoop-shape" d="M 16 38 C 17 19 31 6 51 6 C 72 6 85 19 85 36 C 85 43 91 48 91 56 C 92 65 86 75 78 75 C 70 75 65 67 59 68 C 54 68 51 75 44 74 C 36 73 35 65 28 65 C 20 65 17 68 11 64 C 5 60 7 48 12 43 C 14 41 15 39 16 38 Z" />
      <path className="scoop-highlight" d="M 28 25 C 34 17 44 13 53 13" />
      <path className="scoop-highlight-small" d="M 18 48 C 16 51 17 54 20 55" />
      <path className="scoop-glint" d="M 43 55 C 47 58 51 58 55 56" />
    </svg><span className="topping" />
  </span>
}

function Cherry({ className, style }: { className: string; style?: CSSProperties }) {
  return <span className={className} style={style} aria-hidden="true"><svg className="cherry-art" viewBox="0 0 100 125">
    <path d="M50 62 C49 45 55 22 73 9" fill="none" stroke="#26191a" strokeWidth="10" strokeLinecap="round"/>
    <path d="M50 61 C50 43 56 23 73 10" fill="none" stroke="#be2942" strokeWidth="5" strokeLinecap="round"/>
    <path d="M50 57 C34 48 13 57 13 76 C13 97 29 112 50 113 C71 112 87 97 87 76 C87 57 66 48 50 57 Z" fill="#ed3151" stroke="#26191a" strokeWidth="8" strokeLinejoin="round"/>
    <path d="M25 72 C27 64 34 61 40 62" fill="none" stroke="#fff6eb" strokeWidth="7" strokeLinecap="round"/>
    <circle cx="23" cy="80" r="3" fill="#fff6eb"/>
  </svg></span>
}

function Scooper({ className = '' }: { className?: string }) {
  return <svg className={`scooper ${className}`} viewBox="0 0 160 46" preserveAspectRatio="none" aria-hidden="true">
    <path d="M102 20 L139 7 Q146 5 149 10 L151 14 Q152 18 146 20 L104 31 Z" fill="#dc8e72" stroke="#78483c" strokeWidth="2.5" strokeLinejoin="round"/>
    <path d="M110 23 L140 12" fill="none" stroke="#ffcfac" strokeWidth="3" strokeLinecap="round"/>
    <path className="scooper-bowl" d="M18 21 Q19 17 25 18 L102 18 Q109 18 109 23 Q106 38 88 39 L40 39 Q22 38 18 21 Z" fill="#c9d8d0" stroke="#6f8179" strokeWidth="2.5" strokeLinejoin="round"/>
    <path d="M25 23 Q43 28 98 23" fill="none" stroke="#fffdf2" strokeWidth="3" strokeLinecap="round"/>
  </svg>
}

const launchImport = (() => {
  const hash = window.location.hash
  if (!hash.startsWith('#import=')) return undefined
  history.replaceState(null, '', location.pathname + location.search)
  return parseCode(`${location.origin}${location.pathname}${hash}`)
})()

export default function App() {
  const [save, setSave] = useState<Save>(() => loadSave() ?? freshSave())
  const [playing, setPlaying] = useState(false)
  const [confirmNewGame, setConfirmNewGame] = useState(false)
  const [stuckCollapsed, setStuckCollapsed] = useState(false)
  const [selected, setSelected] = useState<number | null>(null)
  const [shaking, setShaking] = useState<number | null>(null)
  const shakeTimer = useRef<number | null>(null)
  const [hidden, setHidden] = useState<{ cone: number; from: number } | null>(null)
  const [dragView, setDragView] = useState<{ from: number; hover: number | null } | null>(null)
  const [returnHidden, setReturnHidden] = useState<{ cone: number; from: number } | null>(null)
  const [locked, setLocked] = useState(false)
  const [toast, setToast] = useState<{ flavor: number; fading: boolean } | null>(null)
  const toastTimers = useRef<number[]>([])
  const [showCredits, setShowCredits] = useState(false)
  const [showTransfer, setShowTransfer] = useState(launchImport !== undefined)
  const [transferInitial, setTransferInitial] = useState<ParseResult | undefined>(launchImport)
  const [announcement, setAnnouncement] = useState('')
  const [size, setSize] = useState({ columns: 5, scoop: 68 })
  const scooperTemplateRef = useRef<SVGSVGElement>(null)
  const boardRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const particles = useRef<Particles | null>(null)
  const timers = useRef<number[]>([])
  const clones = useRef<HTMLElement[]>([])
  const animationFrame = useRef<number | null>(null)
  const animationActive = useRef(false)
  const finishFlight = useRef<(() => void) | null>(null)
  const drag = useRef<Drag | null>(null)
  const suppressClick = useRef(false)
  const suppressTimer = useRef<number | null>(null)
  const dragCancel = useRef<(() => void) | null>(null)
  const returning = useRef<HTMLElement[]>([])
  const returningFinish = useRef<(() => void) | null>(null)
  const servingGeneration = useRef(0)
  const fadeDuration = 300
  const won = isWon(save.board)
  const deadlocked = !won && isDeadlocked(save.board)
  const schedule = useCallback((fn: () => void, delay: number) => { const id = window.setTimeout(() => { timers.current = timers.current.filter(timer => timer !== id); fn() }, delay); timers.current.push(id) }, [])
  const cleanup = useCallback(() => {
    const current = drag.current
    if (current) {
      if (current.frame !== null) cancelAnimationFrame(current.frame)
      if (current.button.hasPointerCapture(current.pointerId)) current.button.releasePointerCapture(current.pointerId)
      current.scoops.forEach(el => el.remove()); current.utensil?.remove(); drag.current = null
    }
    if (suppressTimer.current !== null) clearTimeout(suppressTimer.current)
    suppressTimer.current = null; suppressClick.current = false; setDragView(null); setReturnHidden(null)
    returning.current.forEach(el => el.remove()); returning.current = []; returningFinish.current = null
    timers.current.forEach(clearTimeout); timers.current = []; shakeTimer.current = null
    if (animationFrame.current !== null) cancelAnimationFrame(animationFrame.current)
    animationFrame.current = null
    clones.current.forEach(el => el.remove()); clones.current = []
    toastTimers.current.forEach(clearTimeout); toastTimers.current = []; servingGeneration.current++
    finishFlight.current = null; particles.current?.clear(); animationActive.current = false; setLocked(false); setHidden(null)
  }, [])
  const cancelServing = () => {
    toastTimers.current.forEach(clearTimeout); toastTimers.current = []; servingGeneration.current++
    setToast(null)
  }
  useEffect(() => { storeSave(save); sound.setMuted(save.muted) }, [save])
  useEffect(() => {
    const importHash = (hash = window.location.hash) => {
      if (!hash.startsWith('#import=')) return
      history.replaceState(null, '', location.pathname + location.search)
      cleanup(); setSelected(null); setShaking(null); setToast(null); setStuckCollapsed(false)
      setTransferInitial(parseCode(`${location.origin}${location.pathname}${hash}`))
      setShowCredits(false); setConfirmNewGame(false); setPlaying(false); setShowTransfer(true)
    }
    const onHashChange = () => importHash()
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [cleanup])
  useEffect(() => {
    if (!canvasRef.current) return
    const instance = new Particles(canvasRef.current); particles.current = instance
    window.addEventListener('resize', instance.resize)
    return () => { window.removeEventListener('resize', instance.resize); instance.clear(); particles.current = null; cleanup() }
  }, [cleanup])
  useEffect(() => {
    const cancel = () => dragCancel.current?.()
    const visibility = () => { if (document.hidden) cancel() }
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') cancel() }
    window.addEventListener('blur', cancel); document.addEventListener('visibilitychange', visibility); window.addEventListener('keydown', key)
    return () => { window.removeEventListener('blur', cancel); document.removeEventListener('visibilitychange', visibility); window.removeEventListener('keydown', key) }
  }, [])
  useLayoutEffect(() => {
    const element = boardRef.current
    if (!element) return
    const update = () => {
      const width = element.clientWidth - 16, height = element.clientHeight - 12, count = save.board.length
      // Let larger displays use their available counter space instead of stopping at phone-sized scoops.
      const maxScoop = window.innerWidth >= 700 && window.innerHeight >= 700 ? Math.min(128, window.innerWidth * .15) : 68
      let best = { columns: Math.min(count, 5), scoop: 34 }, bestScore = -Infinity
      for (let columns = 2; columns <= count; columns++) {
        const rows = Math.ceil(count / columns)
        if (rows > 3) continue
        const available = Math.min(maxScoop, (width - (columns - 1) * 8) / columns / 1.23, (height - (rows - 1) * 12) / rows / 3.27)
        const fits = available >= 30 && columns * 44 + (columns - 1) * 8 <= width
        const scoop = Math.max(30, available)
        const score = fits ? 1000 + scoop : available
        if (score > bestScore) { bestScore = score; best = { columns, scoop } }
      }
      if (drag.current) drag.current.rectsDirty = true
      setSize(best)
    }
    update()
    const observer = new ResizeObserver(update); observer.observe(element)
    window.addEventListener('resize', update)
    return () => { observer.disconnect(); window.removeEventListener('resize', update) }
  }, [save.board.length, playing])
  useLayoutEffect(() => { if (drag.current) cacheDragRects(drag.current) }, [size])

  const buttonAction = () => { sound.unlock(); sound.click() }
  const applyTransfer = (incoming: Save) => {
    try {
      const backup = JSON.stringify({ backedUpAt: Date.now(), save })
      localStorage.setItem(BACKUP_KEY, backup)
      if (localStorage.getItem(BACKUP_KEY) !== backup) return false
    } catch { return false }
    if (!storeSave(incoming)) return false
    cleanup(); setSelected(null); setShaking(null); setToast(null); setStuckCollapsed(false); setPlaying(false); setSave(incoming)
    setAnnouncement(`Progress imported. Level ${incoming.level} ready.`)
    return true
  }
  const startNewGame = () => {
    buttonAction(); cleanup(); setSelected(null); setShaking(null); setToast(null); setConfirmNewGame(false); setStuckCollapsed(false)
    setSave(s => ({ ...freshSave(), muted: s.muted, tutorialSeen: s.tutorialSeen, showPossibleMoves: s.showPossibleMoves }))
    setPlaying(true); setAnnouncement('New game started. Level 1.')
  }
  const mainMenu = () => {
    buttonAction(); cleanup(); setSelected(null); setShaking(null); setToast(null); setConfirmNewGame(false); setStuckCollapsed(false)
    setPlaying(false); setAnnouncement('Main menu. Your game is saved.')
  }
  const restart = () => {
    buttonAction(); cleanup(); setSelected(null); setToast(null); setStuckCollapsed(false)
    setSave(s => ({ ...s, board: copyBoard(s.initialBoard), moves: 0, history: [], totalScoopsServed: Math.max(0, s.totalScoopsServed - s.levelServed), levelServed: 0 }))
    setAnnouncement('Level restarted.')
  }
  const undo = () => {
    if (!save.history.length) return
    buttonAction(); cleanup(); setSelected(null); setToast(null); setStuckCollapsed(false)
    setSave(s => { const last = s.history[s.history.length - 1]; return { ...s, board: copyBoard(last.board), moves: last.moves, levelServed: last.levelServed, totalScoopsServed: last.totalScoopsServed, history: s.history.slice(0, -1) } })
    setAnnouncement('Move undone.')
  }
  const nextLevel = () => { buttonAction(); cleanup(); setSelected(null); setToast(null); setStuckCollapsed(false); setSave(s => freshSave(s.level + 1, s)); setAnnouncement(`Level ${save.level + 1} started.`) }
  const shakeInvalid = (index: number, message: string) => {
    sound.invalid()
    if (shakeTimer.current !== null) { clearTimeout(shakeTimer.current); timers.current = timers.current.filter(timer => timer !== shakeTimer.current) }
    setShaking(null)
    const id = window.setTimeout(() => { setShaking(index); const end = window.setTimeout(() => { setShaking(null); shakeTimer.current = null; timers.current = timers.current.filter(timer => timer !== end) }, 450); shakeTimer.current = end; timers.current.push(end); timers.current = timers.current.filter(timer => timer !== id) }, 0)
    shakeTimer.current = id; timers.current.push(id)
    setAnnouncement(message)
  }
  const showServed = (flavor: number) => {
    toastTimers.current.forEach(clearTimeout); toastTimers.current = []
    const generation = ++servingGeneration.current
    setToast({ flavor, fading: false })
    const fade = window.setTimeout(() => {
      if (generation === servingGeneration.current) setToast({ flavor, fading: true })
    }, 2000)
    const finish = window.setTimeout(() => {
      if (generation !== servingGeneration.current) return
      setToast(null); toastTimers.current = []
    }, 2000 + fadeDuration)
    toastTimers.current.push(fade, finish)
  }
  const fastFinishFlight = () => {
    if (returning.current.length) {
      returning.current.forEach(el => el.remove()); returning.current = []
      returningFinish.current?.(); returningFinish.current = null
    }
    if (animationActive.current) {
      const finish = finishFlight.current
      timers.current.forEach(clearTimeout); timers.current = []; shakeTimer.current = null; setShaking(null)
      if (animationFrame.current !== null) cancelAnimationFrame(animationFrame.current)
      animationFrame.current = null
      clones.current.forEach(el => el.remove()); clones.current = []
      finish?.()
    }
  }
  const revealReturning = () => {
    if (!returning.current.length) return
    returning.current.forEach(el => el.remove()); returning.current = []
    returningFinish.current?.(); returningFinish.current = null
  }
  const handleCone = (index: number) => {
    sound.unlock()
    fastFinishFlight()
    if (won || deadlocked) return
    if (selected === null) {
      if (!save.board[index].length || isCompleteCone(save.board[index])) { shakeInvalid(index, isCompleteCone(save.board[index]) ? 'This cone is complete.' : 'This cone is empty.'); return }
      setSelected(index); sound.pickup(); setAnnouncement(`Selected ${FLAVORS[save.board[index].at(-1)!].name} from cone ${index + 1}.`); return
    }
    if (selected === index) { setSelected(null); sound.click(); return }
    const next = move(save.board, selected, index)
    if (!next) {
      shakeInvalid(index, 'Those scoops cannot go there.'); return
    }
    performMove(selected, index)
  }
  const performMove = (from: number, index: number, carried?: FlightSource) => {
    const next = move(save.board, from, index)
    if (!next) return
    const flavor = save.board[from].at(-1)!, amount = next[index].length - save.board[index].length
    const sourceCone = document.querySelector<HTMLElement>(`[data-cone="${from}"]`)
    const sourceElements = carried?.elements ?? Array.from(sourceCone?.querySelectorAll<HTMLElement>('.scoop') ?? []).slice(-amount)
    // React may not have revealed the previous destination yet when a fast tap arrives.
    sourceElements.forEach(el => { el.style.visibility = 'visible' })
    const sourceRects = carried?.rects ?? sourceElements.map(el => el.getBoundingClientRect())
    const sourceShapeRect = sourceElements[0]?.querySelector<SVGPathElement>('.scoop-shape')?.getBoundingClientRect()
    const selectedScooper = carried?.scooper ?? sourceCone?.querySelector<SVGElement>('.selected-scooper')
    const scooperRect = carried?.scooperRect ?? selectedScooper?.getBoundingClientRect()
    const bowlRect = selectedScooper?.querySelector<SVGPathElement>('.scooper-bowl')?.getBoundingClientRect()
    const destination = document.querySelector<HTMLElement>(`[data-cone="${index}"]`)
    const oldTargetLength = save.board[index].length
    const completed = !isCompleteCone(save.board[index]) && isCompleteCone(next[index])
    if (toast) cancelServing()
    const victory = isWon(next)
    const stuck = !victory && isDeadlocked(next)
    const served = completed ? 4 : 0
    setSave(s => ({ ...s, board: next, moves: s.moves + 1, history: [...s.history, { board: copyBoard(s.board), moves: s.moves, levelServed: s.levelServed, totalScoopsServed: s.totalScoopsServed }], tutorialSeen: true, levelServed: s.levelServed + served, totalScoopsServed: s.totalScoopsServed + served }))
    setSelected(null)
    setAnnouncement(`Moved ${amount} ${FLAVORS[flavor].name} scoop${amount === 1 ? '' : 's'} to cone ${index + 1}.`)
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    const animate = !reduced && !!HTMLElement.prototype.animate && !!destination && !!selectedScooper && !!scooperRect && sourceRects.length === amount
    let lastLanding = 0
    const finish = () => {
      finishFlight.current = null; animationActive.current = false; setLocked(false); setHidden(null)
      if (completed) {
        sound.complete(); showServed(flavor)
        const rect = destination?.getBoundingClientRect()
        if (rect) particles.current?.burst(rect.left + rect.width / 2, rect.top + rect.height / 3, FLAVORS[flavor].color)
      }
      if (victory) { sound.win(); particles.current?.burst(innerWidth / 2, innerHeight * .38, '#ff7bac', true); setAnnouncement(`Level ${save.level} cleared!`) }
    }
    if (!animate) { for (let i = 0; i < amount; i++) schedule(() => sound.plop(i), i * 55); finish(); return }
    finishFlight.current = finish; animationActive.current = true; setLocked(victory || stuck); setHidden({ cone: index, from: oldTargetLength })
    animationFrame.current = requestAnimationFrame(() => {
      animationFrame.current = null
      const targets = Array.from(destination!.querySelectorAll<HTMLElement>('.scoop')).slice(oldTargetLength)
      const targetRects = targets.map(target => target.getBoundingClientRect())
      if (selectedScooper && scooperRect && sourceRects[0] && targetRects[0]) {
        const utensil = document.createElement('span')
        utensil.className = 'flying-scooper'
        utensil.style.left = `${scooperRect.left}px`; utensil.style.top = `${scooperRect.top}px`
        utensil.style.width = `${scooperRect.width}px`; utensil.style.height = `${scooperRect.height}px`
        utensil.appendChild(selectedScooper.cloneNode(true)); document.body.appendChild(utensil); clones.current.push(utensil)
        const dx = targetRects[0].left - sourceRects[0].left, dy = targetRects[0].top - sourceRects[0].top
        if (!carried?.aligned && bowlRect && sourceShapeRect) {
          utensil.style.left = `${scooperRect.left + sourceShapeRect.left + sourceShapeRect.width / 2 - (bowlRect.left + bowlRect.width / 2)}px`
          utensil.style.top = `${scooperRect.top + sourceShapeRect.bottom - bowlRect.top}px`
        }
        if (carried) utensil.style.transformOrigin = `${sourceRects[0].left + sourceRects[0].width / 2 - scooperRect.left}px ${sourceRects[0].top + sourceRects[0].height / 2 - scooperRect.top}px`
        utensil.animate(carried
          ? [{ transform: 'translate(0, 0) scale(1)' }, { transform: `translate(${dx / 2}px, ${dy / 2 - 45}px) scale(1.08)`, offset: .5 }, { transform: `translate(${dx}px, ${dy}px) scale(1)` }]
          : [{ transform: 'translate(0, 0)' }, { transform: `translate(${dx / 2}px, ${dy / 2 - 45}px)`, offset: .5 }, { transform: `translate(${dx}px, ${dy}px)` }], { duration: 330, easing: 'ease-in-out', fill: 'forwards' })
        schedule(() => utensil.remove(), 350)
      }
      sourceRects.forEach((rect, i) => {
        const targetElement = targets[i]
        const target = targetElement?.getBoundingClientRect()
        if (!target || !targetElement) return
        const clone = sourceElements[i].cloneNode(true) as HTMLElement; clone.className = `scoop flying-scoop flavor-${flavor}`; clone.style.setProperty('--flavor', FLAVORS[flavor].color); clone.style.setProperty('--scoop-size', `${rect.width}px`)
        clone.style.left = `${rect.left}px`; clone.style.top = `${rect.top}px`; clone.style.bottom = 'auto'; clone.style.width = `${rect.width}px`; clone.style.height = `${rect.height}px`; clone.style.visibility = 'visible'; clone.style.zIndex = `${30 + i}`
        document.body.appendChild(clone); clones.current.push(clone)
        const dx = target.left - rect.left, dy = target.top - rect.top
        clone.animate([{ transform: 'translate(0, 0) scale(1)' }, { transform: `translate(${dx / 2}px, ${dy / 2 - 45}px) scale(1.08)`, offset: .5 }, { transform: `translate(${dx}px, ${dy}px) scale(1)` }], { duration: 330, delay: i * 55, easing: 'ease-in-out', fill: 'forwards' })
        schedule(() => { clone.remove(); targetElement.style.visibility = 'visible'; targetElement.classList.add('landed'); sound.plop(i); if (!completed || i !== amount - 1) particles.current?.burst(target.left + target.width / 2, target.top + target.height / 2, FLAVORS[flavor].color); lastLanding = performance.now(); navigator.vibrate?.(8) }, 330 + i * 55)
      })
      const finishAfterLanding = () => {
        const remaining = 20 - (performance.now() - lastLanding)
        if (lastLanding && remaining > 0) { schedule(finishAfterLanding, remaining); return }
        finish()
      }
      schedule(finishAfterLanding, 350 + (amount - 1) * 55)
    })
  }

  const cacheDragRects = (current: Drag) => {
    const source = document.querySelector<HTMLElement>(`[data-cone="${current.from}"]`)
    if (source && current.elements.length) current.elements = Array.from(source.querySelectorAll<HTMLElement>('.scoop:not(.ghost-scoop)')).slice(-current.elements.length)
    current.coneRects = Array.from(document.querySelectorAll<HTMLElement>('[data-cone]')).map(cone => cone.getBoundingClientRect())
    current.rectsDirty = false
    // Hidden scoops retain their layout. Temporarily remove the selection transform
    // when measuring a source which was already selected at pointerdown.
    current.sourceRects = current.elements.map(el => {
      const selected = el.classList.contains('lifted')
      if (selected) el.classList.remove('lifted')
      const rect = el.getBoundingClientRect()
      if (selected) el.classList.add('lifted')
      return rect
    })
  }

  const suppressDragClick = () => {
    suppressClick.current = true
    if (suppressTimer.current !== null) clearTimeout(suppressTimer.current)
    suppressTimer.current = window.setTimeout(() => { suppressClick.current = false; suppressTimer.current = null }, 350)
  }
  const releaseDrag = (current: Drag) => {
    if (current.frame !== null) cancelAnimationFrame(current.frame)
    current.frame = null; drag.current = null
    if (current.button.hasPointerCapture(current.pointerId)) current.button.releasePointerCapture(current.pointerId)
    setDragView(null)
  }
  const springBack = (current: Drag, elements = current.scoops, rects = current.sourceRects, onFinish?: () => void) => {
    const all = [...elements, ...(current.utensil && elements === current.scoops ? [current.utensil] : [])]
    if (current.reduced || !HTMLElement.prototype.animate) {
      all.forEach(el => el.remove()); onFinish?.(); return
    }
    returning.current.push(...all)
    if (onFinish) returningFinish.current = onFinish
    const bottomRect = elements[0]?.getBoundingClientRect()
    all.forEach((el, i) => {
      const rect = el.getBoundingClientRect()
      const target = rects[Math.min(i, rects.length - 1)]
      if (!target) { el.remove(); return }
      const dx = target.left - rect.left, dy = target.top - rect.top
      // The utensil shares the bottom scoop's displacement.
      const tx = el === current.utensil && bottomRect ? rects[0].left - bottomRect.left : dx
      const ty = el === current.utensil && bottomRect ? rects[0].top - bottomRect.top : dy
      const transform = getComputedStyle(el).transform
      el.style.willChange = 'auto'
      const delay = el === current.utensil ? (elements.length - 1) * 30 : (elements.length - 1 - i) * 30
      el.animate([{ transform }, { transform: `translate(${tx}px, ${ty}px) ${transform === 'none' ? '' : transform} scale(.9434)` }], { duration: 300, delay, easing: 'cubic-bezier(.22, 1.4, .36, 1)', fill: 'forwards' })
    })
    schedule(() => { if (!all.some(el => returning.current.includes(el))) return; all.forEach(el => el.remove()); returning.current = returning.current.filter(el => !all.includes(el)); if (returningFinish.current === onFinish) returningFinish.current = null; onFinish?.() }, 300 + Math.max(0, elements.length - 1) * 30)
  }
  const cancelDrag = () => {
    const current = drag.current
    if (!current) return
    releaseDrag(current)
    if (!current.started) return
    if (!current.validSource) { suppressDragClick(); return }
    suppressDragClick(); setAnnouncement('Drag cancelled.')
    springBack(current, current.scoops, current.sourceRects, () => setHidden(null))
  }
  dragCancel.current = cancelDrag

  const hoverAt = (current: Drag) => current.coneRects.findIndex(rect => current.x >= rect.left && current.x <= rect.right && current.y >= rect.top && current.y <= rect.bottom)
  const dragFrame = (current: Drag) => {
    if (drag.current !== current || !current.started) return
    const dx = current.x - current.startX, dy = current.y - current.startY
    const previousX = current.carrier.x
    const factor = current.reduced ? 1 : .25
    current.carrier.x += (dx - current.carrier.x) * factor; current.carrier.y += (dy - current.carrier.y) * factor
    const tilt = current.reduced ? 0 : Math.max(-7, Math.min(7, (current.carrier.x - previousX) * .5))
    current.scoops.forEach((el, i) => {
      const position = current.positions[i], follow = current.reduced ? 1 : [.35, .28, .22, .18][Math.min(i, 3)]
      position.x += (current.carrier.x - position.x) * follow; position.y += (current.carrier.y - position.y) * follow
      el.style.transform = `translate(${position.x}px, ${position.y}px) rotate(${tilt}deg) scale(1.06)`
    })
    if (current.utensil) current.utensil.style.transform = `translate(${current.positions[0].x}px, ${current.positions[0].y}px) rotate(${tilt}deg) scale(1.06)`
    const hit = hoverAt(current), hover = hit >= 0 && canMove(save.board, current.from, hit) ? hit : null
    if (hover !== current.hover) { current.hover = hover; setDragView({ from: current.from, hover }) }
    current.frame = requestAnimationFrame(() => dragFrame(current))
  }
  const startDrag = (current: Drag) => {
    fastFinishFlight()
    if (won || deadlocked) { releaseDrag(current); return }
    current.started = true; setSelected(null)
    cacheDragRects(current)
    const flavor = save.board[current.from].at(-1)!
    current.scoops = current.elements.map((element, i) => {
      const rect = current.sourceRects[i], clone = element.cloneNode(true) as HTMLElement
      clone.className = `scoop flying-scoop drag-scoop flavor-${flavor}`
      clone.style.cssText = `--flavor:${FLAVORS[flavor].color};--scoop-size:${rect.width}px;left:${rect.left}px;top:${rect.top}px;bottom:auto;width:${rect.width}px;height:${rect.height}px;visibility:visible;z-index:${51 + i}`
      document.body.appendChild(clone); return clone
    })
    const first = current.sourceRects[0]
    const utensil = document.createElement('span')
    utensil.className = 'flying-scooper drag-utensil'
    const utensilWidth = first.width * 1.7, utensilHeight = first.width * .55
    // Measure the untransformed clone rather than a source scoop that may still
    // be mid-selection animation. Both pieces rotate and scale about this same
    // viewport point, so the bowl remains attached as the stack tilts.
    const shape = current.scoops[0].querySelector<SVGPathElement>('.scoop-shape')?.getBoundingClientRect()
    const shapeCenter = shape ? shape.left + shape.width / 2 : first.left + first.width / 2
    const shapeBottom = shape?.bottom ?? first.bottom
    utensil.style.cssText = `left:${shapeCenter - utensilWidth * (63.5 / 160)}px;top:${shapeBottom - utensilHeight * (17 / 46)}px;width:${utensilWidth}px;height:${utensilHeight}px;z-index:50`
    // Reuse the same SVG artwork as tap selection without mounting a second React tree.
    const template = scooperTemplateRef.current?.firstElementChild
    if (template) { const artwork = template.cloneNode(true) as SVGElement; artwork.classList.remove('selected-scooper'); utensil.appendChild(artwork) }
    document.body.appendChild(utensil); current.utensil = utensil
    // The scooper has a wider CSS box than the scoop, so give both the same
    // transform origin in viewport coordinates before the first animation frame.
    const utensilBox = utensil.getBoundingClientRect()
    utensil.style.transformOrigin = `${first.left + first.width / 2 - utensilBox.left}px ${first.top + first.height / 2 - utensilBox.top}px`
    setHidden({ cone: current.from, from: save.board[current.from].length - current.scoops.length })
    setDragView({ from: current.from, hover: null }); sound.unlock(); sound.pickup(); navigator.vibrate?.(5)
    setAnnouncement(`Picked up ${current.scoops.length} ${FLAVORS[flavor].name} scoop${current.scoops.length === 1 ? '' : 's'}.`)
    current.frame = requestAnimationFrame(() => dragFrame(current))
  }
  const pointerDown = (event: ReactPointerEvent<HTMLButtonElement>, index: number) => {
    if (!event.isPrimary || event.button !== 0 || drag.current) return
    if ((won || deadlocked) && !animationActive.current) return
    revealReturning()
    const cone = save.board[index]
    const validSource = !!cone.length && !isCompleteCone(cone)
    const elements = validSource ? Array.from(event.currentTarget.querySelectorAll<HTMLElement>('.scoop')).slice(-topRun(cone)) : []
    const current: Drag = { pointerId: event.pointerId, button: event.currentTarget, from: index, startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY, validSource, rectsDirty: false, sourceRects: [], coneRects: [], elements, scoops: [], utensil: null, positions: elements.map(() => ({ x: 0, y: 0 })), carrier: { x: 0, y: 0 }, hover: null, started: false, frame: null, reduced: matchMedia('(prefers-reduced-motion: reduce)').matches }
    cacheDragRects(current); drag.current = current; event.currentTarget.setPointerCapture(event.pointerId)
  }
  const pointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const current = drag.current
    if (!event.isPrimary || !current || current.pointerId !== event.pointerId) return
    current.x = event.clientX; current.y = event.clientY
    if (!current.started && Math.hypot(current.x - current.startX, current.y - current.startY) > 7) {
      if (current.validSource) startDrag(current)
      else { current.started = true; suppressDragClick(); fastFinishFlight(); sound.unlock(); shakeInvalid(current.from, isCompleteCone(save.board[current.from]) ? 'This cone is complete.' : 'This cone is empty.') }
    }
  }
  const pointerUp = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const current = drag.current
    if (!event.isPrimary || !current || current.pointerId !== event.pointerId) return
    if (current.rectsDirty) cacheDragRects(current)
    current.x = event.clientX; current.y = event.clientY
    if (!current.started) { releaseDrag(current); return }
    if (!current.validSource) { releaseDrag(current); suppressDragClick(); return }
    const hit = hoverAt(current)
    releaseDrag(current); suppressDragClick()
    if (hit < 0 || hit === current.from || !canMove(save.board, current.from, hit)) {
      if (hit >= 0 && hit !== current.from) shakeInvalid(hit, 'Those scoops cannot go there.')
      else setAnnouncement('Drag cancelled.')
      springBack(current, current.scoops, current.sourceRects, () => setHidden(null)); return
    }
    const amount = Math.min(current.scoops.length, CAPACITY - save.board[hit].length)
    // The topmost scoops move; lower scoops in a partial run return to their original slots.
    const remainder = current.scoops.length - amount
    const moving = current.scoops.slice(remainder)
    const rects = moving.map(el => el.getBoundingClientRect())
    const originalScooperRect = current.utensil?.getBoundingClientRect()
    const bowl = current.utensil?.querySelector<SVGPathElement>('.scooper-bowl')?.getBoundingClientRect()
    const shape = moving[0].querySelector<SVGPathElement>('.scoop-shape')?.getBoundingClientRect()
    const scooperRect = originalScooperRect && new DOMRect(originalScooperRect.left + (shape && bowl ? shape.left + shape.width / 2 - bowl.left - bowl.width / 2 : 0), originalScooperRect.top + (shape && bowl ? shape.bottom - bowl.top : 0), originalScooperRect.width, originalScooperRect.height)
    const scooper = current.utensil?.querySelector<SVGElement>('svg') ?? null
    const flightScooper = scooper?.cloneNode(true) as SVGElement | undefined
    if (remainder && !current.reduced) {
      setReturnHidden({ cone: current.from, from: save.board[current.from].length - current.scoops.length })
      springBack(current, current.scoops.slice(0, remainder), current.sourceRects.slice(0, remainder), () => setReturnHidden(null))
    } else if (remainder) current.scoops.slice(0, remainder).forEach(el => el.remove())
    moving.forEach(el => el.remove()); current.utensil?.remove()
    setHidden(null)
    performMove(current.from, hit, { elements: moving, rects, scooper: flightScooper ?? null, scooperRect, aligned: true })
  }

  return <main className="app-shell">
    <div className="awning" aria-hidden="true"/>
    <header className={`header ${playing ? 'game-header' : ''}`}>
      <div className="brand"><div className="brand-icon"><span>🍦</span></div><div><div className="brand-title">scoop<span>sort</span><b> .</b></div><div className="brand-subtitle">A LITTLE SCOOP OF HAPPINESS</div></div></div>
      {playing && <div className="hud"><div className="hud-level"><span className="hud-icon">✦</span><div><small>NOW SCOOPING</small><strong>Level {save.level}</strong></div></div><div className="hud-divider"/><div className="hud-stat"><small>DIFFICULTY</small><span className="difficulty"><span>●</span> {difficulty(save.initialBoard.length - 2)}</span></div><div className="hud-divider"/><div className="hud-stat moves-stat"><small>MOVES</small><strong>{save.moves.toString().padStart(2, '0')}</strong></div></div>}
      <div className="header-actions"><InstallChip /><button className="sound-button" onClick={() => { buttonAction(); setSave(s => ({ ...s, muted: !s.muted })) }} aria-label={`Sound ${save.muted ? 'off' : 'on'}. Toggle sound.`} title={`Sound ${save.muted ? 'off' : 'on'}`}><Icon name={save.muted ? 'mute' : 'sound'} /><span>{save.muted ? 'OFF' : 'ON'}</span></button></div>
    </header>
    {!playing ? <section className="menu-panel" aria-label="Welcome to Scoop Sort">
      <div className="menu-kicker">✦ &nbsp; WELCOME TO THE SCOOP SHOP &nbsp; ✦</div><div className="shop-sign" aria-hidden="true"><span>FRESHLY SCOOPED</span><strong>OPEN DAILY</strong><span>✦ &nbsp; MADE WITH JOY &nbsp; ✦</span></div>
      <div className="menu-art" aria-hidden="true"><span className="menu-sparkle menu-sparkle-one">✦</span><span className="menu-sparkle menu-sparkle-two">✧</span><span className="menu-sparkle menu-sparkle-three"><Icon name="sparkle" size={26}/></span><div className="menu-cone"><span className="menu-waffle"/><Scoop flavor={2} className="menu-scoop menu-scoop-bottom"/><Scoop flavor={3} className="menu-scoop menu-scoop-middle"/><Scoop flavor={0} className="menu-scoop menu-scoop-top"/><Cherry className="menu-cherry"/></div></div>
      <div className="menu-copy"><span className="menu-pill">YOUR HAPPY LITTLE PUZZLE</span><h1>A little scoop<br/>of <em>happiness.</em></h1><p>Sort the scoops, make perfect cones, and enjoy a little moment just for you.</p></div>
      <div className="menu-actions"><button className="primary-button menu-play" onClick={() => { buttonAction(); setPlaying(true); setAnnouncement(`Level ${save.level} ready.`) }}>Continue <span>→</span></button><button className="menu-new-game" onClick={() => { if (save.moves > 0 || save.level > 1 || won) { buttonAction(); setConfirmNewGame(true) } else startNewGame() }}>New Game</button></div>
      <div className="menu-how"><div>Pick a cone</div><b>→</b><div>Match scoops</div><b>→</b><div>Make a cone!</div></div><div className="menu-utilities"><button className="credits-toggle" onClick={() => { buttonAction(); setShowCredits(true) }}>Sound credits</button><button className="credits-toggle" onClick={() => { buttonAction(); setTransferInitial(undefined); setShowTransfer(true) }}>Transfer progress</button></div>
    </section> : <section className="game-panel" aria-label="Scoop Sort game">
      <div className="panel-top"><div><div className="eyebrow"><span className="eyebrow-star">✦</span> THE SCOOP SHOP <span className="eyebrow-star">✦</span></div><h1>Let’s get <em>sorting!</em></h1><p className="intro">Step up to the counter and serve something sweet.</p></div><div className="counter-stamp" aria-hidden="true"><span>FRESH</span><strong>✦</strong><span>SCOOPS</span></div></div>
      <div className="board-heading"><div><span className="heading-sparkle">✦</span> YOUR CONES <span className="heading-sparkle">✦</span></div><span>Sort scoops by flavour</span></div>
      {deadlocked && stuckCollapsed && !locked && <button className="stuck-notice" onClick={() => { buttonAction(); setStuckCollapsed(false) }} aria-label="Show no moves left options">No moves left · Show options</button>}
      <div className="served-slot" aria-live="polite">{toast && <div className={`toast served-toast ${toast.fading ? 'toast-fading' : ''}`} role="status"><span className="served-icon" aria-hidden="true"><Scoop flavor={toast.flavor}/></span><span>{FLAVORS[toast.flavor].name} served!</span></div>}</div>
      <div className="board-area" ref={boardRef} onScroll={() => { if (drag.current) drag.current.rectsDirty = true }}>
        <div className="cone-grid" style={{ '--columns': size.columns, '--scoop-size': `${size.scoop}px` } as CSSProperties}>
          {save.board.map((cone, index) => {
            const run = selected === index ? topRun(cone) : 0
            const valid = dragView ? canMove(save.board, dragView.from, index) : save.showPossibleMoves && selected !== null && canMove(save.board, selected, index)
            const ghostCount = dragView?.hover === index ? Math.min(topRun(save.board[dragView.from]), CAPACITY - cone.length) : 0
            return <button key={index} data-cone={index} draggable={false} className={`cone-button ${selected === index ? 'selected' : ''} ${valid ? 'valid-target' : ''} ${dragView?.hover === index ? 'drop-hover' : ''} ${shaking === index ? 'shake' : ''}`} onPointerDown={event => pointerDown(event, index)} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={event => { if (drag.current?.pointerId === event.pointerId) cancelDrag() }} onLostPointerCapture={event => { if (drag.current?.pointerId === event.pointerId) cancelDrag() }} onContextMenu={event => event.preventDefault()} onClick={event => { if (event.detail !== 0 && (suppressClick.current || drag.current?.started)) { suppressClick.current = false; if (suppressTimer.current !== null) clearTimeout(suppressTimer.current); suppressTimer.current = null; return } handleCone(index) }} aria-label={`Cone ${index + 1}: ${cone.length ? cone.map(f => FLAVORS[f].name).join(', ') + ', bottom to top' : 'empty'}${selected === index ? ', selected' : ''}`}>
              <span className="cone-art"><span className="waffle"/><span className="cone-rim" aria-hidden="true"><span className="cone-opening"/></span>
                {cone.map((flavor, scoopIndex) => <Scoop key={scoopIndex} flavor={flavor} className={`${scoopIndex === cone.length - 1 ? 'top-scoop' : ''} ${scoopIndex >= cone.length - run ? 'lifted' : ''}`} style={{ bottom: `calc(var(--scoop-size) * ${.92 + scoopIndex * .42})`, zIndex: 5 + scoopIndex * 2, visibility: (hidden?.cone === index && scoopIndex >= hidden.from) || (returnHidden?.cone === index && scoopIndex >= returnHidden.from) ? 'hidden' : 'visible' }} />)}
                {dragView && Array.from({ length: ghostCount }, (_, i) => <Scoop key={`ghost-${i}`} flavor={save.board[dragView.from].at(-1)!} className="ghost-scoop" style={{ bottom: `calc(var(--scoop-size) * ${.92 + (cone.length + i) * .42})`, zIndex: 5 + (cone.length + i) * 2 }} />)}
                {selected === index && <span className="scooper-holder" style={{ bottom: `calc(var(--scoop-size) * ${.92 + (cone.length - run) * .42 - .26})`, zIndex: 4 + (cone.length - run) * 2 }}><Scooper className="selected-scooper" /></span>}
                {isCompleteCone(cone) && hidden?.cone !== index && <Cherry className="cherry" style={{ bottom: `calc(var(--scoop-size) * ${.92 + 3 * .42 + .59})`, zIndex: 20 }} />}
              </span>
            </button>
          })}
        </div>
      </div>
      <div className="bottom-area">
        <label className="move-hints-toggle"><input type="checkbox" checked={save.showPossibleMoves} onChange={event => { const checked = event.currentTarget.checked; sound.unlock(); sound.click(); setSave(s => ({ ...s, showPossibleMoves: checked })) }} /> <span>Show possible moves</span></label>
        <div className="hint"><span className="hint-bulb">✧</span><span>{!save.tutorialSeen ? <>Tap a cone to scoop <b>→</b> tap another to serve matching flavours</> : <>Behind the counter: <b>match flavours</b> to make a perfect cone!</>}</span></div>
        <div className="controls"><button className="control-button" disabled={!save.history.length} onClick={undo}><Icon name="undo"/> Undo</button><button className="control-button" onClick={() => restart()}><Icon name="restart"/> Restart</button><button className="control-button" onClick={mainMenu}><Icon name="home"/> <span>Main Menu</span></button></div>
      </div>
    </section>}
    {playing && (won || (deadlocked && !stuckCollapsed)) && !locked && <div className="overlay"><div className="modal" role="dialog" aria-modal="true" aria-labelledby="level-dialog-title"><div className="modal-decoration">{won ? '🍨' : '🍦'}</div><div className="eyebrow">{won ? 'SWEET SUCCESS' : 'A LITTLE STUCK?'}</div><h2 id="level-dialog-title">{won ? `Level ${save.level} cleared!` : 'No moves left'}</h2><p>{won ? 'You made every scoop look so good.' : 'No worries! Undo a move or give this level another go.'}</p>{won && <div className="modal-stats"><div><strong>{save.moves}</strong><span>MOVES</span></div><div><strong>{save.levelServed}</strong><span>SCOOPS THIS LEVEL</span></div><div><strong>{save.totalScoopsServed}</strong><span>TOTAL SERVED</span></div></div>}<button className="primary-button" onClick={won ? nextLevel : undo} disabled={!won && !save.history.length}>{won ? 'Next Level' : 'Undo move'} <span>→</span></button><div className="modal-links"><button className="primary-button" onClick={() => restart()}>{won ? 'Replay this level' : 'Restart level'}</button><button className="primary-button" onClick={mainMenu}>Main Menu</button></div>{deadlocked && <button className="secondary-button" onClick={() => { buttonAction(); setStuckCollapsed(true); setAnnouncement('No moves left. Board visible; use Undo or Restart to continue.') }}>View board</button>}</div></div>}
    {!playing && confirmNewGame && <div className="overlay"><div className="modal" role="dialog" aria-modal="true" aria-labelledby="new-game-title"><div className="modal-decoration">🍦</div><div className="eyebrow">A FRESH START</div><h2 id="new-game-title">Start a new game?</h2><p>Your current level and scoops served will be reset. Your sound and move hint settings will stay the same.</p><button className="primary-button" onClick={startNewGame}>Start New Game <span>→</span></button><button className="secondary-button" onClick={() => { buttonAction(); setConfirmNewGame(false) }}>Keep my game</button></div></div>}
    {!playing && showCredits && <div className="overlay"><div className="modal credits-modal" role="dialog" aria-modal="true" aria-labelledby="credits-title"><h2 id="credits-title">Sound credits</h2><p>Sound effects are adapted from the following recordings:</p><ul><li><a href="https://freesound.org/people/Debsound/sounds/320549/" target="_blank" rel="noreferrer">“Pop 19.wav” by Debsound</a> · <a href="https://creativecommons.org/licenses/by-nc/4.0/" target="_blank" rel="noreferrer">CC BY-NC 4.0</a></li><li><a href="https://freesound.org/people/heyheytheree/sounds/871919/" target="_blank" rel="noreferrer">“Error buzz” by heyheytheree</a> · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a></li><li><a href="https://freesound.org/people/edschaefer/sounds/341868/" target="_blank" rel="noreferrer">“plop.wav” by edschaefer</a> · CC0</li><li>Interface click by <a href="https://kenney.nl/assets/interface-sounds" target="_blank" rel="noreferrer">Kenney</a> · CC0</li></ul><p>All recordings were transcoded to mono MP3; pickup and error sounds were amplified and limited. Debsound’s recording is used with separate commercial permission, as stated by the project owner.</p><button className="primary-button" onClick={() => { buttonAction(); setShowCredits(false) }}>Close</button></div></div>}
    {!playing && showTransfer && <TransferModal save={save} initial={transferInitial} onClose={() => { setShowTransfer(false); setTransferInitial(undefined) }} onApply={applyTransfer} onClick={buttonAction} onInvalid={() => { sound.unlock(); sound.invalid() }} />}
    <svg ref={scooperTemplateRef} aria-hidden="true" style={{ display: 'none' }}><Scooper /></svg>
    <canvas ref={canvasRef} className="particle-canvas" aria-hidden="true"/><div className="sr-only" aria-live="polite">{announcement}</div>
  </main>
}