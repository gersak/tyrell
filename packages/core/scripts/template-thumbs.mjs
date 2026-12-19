#!/usr/bin/env node
/**
 * Renders every starter (light and dark) against the local build and writes
 * packages/cljs/public/templates/thumbs/<id>-<theme>.webp, 960x600. The gallery shows these instead of
 * running nine live pages; the viewer shows one while the real template loads.
 * Run after a template or the library changed visibly: npm run thumbs [id ...]
 */
import { chromium } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const PKG = fileURLToPath(new URL('..', import.meta.url))
const ROOT = path.join(PKG, '../cljs/public/templates')
const OUT = path.join(ROOT, 'thumbs')
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' }
const only = process.argv.slice(2)
const templates = JSON.parse(fs.readFileSync(path.join(ROOT, 'templates.json'), 'utf8')).templates.filter((t) => !only.length || only.includes(t.id))
const css = fs.readFileSync(path.join(PKG, 'e2e/templates-screenshot.css'), 'utf8')

fs.mkdirSync(OUT, { recursive: true })
const browser = await chromium.launch({ args: ['--disable-lcd-text'] })
for (const t of templates) {
  for (const theme of ['light', 'dark']) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', timezoneId: 'UTC' })
    const page = await ctx.newPage()
    await page.route('**/npm/tyrell-components@*/**', (r) => r.fulfill({ path: path.join(PKG, new URL(r.request().url()).pathname.replace(/^\/npm\/tyrell-components@[^/]+\//, '')) }))
    await page.route('**/templates/**', (r) => {
      const file = path.join(ROOT, new URL(r.request().url()).pathname.replace(/^\/templates\//, ''))
      if (!file.startsWith(ROOT) || !fs.existsSync(file)) return r.fulfill({ status: 404 })
      r.fulfill({ path: file, contentType: TYPES[path.extname(file)] })
    })
    await page.clock.setFixedTime(new Date('2026-12-16T10:00:00Z'))
    await page.addInitScript((theme) => {
      localStorage.setItem('theme', theme)
      let s = 42
      Math.random = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646
      window.setInterval = () => 0 // no live tickers in a still
    }, theme)
    await page.goto(`https://thumbs.local/templates/${t.path}`)
    await page.waitForLoadState('networkidle')
    await page.addStyleTag({ content: css })
    // icons registered (idle callback), web fonts loaded, no later unicode-range subset still loading
    for (let i = 0; i < 40; i++) {
      const pending = await page.evaluate(async () => {
        await document.fonts.ready
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
        const none = document.createElement('ty-icon').shadowRoot.querySelector('slot').innerHTML
        const icons = [...document.querySelectorAll('ty-icon[name]')].filter((e) => e.shadowRoot.querySelector('slot').innerHTML === none).length
        return icons + [...document.fonts].filter((f) => f.status === 'loading').length
      })
      if (!pending) break
      await page.waitForTimeout(150)
    }
    await page.waitForTimeout(400)
    const png = (await page.screenshot()).toString('base64')
    // Encode with the browser itself: no image dependency to install.
    const webp = await page.evaluate(async (png) => {
      const img = new Image()
      img.src = `data:image/png;base64,${png}`
      await img.decode()
      const c = document.createElement('canvas')
      c.width = 960; c.height = 600
      const g = c.getContext('2d')
      g.imageSmoothingQuality = 'high'
      g.drawImage(img, 0, 0, 960, 600)
      const blob = await new Promise((r) => c.toBlob(r, 'image/webp', 0.82))
      return btoa(String.fromCharCode(...new Uint8Array(await blob.arrayBuffer())))
    }, png)
    const file = path.join(OUT, `${t.id}-${theme}.webp`)
    fs.writeFileSync(file, Buffer.from(webp, 'base64'))
    console.log(`${t.id}-${theme}.webp  ${(fs.statSync(file).size / 1024).toFixed(0)} KB`)
    await ctx.close()
  }
}
await browser.close()
