import { test, expect, Page } from '@playwright/test'

// Geometry (no screenshots) for ty-select / ty-option / ty-tag /
// ty-selected-options in LTR and RTL, on chromium, firefox and webkit.
// "start"/"end" are inline: in RTL start is the right edge.

type Dir = 'ltr' | 'rtl'
const TXT = {
  ltr: { label: 'City', ph: 'Choose a city', opts: ['Paris', 'Berlin', 'Madrid', 'Rome'], err: 'City is required' },
  rtl: { label: 'المدينة', ph: 'اختر مدينة', opts: ['القاهرة', 'الرياض', 'دبي', 'عمّان'], err: 'المدينة مطلوبة' },
}
const opts = (dir: Dir) => TXT[dir].opts.map((o, i) => `<ty-option value="c${i}">${o}</ty-option>`).join('')

async function setup(page: Page, dir: Dir, markup: string, dark = false) {
  await page.goto('/e2e/fixture.html')
  await page.evaluate(({ dir, markup, dark }) => {
    document.documentElement.dir = dir
    document.documentElement.lang = dir === 'rtl' ? 'ar' : 'en'
    if (dark) document.documentElement.classList.add('dark')
    document.body.style.background = 'var(--ty-surface-canvas)'
    document.getElementById('app')!.innerHTML = markup
  }, { dir, markup, dark })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
}

type R = { left: number; right: number; top: number; bottom: number; width: number; height: number }
const rect = (page: Page, js: string) =>
  page.evaluate((js) => {
    const el = new Function(`return (${js})`)() as Element
    const r = el.getBoundingClientRect()
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }
  }, js) as Promise<R>

const SHADOW = (q: string) => `document.querySelector('#s').shadowRoot.querySelector('${q}')`
const noHOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)

for (const dir of ['ltr', 'rtl'] as Dir[]) {
  const rtl = dir === 'rtl'
  const t = TXT[dir]

  test.describe(`select geometry ${dir}`, () => {
    test.beforeEach(({}, ti) => test.skip(!['desktop-chrome', 'firefox', 'webkit'].includes(ti.project.name), 'engines: desktop projects'))

    test('chevron and × sit at the inline-end edge, the value at the start', async ({ page }) => {
      await setup(page, dir, `<div style="width:320px"><ty-select id="s" label="${t.label}" value="c1">${opts(dir)}</ty-select></div>`)
      const stub = await rect(page, SHADOW('.select-stub'))
      const chev = await rect(page, SHADOW('.dropdown-chevron'))
      const clear = await rect(page, SHADOW('.select-clear'))
      const val = await rect(page, `document.querySelector('#s ty-option[value="c1"]')`)
      expect(chev.width).toBeGreaterThan(0)
      expect(clear.width).toBeGreaterThan(0)
      if (rtl) {
        expect(chev.left - stub.left).toBeLessThan(40)
        expect(chev.right).toBeLessThanOrEqual(clear.left + 1) // order from the end edge: chevron, ×
        expect(clear.right).toBeLessThan(val.left)
        expect(stub.right - val.right).toBeLessThan(24)
      } else {
        expect(stub.right - chev.right).toBeLessThan(40)
        expect(clear.right).toBeLessThanOrEqual(chev.left + 1)
        expect(val.right).toBeLessThan(clear.left)
        expect(val.left - stub.left).toBeLessThan(24)
      }
      expect(await noHOverflow(page)).toBe(true)
    })

    test('label and error line start at the inline-start edge', async ({ page }) => {
      await setup(page, dir, `<div style="width:320px"><ty-select id="s" label="${t.label}" required error="${t.err}">${opts(dir)}</ty-select></div>`)
      const stub = await rect(page, SHADOW('.select-stub'))
      const label = await rect(page, SHADOW('.ty-field-label'))
      const err = await page.evaluate(() => {
        const e = document.querySelector('#s')!.shadowRoot!.querySelector('.error-message')!
        const range = document.createRange()
        range.selectNodeContents(e)
        const r = range.getBoundingClientRect()
        return { left: r.left, right: r.right, align: getComputedStyle(e).textAlign }
      })
      if (rtl) {
        expect(stub.right - label.right).toBeLessThan(16)
        expect(stub.right - err.right).toBeLessThan(16)
      } else {
        expect(label.left - stub.left).toBeLessThan(16)
        expect(err.left - stub.left).toBeLessThan(16)
      }
      expect(['start', rtl ? 'right' : 'left']).toContain(err.align)
    })

    test('the open popup stays in the viewport with the field at either edge', async ({ page }) => {
      for (const side of ['start', 'end']) {
        const pad = side === 'start' ? `margin-inline-start:20px` : `margin-inline-start:auto;margin-inline-end:20px`
        await setup(page, dir, `<div style="width:260px;${pad}"><ty-select id="s" placeholder="${t.ph}">${opts(dir)}</ty-select></div>`)
        await page.locator('#s .select-stub').click()
        await page.waitForTimeout(300)
        const stub = await rect(page, SHADOW('.select-stub'))
        const pop = await rect(page, SHADOW('.dropdown-options-wrapper'))
        const vw = await page.evaluate(() => innerWidth)
        expect(pop.height).toBeGreaterThan(0)
        expect(pop.left).toBeGreaterThanOrEqual(0)
        expect(pop.right).toBeLessThanOrEqual(vw)
        expect(pop.top).toBeGreaterThanOrEqual(stub.bottom - 1)
        expect(Math.min(pop.right, stub.right) - Math.max(pop.left, stub.left), `${side}: popup overlaps the field`).toBeGreaterThan(200)
      }
    })

    test('the open popup lines up with the field\'s inline-start edge (narrow field, room on both sides)', async ({ page }) => {
      await setup(page, dir, `<div style="width:260px;margin:0 auto"><ty-select id="s" placeholder="${t.ph}">${opts(dir)}</ty-select></div>`)
      await page.locator('#s .select-stub').click()
      await page.waitForTimeout(300)
      const stub = await rect(page, SHADOW('.select-stub'))
      const pop = await rect(page, SHADOW('.dropdown-options-wrapper'))
      expect(pop.width).toBeGreaterThan(stub.width) // min popup width 320
      if (rtl) expect(Math.abs(pop.right - stub.right), `popup right ${pop.right} vs field right ${stub.right}`).toBeLessThan(4)
      else expect(Math.abs(pop.left - stub.left), `popup left ${pop.left} vs field left ${stub.left}`).toBeLessThan(4)
    })

    test('options read from the start edge; the check mark sits at the end', async ({ page }) => {
      await setup(page, dir, `<div style="width:320px"><ty-select id="s" value="c1">${opts(dir)}</ty-select></div>`)
      await page.locator('#s .select-stub').click()
      await page.waitForTimeout(300)
      const geo = await page.evaluate(() => {
        const o = document.querySelector('#s ty-option[value="c1"]')!
        const content = o.shadowRoot!.querySelector('.option-content')!
        const check = o.shadowRoot!.querySelector('.option-check')!
        const range = document.createRange()
        range.selectNodeContents(o)
        const tr = range.getBoundingClientRect()
        const c = content.getBoundingClientRect()
        const k = check.getBoundingClientRect()
        return { cl: c.left, cr: c.right, tl: tr.left, tr: tr.right, kl: k.left, kr: k.right, kv: getComputedStyle(check).visibility }
      })
      expect(geo.kv).toBe('visible')
      if (rtl) {
        expect(geo.cr - geo.tr).toBeLessThan(24)
        expect(geo.kr).toBeLessThan(geo.tl)
        expect(geo.kl - geo.cl).toBeLessThan(24)
      } else {
        expect(geo.tl - geo.cl).toBeLessThan(24)
        expect(geo.kl).toBeGreaterThan(geo.tr)
        expect(geo.cr - geo.kr).toBeLessThan(24)
      }
    })

    test('ArrowDown highlights the next row and the highlight is painted', async ({ page }) => {
      await setup(page, dir, `<div style="width:320px"><ty-select id="s">${opts(dir)}</ty-select></div>`)
      await page.locator('#s .select-stub').click()
      await page.waitForTimeout(200)
      await page.keyboard.press('ArrowDown')
      const bg = await page.evaluate(() => {
        const o = document.querySelector('#s ty-option[value="c0"]')!
        return [o.hasAttribute('highlighted'), getComputedStyle(o.shadowRoot!.querySelector('.option-content')!).backgroundColor]
      })
      expect(bg[0]).toBe(true)
      expect(bg[1]).not.toBe('rgba(0, 0, 0, 0)')
    })

    test('a keyboard highlight on the already-selected row is visible', async ({ page }) => {
      await setup(page, dir, `<div style="width:320px"><ty-select id="s" value="c0">${opts(dir)}</ty-select></div>`)
      await page.locator('#s .select-stub').click()
      await page.waitForTimeout(200)
      await page.keyboard.press('ArrowDown')
      await page.waitForTimeout(400) // let the background transition finish (mid-way it reads e.g. oklab(0 0 0 / 0))
      const bg = await page.evaluate(() => getComputedStyle(document.querySelector('#s ty-option[value="c0"]')!.shadowRoot!.querySelector('.option-content')!).backgroundColor)
      expect(bg).not.toMatch(/^rgba\(0, 0, 0, 0\)$|\/ 0\)$|^transparent$/)
    })

    test('multiple: chips of ty-selected-options run from the inline-start edge, × at each chip\'s end', async ({ page }) => {
      await setup(page, dir, `<div style="width:340px"><ty-select id="s" multiple compact value="c0,c1,c2">${opts(dir)}</ty-select><div id="chips" style="display:flex;gap:6px"><ty-selected-options for="s"></ty-selected-options></div></div>`)
      const geo = await page.evaluate(() => Array.from(document.querySelectorAll('#chips ty-tag')).map((tag) => {
        const r = tag.getBoundingClientRect()
        const x = tag.shadowRoot!.querySelector('.tag-dismiss')!.getBoundingClientRect()
        const range = document.createRange()
        range.selectNodeContents(tag)
        const tr = range.getBoundingClientRect()
        return { l: r.left, r: r.right, xl: x.left, xr: x.right, tl: tr.left, tr: tr.right }
      }))
      expect(geo.length).toBe(3)
      for (const g of geo) {
        if (rtl) expect(g.xr).toBeLessThanOrEqual(g.tl + 1)
        else expect(g.xl).toBeGreaterThanOrEqual(g.tr - 1)
      }
      if (rtl) expect(geo[0].l).toBeGreaterThan(geo[1].r)
      else expect(geo[0].r).toBeLessThan(geo[1].l)
    })

    test('multiple field: joined labels fit on one line and the count badge sits before the ×', async ({ page }) => {
      await setup(page, dir, `<div style="width:320px"><ty-select id="s" multiple value="c0,c1,c2">${opts(dir)}</ty-select><ty-select id="k" compact multiple placeholder="${t.ph}" value="c0,c1"> ${opts(dir)}</ty-select></div>`)
      const stub = await rect(page, SHADOW('.select-stub'))
      expect(stub.height).toBeLessThan(50)
      const badge = await rect(page, `document.querySelector('#k').shadowRoot.querySelector('.select-count')`)
      const clear = await rect(page, `document.querySelector('#k').shadowRoot.querySelector('.select-clear')`)
      expect(badge.width).toBeGreaterThan(0)
      if (rtl) expect(badge.left).toBeGreaterThanOrEqual(clear.right - 1)
      else expect(badge.right).toBeLessThanOrEqual(clear.left + 1)
    })

    if (rtl) {
      test('multiple: Arabic labels are joined with the Arabic comma', async ({ page }) => {
        await setup(page, dir, `<div style="width:320px"><ty-select id="s" multiple value="c0,c1">${opts(dir)}</ty-select></div>`)
        const text = await page.evaluate(() => document.querySelector('#s')!.shadowRoot!.querySelector('.select-stub')!.textContent)
        expect(text).toContain('،')
      })

      test('search-placeholder localizes the search box (desktop and mobile inputs)', async ({ page }) => {
        await setup(page, dir, `<div style="width:320px"><ty-select id="s" label="${t.label}" search-placeholder="ابحث...">${opts(dir)}</ty-select></div>`)
        const ph = () => page.evaluate(() => Array.from(document.querySelector('#s')!.shadowRoot!.querySelectorAll<HTMLInputElement>('.dropdown-search-input, .mobile-search-input')).map((i) => i.placeholder))
        for (const p of await ph()) expect(p).toBe('ابحث...')
        await page.evaluate(() => ((document.querySelector('#s') as any).searchPlaceholder = 'بحث'))
        for (const p of await ph()) expect(p).toBe('بحث')
      })

      test('built-in strings beyond the search placeholder take Arabic through their attributes (loading, aria labels)', async ({ page, isMobile }) => {
        await setup(page, dir, `<div style="width:320px"><ty-select id="s" label="${t.label}" multiple value="c1" loading-label="جارٍ البحث…" clear-label="مسح الاختيار" close-label="إغلاق" remove-label="إزالة {name}">${opts(dir)}</ty-select></div>`)
        const s = page.locator('#s')
        await expect(s.locator('.dropdown-loading-text')).toHaveText('جارٍ البحث…')
        await expect(s.locator('.select-clear')).toHaveAttribute('aria-label', 'مسح الاختيار')
        if (isMobile) {
          await expect(s.locator('.mobile-close-button')).toHaveAttribute('aria-label', 'إغلاق')
          await expect(s.locator('.mobile-selected-chip').first()).toHaveAttribute('aria-label', `إزالة ${t.opts[1]}`)
        }
        await page.evaluate(() => ((document.querySelector('#s') as any).loading = true))
        await s.locator('.select-stub').click()
        await expect(s.locator('.dropdown-loading-text')).toBeVisible()
        await expect(s.locator('.dropdown-loading-text')).toHaveText('جارٍ البحث…')
      })
    }

    test('dark theme: field, popup and chips have readable text (color differs from background)', async ({ page }) => {
      await setup(page, dir, `<div style="width:320px"><ty-select id="s" value="c1">${opts(dir)}</ty-select><ty-tag id="tg" dismissible>${t.opts[0]}</ty-tag></div>`, true)
      await page.locator('#s .select-stub').click()
      await page.waitForTimeout(300)
      const pairs = await page.evaluate(() => {
        const s = document.querySelector('#s')!
        const bgOf = (el: Element): string => {
          for (let e: Element | null = el; e; e = (e.parentElement ?? ((e.getRootNode() as ShadowRoot).host as Element) ?? null)) {
            const b = getComputedStyle(e).backgroundColor
            if (b && b !== 'rgba(0, 0, 0, 0)' && b !== 'transparent') return b
            if (e === document.documentElement) break
          }
          return getComputedStyle(document.body).backgroundColor
        }
        const o = s.querySelector('ty-option[value="c2"]')!.shadowRoot!.querySelector('.option-content')!
        const stub = s.shadowRoot!.querySelector('.select-stub')!
        const tag = document.querySelector('#tg')!.shadowRoot!.querySelector('.tag-container')!
        const dialogBg = getComputedStyle(s.shadowRoot!.querySelector('.dropdown-options-wrapper')!).backgroundColor
        return {
          option: [getComputedStyle(o).color, bgOf(o) || dialogBg],
          stub: [getComputedStyle(stub).color, bgOf(stub)],
          tag: [getComputedStyle(tag).color, bgOf(tag)],
          dark: document.documentElement.classList.contains('dark'),
        }
      })
      expect(pairs.dark).toBe(true)
      for (const [k, [fg, bg]] of Object.entries(pairs).filter(([k]) => k !== 'dark') as [string, string[]][]) {
        expect(fg, `${k} text vs bg`).not.toBe(bg)
      }
    })
  })
}
