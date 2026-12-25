import { homedir } from 'node:os'
import { chromium, devices, type Page } from 'playwright-core'

const base = process.env.BASE ?? 'http://localhost:3000'
const built = process.argv.includes('--built')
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
    '--autoplay-policy=no-user-gesture-required',
  ],
})
let failed = 0
const check = (name: string, passed: boolean, detail: unknown = '') => {
  if (!passed) failed++
  console.log(`${passed ? 'pass' : 'FAIL'}  ${name}${passed ? '' : `  ${JSON.stringify(detail)}`}`)
}
const watch = (page: Page) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text().slice(0, 300))
  })
  return errors
}
const screen = (page: Page) => page.evaluate(() => document.body.dataset.screen)
const open = async (page: Page, search: string) => {
  await page.goto(`${base}/${search}`)
  await page.waitForSelector('body[data-screen="ready"]', { timeout: 45000 })
}
interface State {
  player: { lane: number; grounded: boolean; sliding: number; distance: number; dead: boolean }
}
const state = (page: Page) => page.evaluate('surfers.state()') as Promise<State>

if (!built) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  const errors = watch(page)
  await open(page, '?seed=5&still')
  check('title screen offers a run', await page.locator('#go').isEnabled())
  await page.keyboard.press('Enter')
  check('Enter starts a run', (await screen(page)) === 'running')
  await page.keyboard.press('ArrowLeft')
  await page.waitForTimeout(250)
  check('Left changes lane', (await state(page)).player.lane === -1, await state(page))
  await page.keyboard.press('KeyD')
  await page.waitForTimeout(250)
  check('D changes lane back', (await state(page)).player.lane === 0)
  await page.keyboard.press('Space')
  await page.waitForTimeout(150)
  check('Space jumps', !(await state(page)).player.grounded)
  await page.waitForTimeout(800)
  await page.keyboard.press('ArrowDown')
  await page.waitForTimeout(100)
  check('Down slides', (await state(page)).player.sliding > 0)
  await page.keyboard.press('KeyP')
  const held = (await state(page)).player.distance
  await page.waitForTimeout(400)
  check(
    'P pauses',
    (await screen(page)) === 'paused' && (await state(page)).player.distance === held,
  )
  await page.click('#go')
  await page.waitForTimeout(300)
  check('Resume carries on', (await state(page)).player.distance > held)
  await page.waitForSelector('body[data-screen="over"]', { timeout: 30000 })
  check('running into something ends the run', (await state(page)).player.dead)
  check('the end shows the distance', /^\d+ m$/.test((await page.textContent('#title')) ?? ''))
  await page.waitForTimeout(500)
  await page.screenshot({ path: '.review/over.png' })
  await page.click('#go')
  await page.waitForTimeout(300)
  const again = await state(page)
  check('Run again restarts from zero', !again.player.dead && again.player.distance < 30, again)
  await page.reload()
  await page.waitForSelector('body[data-screen="ready"]', { timeout: 45000 })
  check(
    'best distance is remembered',
    /best run is \d+ m/.test((await page.textContent('#line')) ?? ''),
  )
  check('no errors on desktop', errors.length === 0, errors)

  const phone = await browser.newContext(devices['iPhone 15'])
  const small = await phone.newPage()
  const trouble = watch(small)
  await open(small, '?seed=5&still')
  await small.screenshot({ path: '.review/phone-title.png' })
  await small.tap('#go')
  const touch = await phone.newCDPSession(small)
  const swipe = async (x: number, y: number) => {
    const at = (dx: number, dy: number) => [{ x: 196 + dx, y: 420 + dy }]
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0, 0) })
    for (const part of [0.4, 0.8, 1])
      await touch.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: at(x * part, y * part),
      })
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await small.waitForTimeout(160)
  }
  await swipe(-90, 4)
  check('swipe left changes lane', (await state(small)).player.lane === -1)
  await swipe(90, 4)
  check('swipe right changes lane back', (await state(small)).player.lane === 0)
  await swipe(0, -90)
  check('swipe up jumps', !(await state(small)).player.grounded)
  await small.waitForTimeout(700)
  await swipe(0, 90)
  check('swipe down slides', (await state(small)).player.sliding > 0)
  await small.screenshot({ path: '.review/phone.png' })
  await small.tap('#pause')
  check('pause button works by touch', (await screen(small)) === 'paused')
  check('no errors on a phone', trouble.length === 0, trouble)
} else {
  const context = await browser.newContext(devices['iPhone 15'])
  const page = await context.newPage()
  const errors = watch(page)
  await open(page, '')
  const manifest = await page.evaluate(async () => {
    const link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]')
    return link ? (await fetch(link.href)).json() : null
  })
  check(
    'manifest names the game',
    manifest?.name === 'Surfers' && manifest.display === 'fullscreen',
    manifest,
  )
  const icons = await page.evaluate(
    (paths: string[]) =>
      Promise.all(paths.map(async (path) => (await fetch(path)).headers.get('content-type'))),
    (manifest?.icons ?? []).map((icon: { src: string }) => icon.src),
  )
  check(
    'every icon loads',
    icons.length === 3 && icons.every((type) => type === 'image/png'),
    icons,
  )
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await page.waitForTimeout(1500)
  await page.reload()
  await page.waitForSelector('body[data-screen="ready"]', { timeout: 45000 })
  await context.setOffline(true)
  await page.reload()
  await page.waitForSelector('body[data-screen="ready"]', { timeout: 45000 })
  check('loads with no connection', true)
  await page.tap('#go')
  await page.waitForTimeout(1500)
  check(
    'runs with no connection',
    Number.parseInt((await page.textContent('#metres')) ?? '0', 10) > 5,
  )
  check('no errors in the built game', errors.length === 0, errors)
}
await browser.close()
process.exit(failed ? 1 : 0)
