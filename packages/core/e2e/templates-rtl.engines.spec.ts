import { test, expect } from '@playwright/test'
import { openTemplate, overflow, exercise, tagVisible, openDialogGeo, attachmentProblems } from './template-helpers'

/**
 * Template geometry on Chromium, Firefox and WebKit: the RTL starter (qamar)
 * mirrors, its popups open attached and aligned to their trigger, tabs and the
 * wizard show their panels, the modal's close button sits on the left; and
 * the CJK starter's (shizuku) menus attach the same way.
 */

const DESKTOP = { width: 1440, height: 900 }
test.describe.configure({ timeout: 90_000 })
test.beforeEach(({}, info) => test.skip(!!info.project.use.hasTouch, 'desktop pointer geometry; touch turns menus into sheets'))

for (const [w, h] of [[1440, 900], [390, 844]]) {
  test(`qamar: rtl, no sideways scroll at ${w}px`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h })
    await openTemplate(page, 'qamar')
    expect(await page.evaluate(() => [document.documentElement.dir, document.documentElement.lang, getComputedStyle(document.body).direction])).toEqual(['rtl', 'ar', 'rtl'])
    expect(await overflow(page)).toBeLessThanOrEqual(0)
    // RTL overflow shows up as content left of 0, which scrollWidth can miss
    expect(await page.evaluate(() => [...document.querySelectorAll('body *')].filter((e) => {
      const r = e.getBoundingClientRect()
      return r.width > 0 && r.left < -1 && e.checkVisibility() && !e.closest('ty-modal, ty-tabs, [hidden], .sr-only, .visually-hidden') && getComputedStyle(e).position !== 'fixed'
    }).filter((e) => { // ignore content inside horizontally scrolling rails/tabs
      for (let p = e.parentElement; p; p = p.parentElement) if (['auto', 'scroll', 'hidden', 'clip'].includes(getComputedStyle(p).overflowX)) return false
      return true
    }).map((e) => `${e.localName}.${e.className}`).slice(0, 5))).toEqual([])
  })
}

test('qamar: text starts on the right, forward icons mirrored', async ({ page }) => {
  await page.setViewportSize(DESKTOP)
  await openTemplate(page, 'qamar')
  const r = await page.evaluate(() => ({
    align: [...new Set([...document.querySelectorAll('main p, main h1, main h2, main h3')].filter((e) => e.checkVisibility()).map((e) => getComputedStyle(e).textAlign))],
    flips: [...document.querySelectorAll('ty-icon[flip-rtl]')].map((e) => getComputedStyle(e).scale),
  }))
  expect(r.align.filter((a) => !['start', 'right', 'center'].includes(a)), 'left/justify-aligned text in RTL').toEqual([])
  expect(r.flips.length).toBeGreaterThan(0)
  expect(r.flips.filter((s) => s !== '-1 1'), 'ty-icon[flip-rtl] not mirrored').toEqual([])
})

test('attachment check: RTL start is the right edge; covering the trigger is not attached', () => {
  const box = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height }) as DOMRect
  const a = box(600, 100, 200, 40), vw = 1440, vh = 900
  const geo = (popup: DOMRect, rtl: boolean) => ({ anchor: a, popup, vw, vh, align: 'start' as const, rtl })
  expect(attachmentProblems(geo(box(500, 144, 300, 200), true), { aligned: true })).toEqual([]) // right edges meet
  expect(attachmentProblems(geo(box(600, 144, 300, 200), true), { aligned: true })).toHaveLength(1) // left-aligned in RTL
  expect(attachmentProblems(geo(box(600, 144, 300, 200), false), { aligned: true })).toEqual([])
  expect(attachmentProblems({ ...geo(box(30, 144, 220, 200), true), anchor: box(124, 100, 32, 40) }, { aligned: true })).toEqual([]) // start does not fit: centred fallback
  expect(attachmentProblems(geo(box(600, 120, 200, 200), false))).toHaveLength(1) // top 20px inside the trigger
})

for (const id of ['qamar', 'shizuku']) {
  test(`${id}: popups, selects, date-pickers open attached and aligned to the trigger`, async ({ page }) => {
    test.setTimeout(150_000)
    await page.setViewportSize(DESKTOP)
    await openTemplate(page, id)
    const all: string[] = []
    let n = 0
    for (const sel of ['ty-popup', 'ty-select', 'ty-date-picker'] as const) {
      const { count, problems } = await exercise(page, sel, false, true)
      n += count
      all.push(...problems)
    }
    expect(n).toBeGreaterThan(3)
    expect(all).toEqual([])
  })
}

test('qamar: every tab shows its panel (RTL slider)', async ({ page }) => {
  await page.setViewportSize(DESKTOP)
  await openTemplate(page, 'qamar')
  for (const { tag } of await tagVisible(page, 'ty-tabs', 'tabs')) {
    for (const tid of await page.locator(`[data-tv="${tag}"] > ty-tab`).evaluateAll((ts) => ts.map((t) => t.id))) {
      const btn = page.locator(`[data-tv="${tag}"] .tab-button[data-tab-id="${tid}"]`)
      await btn.click()
      await expect(btn).toHaveAttribute('aria-selected', 'true')
      await expect.poll(() => page.locator(`[data-tv="${tag}"]`).evaluate((host, tid) => {
        const h = host.getBoundingClientRect(), p = host.querySelector(`:scope > ty-tab[id="${tid}"]`)!.getBoundingClientRect()
        return p.width > 0 && Math.abs(p.left - h.left) < 2 && Math.abs(p.right - h.right) < 2
      }, tid), `panel ${tid} fills the tabs box`).toBe(true)
    }
  }
})

test('qamar: booking modal opens with its wizard step, close button on the left', async ({ page }) => {
  await page.setViewportSize(DESKTOP)
  await openTemplate(page, 'qamar')
  await page.locator('[data-stay-menu]').first().click()
  await page.waitForTimeout(400)
  await page.locator('[data-stay-action="book"]').filter({ visible: true }).first().click()
  const dialog = page.locator('ty-modal#book .ty-modal-dialog')
  await expect(dialog).toHaveAttribute('open', '')
  await page.waitForTimeout(400)
  const geo = await page.locator('ty-modal#book').evaluate((m) => {
    const d = m.shadowRoot!.querySelector('.ty-modal-dialog')!.getBoundingClientRect()
    const c = m.shadowRoot!.querySelector('.close-button')?.getBoundingClientRect()
    const w = m.querySelector('ty-wizard')!
    const step = w.querySelector(`:scope > ty-step[id="${w.getAttribute('active')}"]`) ?? w.querySelector('ty-step')!
    const s = step.getBoundingClientRect(), wr = w.getBoundingClientRect()
    return { d: [d.left, d.right], c: c && [c.left, c.right], stepIn: s.width > 0 && s.left >= wr.left - 2 && s.right <= wr.right + 2 }
  })
  if (geo.c) expect(geo.c[1], 'close button in the left half').toBeLessThan((geo.d[0] + geo.d[1]) / 2)
  expect(geo.stepIn, 'active wizard step inside the wizard').toBe(true)
  await page.keyboard.press('Escape')
  await expect(dialog).not.toHaveAttribute('open', '')
})

// In RTL the field starts on the right: its dropdown should line up with the
// field's right edge (inline-start), as it lines up with the left edge in LTR.
test('qamar: date-picker and select dropdowns align to the inline-start (right) edge', async ({ page }) => {
  await page.setViewportSize(DESKTOP)
  await openTemplate(page, 'qamar')
  const off: string[] = []
  const check = async (within: string, sel: 'ty-date-picker' | 'ty-select') => {
    for (const { tag, label } of await tagVisible(page, `${within} ${sel}`.trim(), `inl-${sel}`, '[disabled]')) {
      const el = page.locator(`[data-tv="${tag}"]`)
      await el.scrollIntoViewIfNeeded()
      await el.click()
      await page.waitForTimeout(500)
      const g = await openDialogGeo(page, tag, false)
      if (g && g.popup.width < g.anchor.width - 4 && Math.abs(g.popup.right - g.anchor.right) > 3)
        off.push(`${sel} "${label}": dropdown right ${Math.round(g.popup.right)} vs field right ${Math.round(g.anchor.right)} (left ${Math.round(g.popup.left)} vs ${Math.round(g.anchor.left)})`)
      await page.keyboard.press('Escape')
      await page.waitForTimeout(250)
    }
  }
  await check('', 'ty-date-picker')
  await page.locator('[data-stay-menu]').first().click()
  await page.waitForTimeout(400)
  await page.locator('[data-stay-action="book"]').filter({ visible: true }).first().click()
  await page.waitForTimeout(500)
  for (const step of await page.locator('ty-modal#book ty-wizard > ty-step').evaluateAll((ss) => ss.map((s) => s.id))) {
    await page.locator('ty-modal#book ty-wizard').evaluate((w, step) => w.setAttribute('active', step), step)
    await page.waitForTimeout(400)
    await check(`ty-modal#book ty-step#${step}`, 'ty-select')
    await check(`ty-modal#book ty-step#${step}`, 'ty-date-picker')
  }
  test.info().annotations.push({ type: 'rtl-align', description: off.join(' | ') })
  expect(off).toEqual([])
})
