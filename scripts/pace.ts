import { homedir } from 'node:os'
import { chromium, devices } from 'playwright-core'

const [kind = 'desktop', ...spots] = process.argv.slice(2)
const base = process.env.BASE ?? 'http://localhost:3000'
const cache = `${homedir()}/Library/Caches/ms-playwright`
const found = [
  ...new Bun.Glob('chromium_headless_shell-*/*/chrome-headless-shell').scanSync({ cwd: cache }),
]
  .sort()
  .at(-1)
const executablePath = process.env.BROWSER_EXECUTABLE ?? (found ? `${cache}/${found}` : undefined)
if (!executablePath) throw new Error('Set BROWSER_EXECUTABLE to a headless Chromium')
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
const context = await browser.newContext(
  kind === 'phone' ? devices['iPhone 15'] : { viewport: { width: 1920, height: 1080 } },
)
for (const at of spots.length ? spots : ['300', '640', '1010', '1500']) {
  const page = await context.newPage()
  page.on('pageerror', (error) => console.log(at, error.message))
  await page.goto(`${base}/?seed=5&ghost&still&at=${at}`)
  await page.waitForSelector('body[data-screen="ready"]', { timeout: 30000 })
  await page.evaluate('surfers.launch()')
  await page.waitForTimeout(800)
  const result = await page.evaluate(`new Promise((done) => {
    const times = []
    let last = performance.now()
    const end = last + 4000
    const tick = (now) => {
      times.push(now - last)
      last = now
      if (now < end) return requestAnimationFrame(tick)
      times.sort((a, b) => a - b)
      const pick = (p) => Math.round(times[Math.floor(times.length * p)] * 10) / 10
      const state = surfers.state()
      done({ fps: Math.round(times.length / 4), median: pick(0.5), p95: pick(0.95), p99: pick(0.99), worst: pick(0.9999), calls: state.calls, triangles: state.triangles, scale: state.scale })
    }
    requestAnimationFrame(tick)
  })`)
  console.log(kind, at, JSON.stringify(result))
  if (process.env.DETAIL) {
    console.log(
      await page.evaluate(`(() => {
      const rows = new Map()
      surfers.scene.traverse((node) => {
        if (!node.geometry) return
        const geometry = node.geometry
        const each = (geometry.index ? geometry.index.count : geometry.attributes.position?.count ?? 0) / 3
        const count = node.isInstancedMesh ? node.count : 1
        const key = Math.round(each) + ' ' + (node.isInstancedMesh ? 'instanced ' : '') + (node.name || node.material?.name || node.type)
        rows.set(key, (rows.get(key) ?? 0) + each * count)
      })
      return [...rows].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => Math.round(v) + '  each ' + k).join('\\n')
    })()`),
    )
  }
  await page.close()
}
await browser.close()
