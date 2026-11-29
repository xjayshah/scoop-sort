class Sound {
  private context: AudioContext | null = null
  private master: GainNode | null = null
  private muted = false
  setMuted(muted: boolean) { this.muted = muted; if (this.master) this.master.gain.value = muted ? 0 : 0.22 }
  unlock() {
    try {
      if (!this.context) {
        this.context = new AudioContext()
        this.master = this.context.createGain()
        this.master.gain.value = this.muted ? 0 : 0.22
        this.master.connect(this.context.destination)
      }
      if (this.context.state === 'suspended') void this.context.resume()
    } catch { /* Audio is optional. */ }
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
    oscillator.connect(gain); gain.connect(this.master)
    oscillator.start(now); oscillator.stop(now + duration + .01)
  }
  pickup() { this.tone(440, 600, .12, 0, 'sine') }
  plop(index = 0) {
    const context = this.context, master = this.master
    if (!context || !master || this.muted) return
    const now = context.currentTime
    const pitch = 1 + index * .055

    // A short low thump gives the scoop weight without a rubbery electronic tone.
    const body = context.createOscillator(), bodyGain = context.createGain()
    body.type = 'sine'
    body.frequency.setValueAtTime(245 * pitch, now)
    body.frequency.exponentialRampToValueAtTime(105 * pitch, now + .11)
    bodyGain.gain.setValueAtTime(.0001, now)
    bodyGain.gain.exponentialRampToValueAtTime(.46, now + .012)
    bodyGain.gain.exponentialRampToValueAtTime(.0001, now + .16)
    body.connect(bodyGain); bodyGain.connect(master)
    body.start(now); body.stop(now + .17)

    // Moving filtered noise creates a soft, damp scoop-and-release texture.
    const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * .16), context.sampleRate)
    const samples = buffer.getChannelData(0)
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
    const noise = context.createBufferSource(), filter = context.createBiquadFilter(), noiseGain = context.createGain()
    noise.buffer = buffer; filter.type = 'bandpass'; filter.Q.value = .8
    filter.frequency.setValueAtTime(1250 * pitch, now); filter.frequency.exponentialRampToValueAtTime(420 * pitch, now + .15)
    noiseGain.gain.setValueAtTime(.0001, now); noiseGain.gain.exponentialRampToValueAtTime(.55, now + .015)
    noiseGain.gain.exponentialRampToValueAtTime(.12, now + .065); noiseGain.gain.exponentialRampToValueAtTime(.0001, now + .16)
    noise.connect(filter); filter.connect(noiseGain); noiseGain.connect(master)
    noise.start(now); noise.stop(now + .16)

    // A quiet, rising bubble completes the wet release.
    const bubble = context.createOscillator(), bubbleGain = context.createGain()
    bubble.type = 'sine'; bubble.frequency.setValueAtTime(300 * pitch, now + .035)
    bubble.frequency.exponentialRampToValueAtTime(510 * pitch, now + .09)
    bubbleGain.gain.setValueAtTime(.0001, now + .035)
    bubbleGain.gain.exponentialRampToValueAtTime(.12, now + .048)
    bubbleGain.gain.exponentialRampToValueAtTime(.0001, now + .115)
    bubble.connect(bubbleGain); bubbleGain.connect(master)
    bubble.start(now + .035); bubble.stop(now + .12)
  }
  invalid() { this.tone(180, 95, .16, 0, 'triangle') }
  click() { this.tone(580, 420, .06) }
  complete() { this.tone(660, 880, .18); this.tone(880, 1100, .22, .12) }
  win() { [523, 659, 784, 1047].forEach((note, i) => this.tone(note, note * 1.02, .25, i * .12)) }
}
export const sound = new Sound()