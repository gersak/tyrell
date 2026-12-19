import { test, expect, Page } from '@playwright/test'

// Geometry (no screenshots) for the dates group in LTR and RTL, on Chromium,
// Firefox and WebKit: what sits on which inline edge, where the popup opens,
// that panels are really visible, that arrows/keys are mirrored, and that the
// dark theme keeps text distinguishable from its background.

type Dir = 'ltr' | 'rtl'
const NOW = new Date('2026-03-18T10:00:00')

async function setup(page: Page, dir: Dir, markup: string, dark = false) {
  await page.clock.setFixedTime(NOW)
  await page.goto('/e2e/fixture.html')
  await page.evaluate(({ dir, markup, dark }) => {
    const root = document.documentElement
    root.dir = dir
    root.lang = dir === 'rtl' ? 'ar' : 'en-US'
    if (dark) root.classList.add('dark')
    document.body.style.background = 'var(--ty-surface-canvas)'
    document.getElementById('app')!.innerHTML = markup
  }, { dir, markup, dark })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
}

const box = async (page: Page, sel: string) => {
  const b = await page.locator(sel).first().boundingBox()
  expect(b, `${sel} has a box`).not.toBeNull()
  return b!
}
const right = (b: { x: number; width: number }) => b.x + b.width

async function noHorizontalOverflow(page: Page) {
  const { sw, cw } = await page.evaluate(() => ({
    sw: document.scrollingElement!.scrollWidth, cw: document.scrollingElement!.clientWidth,
  }))
  expect(sw, 'no horizontal page overflow').toBeLessThanOrEqual(cw + 1)
}

for (const dir of ['ltr', 'rtl'] as Dir[]) {
  const rtl = dir === 'rtl'

  test.describe(`dates geometry ${dir}`, () => {
    test('calendar navigation: arrows on the inline-end, prev at inline-start, chevrons mirrored', async ({ page }) => {
      await setup(page, dir, `<div style="width:320px"><ty-calendar id="c" value="2026-03-12"></ty-calendar></div>`)
      const title = await box(page, '#c .nav-title')
      const prev = await box(page, '#c [class*="-prev"]')
      const next = await box(page, '#c [class*="-next"]')
      if (rtl) {
        expect(right(next), 'arrows left of the title').toBeLessThanOrEqual(title.x)
        expect(prev.x, 'prev is the right-hand arrow').toBeGreaterThan(next.x)
      } else {
        expect(prev.x, 'arrows right of the title').toBeGreaterThanOrEqual(right(title))
        expect(prev.x).toBeLessThan(next.x)
      }
      // Arrow glyph points outward: prev points to the inline-start side.
      const flipped = await page.locator('#c [class*="-prev"] svg').evaluate((s) => getComputedStyle(s).transform)
      if (rtl) expect(flipped, 'prev chevron mirrored').toMatch(/matrix\(-1/)
      else expect(flipped === 'none' || !/matrix\(-1/.test(flipped)).toBe(true)
      await noHorizontalOverflow(page)
    })

    test('day grid: the first weekday column is at the inline-start edge', async ({ page }) => {
      await setup(page, dir, `<div style="width:320px"><ty-calendar id="c" value="2026-03-12"></ty-calendar></div>`)
      const cells = page.locator('#c .calendar-day-cell')
      const first = (await cells.nth(0).boundingBox())!
      const second = (await cells.nth(1).boundingBox())!
      if (rtl) expect(first.x, 'first day cell is right of the second').toBeGreaterThan(second.x)
      else expect(first.x).toBeLessThan(second.x)
      // the selected day is really painted inside the calendar
      const cal = await box(page, '#c')
      const sel = await box(page, '#c .calendar-day-cell.selected')
      expect(sel.width).toBeGreaterThan(0)
      expect(sel.x).toBeGreaterThanOrEqual(cal.x - 1)
      expect(right(sel)).toBeLessThanOrEqual(right(cal) + 1)
    })

    test('day grid: ArrowRight moves focus to the visually right-hand day', async ({ page }) => {
      await setup(page, dir, `<div style="width:320px"><ty-calendar id="c" value="2026-03-12"></ty-calendar></div>`)
      const from = await box(page, '#c .calendar-day-cell.selected')
      await page.locator('#c .calendar-day-cell.selected').focus()
      await page.keyboard.press('ArrowRight')
      const to = (await page.evaluate(() => {
        const m = document.querySelector('#c')!.shadowRoot!.querySelector('ty-calendar-month')!.shadowRoot!
        const r = (m.activeElement as HTMLElement).getBoundingClientRect()
        return { x: r.x, y: r.y }
      }))
      expect(Math.abs(to.y - from.y), 'same row').toBeLessThan(2)
      expect(to.x, 'focus moved right').toBeGreaterThan(from.x)
    })

    test('day grid header: weekday labels do not touch or overlap (size sm)', async ({ page }) => {
      await setup(page, dir, `<div style="width:300px"><ty-calendar id="c" size="sm" value="2026-03-12"></ty-calendar></div>`)
      const gaps = await page.evaluate(() => {
        const m = document.querySelector('#c')!.shadowRoot!.querySelector('ty-calendar-month')!.shadowRoot!
        const heads = [...m.querySelectorAll('[role="columnheader"]')] as HTMLElement[]
        const boxes = heads.map((h) => {
          const r = document.createRange(); r.selectNodeContents(h)
          const b = r.getBoundingClientRect()
          return { l: b.left, r: b.right }
        }).sort((a, b) => a.l - b.l)
        return boxes.slice(1).map((b, i) => b.l - boxes[i].r)
      })
      expect(gaps.length).toBe(6)
      for (const g of gaps) expect(g, 'visible gap between weekday labels').toBeGreaterThanOrEqual(2)
    })

    test('month view: grid is visible inside the calendar, first month at inline-start', async ({ page }) => {
      await setup(page, dir, `<div style="width:320px"><ty-calendar id="c" value="2026-03-12"></ty-calendar></div>`)
      await page.locator('#c .nav-title').click()
      const cal = await box(page, '#c')
      const grid = await box(page, '#c .month-grid')
      expect(grid.width * grid.height).toBeGreaterThan(0)
      expect(grid.x).toBeGreaterThanOrEqual(cal.x - 1)
      expect(right(grid)).toBeLessThanOrEqual(right(cal) + 1)
      const jan = await box(page, '#c [data-month="1"]')
      const feb = await box(page, '#c [data-month="2"]')
      if (rtl) expect(jan.x).toBeGreaterThan(feb.x)
      else expect(jan.x).toBeLessThan(feb.x)
      await expect(page.locator('#c ty-calendar-month')).toHaveCount(0)
    })

    test('date-picker stub: icon and clear button on the inline-end, text aligned to start', async ({ page }) => {
      await setup(page, dir, `<div style="width:320px"><ty-date-picker id="dp" value="2026-03-12"></ty-date-picker></div>`)
      const stub = await box(page, '#dp .date-picker-stub')
      const icon = await box(page, '#dp .stub-arrow')
      const clear = await box(page, '#dp .stub-clear')
      const textInk = await page.locator('#dp .stub-text').evaluate((el) => {
        const r = document.createRange(); r.selectNodeContents(el)
        const b = r.getBoundingClientRect(); return { l: b.left, r: b.right }
      })
      if (rtl) {
        expect(right(icon), 'icon left of the text').toBeLessThanOrEqual(textInk.l + 1)
        expect(right(clear)).toBeLessThanOrEqual(textInk.l + 1)
        expect(icon.x, 'icon at the very end (left)').toBeLessThan(clear.x)
        expect(right(stub) - textInk.r, 'text hugs the right edge').toBeLessThan(24)
      } else {
        expect(icon.x).toBeGreaterThanOrEqual(textInk.r - 1)
        expect(clear.x).toBeGreaterThanOrEqual(textInk.r - 1)
        expect(icon.x).toBeGreaterThan(clear.x)
        expect(textInk.l - stub.x, 'text hugs the left edge').toBeLessThan(24)
      }
    })

    test('date-picker label and error line sit at the inline-start edge', async ({ page }) => {
      await setup(page, dir, `<div style="width:320px"><ty-date-picker id="dp" label="${rtl ? 'التاريخ' : 'Date'}" error="${rtl ? 'خطأ' : 'Bad'}"></ty-date-picker></div>`)
      const stub = await box(page, '#dp .date-picker-stub')
      const ink = async (sel: string) => page.locator(sel).first().evaluate((el) => {
        const r = document.createRange(); r.selectNodeContents(el)
        const b = r.getBoundingClientRect(); return { l: b.left, r: b.right }
      })
      for (const sel of ['#dp label', '#dp .error-message']) {
        const b = await ink(sel)
        if (rtl) expect(right(stub) - b.r, `${sel} at right`).toBeLessThan(16)
        else expect(b.l - stub.x, `${sel} at left`).toBeLessThan(16)
      }
    })

    test('date-picker popup opens aligned with the field\'s inline-start edge, inside the viewport', async ({ page, isMobile }) => {
      test.skip(!!isMobile, 'mobile uses the native input')
      await setup(page, dir, `<div style="width:420px;margin-inline-start:200px"><ty-date-picker id="dp" value="2026-03-12"></ty-date-picker></div>`)
      await page.locator('#dp .date-picker-stub').click()
      await expect(page.locator('#dp .calendar-content')).toBeVisible()
      await page.waitForTimeout(100)
      const stub = await box(page, '#dp .date-picker-stub')
      const pop = await box(page, '#dp .calendar-content')
      if (rtl) expect(Math.abs(right(pop) - right(stub)), 'right edges line up').toBeLessThan(10)
      else expect(Math.abs(pop.x - stub.x), 'left edges line up').toBeLessThan(10)
      expect(pop.y, 'opens below the field').toBeGreaterThanOrEqual(stub.y + stub.height - 1)
      const vw = page.viewportSize()!.width
      expect(pop.x).toBeGreaterThanOrEqual(0)
      expect(right(pop)).toBeLessThanOrEqual(vw)
      await noHorizontalOverflow(page)
    })

    test('date-picker popup near the inline-end viewport edge stays inside the viewport', async ({ page, isMobile }) => {
      test.skip(!!isMobile, 'mobile uses the native input')
      // A narrow field hugging the far edge: popup (wider than the field) must flip/clamp.
      await setup(page, dir, `<div style="display:flex;justify-content:flex-end"><div style="width:160px"><ty-date-picker id="dp" value="2026-03-12"></ty-date-picker></div></div>`)
      await page.locator('#dp .date-picker-stub').click()
      await expect(page.locator('#dp .calendar-content')).toBeVisible()
      await page.waitForTimeout(100)
      const pop = await box(page, '#dp .calendar-content')
      const vw = page.viewportSize()!.width
      expect(pop.x, 'popup left inside viewport').toBeGreaterThanOrEqual(0)
      expect(right(pop), 'popup right inside viewport').toBeLessThanOrEqual(vw + 0.5)
      expect(pop.width).toBeGreaterThan(200)
    })

    test('with-time: hours are left of minutes (times read left-to-right in both directions)', async ({ page, isMobile }) => {
      test.skip(!!isMobile, 'mobile uses the native input')
      await setup(page, dir, `<div style="width:320px"><ty-date-picker id="dp" with-time value="2026-03-12T14:30"></ty-date-picker></div>`)
      await page.locator('#dp .date-picker-stub').click()
      await expect(page.locator('#dp .time-hour')).toBeVisible()
      const h = await box(page, '#dp .time-hour')
      const m = await box(page, '#dp .time-minute')
      expect(h.x).toBeLessThan(m.x)
    })

    test('built-in texts: English by default, Arabic through their attributes', async ({ page, isMobile }) => {
      const ar = `placeholder="اختر تاريخًا" time-label="الوقت" hours-label="الساعات" minutes-label="الدقائق" no-date-label="اختر يومًا" prev-month-label="الشهر السابق" next-month-label="الشهر التالي" months-view-label="اختر الشهر والسنة"`
      await setup(page, dir, `<div style="width:320px"><ty-date-picker id="dp" with-time ${rtl ? ar : ''}></ty-date-picker></div>`)
      await expect(page.locator('#dp .stub-text')).toHaveText(rtl ? 'اختر تاريخًا' : 'Select date...')
      if (isMobile) return // native input: no popup
      await page.locator('#dp .date-picker-stub').click()
      await expect(page.locator('#dp .time-label')).toHaveText(rtl ? 'الوقت' : 'Time')
      await expect(page.locator('#dp .time-summary-date')).toHaveText(rtl ? 'اختر يومًا' : 'Pick a day')
      await expect(page.locator('#dp .time-section')).toHaveAttribute('aria-label', rtl ? 'الوقت' : 'Time')
      await expect(page.locator('#dp .time-hour')).toHaveAttribute('aria-label', rtl ? 'الساعات' : 'Hours')
      await expect(page.locator('#dp .time-minute')).toHaveAttribute('aria-label', rtl ? 'الدقائق' : 'Minutes')
      await expect(page.locator('#dp ty-calendar-navigation .nav-month-prev')).toHaveAttribute('aria-label', rtl ? 'الشهر السابق' : 'Previous month')
      await expect(page.locator('#dp ty-calendar-navigation .nav-month-next')).toHaveAttribute('aria-label', rtl ? 'الشهر التالي' : 'Next month')
      await expect(page.locator('#dp ty-calendar-navigation .nav-title')).toHaveAttribute('aria-label', rtl ? 'اختر الشهر والسنة' : 'Choose month and year')
    })
  })
}

test.describe('dates dark theme contrast', () => {
  for (const dir of ['ltr', 'rtl'] as Dir[]) {
    test(`text differs from its background (${dir})`, async ({ page, isMobile }) => {
      await setup(page, dir, `<div style="width:320px"><ty-date-picker id="dp" value="2026-03-12"></ty-date-picker><ty-calendar id="c" value="2026-03-12"></ty-calendar></div>`, true)
      const pairs = await page.evaluate(() => {
        const bgOf = (el: Element | null): string => {
          let n: any = el
          while (n) {
            if (n instanceof Element) {
              const bg = getComputedStyle(n).backgroundColor
              if (bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') return bg
            }
            n = n.parentNode instanceof ShadowRoot ? n.parentNode.host : n.parentNode
          }
          return getComputedStyle(document.body).backgroundColor
        }
        const dp = document.querySelector('#dp')!.shadowRoot!
        const cal = document.querySelector('#c')!.shadowRoot!
        const m = cal.querySelector('ty-calendar-month')!.shadowRoot!
        const nav = cal.querySelector('ty-calendar-navigation')!.shadowRoot!
        const pick = (el: Element) => ({ fg: getComputedStyle(el).color, bg: bgOf(el) })
        return {
          stub: pick(dp.querySelector('.stub-text')!),
          day: pick(m.querySelector('.calendar-day-cell:not(.other-month):not(.selected)')!),
          selected: pick(m.querySelector('.calendar-day-cell.selected')!),
          title: pick(nav.querySelector('.nav-title')!),
          page: getComputedStyle(document.body).backgroundColor,
        }
      })
      // canvas actually went dark
      const lum = (c: string) => {
        const n = c.match(/[\d.]+/g)!.map(Number)
        return c.startsWith('rgb') ? (0.2126 * n[0] + 0.7152 * n[1] + 0.0722 * n[2]) / 255 : NaN
      }
      for (const [k, v] of Object.entries(pairs)) {
        if (typeof v === 'string') continue
        expect(v.fg, `${k}: fg differs from bg`).not.toBe(v.bg)
      }
      const pageL = lum(pairs.page)
      if (!Number.isNaN(pageL)) expect(pageL, 'dark canvas').toBeLessThan(0.3)
      const dayL = lum(pairs.day.fg)
      if (!Number.isNaN(dayL)) expect(dayL, 'light text on dark').toBeGreaterThan(0.6)
      void isMobile
    })
  }
})
