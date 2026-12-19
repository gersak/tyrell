import { test, expect, Page } from '@playwright/test'
import { WIZARD_AR } from './helpers'

/**
 * Layout group geometry across engines (Chromium, Firefox, WebKit): ty-tabs,
 * ty-wizard, ty-scroll-container and the divide / surface / text utilities,
 * mirrored for LTR and RTL, plus dark-theme contrast sanity. No screenshots —
 * visual baselines live in visual-layout.spec.ts.
 */

type Dir = 'ltr' | 'rtl'
type Box = { left: number; right: number; top: number; bottom: number; width: number; height: number }

async function setup(page: Page, dir: Dir, html: string, theme: 'light' | 'dark' = 'light') {
  await page.goto('/e2e/fixture.html')
  await page.evaluate(({ dir, html, theme }) => {
    const root = document.documentElement
    root.dir = dir
    root.lang = dir === 'rtl' ? 'ar' : 'en'
    root.classList.toggle('dark', theme === 'dark')
    document.body.style.background = 'var(--ty-surface-canvas)'
    document.body.style.color = 'var(--ty-text)'
    document.body.style.setProperty('--ty-tabs-transition-duration', '0ms')
    document.body.style.setProperty('--ty-wizard-transition-duration', '0ms')
    document.getElementById('app')!.innerHTML = html
  }, { dir, html, theme })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  await page.waitForTimeout(100)
}

/** Bounding box of `sel`, piercing shadow roots with `>>>`-free JS (host sel | shadow sel). */
async function box(page: Page, host: string, inner?: string): Promise<Box> {
  return page.evaluate(({ host, inner }) => {
    let el: Element | null = document.querySelector(host)
    if (inner) el = el!.shadowRoot!.querySelector(inner)
    const r = el!.getBoundingClientRect()
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }
  }, { host, inner })
}

async function noPageOverflow(page: Page) {
  const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }))
  expect(o.sw, 'no horizontal page overflow').toBeLessThanOrEqual(o.cw + 1)
}

const startEdge = (b: Box, dir: Dir) => (dir === 'ltr' ? b.left : b.right)
/** distance from container's inline-start edge (positive = further along the inline axis) */
const along = (container: Box, b: Box, dir: Dir) => (dir === 'ltr' ? b.left - container.left : container.right - b.right)

const L = {
  ltr: { a: 'Overview', b: 'Specifications', c: 'Reviews', d: 'Shipping', e: 'Warranty details', f: 'Questions', body: 'Body text for this panel.' },
  rtl: { a: 'نظرة عامة', b: 'المواصفات', c: 'المراجعات', d: 'الشحن', e: 'تفاصيل الضمان', f: 'الأسئلة', body: 'نص اللوحة.' },
}

const tabsHtml = (dir: Dir, width = 560, extra = false, active = 'a') => {
  const t = L[dir]
  return `<div id="wrap" style="width:${width}px;max-width:100%"><ty-tabs active="${active}" height="140px">
    <ty-tab id="a" label="${t.a}"><p id="pa" style="margin:8px">${t.body}</p></ty-tab>
    <ty-tab id="b" label="${t.b}"><p id="pb" style="margin:8px">${t.body}</p></ty-tab>
    <ty-tab id="c" label="${t.c}"><p id="pc" style="margin:8px">${t.body}</p></ty-tab>
    ${extra ? `<ty-tab id="d" label="${t.d}" disabled>4</ty-tab><ty-tab id="e" label="${t.e}">5</ty-tab><ty-tab id="f" label="${t.f}">6</ty-tab>` : ''}
  </ty-tabs></div>`
}

for (const dir of ['ltr', 'rtl'] as Dir[]) {
  test.describe(`ty-tabs ${dir}`, () => {
    test('tabs start at the inline-start edge, in reading order, marker under the active tab', async ({ page }) => {
      await setup(page, dir, tabsHtml(dir))
      const strip = await box(page, 'ty-tabs', '.tab-strip')
      const a = await box(page, 'ty-tabs', '[data-tab-id="a"]')
      const b = await box(page, 'ty-tabs', '[data-tab-id="b"]')
      expect(Math.abs(startEdge(a, dir) - startEdge(strip, dir)), 'first tab flush with inline-start').toBeLessThan(16)
      expect(along(strip, b, dir), 'second tab after the first').toBeGreaterThan(along(strip, a, dir))
      const marker = await box(page, 'ty-tabs', '.marker-wrapper')
      expect(Math.abs(marker.left - a.left)).toBeLessThan(2)
      expect(Math.abs(marker.width - a.width)).toBeLessThan(2)
      await noPageOverflow(page)
    })

    test('the active panel is the one inside the viewport; others are off-stage', async ({ page }) => {
      await setup(page, dir, tabsHtml(dir))
      await page.locator('ty-tabs [data-tab-id="b"]').click()
      await page.waitForTimeout(100)
      const vp = await box(page, 'ty-tabs', '.panels-viewport')
      const pb = await box(page, '#b')
      const pa = await box(page, '#a')
      expect(pb.width).toBeGreaterThan(0)
      expect(pb.height).toBeGreaterThan(0)
      expect(Math.abs(pb.left - vp.left), 'active panel aligned with the viewport').toBeLessThan(2)
      expect(pa.right <= vp.left + 1 || pa.left >= vp.right - 1, 'previous panel slid out').toBe(true)
      const text = await page.evaluate(() => getComputedStyle(document.querySelector('#pb')!).textAlign)
      expect(['start', dir === 'ltr' ? 'left' : 'right']).toContain(text)
      // text actually starts on the inline-start side
      const p = await box(page, '#pb')
      const range = await page.evaluate(() => { const r = document.createRange(); r.selectNodeContents(document.querySelector('#pb')!); const b = r.getBoundingClientRect(); return { left: b.left, right: b.right } })
      if (dir === 'ltr') expect(range.left - p.left).toBeLessThan(2)
      else expect(p.right - range.right).toBeLessThan(2)
    })

    test('flipping the document direction at runtime keeps the active panel on stage', async ({ page }) => {
      await setup(page, dir, tabsHtml(dir, 560, false, 'b'))
      await page.evaluate((d) => { document.documentElement.dir = d === 'ltr' ? 'rtl' : 'ltr' }, dir)
      await page.waitForTimeout(100)
      const vp = await box(page, 'ty-tabs', '.panels-viewport')
      const pb = await box(page, '#b')
      expect(Math.abs(pb.left - vp.left)).toBeLessThan(2)
    })

    test('overflowing strip: "…" trigger at the inline-end, strip clipped inside the component, no page overflow', async ({ page }) => {
      await setup(page, dir, tabsHtml(dir, 300, true))
      const host = await box(page, 'ty-tabs')
      const trigger = await box(page, 'ty-tabs', '.tab-overflow-trigger')
      const strip = await box(page, 'ty-tabs', '.tab-strip')
      expect(trigger.width).toBeGreaterThan(0)
      if (dir === 'ltr') expect(trigger.left).toBeGreaterThanOrEqual(strip.right - 1)
      else expect(trigger.right).toBeLessThanOrEqual(strip.left + 1)
      expect(strip.left).toBeGreaterThanOrEqual(host.left - 1)
      expect(strip.right).toBeLessThanOrEqual(host.right + 1)
      await noPageOverflow(page)
    })

    test('the "…" menu opens attached under its trigger and inside the viewport', async ({ page }) => {
      await setup(page, dir, tabsHtml(dir, 300, true))
      await page.locator('ty-tabs .tab-overflow-trigger').click()
      await page.waitForTimeout(400)
      const trigger = await box(page, 'ty-tabs', '.tab-overflow-trigger')
      const menu = await page.locator('ty-tabs .tab-overflow-menu').boundingBox()
      expect(menu).not.toBeNull()
      const vw = page.viewportSize()!.width
      expect(menu!.y).toBeGreaterThanOrEqual(trigger.bottom - 1)
      expect(menu!.y - trigger.bottom).toBeLessThan(16)
      expect(menu!.x).toBeGreaterThanOrEqual(0)
      expect(menu!.x + menu!.width).toBeLessThanOrEqual(vw)
      // horizontally overlapping the trigger
      expect(menu!.x).toBeLessThan(trigger.right)
      expect(menu!.x + menu!.width).toBeGreaterThan(trigger.left)
      const align = await page.evaluate(() => getComputedStyle(document.querySelector('ty-tabs')!.shadowRoot!.querySelector('.tab-overflow-item')!).textAlign)
      expect(['start', dir === 'ltr' ? 'left' : 'right'], 'menu items align to inline-start').toContain(align)
    })

    test('arrow keys follow the visual direction', async ({ page }) => {
      await setup(page, dir, tabsHtml(dir))
      await page.locator('ty-tabs [data-tab-id="a"]').focus()
      await page.keyboard.press(dir === 'ltr' ? 'ArrowRight' : 'ArrowLeft')
      await expect(page.locator('ty-tabs')).toHaveAttribute('active', 'b')
    })
  })

  test.describe(`ty-wizard ${dir}`, () => {
    const wizardHtml = (attrs = '', width = 640) => {
      const t = L[dir]
      return `<div id="wrap" style="width:${width}px;max-width:100%"><ty-wizard active="b" completed="a" height="120px" ${attrs}>
        <ty-step id="a" label="${t.a}"><p style="margin:8px">${t.body}</p></ty-step>
        <ty-step id="b" label="${t.b}"><p id="pb" style="margin:8px">${t.body}</p></ty-step>
        <ty-step id="c" label="${t.c}"><p style="margin:8px">${t.body}</p></ty-step>
      </ty-wizard></div>`
    }

    test('steps run from the inline-start edge; circle comes before the label', async ({ page }) => {
      await setup(page, dir, wizardHtml())
      const rail = await box(page, 'ty-wizard', '.step-indicators')
      const a = await box(page, 'ty-wizard', '[data-step-id="a"]')
      const c = await box(page, 'ty-wizard', '[data-step-id="c"]')
      expect(along(rail, a, dir)).toBeLessThan(along(rail, c, dir))
      expect(Math.abs(startEdge(a, dir) - startEdge(rail, dir))).toBeLessThan(4)
      const circle = await box(page, 'ty-wizard', '[data-step-id="b"] .step-circle')
      const label = await box(page, 'ty-wizard', '[data-step-id="b"] .step-label')
      if (dir === 'ltr') expect(circle.right).toBeLessThanOrEqual(label.left + 1)
      else expect(circle.left).toBeGreaterThanOrEqual(label.right - 1)
      await noPageOverflow(page)
    })

    test('the active step panel is visible inside the wizard', async ({ page }) => {
      await setup(page, dir, wizardHtml())
      const vp = await box(page, 'ty-wizard', '.panels-viewport')
      const b = await box(page, '#b')
      expect(b.width).toBeGreaterThan(0)
      expect(b.height).toBeGreaterThan(0)
      expect(Math.abs(b.left - vp.left)).toBeLessThan(2)
      const visibility = await page.evaluate(() => [...document.querySelectorAll('ty-step')].map((s) => getComputedStyle(s).visibility))
      expect(visibility[1]).toBe('visible')
    })

    test('vertical: the rail sits on the inline-start side of the panel', async ({ page }) => {
      await setup(page, dir, wizardHtml('orientation="vertical"'))
      const compact = await page.evaluate(() => document.querySelector('ty-wizard')!.shadowRoot!.querySelector('.wizard-container')!.classList.contains('compact'))
      test.skip(compact, 'under 360px a vertical wizard uses the compact header (covered below)')
      const rail = await box(page, 'ty-wizard', '.step-indicators-wrapper')
      const vp = await box(page, 'ty-wizard', '.panels-viewport')
      if (dir === 'ltr') expect(rail.right).toBeLessThanOrEqual(vp.left + 1)
      else expect(rail.left).toBeGreaterThanOrEqual(vp.right - 1)
    })

    test('compact: progress segments fill from the inline-start edge', async ({ page }) => {
      await setup(page, dir, wizardHtml('', 260))
      const isCompact = await page.evaluate(() => document.querySelector('ty-wizard')!.shadowRoot!.querySelector('.wizard-container')!.classList.contains('compact'))
      expect(isCompact).toBe(true)
      const segs = await page.evaluate(() => [...document.querySelector('ty-wizard')!.shadowRoot!.querySelectorAll('.compact-segment')].map((s) => { const r = s.getBoundingClientRect(); return { left: r.left, right: r.right } }))
      if (dir === 'ltr') expect(segs[0].left).toBeLessThan(segs[2].left)
      else expect(segs[0].left).toBeGreaterThan(segs[2].left)
      await noPageOverflow(page)
    })

    test('compact header is localizable (no hardcoded English in an Arabic page)', async ({ page }) => {
      await setup(page, dir, wizardHtml(dir === 'rtl' ? WIZARD_AR : '', 260))
      const wiz = page.locator('ty-wizard')
      await expect(wiz.locator('.compact-count')).toHaveText(dir === 'rtl' ? 'الخطوة 2 من 3' : 'Step 2 of 3')
      await expect(wiz.locator('.step-indicators')).toHaveAttribute('aria-label', dir === 'rtl' ? 'الخطوات' : 'Steps')
      const srText = await wiz.locator('.step-indicator[aria-selected="true"] .sr-only').textContent()
      if (dir === 'rtl') expect(srText).not.toMatch(/[A-Za-z]/)
      else expect(srText).toBe(', step 2 of 3, current')
    })
  })

  test.describe(`ty-scroll-container ${dir}`, () => {
    test('vertical overlay scrollbar sits on the inline-end edge', async ({ page, isMobile }) => {
      test.skip(!!isMobile, 'touch devices use the native scrollbar')
      await setup(page, dir, `<ty-scroll-container custom-scrollbar max-height="100px" style="display:block;width:300px">${'<div style="padding:6px">row</div>'.repeat(20)}</ty-scroll-container>`)
      const host = await box(page, 'ty-scroll-container')
      const track = await box(page, 'ty-scroll-container', '.ty-scrollbar-track-y')
      if (dir === 'ltr') expect(Math.abs(track.right - host.right)).toBeLessThan(2)
      else expect(Math.abs(track.left - host.left)).toBeLessThan(2)
    })

    test('horizontal edge shadows mark the side where content is hidden', async ({ page }) => {
      await setup(page, dir, `<ty-scroll-container overflow-x style="display:block;width:200px"><div style="width:800px;height:20px">x</div></ty-scroll-container>`)
      const vis = await page.evaluate(() => {
        const sr = document.querySelector('ty-scroll-container')!.shadowRoot!
        return { left: sr.querySelector('.shadow-left')!.classList.contains('visible'), right: sr.querySelector('.shadow-right')!.classList.contains('visible') }
      })
      // at the start: hidden content lies toward the inline-end
      expect(vis).toEqual(dir === 'ltr' ? { left: false, right: true } : { left: true, right: false })
    })
  })

  test.describe(`css utilities ${dir}`, () => {
    test('.ty-divide-x draws the separator between items, on the inline-start side of each later item', async ({ page }) => {
      await setup(page, dir, `<div class="ty-divide-x" style="display:flex;width:300px"><div id="i1" style="padding:8px">1</div><div id="i2" style="padding:8px">2</div><div id="i3" style="padding:8px">3</div></div>`)
      const b = await page.evaluate((dir) => {
        const cs = getComputedStyle(document.querySelector('#i2')!)
        return { start: parseFloat(dir === 'ltr' ? cs.borderLeftWidth : cs.borderRightWidth), end: parseFloat(dir === 'ltr' ? cs.borderRightWidth : cs.borderLeftWidth) }
      }, dir)
      expect(b.start).toBeGreaterThan(0)
      expect(b.end).toBe(0)
      const first = await page.evaluate(() => { const cs = getComputedStyle(document.querySelector('#i1')!); return parseFloat(cs.borderLeftWidth) + parseFloat(cs.borderRightWidth) })
      expect(first).toBe(0)
    })

    test('.ty-divide-y separates rows with a top border on every row but the first', async ({ page }) => {
      await setup(page, dir, `<div class="ty-divide-y"><div id="r1">1</div><div id="r2">2</div></div>`)
      const w = await page.evaluate(() => [parseFloat(getComputedStyle(document.querySelector('#r1')!).borderTopWidth), parseFloat(getComputedStyle(document.querySelector('#r2')!).borderTopWidth)])
      expect(w[0]).toBe(0)
      expect(w[1]).toBeGreaterThan(0)
    })
  })
}

// ---- dark theme contrast sanity ----

function contrastJs() {
  // returns WCAG contrast of el's color over its first non-transparent background
  return (sel: string, inner?: string) => {
    let el: Element = document.querySelector(sel)!
    if (inner) el = el.shadowRoot!.querySelector(inner)!
    const ctx = document.createElement('canvas').getContext('2d')!
    const rgb = (c: string) => { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = '#000'; ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); const d = ctx.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3]] }
    const lum = ([r, g, b]: number[]) => { const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b) }
    const fg = rgb(getComputedStyle(el).color)
    let n: Element | null = el
    let bg = [255, 255, 255, 255]
    while (n) {
      const c = rgb(getComputedStyle(n).backgroundColor)
      if (c[3] > 200) { bg = c; break }
      n = n.parentElement ?? ((n.getRootNode() as ShadowRoot).host ?? null)
    }
    const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x)
    return { ratio: (a + 0.05) / (b + 0.05), fg: fg.join(','), bg: bg.join(',') }
  }
}

async function contrast(page: Page, sel: string, inner?: string): Promise<{ ratio: number; fg: string; bg: string }> {
  return page.evaluate(([src, sel, inner]) => (0, eval)(src as string)()(sel, inner), [`(${contrastJs.toString()})`, sel, inner] as const)
}

test.describe('dark theme contrast', () => {
  for (const theme of ['light', 'dark'] as const) {
    test(`text on surfaces is readable (${theme})`, async ({ page }) => {
      await setup(page, 'ltr', `
        <div class="ty-canvas" style="padding:8px"><span id="t-canvas" class="ty-text">a</span>
          <div class="ty-content" style="padding:8px"><span id="t-content" class="ty-text+">b</span>
            <div class="ty-elevated" style="padding:8px"><span id="t-elev" class="ty-text">c</span><span id="t-soft" class="ty-text-">d</span>
              <div class="ty-floating" style="padding:8px"><span id="t-float" class="ty-text++">e</span></div>
              <div class="ty-input" style="padding:8px"><span id="t-input" class="ty-text">f</span></div>
            </div>
          </div>
        </div>`, theme)
      await page.waitForTimeout(700) // theme tokens transition after the class flips
      for (const [id, min] of [['#t-canvas', 4.5], ['#t-content', 4.5], ['#t-elev', 4.5], ['#t-soft', 3], ['#t-float', 4.5], ['#t-input', 4.5]] as const) {
        const r = await contrast(page, id)
        expect(r.fg, `${id} text differs from its background`).not.toBe(r.bg)
        expect(r.ratio, `${id} contrast ${theme}`).toBeGreaterThanOrEqual(min)
      }
    })

    test(`tabs and wizard labels are readable (${theme})`, async ({ page }) => {
      await setup(page, 'ltr', `<ty-tabs active="a" height="80px"><ty-tab id="a" label="One">x</ty-tab><ty-tab id="b" label="Two">y</ty-tab></ty-tabs>
        <ty-wizard active="a" style="width:600px"><ty-step id="a" label="First">x</ty-step><ty-step id="b" label="Second">y</ty-step></ty-wizard>`, theme)
      await page.waitForTimeout(700)
      for (const [host, inner, min] of [
        ['ty-tabs', '[data-tab-id="a"]', 4.5], ['ty-tabs', '[data-tab-id="b"]', 3],
        ['ty-wizard', '[data-step-id="a"] .step-label', 4.5], ['ty-wizard', '[data-step-id="b"] .step-label', 3],
      ] as const) {
        const r = await contrast(page, host, inner)
        expect(r.fg, `${host} ${inner}`).not.toBe(r.bg)
        expect(r.ratio, `${host} ${inner} contrast ${theme}`).toBeGreaterThanOrEqual(min)
      }
    })
  }
})
