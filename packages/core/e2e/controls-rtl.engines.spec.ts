import { test, expect, Page } from '@playwright/test'
import { mount } from './helpers'

/**
 * RTL / LTR geometry and dark-theme sanity for the controls group (ty-button,
 * ty-checkbox, ty-switch, ty-radio-group, ty-copy, ty-icon) on Chromium,
 * Firefox and WebKit. Bounding boxes only — no screenshots.
 */

const ICONS = {
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 6 9 17l-5-5"/></svg>',
  'arrow-right': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>',
}

const MARKUP = (rtl: boolean) => `
  <div id="wrap" style="width:340px">
    <ty-button id="btn" flavor="primary"><ty-icon id="bi-start" slot="start" name="check"></ty-icon><span id="btn-text">${rtl ? 'حفظ' : 'Save'}</span><ty-icon id="bi-end" slot="end" name="arrow-right"></ty-icon></ty-button>
    <label id="cb-label" style="display:flex;align-items:center;gap:8px"><ty-checkbox id="cb"></ty-checkbox><span id="cb-text">${rtl ? 'أوافق على الشروط' : 'I accept the terms'}</span></label>
    <label id="sw-label" style="display:flex;align-items:center;gap:8px"><ty-switch id="sw" checked></ty-switch><span id="sw-text">${rtl ? 'الإشعارات' : 'Notifications'}</span></label>
    <label id="sw-off-label" style="display:flex;align-items:center;gap:8px"><ty-switch id="sw-off"></ty-switch><span>${rtl ? 'معطل' : 'Off'}</span></label>
    <ty-radio-group id="rg" label="${rtl ? 'الخطة' : 'Plan'}" orientation="horizontal" required error="${rtl ? 'يرجى اختيار خطة' : 'Please choose a plan'}">
      <label style="display:flex;align-items:center;gap:6px"><ty-radio id="r1" value="a"></ty-radio>${rtl ? 'أ' : 'A'}</label>
      <label style="display:flex;align-items:center;gap:6px"><ty-radio id="r2" value="b"></ty-radio>${rtl ? 'ب' : 'B'}</label>
      <label style="display:flex;align-items:center;gap:6px"><ty-radio id="r3" value="c"></ty-radio>${rtl ? 'ج' : 'C'}</label>
    </ty-radio-group>
    <ty-copy id="copy" label="${rtl ? 'مفتاح' : 'Key'}" value="${rtl ? 'رمز-سري-١٢٣' : 'secret-token-123'}"></ty-copy>
  </div>`

async function setup(page: Page, dir: 'ltr' | 'rtl', dark = false) {
  await mount(page, MARKUP(dir === 'rtl'))
  await page.evaluate(({ dir, dark, icons }) => {
    document.documentElement.dir = dir
    document.documentElement.lang = dir === 'rtl' ? 'ar' : 'en'
    document.documentElement.classList.toggle('dark', dark)
    document.body.style.background = 'var(--ty-surface-canvas)'
    document.body.style.color = 'var(--ty-text)'
    ;(window as any).tyIcons.register(icons)
  }, { dir, dark, icons: ICONS })
  await page.waitForTimeout(80)
}

type Box = { left: number; right: number; top: number; bottom: number; width: number; height: number; cx: number }

/** Rect of an element by id, or of a shadow part: "host >>> selector". */
const box = (page: Page, sel: string) =>
  page.evaluate((sel) => {
    const [host, inner] = sel.split(' >>> ')
    let el: Element | null = document.getElementById(host)
    if (inner) el = el!.shadowRoot!.querySelector(inner)
    const r = el!.getBoundingClientRect()
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height, cx: r.left + r.width / 2 }
  }, sel) as Promise<Box>

for (const dir of ['ltr', 'rtl'] as const) {
  const rtl = dir === 'rtl'
  /** a comes before b along the inline axis */
  const before = (a: Box, b: Box) => (rtl ? expect(a.cx).toBeGreaterThan(b.cx) : expect(a.cx).toBeLessThan(b.cx))

  test.describe(`controls geometry ${dir}`, () => {
    test.beforeEach(async ({ page }) => { await setup(page, dir) })

    test('button: start icon, label, end icon follow the inline direction', async ({ page }) => {
      const [s, t, e, b] = await Promise.all([box(page, 'bi-start'), box(page, 'btn-text'), box(page, 'bi-end'), box(page, 'btn')])
      before(s, t)
      before(t, e)
      for (const x of [s, t, e]) {
        expect(x.width).toBeGreaterThan(0)
        expect(x.left).toBeGreaterThanOrEqual(b.left - 0.5)
        expect(x.right).toBeLessThanOrEqual(b.right + 0.5)
      }
    })

    test('button sits at the inline-start edge of its container', async ({ page }) => {
      const [b, w] = await Promise.all([box(page, 'btn'), box(page, 'wrap')])
      if (rtl) expect(Math.abs(b.right - w.right)).toBeLessThan(1)
      else expect(Math.abs(b.left - w.left)).toBeLessThan(1)
    })

    test('checkbox / switch come first in their label row (inline-start)', async ({ page }) => {
      for (const [ctl, txt, row] of [['cb', 'cb-text', 'cb-label'], ['sw', 'sw-text', 'sw-label']]) {
        const [c, t, r] = await Promise.all([box(page, ctl), box(page, txt), box(page, row)])
        before(c, t)
        if (rtl) expect(Math.abs(c.right - r.right)).toBeLessThan(1.5)
        else expect(Math.abs(c.left - r.left)).toBeLessThan(1.5)
      }
    })

    test('switch thumb: on → inline-end, off → inline-start', async ({ page }) => {
      // dir flips after mount, so the thumb transform transitions (0.18s) to its RTL side
      await page.waitForTimeout(250)
      const [onT, onK, offT, offK] = await Promise.all([
        box(page, 'sw >>> .switch-track'), box(page, 'sw >>> .switch-thumb'),
        box(page, 'sw-off >>> .switch-track'), box(page, 'sw-off >>> .switch-thumb'),
      ])
      before(onT, onK) // track center precedes the thumb: thumb at the end
      before(offK, offT)
    })

    test('radio group: label and error are start-aligned, radios run in inline order', async ({ page }) => {
      const [g, l, err, r1, r2, r3] = await Promise.all([
        box(page, 'rg'), box(page, 'rg >>> .radio-group-label'), box(page, 'rg >>> .radio-group-error'),
        box(page, 'r1'), box(page, 'r2'), box(page, 'r3'),
      ])
      before(r1, r2)
      before(r2, r3)
      // Text start: the label/error text hugs the inline-start edge
      const textEdge = (sel: string) =>
        page.evaluate((sel) => {
          const el = document.getElementById('rg')!.shadowRoot!.querySelector(sel)!
          const range = document.createRange()
          range.selectNodeContents(el.firstChild!)
          const r = range.getBoundingClientRect()
          return { left: r.left, right: r.right }
        }, sel)
      for (const sel of ['.radio-group-label', '.radio-group-error']) {
        const t = await textEdge(sel)
        if (rtl) expect(Math.abs(t.right - g.right)).toBeLessThan(2)
        else expect(Math.abs(t.left - g.left)).toBeLessThan(2)
      }
      expect(l.height).toBeGreaterThan(0)
      expect(err.height).toBeGreaterThan(0)
    })

    test('radio group: arrow keys follow the visual direction', async ({ page }) => {
      await page.evaluate(() => (document.getElementById('r1') as any).focus())
      // the arrow pointing at the next radio on screen
      await page.keyboard.press(rtl ? 'ArrowLeft' : 'ArrowRight')
      expect(await page.evaluate(() => (document.getElementById('rg') as any).value)).toBe('b')
    })

    test('copy: copy button on the inline-end edge, value at inline-start, inside the field', async ({ page }) => {
      const [w, v, b] = await Promise.all([
        box(page, 'copy >>> .input-wrapper'), box(page, 'copy >>> .copy-field-value'), box(page, 'copy >>> .copy-button'),
      ])
      before(v, b)
      expect(b.left).toBeGreaterThanOrEqual(w.left - 0.5)
      expect(b.right).toBeLessThanOrEqual(w.right + 0.5)
      const align = await page.evaluate(() => getComputedStyle(document.getElementById('copy')!.shadowRoot!.querySelector('.copy-field-value')!).textAlign)
      expect(['start', rtl ? 'right' : 'left']).toContain(align)
    })

    test('icon flip-rtl: arrowhead mirrored only in rtl, never without the attribute', async ({ page }) => {
      await page.evaluate(() => document.getElementById('wrap')!.insertAdjacentHTML('beforeend',
        '<ty-icon id="ic-flip" name="arrow-right" size="48" flip-rtl></ty-icon><ty-icon id="ic-plain" name="arrow-right" size="48"></ty-icon>'))
      await page.waitForTimeout(80)
      // the arrowhead is the svg's second path, drawn on the right half of the viewBox
      const [flip, flipHead, plain, plainHead] = await Promise.all([
        box(page, 'ic-flip'), box(page, 'ic-flip >>> path:nth-of-type(2)'), box(page, 'ic-plain'), box(page, 'ic-plain >>> path:nth-of-type(2)'),
      ])
      if (rtl) expect(flipHead.cx).toBeLessThan(flip.cx)
      else expect(flipHead.cx).toBeGreaterThan(flip.cx)
      expect(plainHead.cx).toBeGreaterThan(plain.cx)
    })

    test('no horizontal overflow', async ({ page }) => {
      const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }))
      expect(o.sw).toBeLessThanOrEqual(o.cw)
    })
  })
}

test.describe('controls dark theme contrast', () => {
  for (const dir of ['ltr', 'rtl'] as const) {
    test(`text differs from its background (${dir})`, async ({ page }) => {
      await setup(page, dir, true)
      const pairs = await page.evaluate(() => {
        const cs = (el: Element) => getComputedStyle(el)
        const bgOf = (el: Element | null): string => {
          while (el) {
            const c = cs(el).backgroundColor
            if (c && c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent') return c
            el = (el.parentNode instanceof ShadowRoot ? el.parentNode.host : el.parentElement) as Element | null
          }
          return cs(document.body).backgroundColor
        }
        const sh = (id: string, sel: string) => document.getElementById(id)!.shadowRoot!.querySelector(sel)!
        const items: [string, Element][] = [
          ['button', sh('btn', 'button')],
          ['checkbox label', document.getElementById('cb-text')!],
          ['radio-group label', sh('rg', '.radio-group-label')],
          ['radio-group error', sh('rg', '.radio-group-error')],
          ['copy value', sh('copy', '.copy-field-value')],
          ['copy label', sh('copy', '.ty-field-label')],
        ]
        return items.map(([n, el]) => ({ n, fg: cs(el).color, bg: bgOf(el) }))
      })
      const bodyBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)
      expect(bodyBg, 'dark canvas applied').not.toBe('rgba(0, 0, 0, 0)')
      for (const p of pairs) expect(p.fg, p.n).not.toBe(p.bg)
      // Light text on a dark canvas: sum of channels low for bg, high for fg
      const lum = (c: string) => (c.match(/[\d.]+/g) || []).slice(0, 3).map(Number).reduce((a, b) => a + b, 0)
      const cb = pairs.find((p) => p.n === 'checkbox label')!
      if (/^rgb/.test(cb.fg) && /^rgb/.test(cb.bg)) expect(lum(cb.fg)).toBeGreaterThan(lum(cb.bg))
    })
  }
})
