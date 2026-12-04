import LZString from 'lz-string'
import { type Save, validateSave } from './storage.js'

const PREFIX = 'SCOOP1.'
const MAX_INPUT = 8_000_000
export type ParseResult = { ok: true; save: Save; exportedAt: number } | { ok: false; reason: 'format' | 'version' | 'invalid' }

function encode(save: Save): string {
  return PREFIX + LZString.compressToEncodedURIComponent(JSON.stringify({ v: 1, exportedAt: Date.now(), save }))
}
export function exportCode(save: Save): string { return encode(save) }
export function exportLink(save: Save): string {
  return `${location.origin}${location.pathname}#import=${encode({ ...save, history: [] })}`
}
export function parseCode(input: string): ParseResult {
  try {
    if (input.length > MAX_INPUT) return { ok: false, reason: 'format' }
    const cleaned = input.replace(/\s/g, '')
    let code = cleaned
    if (!code.startsWith(PREFIX)) {
      const url = new URL(cleaned)
      const hash = url.hash.slice(1)
      code = hash.startsWith('import=') ? decodeURIComponent(hash.slice('import='.length)).replace(/\s/g, '') : ''
    }
    if (!code.startsWith(PREFIX) || code.length === PREFIX.length || !/^[A-Za-z0-9+\-$]+$/.test(code.slice(PREFIX.length))) return { ok: false, reason: 'format' }
    const json = LZString.decompressFromEncodedURIComponent(code.slice(PREFIX.length))
    if (!json) return { ok: false, reason: 'format' }
    const envelope: unknown = JSON.parse(json)
    if (!envelope || typeof envelope !== 'object') return { ok: false, reason: 'format' }
    const data = envelope as { v?: unknown; exportedAt?: unknown; save?: unknown }
    if (data.v !== 1) return { ok: false, reason: 'version' }
    if (typeof data.exportedAt !== 'number' || !Number.isSafeInteger(data.exportedAt) || data.exportedAt < 0) return { ok: false, reason: 'invalid' }
    const save = validateSave(data.save)
    return save ? { ok: true, save, exportedAt: data.exportedAt } : { ok: false, reason: 'invalid' }
  } catch { return { ok: false, reason: 'format' } }
}