import { homedir } from 'node:os'
import { chromium } from 'playwright-core'

const mac = process.platform === 'darwin'
const cache = mac
  ? `${homedir()}/Library/Caches/ms-playwright`
  : `${homedir()}/.cache/ms-playwright`

function executable() {
  if (process.env.BROWSER_EXECUTABLE) return process.env.BROWSER_EXECUTABLE
  const shells = new Bun.Glob('chromium_headless_shell-*/*/{chrome-headless-shell,headless_shell}')
  const newest = [...shells.scanSync({ cwd: cache })].sort().at(-1)
  if (!newest) throw new Error('Run bunx playwright-core install chromium-headless-shell')
  return `${cache}/${newest}`
}

export const launchBrowser = (extra: string[] = []) =>
  chromium.launch({
    executablePath: executable(),
    args: [
      ...(mac
        ? ['--use-angle=metal', '--enable-gpu']
        : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']),
      '--mute-audio',
      ...extra,
    ],
  })
