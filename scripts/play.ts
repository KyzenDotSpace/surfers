import { mkdir } from 'node:fs/promises'
import { devices, type Page } from 'playwright-core'
import { createServer, preview } from 'vite'
import { launchBrowser } from './browser.ts'

const built = process.argv.includes('--built')
const quality = process.env.CI ? '&quality=low&scale=0.3' : ''
await mkdir('.review', { recursive: true })
const serve = async () => {
  if (process.env.BASE) return { base: process.env.BASE, stop: async () => {} }
  const quiet = { host: '127.0.0.1', port: 3950, strictPort: false }
  const server = built
    ? await preview({ logLevel: 'error', preview: quiet })
    : await createServer({ logLevel: 'error', server: { ...quiet, hmr: false, watch: null } })
  if ('listen' in server) await server.listen()
  const base = server.resolvedUrls?.local[0]?.replace(/\/$/, '')
  if (!base) throw new Error('The test server has no address')
  return { base, stop: () => server.close() }
}
const { base, stop } = await serve()
const browser = await launchBrowser(['--autoplay-policy=no-user-gesture-required'])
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
  await page.goto(`${base}/${search}`, { timeout: 120000 })
  await page.waitForSelector('body[data-screen="ready"]', { timeout: 120000 })
}
interface State {
  player: { lane: number; grounded: boolean; sliding: number; distance: number; dead: boolean }
}
const state = (page: Page) => page.evaluate('surfers.state()') as Promise<State>
const until = async (page: Page, test: (now: State) => boolean, limit = 30000) => {
  const end = Date.now() + limit
  while (Date.now() < end) {
    if (test(await state(page))) return true
    await page.waitForTimeout(15)
  }
  return false
}

if (!built) {
  const page = await browser.newPage({
    viewport: process.env.CI ? { width: 640, height: 360 } : { width: 1280, height: 720 },
  })
  const errors = watch(page)
  await open(page, `?seed=5&still${quality}`)
  check('title screen offers a run', await page.locator('#go').isEnabled())
  await page.keyboard.press('Enter')
  check('Enter starts a run', (await screen(page)) === 'running')
  await page.keyboard.press('ArrowLeft')
  check('Left changes lane', await until(page, ({ player }) => player.lane === -1))
  await page.keyboard.press('KeyD')
  check('D changes lane back', await until(page, ({ player }) => player.lane === 0))
  await page.keyboard.press('Space')
  check('Space jumps', await until(page, ({ player }) => !player.grounded))
  check('the jump lands', await until(page, ({ player }) => player.grounded))
  await page.keyboard.press('ArrowDown')
  check('Down slides', await until(page, ({ player }) => player.sliding > 0))
  await page.keyboard.press('KeyP')
  const held = (await state(page)).player.distance
  await page.waitForTimeout(400)
  check(
    'P pauses',
    (await screen(page)) === 'paused' && (await state(page)).player.distance === held,
  )
  await page.click('#go')
  check('Resume carries on', await until(page, ({ player }) => player.distance > held))
  await page.waitForSelector('body[data-screen="over"]', { timeout: 180000 })
  check('running into something ends the run', (await state(page)).player.dead)
  check('the end shows the distance', /^\d+ m$/.test((await page.textContent('#title')) ?? ''))
  await page.waitForTimeout(500)
  await page.screenshot({ path: '.review/over.png' })
  await page.click('#go')
  await page.waitForTimeout(300)
  const again = await state(page)
  check('Run again restarts from zero', !again.player.dead && again.player.distance < 30, again)
  await page.reload()
  await page.waitForSelector('body[data-screen="ready"]', { timeout: 120000 })
  check(
    'best distance is remembered',
    /best run is \d+ m/.test((await page.textContent('#line')) ?? ''),
  )
  check('no errors on desktop', errors.length === 0, errors)
  await page.close()

  const phone = await browser.newContext(devices['iPhone 15'])
  const small = await phone.newPage()
  const trouble = watch(small)
  await open(small, `?seed=5&still${quality}`)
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
  }
  await swipe(-90, 4)
  check('swipe left changes lane', await until(small, ({ player }) => player.lane === -1))
  await swipe(90, 4)
  check('swipe right changes lane back', await until(small, ({ player }) => player.lane === 0))
  await swipe(0, -90)
  check('swipe up jumps', await until(small, ({ player }) => !player.grounded))
  await until(small, ({ player }) => player.grounded)
  await swipe(0, 90)
  check('swipe down slides', await until(small, ({ player }) => player.sliding > 0))
  await small.screenshot({ path: '.review/phone.png' })
  await small.tap('#pause')
  check('pause button works by touch', (await screen(small)) === 'paused')
  check('no errors on a phone', trouble.length === 0, trouble)
  await phone.close()

  const lap = await browser.newPage({ viewport: { width: 640, height: 360 } })
  await open(lap, `?seed=11&ghost&still${quality}`)
  await lap.waitForTimeout(1500)
  await lap.evaluate(`{
    window.prepared = new Set(surfers.programs())
    window.late = 0
    surfers.launch()
    const tick = () => {
      const { player } = surfers.state()
      player.distance += 20
      if (Math.floor(player.distance / 300) % 2) player.stagger = 1
      for (const key of surfers.programs())
        if (!prepared.has(key)) {
          prepared.add(key)
          late++
        }
      window.lapped = player.distance > 1900
      if (!lapped) requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  }`)
  await lap.waitForFunction('window.lapped', null, { timeout: 180000 })
  const late = await lap.evaluate('late')
  check('a full lap prepares nothing mid-run', late === 0, late)
} else {
  const context = await browser.newContext(devices['iPhone 15'])
  const page = await context.newPage()
  const errors = watch(page)
  await open(page, `?still${quality}`)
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
  await page.waitForSelector('body[data-screen="ready"]', { timeout: 120000 })
  await context.setOffline(true)
  await page.reload()
  await page.waitForSelector('body[data-screen="ready"]', { timeout: 120000 })
  check('loads with no connection', true)
  await page.tap('#go')
  const moving = await page
    .waitForFunction(
      () => Number.parseInt(document.querySelector('#metres')?.textContent ?? '0', 10) > 5,
      null,
      { timeout: 120000 },
    )
    .then(() => true)
    .catch(() => false)
  check('runs with no connection', moving)
  check('no errors in the built game', errors.length === 0, errors)
}
await browser.close()
await stop()
process.exit(failed ? 1 : 0)
