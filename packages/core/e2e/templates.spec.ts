import { test, expect } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// Every app starter in templates.json (official and community) against the
// local build: the CDN tyrell-components URL is served from this package, so
// a component change that breaks a starter fails here before it ships.
const PKG = fileURLToPath(new URL('..', import.meta.url))
const ROOT = path.join(PKG, '../cljs/public/templates')
const { templates } = JSON.parse(fs.readFileSync(path.join(ROOT, 'templates.json'), 'utf8'))
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' }

for (const t of templates as { id: string; path: string }[]) {
  test(`starter ${t.id}: loads clean, every tag and icon resolves, no sideways scroll`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => m.type() === 'error' && !m.text().startsWith('Failed to load resource') && errors.push(m.text()))

    await page.route('**/npm/tyrell-components@*/**', (route) => {
      const file = new URL(route.request().url()).pathname.replace(/^\/npm\/tyrell-components@[^/]+\//, '')
      route.fulfill({ path: path.join(PKG, file) })
    })
    await page.route('**/templates/**', (route) => {
      const file = path.join(ROOT, new URL(route.request().url()).pathname.replace(/^\/templates\//, ''))
      if (!file.startsWith(ROOT) || !fs.existsSync(file)) return route.fulfill({ status: 404 })
      route.fulfill({ path: file, contentType: TYPES[path.extname(file)] })
    })

    await page.goto(`/templates/${t.path}`)
    await page.waitForLoadState('networkidle')

    expect(errors, 'page errors').toEqual([])

    // Icons registered by icons.js render on the registry's next idle callback,
    // which networkidle doesn't wait for: poll until they settle (also lets the
    // layout settle before the overflow check).
    await expect.poll(() => page.evaluate(() => {
      const notFound = document.createElement('ty-icon').shadowRoot!.querySelector('slot')!.innerHTML
      return [...new Set([...document.querySelectorAll('ty-icon[name]')]
        .filter((i) => i.shadowRoot!.querySelector('slot')!.innerHTML === notFound)
        .map((i) => i.getAttribute('name')))]
    }), { message: 'icon names not registered (regenerate icons.js: packages/cljs/scripts/template-icons.mjs)' }).toEqual([])

    const report = await page.evaluate(() => {
      const all = [...document.querySelectorAll('*')]
      const undefinedTags = [...new Set(all.map((e) => e.localName).filter((n) => n.startsWith('ty-') && !customElements.get(n)))]
      return { undefinedTags, overflow: document.documentElement.scrollWidth - window.innerWidth }
    })
    expect(report.undefinedTags, 'ty-* tags that are not Tyrell components').toEqual([])
    expect(report.overflow, 'page scrolls sideways').toBeLessThanOrEqual(0)
  })
}
