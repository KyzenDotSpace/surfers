import type { PlayerEvent } from './player.ts'

export class Sound {
  private context: AudioContext | null = null
  private out: GainNode | null = null
  private hiss: AudioBuffer | null = null
  private foot = 0
  private beat = 0
  private next = 0

  start() {
    if (this.context) {
      void this.context.resume()
      return
    }
    const context = new AudioContext()
    const out = context.createGain()
    out.gain.value = 1.35
    out.connect(context.createDynamicsCompressor()).connect(context.destination)
    const hiss = context.createBuffer(1, context.sampleRate * 3, context.sampleRate)
    const data = hiss.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    this.context = context
    this.out = out
    this.hiss = hiss
    for (const [frequency, level] of [
      [420, 0.05],
      [2600, 0.018],
    ] as const) {
      const rain = context.createBufferSource()
      rain.buffer = hiss
      rain.loop = true
      const shape = context.createBiquadFilter()
      shape.type = 'bandpass'
      shape.frequency.value = frequency
      shape.Q.value = 0.4
      const gain = context.createGain()
      gain.gain.value = level
      rain.connect(shape).connect(gain).connect(out)
      rain.start()
    }
    this.next = context.currentTime + 0.1
  }

  pause() {
    void this.context?.suspend()
  }

  private burst(
    frequency: number,
    length: number,
    level: number,
    type: BiquadFilterType = 'bandpass',
    at = 0,
  ) {
    const { context, out, hiss } = this
    if (!context || !out || !hiss) return
    const when = Math.max(at, context.currentTime)
    const source = context.createBufferSource()
    source.buffer = hiss
    const shape = context.createBiquadFilter()
    shape.type = type
    shape.frequency.value = frequency
    const gain = context.createGain()
    gain.gain.setValueAtTime(level, when)
    gain.gain.exponentialRampToValueAtTime(0.0001, when + length)
    source.connect(shape).connect(gain).connect(out)
    source.start(when, Math.random() * 2, length)
  }

  private tone(
    from: number,
    to: number,
    length: number,
    level: number,
    type: OscillatorType = 'sine',
    at = 0,
  ) {
    const { context, out } = this
    if (!context || !out) return
    const when = Math.max(at, context.currentTime)
    const source = context.createOscillator()
    source.type = type
    source.frequency.setValueAtTime(from, when)
    source.frequency.exponentialRampToValueAtTime(to, when + length)
    const gain = context.createGain()
    gain.gain.setValueAtTime(0.0001, when)
    gain.gain.linearRampToValueAtTime(level, when + 0.008)
    gain.gain.exponentialRampToValueAtTime(0.0001, when + length)
    source.connect(gain).connect(out)
    source.start(when)
    source.stop(when + length)
  }

  nut(chain: number) {
    const pitch = 1500 * 2 ** (Math.min(chain, 12) / 24)
    this.tone(pitch, pitch * 0.995, 0.24, 0.09)
    this.tone(pitch * 2.71, pitch * 2.7, 0.14, 0.04)
  }

  power() {
    this.tone(330, 660, 0.35, 0.14, 'triangle')
  }

  event(event: PlayerEvent) {
    if (event === 'jump') this.burst(900, 0.18, 0.2)
    else if (event === 'slide') this.burst(1700, 0.55, 0.3)
    else if (event === 'land') this.burst(240, 0.16, 0.6, 'lowpass')
    else if (event === 'step') this.burst(1200, 0.12, 0.14)
    else {
      this.burst(500, 0.5, 0.9, 'lowpass')
      this.tone(150, 42, 0.5, 0.5, 'triangle')
    }
  }

  update(delta: number, speed: number, onFoot: boolean, metal: boolean): boolean {
    const { context } = this
    let strode = false
    if (!context) return strode
    if (onFoot) {
      this.foot += delta * (0.62 + speed * 0.045) * 2.73
      if (this.foot >= 1) {
        this.foot %= 1
        strode = true
        this.burst(metal ? 620 : 300, 0.09, metal ? 0.5 : 0.36, 'lowpass')
        if (metal) this.tone(190, 120, 0.12, 0.09, 'triangle')
        else this.burst(3400, 0.12, 0.07)
      }
    }
    const pace = 60 / (112 + speed) / 2
    while (this.next < context.currentTime + 0.12) {
      const root = [41.2, 41.2, 49, 36.7][Math.floor(this.beat / 16) % 4] as number
      if (this.beat % 4 === 0) this.tone(120, 40, 0.22, 0.34, 'sine', this.next)
      if (this.beat % 4 === 2) this.burst(5200, 0.05, 0.05, 'highpass', this.next)
      if ([0, 3, 6, 10, 11, 14].includes(this.beat % 16))
        this.tone(root * 2, root * 1.99, pace * 1.7, 0.1, 'triangle', this.next)
      if (this.beat % 16 === 0)
        for (const step of [4, 6, 7.127])
          this.tone(root * step, root * step, pace * 15, 0.018, 'triangle', this.next)
      this.beat++
      this.next += pace
    }
    return strode
  }
}
