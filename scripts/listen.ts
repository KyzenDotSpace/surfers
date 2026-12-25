import { homedir } from 'node:os'
import { chromium } from 'playwright-core'

const cache = `${homedir()}/Library/Caches/ms-playwright`
const found = [
  ...new Bun.Glob('chromium_headless_shell-*/*/chrome-headless-shell').scanSync({ cwd: cache }),
]
  .sort()
  .at(-1)
const browser = await chromium.launch({
  executablePath: process.env.BROWSER_EXECUTABLE ?? `${cache}/${found}`,
  args: [
    '--use-angle=metal',
    '--enable-gpu',
    '--mute-audio',
    '--autoplay-policy=no-user-gesture-required',
  ],
})
const page = await browser.newPage({ viewport: { width: 640, height: 360 } })
await page.addInitScript(() => {
  const connect = AudioNode.prototype.connect
  const join = connect as (this: AudioNode, node: AudioNode) => AudioNode
  const heard: number[] = []
  Object.assign(window, { heard })
  AudioNode.prototype.connect = function (this: AudioNode, ...args: unknown[]) {
    if (args[0] instanceof AudioDestinationNode) {
      const context = this.context as AudioContext
      const tap = context.createScriptProcessor(4096, 1, 1)
      tap.onaudioprocess = (event) => {
        for (const value of event.inputBuffer.getChannelData(0))
          heard.push(Math.round(value * 32767))
      }
      Object.assign(window, { rate: context.sampleRate })
      join.call(this, tap)
      join.call(tap, context.destination)
    }
    return (connect as (...all: unknown[]) => AudioNode).apply(this, args)
  } as typeof connect
})
await page.goto('http://localhost:3000/?seed=5&pilot&still&at=300')
await page.waitForSelector('body[data-screen="ready"]', { timeout: 45000 })
await page.evaluate('surfers.launch()')
await page.waitForTimeout(12000)
const { heard, rate } = (await page.evaluate('({ heard, rate })')) as {
  heard: number[]
  rate: number
}
await browser.close()
const samples = Int16Array.from(heard)
const file = new ArrayBuffer(44 + samples.byteLength)
const header = new DataView(file)
const text = (at: number, value: string) => {
  for (let i = 0; i < value.length; i++) header.setUint8(at + i, value.charCodeAt(i))
}
text(0, 'RIFF')
header.setUint32(4, 36 + samples.byteLength, true)
text(8, 'WAVEfmt ')
header.setUint32(16, 16, true)
header.setUint16(20, 1, true)
header.setUint16(22, 1, true)
header.setUint32(24, rate, true)
header.setUint32(28, rate * 2, true)
header.setUint16(32, 2, true)
header.setUint16(34, 16, true)
text(36, 'data')
header.setUint32(40, samples.byteLength, true)
new Int16Array(file, 44).set(samples)
await Bun.write('.review/sound.wav', file)
console.log('seconds', (samples.length / rate).toFixed(1))
