import { test, expect, Page } from '@playwright/test'
import { mount } from './helpers'

/**
 * Overlay geometry in LTR and RTL, on Chromium, Firefox and WebKit:
 * - ty-modal: panel centered and inside the viewport, close button on the
 *   panel's inline-end corner.
 * - ty-popup: opens under its trigger, start-aligned to the trigger's
 *   inline-start edge, inside the viewport.
 * - ty-tooltip: above its trigger, overlapping it horizontally, in view.
 * - no horizontal page overflow; dark theme text differs from its background.
 */

type Dir = 'ltr' | 'rtl'
const DIRS: Dir[] = ['ltr', 'rtl']
type Box = { x: number; y: number; w: number; h: number; r: number; b: number }

async function setup(page: Page, dir: Dir, html: string, dark = false) {
  await page.setViewportSize({ width: 800, height: 600 })
  await mount(page, html)
  await page.evaluate(({ dir, dark }) => {
    document.documentElement.dir = dir
    document.documentElement.lang = dir === 'rtl' ? 'ar' : 'en'
    if (dark) document.documentElement.classList.add('dark')
    document.body.style.background = 'var(--ty-surface-canvas)'
  }, { dir, dark })
}

const box = (page: Page, fn: string): Promise<Box> =>
  page.evaluate((fn) => {
    const el = new Function(`return (${fn})`)() as Element
    const r = el.getBoundingClientRect()
    return { x: r.left, y: r.top, w: r.width, h: r.height, r: r.right, b: r.bottom }
  }, fn)

const noHorizontalOverflow = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)

const MODAL = (dir: Dir) => `<ty-modal id="m"><div id="panel" style="width: 300px; height: 140px; padding: 16px; border-radius: 12px;" class="ty-floating ty-text">${dir === 'rtl' ? 'مرحبا بالعالم' : 'Hello world'}</div></ty-modal>`

async function openModal(page: Page) {
  await page.evaluate(() => document.getElementById('m')!.setAttribute('open', ''))
  await page.waitForTimeout(350)
}

async function openPopup(page: Page) {
  await page.evaluate(() => new Promise<void>((r) => {
    const p = document.getElementById('p') as any
    p.addEventListener('open', () => r(), { once: true })
    p.openPopup()
  }))
  await page.waitForTimeout(300)
}

const popupPanel = `document.getElementById('content')`

for (const dir of DIRS) {
  test.describe(`overlays geometry ${dir}`, () => {
    test(`modal: panel centered and inside the viewport (${dir})`, async ({ page }) => {
      await setup(page, dir, MODAL(dir))
      await openModal(page)
      const p = await box(page, `document.getElementById('panel')`)
      expect(Math.abs(p.x + p.w / 2 - 400)).toBeLessThanOrEqual(10)
      expect(p.x).toBeGreaterThanOrEqual(0)
      expect(p.r).toBeLessThanOrEqual(800)
      await noHorizontalOverflow(page)
    })

    test(`modal: close button on the inline-end corner (${dir})`, async ({ page }) => {
      await setup(page, dir, MODAL(dir))
      await openModal(page)
      const p = await box(page, `document.getElementById('panel')`)
      const c = await box(page, `document.getElementById('m').shadowRoot.querySelector('.close-button')`)
      expect(c.w).toBeGreaterThan(0)
      if (dir === 'ltr') expect(c.x).toBeGreaterThan(p.x + p.w / 2)
      else expect(c.r).toBeLessThan(p.x + p.w / 2)
      expect(c.b).toBeLessThanOrEqual(p.y + 20) // top corner
    })

    test(`popup bottom-start: under the trigger, on its inline-start edge (${dir})`, async ({ page }) => {
      await setup(page, dir, `<div style="padding-top: 20px"><button id="a" style="width: 90px">Open<ty-popup id="p" placement="bottom-start"><div id="content" class="ty-floating ty-text" style="width: 180px; height: 100px;">x</div></ty-popup></button></div>`)
      await openPopup(page)
      const a = await box(page, `document.getElementById('a')`)
      const c = await box(page, popupPanel)
      expect(c.y).toBeGreaterThanOrEqual(a.b)
      if (dir === 'ltr') expect(Math.abs(c.x - a.x)).toBeLessThanOrEqual(2)
      else expect(Math.abs(c.r - a.r)).toBeLessThanOrEqual(2)
      expect(c.x).toBeGreaterThanOrEqual(0)
      expect(c.r).toBeLessThanOrEqual(800)
      await noHorizontalOverflow(page)
    })

    test(`popup default placement: under the trigger, overlapping it, inside the viewport (${dir})`, async ({ page }) => {
      await setup(page, dir, `<div style="padding-top: 20px"><button id="a" style="width: 90px">Open<ty-popup id="p"><div id="content" class="ty-floating ty-text" style="width: 180px; height: 100px;">x</div></ty-popup></button></div>`)
      await openPopup(page)
      const a = await box(page, `document.getElementById('a')`)
      const c = await box(page, popupPanel)
      expect(c.y).toBeGreaterThanOrEqual(a.b)
      expect(c.x).toBeLessThan(a.r)
      expect(c.r).toBeGreaterThan(a.x)
      expect(c.x).toBeGreaterThanOrEqual(0)
      expect(c.r).toBeLessThanOrEqual(800)
    })

    test(`popup bottom-end on a trigger at the inline-end edge opens below, not beside (${dir})`, async ({ page }) => {
      const side = dir === 'ltr' ? 'flex-end' : 'flex-start' // physical right edge either way
      await setup(page, dir, `<div style="display: flex; justify-content: ${side}; padding-top: 20px"><button id="a" style="width: 90px">Open<ty-popup id="p" placement="bottom-end"><div id="content" style="width: 180px; height: 100px;">x</div></ty-popup></button></div>`)
      await openPopup(page)
      const a = await box(page, `document.getElementById('a')`)
      const c = await box(page, popupPanel)
      expect(c.y).toBeGreaterThanOrEqual(a.b)
    })

    test(`tooltip: above the trigger, overlapping it, text centered, in view (${dir})`, async ({ page }) => {
      await setup(page, dir, `<div style="padding-top: 100px"><button id="a">${dir === 'rtl' ? 'حفظ' : 'Save'}<ty-tooltip delay="0">${dir === 'rtl' ? 'احفظ التغييرات الآن' : 'Save your changes now'}</ty-tooltip></button></div>`)
      await page.locator('#a').hover()
      await page.waitForTimeout(300)
      const a = await box(page, `document.getElementById('a')`)
      const t = await box(page, `document.querySelector('.ty-tooltip-popover')`)
      expect(t.h).toBeGreaterThan(0)
      expect(t.b).toBeLessThanOrEqual(a.y + 1)
      expect(t.x).toBeLessThan(a.r)
      expect(t.r).toBeGreaterThan(a.x)
      expect(t.x).toBeGreaterThanOrEqual(0)
      expect(t.r).toBeLessThanOrEqual(800)
      expect(await page.evaluate(() => getComputedStyle(document.querySelector('.ty-tooltip-popover')!).textAlign)).toBe('center')
      expect(await page.evaluate(() => getComputedStyle(document.querySelector('.ty-tooltip-popover')!).direction)).toBe(dir)
    })

    test(`dark: tooltip and popup text differ from their background (${dir})`, async ({ page }) => {
      await setup(page, dir, `<div style="padding-top: 100px"><button id="a">A<ty-tooltip delay="0">tip</ty-tooltip><ty-popup id="p"><div id="content" class="ty-floating ty-text" style="width: 120px; height: 40px;">menu</div></ty-popup></button></div>`, true)
      await page.locator('#a').hover()
      await page.waitForTimeout(300)
      const colors = await page.evaluate(() => {
        const t = getComputedStyle(document.querySelector('.ty-tooltip-popover')!)
        const c = getComputedStyle(document.getElementById('content')!)
        const body = getComputedStyle(document.body)
        return { tFg: t.color, tBg: t.backgroundColor, cFg: c.color, cBg: c.backgroundColor, page: body.backgroundColor }
      })
      expect(colors.tFg).not.toBe(colors.tBg)
      expect(colors.cFg).not.toBe(colors.cBg)
      expect(colors.cBg, 'floating surface stands off the dark canvas').not.toBe(colors.page)
    })
  })
}
