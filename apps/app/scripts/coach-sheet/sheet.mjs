/* node scripts/coach-sheet/sheet.mjs out.png "ids=squat,bench&at=0,0.4" */
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import { createServer } from 'vite'

const here = dirname(fileURLToPath(import.meta.url))
const [out = 'coach-sheet.png', query = ''] = process.argv.slice(2)
const server = await createServer({
  root: here,
  configFile: false,
  publicDir: join(here, '../../public'),
  server: { port: 0, fs: { allow: [join(here, '../../../..')] } },
  logLevel: 'error',
})
await server.listen()
const browser = await chromium.launch({
  executablePath: process.env.CHROME || undefined,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
})
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } })
page.on('console', (m) => m.type() === 'error' && console.log(m.text()))
page.on('pageerror', (e) => console.log(String(e)))
await page.goto(
  `http://localhost:${server.config.server.port || server.httpServer.address().port}/?${query}`,
)
await page.waitForFunction(() => document.title.startsWith('ready'), null, { timeout: 90000 })
await page.locator('#sheet').screenshot({ path: out })
await browser.close()
await server.close()
