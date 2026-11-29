import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import './pwa.css'

const UI_KEY = 'scoop-sort-pwa-ui-v1'
const PENDING_UPDATE_KEY = 'scoop-sort-pwa-pending-update-v1'
type UiPreferences = { installDismissed: boolean; iosDismissed: boolean }
interface InstallPromptEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}
type PwaControls = { installPrompt: InstallPromptEvent | null; dismissInstall: () => void; install: () => void }
const Context = createContext<PwaControls | null>(null)

function readPreferences(): UiPreferences {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(UI_KEY) ?? '{}')
    if (!parsed || typeof parsed !== 'object') return { installDismissed: false, iosDismissed: false }
    const data = parsed as Partial<UiPreferences>
    return { installDismissed: data.installDismissed === true, iosDismissed: data.iosDismissed === true }
  } catch { return { installDismissed: false, iosDismissed: false } }
}
function isStandalone() {
  return matchMedia('(display-mode: standalone)').matches || ('standalone' in navigator && navigator.standalone === true)
}
function isIosSafari() {
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  return ios && /Safari/.test(navigator.userAgent) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(navigator.userAgent)
}
function hasPendingUpdate() {
  try { return sessionStorage.getItem(PENDING_UPDATE_KEY) === '1' } catch { return false }
}

export function PwaProvider({ children }: { children: ReactNode }) {
  const [preferences, setPreferences] = useState(readPreferences)
  const [prompt, setPrompt] = useState<InstallPromptEvent | null>(null)
  const [standalone, setStandalone] = useState(isStandalone)
  const [iosHint, setIosHint] = useState(() => isIosSafari() && !isStandalone() && !readPreferences().iosDismissed)
  const [updateReady, setUpdateReady] = useState(hasPendingUpdate)
  const { needRefresh: [needRefresh], updateServiceWorker } = useRegisterSW({ onNeedRefresh() { setUpdateReady(true) } })
  useEffect(() => { if (hasPendingUpdate()) setUpdateReady(true) }, [])
  useEffect(() => {
    if (!updateReady && !needRefresh && !iosHint) return
    const observer = new MutationObserver(records => {
      const changed = records.some(record => [...record.addedNodes, ...record.removedNodes].some(node => node instanceof Element && (node.matches('.overlay') || !!node.querySelector('.overlay'))))
      if (changed) window.dispatchEvent(new Event('resize'))
    })
    observer.observe(document.body, { childList: true, subtree: true })
    window.dispatchEvent(new Event('resize'))
    return () => observer.disconnect()
  }, [updateReady, needRefresh, iosHint])

  const persist = useCallback((next: UiPreferences) => {
    setPreferences(next)
    try { localStorage.setItem(UI_KEY, JSON.stringify(next)) } catch { /* Installation remains optional when storage is unavailable. */ }
  }, [])
  useEffect(() => {
    const onPrompt = (event: Event) => { event.preventDefault(); setPrompt(event as InstallPromptEvent) }
    const onInstalled = () => { setPrompt(null); setStandalone(true); setIosHint(false) }
    const onUpdate = () => { try { sessionStorage.removeItem(PENDING_UPDATE_KEY) } catch { /* Updates remain usable without session storage. */ } setUpdateReady(true) }
    const displayMode = matchMedia('(display-mode: standalone)')
    const onDisplayModeChange = () => { const active = isStandalone(); setStandalone(active); if (active) setIosHint(false) }
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    window.addEventListener('scoop-sort-update-ready', onUpdate)
    displayMode.addEventListener('change', onDisplayModeChange)
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
      window.removeEventListener('scoop-sort-update-ready', onUpdate)
      displayMode.removeEventListener('change', onDisplayModeChange)
    }
  }, [])
  const dismissInstall = () => { setPrompt(null); persist({ ...preferences, installDismissed: true }) }
  const install = () => {
    if (!prompt) return
    const current = prompt
    setPrompt(null)
    void current.prompt().then(() => current.userChoice).then(choice => {
      if (choice.outcome === 'dismissed') persist({ ...preferences, installDismissed: true })
    }).catch(() => { /* Browsers can reject prompts that are no longer valid. */ })
  }
  const refresh = () => {
    try { sessionStorage.removeItem(PENDING_UPDATE_KEY) } catch { /* Reload still works without session storage. */ }
    void updateServiceWorker(true).catch(() => {}).finally(() => window.location.reload())
  }

  return <Context.Provider value={{ installPrompt: !standalone && !preferences.installDismissed ? prompt : null, dismissInstall, install }}>
    {children}
    {iosHint && !standalone && <div className="pwa-ios-hint" role="status"><span>Share → Add to Home Screen to install</span><button type="button" aria-label="Dismiss install hint" onClick={() => { setIosHint(false); persist({ ...preferences, iosDismissed: true }) }}>×</button></div>}
    {(updateReady || needRefresh) && <button className="pwa-update" type="button" onClick={refresh}>🍨 Fresh scoops ready — tap to update</button>}
  </Context.Provider>
}

export function InstallChip() {
  const pwa = useContext(Context)
  if (!pwa?.installPrompt) return null
  return <span className="pwa-install"><button type="button" className="pwa-install-action" onClick={pwa.install}>Install</button><button type="button" className="pwa-install-dismiss" aria-label="Dismiss install option" onClick={pwa.dismissInstall}>×</button></span>
}