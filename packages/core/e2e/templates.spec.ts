import { test, expect } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { openTemplate } from './template-helpers'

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

// Coverage: templates are where agents look up which component fits where, so
// every official starter shows the everyday set, together they show every
// public component, and templates.json's `components` list matches the markup.
const ALIASES: Record<string, string> = { 'ty-dialog': 'ty-modal', 'ty-copy-field': 'ty-copy', 'ty-selected-tags': 'ty-selected-options' }
const EVERY_STARTER = ['ty-button', 'ty-icon', 'ty-tag', 'ty-input', 'ty-popup', 'ty-tooltip', 'ty-modal', 'ty-tabs', 'ty-tab', 'ty-scroll-container', 'ty-sortable']
const PUBLIC = [...EVERY_STARTER, 'ty-calendar', 'ty-calendar-month', 'ty-checkbox', 'ty-copy', 'ty-date-picker', 'ty-file-upload', 'ty-option',
  'ty-radio', 'ty-radio-group', 'ty-resize-observer', 'ty-select', 'ty-selected-options', 'ty-step', 'ty-switch', 'ty-textarea', 'ty-wizard']
const used = (t: { path: string }) => new Set([...fs.readFileSync(path.join(ROOT, t.path), 'utf8').matchAll(/<(ty-[a-z-]+)/g)].map(([, n]) => ALIASES[n] ?? n))

test('starters cover the components', () => {
  const official = (templates as { id: string; path: string; official?: boolean; components?: string[] }[]).filter((t) => t.official)
  const all = new Set<string>()
  for (const t of official) {
    const u = used(t)
    u.forEach((n) => all.add(n))
    expect(EVERY_STARTER.filter((n) => !u.has(n)), `${t.id} is missing`).toEqual([])
    expect([...(t.components ?? [])].sort(), `${t.id}: templates.json components ≠ markup`).toEqual([...u].sort())
  }
  expect(PUBLIC.filter((n) => !all.has(n)), 'no starter shows').toEqual([])
})

// The viewer already has its own bar: the "All starters" pill belongs to a page opened on its own.
// (Its inline display:flex once overrode `hidden`, so a click in the preview loaded the gallery inside the preview frame.)
for (const t of (templates as { id: string; path: string }[])) {
  test(`starter ${t.id}: the gallery pill shows on its own, not inside the viewer`, async ({ page }) => {
    await page.route('**/npm/tyrell-components@*/**', (route) => route.fulfill({ path: path.join(PKG, new URL(route.request().url()).pathname.replace(/^\/npm\/tyrell-components@[^/]+\//, '')) }))
    await page.route('**/templates/**', (route) => {
      const file = path.join(ROOT, new URL(route.request().url()).pathname.replace(/^\/templates\//, ''))
      if (!file.startsWith(ROOT) || !fs.existsSync(file)) return route.fulfill({ status: 404 })
      route.fulfill({ path: file, contentType: TYPES[path.extname(file)] })
    })
    await page.goto(`/templates/view.html?t=${t.id}`)
    const frame = page.frameLocator('#frame')
    await expect(frame.locator('body')).toBeAttached()
    await expect(frame.locator('#gallery-link')).toBeHidden()
    await page.goto(`/templates/${t.path}`)
    await expect(page.locator('#gallery-link')).toBeVisible()
  })
}

// An id is used once per page, also after the page's script has run (a ty-tab id repeated on the element inside it broke Ledger's checks once).
for (const t of (templates as { id: string }[])) {
  test(`starter ${t.id}: every id is unique`, async ({ page }) => {
    await openTemplate(page, t.id)
    const dup = await page.evaluate(() => {
      const n: Record<string, number> = {}
      document.querySelectorAll('[id]').forEach((e) => (n[e.id] = (n[e.id] ?? 0) + 1))
      return Object.entries(n).filter(([, c]) => c > 1).map(([id, c]) => `${id} ×${c}`)
    })
    expect(dup).toEqual([])
  })
}

// The non-English starters set every built-in text attribute their components
// show (and the ty-sortable labels), so no English default is left in them.
const ENGLISH = /^(Copy to clipboard|Copied!|Copy failed|Close modal|Close|Clear selection|Searching…|Search\.\.\.|No options available|Selected|Available|Steps|Select date\.\.\.|Time|Hours|Minutes|Pick a day|Previous (month|year)|Next (month|year)|Choose month and year|Back to days|Show password|Hide password|Retry|Couldn't load\.|Drop files here.*)$|^Remove |^Step \d|step \d+ of|^\d+ tabs$|files? selected|^Accepted:/
for (const id of ['qamar', 'chalou', 'shizuku']) {
  test(`starter ${id}: no English built-in text`, async ({ page }) => {
    await openTemplate(page, id)
    const found = await page.evaluate((src) => {
      const re = new RegExp(src)
      const hits: string[] = []
      const walk = (root: Document | ShadowRoot, inShadow: boolean) => {
        for (const el of root.querySelectorAll('*')) {
          if (inShadow) {
            for (const a of ['aria-label', 'placeholder', 'title']) {
              const v = el.getAttribute(a)?.trim()
              if (v && re.test(v)) hits.push(`${(root as ShadowRoot).host.localName} [${a}] ${v}`)
            }
            for (const n of el.childNodes) {
              const v = n.nodeType === 3 ? n.textContent!.trim() : ''
              if (v && re.test(v)) hits.push(`${(root as ShadowRoot).host.localName} ${v}`)
            }
          }
          if (el.shadowRoot) walk(el.shadowRoot, true)
        }
      }
      walk(document, false)
      return [...new Set(hits)]
    }, ENGLISH.source)
    expect(found).toEqual([])
  })
}

// The gallery shows stills, not live pages: a starter without them would show a broken image.
test('every starter has a light and a dark thumbnail', () => {
  for (const t of templates as { id: string }[]) {
    for (const theme of ['light', 'dark']) {
      expect(fs.existsSync(path.join(ROOT, 'thumbs', `${t.id}-${theme}.webp`)), `${t.id}-${theme}.webp — run \`npm run thumbs\``).toBe(true)
    }
  }
})

// The gallery's search and tag filters, checked against templates.json itself so a new starter needs no test change.
test('gallery: search and tags filter the cards, the URL keeps the state', async ({ page }) => {
  await page.route('**/npm/tyrell-components@*/**', (route) => route.fulfill({ path: path.join(PKG, new URL(route.request().url()).pathname.replace(/^\/npm\/tyrell-components@[^/]+\//, '')) }))
  await page.route('**/templates/**', (route) => {
    const file = path.join(ROOT, new URL(route.request().url()).pathname.replace(/^\/templates\//, ''))
    if (!file.startsWith(ROOT) || !fs.existsSync(file)) return route.fulfill({ status: 404 })
    route.fulfill({ path: file, contentType: TYPES[path.extname(file)] })
  })
  const all = templates as { id: string; name: string; tags?: string[] }[]
  await page.goto('/templates/index.html')
  await expect(page.locator('a.card[data-find]')).toHaveCount(all.length)
  const shown = () => page.locator('a.card[data-find]:visible').evaluateAll((cs) => cs.map((c) => new URL((c as HTMLAnchorElement).href).searchParams.get('t')))

  const tag = all.flatMap((t) => t.tags ?? [])[0]
  // Picked from the "All tags" popup (every tag is there), which stays open for more picks;
  // the active tag then shows in the row too, and a click there drops it.
  await page.locator('#all-tags').click()
  await page.locator(`#tag-list [data-tag="${tag}"]`).click()
  await expect(page.locator('#tag-list')).toBeVisible()
  expect(await shown()).toEqual(all.filter((t) => t.tags?.includes(tag)).map((t) => t.id))
  expect(new URL(page.url()).searchParams.getAll('tag')).toEqual([tag])
  await page.keyboard.press('Escape')
  await page.locator(`#tags [data-tag="${tag}"]`).click()
  expect(await shown()).toEqual(all.map((t) => t.id))

  const type = async (text: string) => {
    await page.locator('#q').click()
    await page.keyboard.press('ControlOrMeta+A')
    await page.keyboard.type(text)
  }
  await type(all[1].name.toUpperCase())
  const name = all[1].name
  const byName = all.filter((t) => `${t.name} ${t.id}`.toLowerCase().includes(name.toLowerCase())).map((t) => t.id)
  await expect.poll(shown, 'search is case-insensitive and finds by name').toEqual(expect.arrayContaining([all[1].id]))
  await expect.poll(async () => (await shown()).length, 'and narrows the list').toBeLessThan(all.length)
  expect(byName).toContain(all[1].id)
  await expect.poll(() => new URL(page.url()).searchParams.get('q')).toBe(name.toUpperCase())

  await type('no starter is called this')
  await expect(page.locator('#none')).toBeVisible()
  expect(await shown()).toEqual([])
  await expect(page.locator('#community-empty')).toBeHidden()

  // a shared link restores the filter
  await page.goto(`/templates/index.html?tag=${encodeURIComponent(tag)}`)
  await expect(page.locator('a.card[data-find]')).toHaveCount(all.length)
  expect(await shown()).toEqual(all.filter((t) => t.tags?.includes(tag)).map((t) => t.id))
})
