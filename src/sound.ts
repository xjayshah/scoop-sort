import pickupUrl from './assets/audio/pickup.mp3'
import landingUrl from './assets/audio/landing.mp3'
import invalidUrl from './assets/audio/invalid.mp3'
import clickUrl from './assets/audio/click.mp3'
import winUrl from './assets/audio/win.mp3'

type Effect = 'pickup' | 'landing' | 'invalid' | 'click' | 'win'
const effects: Record<Effect, { url: string; volume: number }> = {
  pickup: { url: pickupUrl, volume: .5 },
  landing: { url: landingUrl, volume: .75 },
  invalid: { url: invalidUrl, volume: .4 },
  click: { url: clickUrl, volume: .35 },
  win: { url: winUrl, volume: .55 },
}

class Sound {
  private context: AudioContext | null = null
  private master: GainNode | null = null
  private muted = false
  private loading = new Map<Effect, Promise<AudioBuffer | null>>()
  private buffers = new Map<Effect, AudioBuffer>()
  private active = new Set<AudioScheduledSourceNode>()
  private generation = 0

  setMuted(muted: boolean) {
    if (this.muted === muted) return
    this.muted = muted
    if (this.master) this.master.gain.value = muted ? 0 : 1
    if (muted) {
      this.generation++
      for (const source of this.active) { try { source.stop() } catch { /* Already stopped. */ } }
      this.active.clear()
    }
  }

  unlock() {
    try {
      if (!this.context) {
        this.context = new AudioContext()
        this.master = this.context.createGain()
        this.master.gain.value = this.muted ? 0 : 1
        this.master.connect(this.context.destination)
        for (const effect of Object.keys(effects) as Effect[]) void this.load(effect)
      }
      if (this.context.state === 'suspended') void this.context.resume().catch(() => {})
    } catch { /* Audio is optional. */ }
  }

  private load(effect: Effect): Promise<AudioBuffer | null> {
    const existing = this.loading.get(effect)
    if (existing) return existing
    const context = this.context
    if (!context) return Promise.resolve(null)
    const promise = fetch(effects[effect].url)
      .then(response => { if (!response.ok) throw new Error('Audio unavailable'); return response.arrayBuffer() })
      .then(data => context.decodeAudioData(data))
      .then(buffer => { this.buffers.set(effect, buffer); return buffer })
      .catch(() => { this.loading.delete(effect); return null })
    this.loading.set(effect, promise)
    return promise
  }

  private play(effect: Effect, rate = 1) {
    if (!this.context || !this.master || this.muted) return
    const context = this.context, master = this.master, generation = this.generation
    const requestedAt = performance.now()
    if (context.state === 'suspended') void context.resume().catch(() => {})
    const playBuffer = (buffer: AudioBuffer | null) => {
      if (!buffer || this.muted || generation !== this.generation || context.state === 'closed' || performance.now() - requestedAt > 500) return
      const source = context.createBufferSource(), gain = context.createGain()
      source.buffer = buffer; source.playbackRate.value = rate; gain.gain.value = effects[effect].volume * .22
      source.connect(gain); gain.connect(master)
      this.active.add(source)
      source.onended = () => { this.active.delete(source); source.disconnect(); gain.disconnect() }
      source.start()
    }
    const buffer = this.buffers.get(effect)
    if (buffer) playBuffer(buffer)
    else void this.load(effect).then(playBuffer)
  }

  private tone(frequency: number, end: number, duration: number, delay = 0, type: OscillatorType = 'sine') {
    if (!this.context || !this.master || this.muted) return
    const now = this.context.currentTime + delay
    const oscillator = this.context.createOscillator(), gain = this.context.createGain()
    oscillator.type = type
    oscillator.frequency.setValueAtTime(frequency, now)
    oscillator.frequency.exponentialRampToValueAtTime(end, now + duration)
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.exponentialRampToValueAtTime(0.55, now + 0.01)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration)
    const volume = this.context.createGain(); volume.gain.value = .22
    oscillator.connect(gain); gain.connect(volume); volume.connect(this.master)
    this.active.add(oscillator)
    oscillator.onended = () => { this.active.delete(oscillator); oscillator.disconnect(); gain.disconnect(); volume.disconnect() }
    oscillator.start(now); oscillator.stop(now + duration + .01)
  }
  pickup() { this.play('pickup') }
  plop(index = 0) { this.play('landing', 1 + index * .04) }
  invalid() { this.play('invalid') }
  click() { this.play('click') }
  // Keep the existing cone-completion chime unchanged.
  complete() { this.tone(660, 880, .18); this.tone(880, 1100, .22, .12) }
  win() { this.play('win') }
}
export const sound = new Sound()