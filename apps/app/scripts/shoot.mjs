// Pictures of app routes at 390 x 844 with the sample data, side by side in one file.
//
//   node scripts/shoot.mjs out.png /  "/food/" "/plan/|click:Edit"
//
// A route can be followed by steps: |click:<button or link name> |text:<any text> |wait:<ms>
// |scroll:<px> |js:<code> |fill:<label>=<value>. Settings through the environment:
// BASE, CHROME, THEME=light|dark, SCALE=1|2, FULL=1, W, H, SPLIT=1 (one file per route).
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { chromium } from '@playwright/test'

const [out = 'shots.png', ...routes] = process.argv.slice(2)
const base = process.env.BASE || 'http://localhost:4173'
const W = Number(process.env.W || 390)
const H = Number(process.env.H || 844)
const scale = Number(process.env.SCALE || 1)
const themes = (process.env.THEME || 'light').split(',')
mkdirSync(dirname(out), { recursive: true })

const browser = await chromium.launch({
  executablePath: process.env.CHROME || undefined,
  args: [
    process.env.ANGLE ? `--use-angle=${process.env.ANGLE}` : '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--enable-gpu',
    '--ignore-gpu-blocklist',
  ],
})
const shots = []
for (const theme of themes) {
  const ctx = await browser.newContext({
    viewport: { width: W, height: H },
    deviceScaleFactor: scale,
    colorScheme: theme,
    isMobile: true,
    hasTouch: true,
    permissions: ['geolocation'],
    geolocation: { latitude: 28.6139, longitude: 77.209 },
  })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => console.error('pageerror', e.message.slice(0, 400)))
  page.on('console', (m) => {
    if (m.type() === 'error') console.error('console', m.text().slice(0, 300))
  })
  for (const r of routes) {
    const [route, ...steps] = r.split('|')
    await page.goto(`${base}${route}`)
    await page.waitForTimeout(Number(process.env.WAIT || 2500))
    for (const s of steps) {
      const [kind, ...rest] = s.split(':')
      const arg = rest.join(':')
      try {
        if (kind === 'click') {
          const b = page
            .getByRole('button', { name: arg })
            .or(page.getByRole('link', { name: arg }))
          await b.first().click({ timeout: 4000 })
        } else if (kind === 'text') await page.getByText(arg).first().click({ timeout: 4000 })
        else if (kind === 'fill') {
          const [label, value] = arg.split('=')
          await page.getByLabel(label).first().fill(value, { timeout: 4000 })
        } else if (kind === 'wait') await page.waitForTimeout(Number(arg))
        else if (kind === 'scroll') await page.evaluate((y) => window.scrollBy(0, y), Number(arg))
        else if (kind === 'js') console.log('js', JSON.stringify(await page.evaluate(arg)))
      } catch (e) {
        console.error('step failed', s, String(e.message).split('\n')[0])
      }
      if (kind !== 'wait') await page.waitForTimeout(700)
    }
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    if (wide > 0) console.error(`${route} is ${wide}px too wide`)
    const png = await page.screenshot({ fullPage: process.env.FULL === '1' })
    shots.push(png)
    if (process.env.SPLIT) writeFileSync(out.replace(/\.png$/, `-${shots.length}.png`), png)
  }
  await ctx.close()
}
const page = await browser.newPage({ deviceScaleFactor: scale })
await page.setViewportSize({ width: shots.length * (W + 16) + 16, height: 100 })
await page.setContent(
  `<body style="margin:0;padding:16px;display:flex;gap:16px;align-items:flex-start;background:#8a8d93">${shots
    .map((b) => `<img width="${W}" src="data:image/png;base64,${b.toString('base64')}">`)
    .join('')}</body>`,
)
await page.waitForTimeout(200)
await page.screenshot({ path: out, fullPage: true })
await browser.close()
