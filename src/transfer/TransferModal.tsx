import { useEffect, useMemo, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { exportCode, exportLink, parseCode, type ParseResult } from '../game/transfer'
import { type Save, validateSave } from '../game/storage'
import './transfer.css'

export const BACKUP_KEY = 'scoop-sort-backup-v1'
type Preview = { save: Save; source: 'import' | 'backup'; fromLink: boolean }
const errorMessage: Record<'format' | 'version' | 'invalid', string> = {
  format: 'That code or link could not be read. Check that you copied the whole thing.',
  version: 'This transfer was made with an unsupported version of Scoop Sort.',
  invalid: 'That progress is incomplete or invalid. Your current game has not changed.',
}
function readBackup(): Save | null {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(BACKUP_KEY) ?? 'null')
    if (!data || typeof data !== 'object') return null
    const backup = data as { backedUpAt?: unknown; save?: unknown }
    return typeof backup.backedUpAt === 'number' && Number.isSafeInteger(backup.backedUpAt) && backup.backedUpAt >= 0 ? validateSave(backup.save) : null
  } catch { return null }
}
function standalone() { return matchMedia('(display-mode: standalone)').matches || ('standalone' in navigator && navigator.standalone === true) }

export function TransferModal({ save, initial, onClose, onApply, onClick, onInvalid }: {
  save: Save; initial?: ParseResult; onClose: () => void; onApply: (save: Save) => boolean; onClick: () => void; onInvalid: () => void
}) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const [input, setInput] = useState('')
  const [preview, setPreview] = useState<Preview | null>(() => initial?.ok ? { save: initial.save, source: 'import', fromLink: true } : null)
  const [activeInitial, setActiveInitial] = useState(initial)
  const [error, setError] = useState(initial && !initial.ok ? errorMessage[initial.reason] : '')
  const [qr, setQr] = useState<{ link: string; data: string } | null>(null)
  const [qrFailed, setQrFailed] = useState<string | null>(null)
  const [copied, setCopied] = useState<'link' | 'code' | 'preview' | null>(null)
  const [backup, setBackup] = useState(readBackup)
  const [fullOpen, setFullOpen] = useState(false)
  const [codeError, setCodeError] = useState(false)
  const [copyFailed, setCopyFailed] = useState(false)
  const linkRef = useRef<HTMLTextAreaElement>(null)
  const codeRef = useRef<HTMLTextAreaElement>(null)
  const previewRef = useRef<HTMLTextAreaElement>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  if (activeInitial !== initial) {
    setActiveInitial(initial)
    setPreview(initial?.ok ? { save: initial.save, source: 'import', fromLink: true } : null)
    setError(initial && !initial.ok ? errorMessage[initial.reason] : '')
    setInput(''); setFullOpen(false); setCopyFailed(false)
  }
  const link = useMemo(() => exportLink(save), [save])
  const [code, setCode] = useState<{ save: Save; value: string } | null>(null)
  useEffect(() => {
    if (!fullOpen || code?.save === save || codeError) return
    try { setCode({ save, value: exportCode(save) }) } catch { setCodeError(true) }
  }, [fullOpen, code, codeError, save])
  const previewCode = useMemo(() => preview?.fromLink && !standalone() ? exportCode(preview.save) : '', [preview])
  const linkAvailable = /^https?:\/\//.test(link) && new URL(link).origin !== 'null'
  const showQr = link.length <= 1800 && linkAvailable
  const canShare = linkAvailable && typeof navigator.canShare === 'function' && typeof navigator.share === 'function' && (() => { try { return navigator.canShare({ text: link }) } catch { return false } })()

  useEffect(() => {
    let active = true
    if (showQr && !preview) void QRCode.toDataURL(link, { errorCorrectionLevel: 'M', margin: 2, width: 280 }).then(data => { if (active) { setQr({ link, data }); setQrFailed(null) } }).catch(() => { if (active) { setQr(null); setQrFailed(link) } })
    return () => { active = false }
  }, [link, showQr, preview])
  useEffect(() => {
    if (!copied) return
    const id = window.setTimeout(() => setCopied(null), 1800)
    return () => clearTimeout(id)
  }, [copied])
  useEffect(() => {
    const dialog = dialogRef.current
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const focusable = () => [...(dialog?.querySelectorAll<HTMLElement>('button:not(:disabled), textarea, summary, a[href]') ?? [])].filter(element => element.getClientRects().length > 0)
    focusable()[0]?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); closeRef.current(); return }
      if (event.key !== 'Tab') return
      const elements = focusable()
      if (!elements.length) { event.preventDefault(); return }
      const index = elements.indexOf(document.activeElement as HTMLElement)
      if (event.shiftKey && index <= 0) { event.preventDefault(); elements[elements.length - 1].focus() }
      else if (!event.shiftKey && (index < 0 || index === elements.length - 1)) { event.preventDefault(); elements[0].focus() }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => { document.removeEventListener('keydown', onKeyDown); previous?.focus() }
  }, [])

  const copy = async (text: string, field: HTMLTextAreaElement | null, name: 'link' | 'code' | 'preview') => {
    onClick()
    setCopyFailed(false)
    try { await navigator.clipboard.writeText(text); setCopied(name); return } catch { /* Try the selectable field below. */ }
    if (field) {
      field.focus(); field.select(); field.setSelectionRange(0, field.value.length)
      try { if (document.execCommand('copy')) { setCopied(name); return } } catch { /* The selected text can still be copied manually. */ }
    }
    setCopyFailed(true)
  }
  const importInput = () => {
    onClick()
    const result = parseCode(input)
    if (!result.ok) { setError(errorMessage[result.reason]); onInvalid(); return }
    setFullOpen(false); setError(''); setPreview({ save: result.save, source: 'import', fromLink: /^(https?:)/i.test(input.replace(/\s/g, '')) })
  }
  const confirm = () => {
    if (!preview) return
    onClick()
    if (!onApply(preview.save)) { setError('Could not save the backup or imported progress on this device. Your current progress was not changed.'); onInvalid(); return }
    setBackup(readBackup()); setPreview(null); setError(''); setInput(''); onClose()
  }
  return <div className="overlay transfer-overlay"><div ref={dialogRef} className="modal transfer-modal" role="dialog" aria-modal="true" aria-labelledby="transfer-title">
    <div className="modal-decoration">🍨</div><div className="eyebrow">TAKE IT TO GO</div><h2 id="transfer-title">Transfer progress</h2>
    {preview ? <section className="transfer-preview"><h3>{preview.source === 'backup' ? 'Restore previous progress?' : 'Ready to import?'}</h3><p className="transfer-summary">Level {preview.save.level} · {preview.save.totalScoopsServed} scoops served · {preview.save.moves} moves</p><p className="transfer-warning">This replaces the progress on this device.</p>{preview.fromLink && !standalone() && <><p>This imports into this browser. If you play in the installed app, copy the code and paste it there instead.</p><textarea ref={previewRef} className="transfer-text" readOnly value={previewCode} aria-label="Code for installed app" onFocus={event => event.currentTarget.select()}/><button className="secondary-button transfer-inline-button" onClick={() => void copy(previewCode, previewRef.current, 'preview')}>{copied === 'preview' ? 'Copied!' : 'Copy code'}</button>{copyFailed && <p className="transfer-error" role="alert">Copy is unavailable. The text is selected; copy it manually.</p>}</>}{error && <p className="transfer-error" role="alert">{error}</p>}<div className="transfer-row"><button className="primary-button" onClick={confirm}>Confirm</button><button className="primary-button" onClick={() => { onClick(); setPreview(null); setError(''); setCopyFailed(false) }}>Cancel</button></div></section> : <>
      <section className="transfer-section"><h3>Send</h3>{showQr && qrFailed !== link ? <>{qr?.link === link && <img className="transfer-qr" src={qr.data} alt="QR code for your progress link"/>}<p>Scan with any phone or tablet camera.</p></> : <p>{!linkAvailable ? 'A shareable link is unavailable here. Use the full code below.' : showQr ? 'QR code could not be generated. Use the full code below.' : 'Link is too long for a reliable QR code. Use the full code below.'}</p>}{copyFailed && <p className="transfer-error" role="alert">Copy is unavailable. The text is selected; copy it manually.</p>}
        {linkAvailable && <><textarea ref={linkRef} className="transfer-text transfer-link" readOnly value={link} aria-label="Progress link" onFocus={event => event.currentTarget.select()}/><div className="transfer-row"><button className="primary-button" onClick={() => void copy(link, linkRef.current, 'link')}>{copied === 'link' ? 'Copied!' : 'Copy link'}</button>{canShare && <button className="primary-button" onClick={() => { onClick(); void navigator.share({ text: link }).catch(() => {}) }}>Share</button>}</div></>}
        <details className="transfer-details" open={fullOpen} onToggle={event => { const open = event.currentTarget.open; setFullOpen(open); if (open) setCodeError(false) }}><summary>Full code (includes undo history)</summary>{codeError ? <p className="transfer-error" role="alert">The full code could not be generated on this device. Your progress is unchanged.</p> : <><textarea ref={codeRef} className="transfer-text" readOnly value={code?.save === save ? code.value : ''} aria-label="Full transfer code" onFocus={event => event.currentTarget.select()}/><button className="secondary-button transfer-inline-button" disabled={code?.save !== save} onClick={() => { if (code?.save === save) void copy(code.value, codeRef.current, 'code') }}>{copied === 'code' ? 'Copied!' : 'Copy code'}</button></>}</details><p>Link &amp; QR carry your level, board and totals; undo history travels only in the full code.</p>
      </section>
      <section className="transfer-section"><h3>Receive</h3><label htmlFor="transfer-input">Paste a code or link</label><textarea id="transfer-input" className="transfer-text" value={input} onChange={event => { setInput(event.currentTarget.value); setError('') }} spellCheck={false}/>{error && <p className="transfer-error" role="alert">{error}</p>}<button className="primary-button" onClick={importInput}>Import</button>{backup && <button className="secondary-button transfer-inline-button" onClick={() => { onClick(); setFullOpen(false); setError(''); setPreview({ save: backup, source: 'backup', fromLink: false }) }}>Restore previous progress</button>}</section>
    </>}
    <button className="secondary-button transfer-close" onClick={() => { onClick(); onClose() }}>Close</button>
  </div></div>
}