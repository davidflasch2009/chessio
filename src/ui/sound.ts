export type SoundName = 'move' | 'good' | 'bad' | 'done'

/** Höhe eines Holzklangs. Schlagen klingt härter und heller als Ziehen. */
const WOOD = { move: 170, capture: 235 } as const

/**
 * Selbst erzeugte Klänge, ohne Audiodateien: Züge klingen nach Holz, Ergebnisse nach einem
 * weichen Klangstab. Erlaubt der Browser keinen Ton, passiert einfach nichts.
 */
export class Sounds {
  private context: AudioContext | null = null
  private noise: AudioBuffer | null = null

  constructor(private readonly enabled: () => boolean) {}

  /** `san` bestimmt, ob es nach Ziehen oder Schlagen klingt. `delay` in Sekunden, bis die Figur ankommt. */
  play(name: SoundName, san = '', delay = 0): void {
    if (!this.enabled()) return
    try {
      const context = this.open()
      const at = context.currentTime + delay
      if (name !== 'done') this.wood(context, at, san.includes('x') ? WOOD.capture : WOOD.move)
      if (name === 'good') {
        this.bar(context, at + 0.06, 784, 0.05, 0.22)
        this.bar(context, at + 0.14, 1047, 0.05, 0.3)
      }
      if (name === 'bad') {
        this.bar(context, at + 0.06, 247, 0.09, 0.22)
        this.bar(context, at + 0.19, 208, 0.09, 0.34)
      }
      if (name === 'done') [523, 659, 784, 1047].forEach((freq, i) => this.bar(context, at + i * 0.09, freq, 0.07, 0.45))
    } catch {
      this.context = null
    }
  }

  private open(): AudioContext {
    if (!this.context) {
      // Laufende Musik auf dem Handy soll weiterspielen.
      const session = (navigator as { audioSession?: { type: string } }).audioSession
      if (session) session.type = 'ambient'
      this.context = new AudioContext()
      this.noise = null
    }
    if (this.context.state !== 'running') void this.context.resume().catch(() => undefined)
    return this.context
  }

  /** Lautstärke mit weichem Anfang, sonst knackt es. */
  private envelope(context: AudioContext, at: number, volume: number, length: number): GainNode {
    const gain = context.createGain()
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.linearRampToValueAtTime(volume, at + 0.004)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length)
    gain.connect(context.destination)
    return gain
  }

  private wood(context: AudioContext, at: number, pitch: number): void {
    if (!this.noise) {
      const samples = Math.round(context.sampleRate * 0.06)
      this.noise = context.createBuffer(1, samples, context.sampleRate)
      const data = this.noise.getChannelData(0)
      for (let i = 0; i < samples; i++) data[i] = Math.random() * 2 - 1
    }
    const knock = context.createBufferSource()
    knock.buffer = this.noise
    const filter = context.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.value = pitch * 7
    filter.Q.value = 1.6
    knock.connect(filter).connect(this.envelope(context, at, 0.35, 0.045))
    knock.start(at)

    const body = context.createOscillator()
    body.frequency.setValueAtTime(pitch * 1.25, at)
    body.frequency.exponentialRampToValueAtTime(pitch * 0.8, at + 0.06)
    body.connect(this.envelope(context, at, 0.22, 0.09))
    body.start(at)
    body.stop(at + 0.1)
  }

  /** Klangstab: Grundton und ein kurzer hoher Oberton. */
  private bar(context: AudioContext, at: number, freq: number, volume: number, length: number): void {
    for (const [factor, share, part] of [[1, 1, 1], [3.93, 0.16, 0.3]] as const) {
      const oscillator = context.createOscillator()
      oscillator.frequency.value = freq * factor
      oscillator.connect(this.envelope(context, at, volume * share, length * part))
      oscillator.start(at)
      oscillator.stop(at + length * part + 0.02)
    }
  }
}
