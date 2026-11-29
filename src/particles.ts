type Particle = { x: number; y: number; vx: number; vy: number; life: number; max: number; color: string; size: number; confetti: boolean }
export class Particles {
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D | null
  private particles: Particle[] = []
  private frame = 0
  private generation = 0
  constructor(canvas: HTMLCanvasElement) { this.canvas = canvas; this.ctx = canvas.getContext('2d'); this.resize() }
  resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    this.canvas.width = window.innerWidth * dpr; this.canvas.height = window.innerHeight * dpr
    this.ctx?.setTransform(dpr, 0, 0, dpr, 0, 0)
  }
  burst(x: number, y: number, color: string, confetti = false) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const colors = ['#ff7bac', '#ffbd63', '#6fe0b2', '#8b79df', '#fff0b7']
    for (let i = 0; i < (confetti ? 100 : 12) && this.particles.length < 250; i++) {
      const angle = Math.random() * Math.PI * 2, speed = Math.random() * (confetti ? 9 : 3) + 1
      this.particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - (confetti ? 5 : 2), life: 0, max: confetti ? 90 + Math.random() * 40 : 30 + Math.random() * 20, color: confetti ? colors[i % colors.length] : color, size: confetti ? 5 + Math.random() * 6 : 2 + Math.random() * 4, confetti })
    }
    if (!this.frame) this.frame = requestAnimationFrame(this.draw)
  }
  private draw = () => {
    this.frame = 0
    const ctx = this.ctx
    if (!ctx) { this.frame = 0; this.particles = []; return }
    ctx.clearRect(0, 0, innerWidth, innerHeight)
    const generation = this.generation
    this.particles = this.particles.filter(p => p.life < p.max)
    for (const p of this.particles) {
      p.x += p.vx; p.y += p.vy; p.vy += p.confetti ? .16 : .11; p.vx *= .99; p.life++
      ctx.globalAlpha = Math.max(0, 1 - p.life / p.max); ctx.fillStyle = p.color
      if (p.confetti) ctx.fillRect(p.x, p.y, p.size, p.size * .55)
      else { ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill() }
    }
    ctx.globalAlpha = 1
    if (generation !== this.generation) return
    if (this.particles.length && !this.frame) this.frame = requestAnimationFrame(this.draw)
  }
  clear() { this.generation++; if (this.frame) cancelAnimationFrame(this.frame); this.frame = 0; this.particles = []; this.ctx?.clearRect(0, 0, innerWidth, innerHeight) }
}