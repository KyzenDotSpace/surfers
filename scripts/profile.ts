import { homedir } from 'node:os'
import { chromium } from 'playwright-core'

interface Profile {
  nodes: {
    id: number
    callFrame: { functionName: string; url: string; lineNumber: number }
    children?: number[]
  }[]
  samples: number[]
  timeDeltas: number[]
}
const at = process.argv[2] ?? '1500'
const cache = `${homedir()}/Library/Caches/ms-playwright`
const found = [
  ...new Bun.Glob('chromium_headless_shell-*/*/chrome-headless-shell').scanSync({ cwd: cache }),
]
  .sort()
  .at(-1)
const executablePath = process.env.BROWSER_EXECUTABLE ?? `${cache}/${found}`
const browser = await chromium.launch({
  executablePath,
  args: [
    '--use-angle=metal',
    '--enable-gpu',
    '--mute-audio',
    '--disable-frame-rate-limit',
    '--disable-gpu-vsync',
  ],
})
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
await page.goto(`http://localhost:3000/?seed=5&ghost&still&at=${at}`)
await page.waitForSelector('body[data-screen="ready"]', { timeout: 30000 })
const session = await page.context().newCDPSession(page)
await session.send('Profiler.enable')
await session.send('Profiler.setSamplingInterval', { interval: 500 })
await page.evaluate('surfers.launch()')
await page.waitForTimeout(500)
await session.send('Profiler.start')
await page.waitForTimeout(6000)
const { profile } = (await session.send('Profiler.stop')) as unknown as { profile: Profile }
await browser.close()
const names = new Map(
  profile.nodes.map((n) => [
    n.id,
    `${n.callFrame.functionName || '(anonymous)'} ${n.callFrame.url.split('/').pop()?.split('?')[0]}:${n.callFrame.lineNumber}`,
  ]),
)
const parents = new Map<number, number>()
for (const node of profile.nodes)
  for (const child of node.children ?? []) parents.set(child, node.id)
const own = new Map<string, number>()
const whole = new Map<string, number>()
profile.samples.forEach((id, i) => {
  const spent = (profile.timeDeltas[i] ?? 0) / 1000
  const name = names.get(id) ?? ''
  own.set(name, (own.get(name) ?? 0) + spent)
  const seen = new Set<string>()
  for (let node: number | undefined = id; node !== undefined; node = parents.get(node)) {
    const label = names.get(node) ?? ''
    if (seen.has(label)) continue
    seen.add(label)
    whole.set(label, (whole.get(label) ?? 0) + spent)
  }
})
const top = (rows: Map<string, number>, count: number) =>
  [...rows]
    .sort((a, b) => b[1] - a[1])
    .slice(0, count)
    .map(([name, ms]) => `${ms.toFixed(0).padStart(6)} ms  ${name}`)
    .join('\n')
console.log(`own\n${top(own, 14)}\nwhole\n${top(whole, 34)}`)
