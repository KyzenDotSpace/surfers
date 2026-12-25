import { mkdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { chromium } from 'playwright-core'

const spots = process.argv.slice(2).map(Number)
const cache = `${homedir()}/Library/Caches/ms-playwright`
const found = [
  ...new Bun.Glob('chromium_headless_shell-*/*/chrome-headless-shell').scanSync({ cwd: cache }),
]
  .sort()
  .at(-1)
const executablePath = process.env.BROWSER_EXECUTABLE ?? (found ? `${cache}/${found}` : undefined)
if (!executablePath) throw new Error('Set BROWSER_EXECUTABLE to a headless Chromium')
await mkdir('.review', { recursive: true })
const browser = await chromium.launch({
  executablePath,
  args: ['--use-angle=metal', '--enable-gpu', '--mute-audio'],
})
for (const at of spots.length ? spots : [0]) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  page.on('console', (message) => {
    if (['error', 'warning'].includes(message.type()))
      console.log(at, message.type(), message.text().slice(0, 600))
  })
  page.on('pageerror', (error) => console.log(at, 'pageerror', error.message.slice(0, 600)))
  await page.goto(`http://localhost:3000/?seed=5&pilot&still&at=${at}`)
  await page.waitForSelector('body[data-screen="ready"]', { timeout: 30000 })
  await page.waitForTimeout(700)
  if (at === 0) await page.screenshot({ path: '.review/title.png' })
  await page.evaluate('surfers.launch()')
  await page.waitForTimeout(2600)
  await page.screenshot({ path: `.review/at-${at}.png` })
  console.log(at, await page.evaluate('JSON.stringify(surfers.state())'))
  await page.close()
}
await browser.close()
