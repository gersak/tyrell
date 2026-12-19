import { test, expect, Page } from '@playwright/test'
import { fieldLayoutProblems } from './template-helpers'

// Visual baselines for the dates group (ty-calendar, ty-calendar-month,
// ty-calendar-navigation, ty-date-picker) across dir x theme.
// "Today" is frozen so the current-day ring does not drift between runs.

const NOW = new Date('2026-03-18T10:00:00')

type Dir = 'ltr' | 'rtl'
type Theme = 'light' | 'dark'

const T = {
  ltr: { label: 'Arrival', placeholder: 'Pick a date', error: 'Date is required' },
  rtl: { label: 'تاريخ الوصول', placeholder: 'اختر تاريخًا', error: 'التاريخ مطلوب' },
}

async function setup(page: Page, dir: Dir, theme: Theme, markup: string) {
  await page.clock.setFixedTime(NOW)
  await page.goto('/e2e/fixture.html')
  await page.evaluate(({ dir, theme, markup }) => {
    const root = document.documentElement
    root.dir = dir
    root.lang = dir === 'rtl' ? 'ar' : 'en-US'
    if (theme === 'dark') root.classList.add('dark')
    document.body.style.background = 'var(--ty-surface-canvas)'
    document.getElementById('app')!.innerHTML = markup
  }, { dir, theme, markup })
  await page.evaluate(() => document.fonts.ready)
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
}

const snap = { animations: 'disabled' as const }

// Clip to the field + its popup (union of both boxes, padded), so RTL (field at
// the right edge) and LTR are framed the same way.
async function fieldAndPopupClip(page: Page) {
  const a = (await page.locator('#dp .date-picker-stub').boundingBox())!
  const b = (await page.locator('#dp .calendar-dialog').boundingBox())!
  const vw = page.viewportSize()!.width
  const x = Math.max(0, Math.min(a.x, b.x) - 24)
  const y = Math.max(0, Math.min(a.y, b.y) - 40)
  const r = Math.min(vw, Math.max(a.x + a.width, b.x + b.width) + 24)
  const bottom = Math.max(a.y + a.height, b.y + b.height) + 24
  return { x, y, width: r - x, height: bottom - y }
}

for (const dir of ['ltr', 'rtl'] as Dir[]) {
  for (const theme of ['light', 'dark'] as Theme[]) {
    const id = `${dir}-${theme}`
    const t = T[dir]

    test.describe(`dates visual ${id}`, () => {
      test.beforeEach(({}, ti) => test.skip(!['desktop-chrome', 'mobile-chrome'].includes(ti.project.name), 'visual baselines: chrome projects only'))

      test('calendar: selected day', async ({ page }) => {
        await setup(page, dir, theme, `<ty-calendar id="c" value="2026-03-12"></ty-calendar>`)
        await expect(page.locator('#c')).toHaveScreenshot(`calendar-selected-${id}.png`, snap)
      })

      test('calendar: min/max disables days', async ({ page }) => {
        await setup(page, dir, theme, `<ty-calendar id="c" value="2026-03-12" min="2026-03-05" max="2026-03-25"></ty-calendar>`)
        await expect(page.locator('#c')).toHaveScreenshot(`calendar-minmax-${id}.png`, snap)
      })

      test('calendar: small size header', async ({ page }) => {
        await setup(page, dir, theme, `<ty-calendar id="c" size="sm" value="2026-03-12"></ty-calendar>`)
        await expect(page.locator('#c')).toHaveScreenshot(`calendar-sm-${id}.png`, snap)
      })

      test('calendar: month picker view', async ({ page }) => {
        await setup(page, dir, theme, `<ty-calendar id="c" value="2026-03-12" max="2026-10-31"></ty-calendar>`)
        await page.locator('#c .nav-title').click()
        await expect(page.locator('#c .month-grid')).toBeVisible()
        await expect(page.locator('#c')).toHaveScreenshot(`calendar-months-${id}.png`, snap)
      })

      test('calendar: focused day (keyboard)', async ({ page }) => {
        await setup(page, dir, theme, `<ty-calendar id="c" value="2026-03-12"></ty-calendar>`)
        await page.locator('#c .calendar-day-cell[tabindex="0"]').focus()
        await page.keyboard.press('ArrowRight')
        await expect(page.locator('#c')).toHaveScreenshot(`calendar-focused-${id}.png`, snap)
      })

      test('date-picker: field states', async ({ page }) => {
        await setup(page, dir, theme, `
          <div id="form" style="display:grid;gap:16px;max-width:340px">
            <ty-date-picker label="${t.label}" placeholder="${t.placeholder}"></ty-date-picker>
            <ty-date-picker label="${t.label}" value="2026-03-12"></ty-date-picker>
            <ty-date-picker label="${t.label}" required error="${t.error}"></ty-date-picker>
            <ty-date-picker label="${t.label}" value="2026-03-12" disabled></ty-date-picker>
            <ty-date-picker label="${t.label}" value="2026-03-12T14:30" with-time></ty-date-picker>
          </div>`)
        expect(await fieldLayoutProblems(page)).toEqual([])
        await expect(page.locator('#form')).toHaveScreenshot(`picker-states-${id}.png`, snap)
      })

      test('date-picker: sizes', async ({ page }) => {
        await setup(page, dir, theme, `
          <div id="sizes" style="display:grid;gap:12px;max-width:340px">
            ${['xs', 'sm', 'md', 'lg', 'xl'].map((s) => `<ty-date-picker size="${s}" value="2026-03-12"></ty-date-picker>`).join('')}
          </div>`)
        expect(await fieldLayoutProblems(page)).toEqual([])
        await expect(page.locator('#sizes')).toHaveScreenshot(`picker-sizes-${id}.png`, snap)
      })

      test('date-picker: focused stub', async ({ page }, ti) => {
        test.skip(ti.project.name === 'mobile-chrome', 'mobile renders the native input')
        await setup(page, dir, theme, `<div id="w" style="max-width:340px;padding:6px"><ty-date-picker id="dp" value="2026-03-12"></ty-date-picker></div>`)
        await page.locator('#dp .date-picker-stub').focus()
        await expect(page.locator('#w')).toHaveScreenshot(`picker-focused-${id}.png`, snap)
      })

      test('date-picker: open popup', async ({ page }, ti) => {
        test.skip(ti.project.name === 'mobile-chrome', 'mobile renders the native input')
        await setup(page, dir, theme, `<div style="max-width:340px"><ty-date-picker id="dp" label="${t.label}" value="2026-03-12"></ty-date-picker></div>`)
        await page.locator('#dp .date-picker-stub').click()
        await expect(page.locator('#dp .calendar-dialog')).toBeVisible()
        await page.mouse.move(0, 0)
        await page.waitForTimeout(600)
        await expect(page).toHaveScreenshot(`picker-open-${id}.png`, { ...snap, clip: await fieldAndPopupClip(page) })
      })

      test('date-picker: open popup with time', async ({ page }, ti) => {
        test.skip(ti.project.name === 'mobile-chrome', 'mobile renders the native input')
        await setup(page, dir, theme, `<div style="max-width:340px"><ty-date-picker id="dp" with-time value="2026-03-12T14:30"></ty-date-picker></div>`)
        await page.locator('#dp .date-picker-stub').click()
        await expect(page.locator('#dp .time-hour')).toBeVisible()
        await page.mouse.move(0, 0)
        await page.waitForTimeout(600)
        await expect(page).toHaveScreenshot(`picker-open-time-${id}.png`, { ...snap, clip: await fieldAndPopupClip(page) })
      })
    })
  }
}
