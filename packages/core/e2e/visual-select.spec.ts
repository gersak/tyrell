import { test, expect, Page } from '@playwright/test'
import { fieldLayoutProblems } from './template-helpers'

// Visual baselines for the select group (ty-select, ty-option, ty-tag,
// ty-selected-options) across dir x theme, chrome projects only.

type Dir = 'ltr' | 'rtl'
type Theme = 'light' | 'dark'

const T = {
  ltr: {
    label: 'City', placeholder: 'Choose a city', error: 'City is required', search: 'Search…',
    opts: ['Paris', 'Berlin', 'Madrid', 'Rome', 'Vienna', 'Prague', 'Lisbon', 'Dublin', 'Oslo'],
    tags: ['Design', 'Backend', 'Urgent'],
  },
  rtl: {
    label: 'المدينة', placeholder: 'اختر مدينة', error: 'المدينة مطلوبة', search: 'بحث…',
    opts: ['القاهرة', 'الرياض', 'دبي', 'عمّان', 'بيروت', 'تونس', 'الرباط', 'الدوحة', 'مسقط'],
    tags: ['تصميم', 'الخادم', 'عاجل'],
  },
}

const options = (t: typeof T.ltr, n = t.opts.length) =>
  t.opts.slice(0, n).map((o, i) => `<ty-option value="c${i}">${o}</ty-option>`).join('')

async function setup(page: Page, dir: Dir, theme: Theme, markup: string) {
  await page.goto('/e2e/fixture.html')
  await page.evaluate(({ dir, theme, markup }) => {
    const root = document.documentElement
    root.dir = dir
    root.lang = dir === 'rtl' ? 'ar' : 'en'
    if (theme === 'dark') root.classList.add('dark')
    document.body.style.background = 'var(--ty-surface-canvas)'
    document.getElementById('app')!.innerHTML = markup
  }, { dir, theme, markup })
  await page.evaluate(() => document.fonts.ready)
  await settle(page)
}

const settle = (page: Page) =>
  page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))

const snap = { animations: 'disabled' as const }

for (const dir of ['ltr', 'rtl'] as Dir[]) {
  for (const theme of ['light', 'dark'] as Theme[]) {
    const id = `${dir}-${theme}`
    const t = T[dir]

    test.describe(`select visual ${id}`, () => {
      test.beforeEach(({}, ti) => test.skip(!['desktop-chrome', 'mobile-chrome'].includes(ti.project.name), 'visual baselines: chrome projects only'))

      test('select: field states', async ({ page }) => {
        await setup(page, dir, theme, `
          <div id="form" style="display:grid;gap:16px;max-width:340px">
            <ty-select label="${t.label}" placeholder="${t.placeholder}">${options(t, 4)}</ty-select>
            <ty-select label="${t.label}" value="c1">${options(t, 4)}</ty-select>
            <ty-select label="${t.label}" placeholder="${t.placeholder}" required error="${t.error}">${options(t, 4)}</ty-select>
            <ty-select label="${t.label}" value="c1" disabled>${options(t, 4)}</ty-select>
            <ty-select label="${t.label}" value="c2" readonly>${options(t, 4)}</ty-select>
          </div>`)
        expect(await fieldLayoutProblems(page)).toEqual([])
        await expect(page.locator('#form')).toHaveScreenshot(`select-states-${id}.png`, snap)
      })

      test('select: sizes', async ({ page }) => {
        await setup(page, dir, theme, `
          <div id="form" style="display:grid;gap:12px;max-width:340px">
            ${['xs', 'sm', 'md', 'lg', 'xl'].map((s) => `<ty-select size="${s}" value="c0">${options(t, 3)}</ty-select>`).join('')}
          </div>`)
        expect(await fieldLayoutProblems(page)).toEqual([])
        await expect(page.locator('#form')).toHaveScreenshot(`select-sizes-${id}.png`, snap)
      })

      test('select: multiple filled + compact badge', async ({ page }) => {
        await setup(page, dir, theme, `
          <div id="form" style="display:grid;gap:16px;max-width:340px">
            <ty-select label="${t.label}" multiple value="c0,c1,c2">${options(t, 5)}</ty-select>
            <ty-select label="${t.label}" placeholder="${t.placeholder}" multiple compact value="c0,c1,c2">${options(t, 5)}</ty-select>
          </div>`)
        expect(await fieldLayoutProblems(page)).toEqual([])
        await expect(page.locator('#form')).toHaveScreenshot(`select-multiple-${id}.png`, snap)
      })

      test('select: keyboard focus ring', async ({ page }) => {
        await setup(page, dir, theme, `<div id="form" style="max-width:340px;padding:8px"><ty-select id="s" label="${t.label}" value="c0">${options(t, 4)}</ty-select></div>`)
        await page.locator('#s .select-stub').focus()
        await expect(page.locator('#form')).toHaveScreenshot(`select-focused-${id}.png`, snap)
      })

      test('select: open single with search + highlight', async ({ page }) => {
        await setup(page, dir, theme, `<div style="max-width:340px"><ty-select id="s" label="${t.label}" placeholder="${t.placeholder}" value="c1">${options(t)}</ty-select></div>`)
        await page.locator('#s .select-stub').click()
        await settle(page)
        // third row: a highlight on the selected row is invisible (see select-rtl.engines fixme)
        if (page.viewportSize()!.width > 768) for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown')
        await page.waitForTimeout(350)
        await expect(page).toHaveScreenshot(`select-open-${id}.png`, snap)
      })

      test('select: open multiple', async ({ page }) => {
        await setup(page, dir, theme, `<div style="max-width:340px"><ty-select id="s" label="${t.label}" placeholder="${t.placeholder}" multiple value="c0,c3">${options(t, 6)}</ty-select></div>`)
        await page.locator('#s .select-stub').click()
        await page.waitForTimeout(350)
        await expect(page).toHaveScreenshot(`select-open-multiple-${id}.png`, snap)
      })

      test('tags: flavors, sizes, dismissible, clickable', async ({ page }) => {
        await setup(page, dir, theme, `
          <div id="tags" style="display:flex;flex-wrap:wrap;gap:8px;max-width:360px;padding:4px">
            ${['neutral', 'primary', 'success', 'warning', 'danger'].map((f) => `<ty-tag flavor="${f}">${t.tags[0]}</ty-tag>`).join('')}
            ${['xs', 'sm', 'md', 'lg', 'xl'].map((s) => `<ty-tag size="${s}" dismissible>${t.tags[1]}</ty-tag>`).join('')}
            <ty-tag clickable flavor="primary">${t.tags[2]}</ty-tag>
            <ty-tag no-pill flavor="success">${t.tags[2]}</ty-tag>
            <ty-tag disabled dismissible>${t.tags[0]}</ty-tag>
          </div>`)
        await expect(page.locator('#tags')).toHaveScreenshot(`tags-${id}.png`, snap)
      })

      test('selected-options: chips under a multi select', async ({ page }) => {
        await setup(page, dir, theme, `
          <div id="form" style="display:grid;gap:8px;max-width:340px">
            <ty-select id="m" label="${t.label}" placeholder="${t.placeholder}" multiple compact value="c0,c2,c4">${options(t, 6)}</ty-select>
            <div style="display:flex;flex-wrap:wrap;gap:6px"><ty-selected-options for="m"></ty-selected-options></div>
          </div>`)
        await expect(page.locator('#form')).toHaveScreenshot(`selected-options-${id}.png`, snap)
      })
    })
  }
}
