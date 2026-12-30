/*
 * node scripts/coach-sheet/stills.mjs : small pictures of every exercise movement, light and dark,
 * for lists. Written to public/moves. Run again after changing a movement or the figure.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import { createServer } from 'vite'

const here = dirname(fileURLToPath(import.meta.url))
const out = join(here, '../../public/moves')
mkdirSync(out, { recursive: true })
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
page.on('pageerror', (e) => console.log(String(e)))
await page.goto(`http://localhost:${server.httpServer.address().port}/?ids=idle&at=0`)
await page.waitForFunction(() => document.title === 'ready to cut', null, { timeout: 90000 })
const made = await page.evaluate(() => window.stills(192))
let bytes = 0
for (const [name, url] of Object.entries(made)) {
  const b = Buffer.from(url.split(',')[1], 'base64')
  bytes += b.length
  writeFileSync(join(out, `${name}.webp`), b)
}
console.log(Object.keys(made).length, 'pictures,', Math.round(bytes / 1024), 'KB')
await browser.close()
await server.close()
