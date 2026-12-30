/* node scripts/coach-sheet/cut.mjs jobs.json outdir : transparent pictures of the coach. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import { createServer } from 'vite'

const here = dirname(fileURLToPath(import.meta.url))
const [jobsFile, out] = process.argv.slice(2)
const jobs = JSON.parse(readFileSync(jobsFile, 'utf8'))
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
page.on('console', (m) => m.type() === 'error' && console.log(m.text()))
page.on('pageerror', (e) => console.log(String(e)))
await page.goto(
  `http://localhost:${server.config.server.port || server.httpServer.address().port}/?ids=idle&at=0`,
)
await page.waitForFunction(() => document.title === 'ready to cut', null, { timeout: 90000 })
for (const j of jobs) {
  const url = await page.evaluate((x) => window.cut(x), j)
  writeFileSync(join(out, `${j.name}.png`), Buffer.from(url.split(',')[1], 'base64'))
}
await browser.close()
await server.close()
