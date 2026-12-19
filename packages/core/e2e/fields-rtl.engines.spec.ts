import { test, expect, Page } from '@playwright/test'
import { mount } from './helpers'

/**
 * Geometry for ty-input / ty-textarea in LTR and RTL on Chromium, Firefox
 * and WebKit: what sits on the inline-start / inline-end edge, text
 * direction, no horizontal overflow, and dark-theme contrast sanity.
 */

type Dir = 'ltr' | 'rtl'
type Box = { left: number; right: number; top: number; bottom: number; width: number; height: number }

const SEARCH = '<svg slot="start" width="16" height="16" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8" stroke="currentColor" fill="none"/></svg>'
const X = '<svg slot="end" width="16" height="16" viewBox="0 0 24 24"><path d="M18 6 6 18" stroke="currentColor"/></svg>'

async function setup(page: Page, dir: Dir, html: string, dark = false) {
  // theme + direction first, markup after: fields then render in their final
  // theme instead of mid-transition
  await mount(page, "")
  await page.evaluate(async ({ dir, dark }) => {
    document.documentElement.dir = dir
    document.documentElement.lang = dir === "rtl" ? "ar" : "en"
    document.documentElement.classList.toggle("dark", dark)
    document.body.style.background = "var(--ty-surface-canvas)"
    await Promise.all(document.getAnimations().map((a) => a.finished))
  }, { dir, dark })
  await page.evaluate((h) => { document.getElementById("app")!.innerHTML = h }, `<div id="box" style="width:320px;padding:8px">${html}</div>`)
  await page.evaluate(() => new Promise((r) => setTimeout(r, 50)))
}

/** Bounding box of an element inside a host's shadow root (or of the host / light child). */
function box(page: Page, host: string, inner?: string): Promise<Box> {
  return page.evaluate(({ host, inner }) => {
    const h = document.querySelector(host)!
    const el = inner ? (h.shadowRoot!.querySelector(inner) ?? h.querySelector(inner))! : h
    const r = el.getBoundingClientRect()
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }
  }, { host, inner })
}

/** Box of the first text node inside a shadow element: where the glyphs actually are. */
function textBox(page: Page, host: string, inner: string): Promise<Box> {
  return page.evaluate(({ host, inner }) => {
    const el = document.querySelector(host)!.shadowRoot!.querySelector(inner)!
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.textContent!.trim() ? 1 : 2) })
    const node = walker.nextNode()!
    const range = document.createRange()
    range.selectNodeContents(node)
    const r = range.getBoundingClientRect()
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }
  }, { host, inner })
}

const cx = (b: Box) => (b.left + b.right) / 2
const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)

for (const dir of ['ltr', 'rtl'] as Dir[]) {
  const rtl = dir === 'rtl'
  const t = rtl
    ? { label: 'البريد الإلكتروني', err: 'هذا الحقل مطلوب', hint: 'يدعم ماركداون', send: 'إرسال' }
    : { label: 'Email address', err: 'This field is required', hint: 'Markdown supported', send: 'Send' }

  test.describe(`fields geometry ${dir}`, () => {
    test('label, required marker and error text start at the inline-start edge', async ({ page }) => {
      await setup(page, dir, `<ty-input id="i" label="${t.label}" required error="${t.err}"></ty-input>`)
      const wrap = await box(page, '#i', '.input-wrapper')
      const label = await textBox(page, '#i', '.ty-field-label')
      const marker = await box(page, '#i', '.required-icon')
      const err = await textBox(page, '#i', '.error-message')
      if (rtl) {
        expect(wrap.right - label.right).toBeLessThan(24)
        expect(label.left - wrap.left).toBeGreaterThan(40)
        expect(marker.right).toBeLessThanOrEqual(label.left + 1) // marker after the text = to its left
        expect(wrap.right - err.right).toBeLessThan(24)
      } else {
        expect(label.left - wrap.left).toBeLessThan(24)
        expect(marker.left).toBeGreaterThanOrEqual(label.right - 1)
        expect(err.left - wrap.left).toBeLessThan(24)
      }
      expect(await noOverflow(page)).toBe(true)
    })

    test('typed text follows the page direction', async ({ page }) => {
      await setup(page, dir, `<ty-input id="i" value="${t.label}"></ty-input><ty-textarea id="ta" value="${t.label}"></ty-textarea>`)
      const style = await page.evaluate(() => ['#i', '#ta'].map((s) => {
        const el = document.querySelector(s)!.shadowRoot!.querySelector('input, textarea')!
        const cs = getComputedStyle(el)
        return { direction: cs.direction, textAlign: cs.textAlign }
      }))
      for (const s of style) {
        expect(s.direction).toBe(dir)
        expect(['start', rtl ? 'right' : 'left']).toContain(s.textAlign)
      }
    })

    test('password reveal toggle sits on the inline-end edge', async ({ page }) => {
      await setup(page, dir, `<ty-input id="i" type="password" value="secret"></ty-input>`)
      const input = await box(page, '#i', 'input')
      const toggle = await box(page, '#i', '.password-toggle')
      const wrap = await box(page, '#i', '.input-wrapper')
      expect(toggle.width).toBeGreaterThan(0)
      if (rtl) {
        expect(toggle.right).toBeLessThanOrEqual(input.left + 1)
        expect(toggle.left - wrap.left).toBeLessThan(20)
      } else {
        expect(toggle.left).toBeGreaterThanOrEqual(input.right - 1)
        expect(wrap.right - toggle.right).toBeLessThan(20)
      }
    })

    test('start slot icon on the inline-start side, end slot icon on the inline-end side', async ({ page }) => {
      await setup(page, dir, `<ty-input id="i" placeholder="${t.label}">${SEARCH}${X}</ty-input>`)
      const input = await box(page, '#i', 'input')
      const start = await box(page, '#i', '[slot=start]')
      const end = await box(page, '#i', '[slot=end]')
      if (rtl) {
        expect(start.left).toBeGreaterThanOrEqual(input.right - 1)
        expect(end.right).toBeLessThanOrEqual(input.left + 1)
      } else {
        expect(start.right).toBeLessThanOrEqual(input.left + 1)
        expect(end.left).toBeGreaterThanOrEqual(input.right - 1)
      }
    })

    test('textarea footer: hint at inline-start, action at inline-end; label at inline-start', async ({ page }) => {
      await setup(page, dir, `<ty-textarea id="ta" label="${t.label}" value="x">
        <span slot="footer" id="hint">${t.hint}</span><ty-button slot="footer" id="send" size="sm">${t.send}</ty-button>
      </ty-textarea>`)
      const hint = await box(page, '#hint')
      const send = await box(page, '#send')
      const ta = await box(page, '#ta', 'textarea')
      const label = await textBox(page, '#ta', 'label')
      expect(hint.width).toBeGreaterThan(0)
      if (rtl) {
        expect(send.right).toBeLessThan(hint.left)
        expect(ta.right - label.right).toBeLessThan(24)
      } else {
        expect(send.left).toBeGreaterThan(hint.right)
        expect(label.left - ta.left).toBeLessThan(24)
      }
      expect(await noOverflow(page)).toBe(true)
    })

    test('textarea custom scrollbar track sits on the inline-end edge', async ({ page, browserName, hasTouch }) => {
      test.skip(hasTouch, 'touch devices hide the custom track (native scrolling)')
      await setup(page, dir, `<ty-textarea id="ta" max-height="80px"></ty-textarea>`)
      await page.evaluate(() => { (document.querySelector('#ta') as any).value = 'line\n'.repeat(30) })
      await page.waitForFunction(() => !!document.querySelector('#ta')!.shadowRoot!.querySelector('.ty-scrollbar-track-y'))
      const ta = await box(page, '#ta', 'textarea')
      const track = await box(page, '#ta', '.ty-scrollbar-track-y')
      expect(track.height, browserName).toBeGreaterThan(20)
      if (rtl) expect(cx(track)).toBeLessThan(cx(ta))
      else expect(cx(track)).toBeGreaterThan(cx(ta))
    })

    test('a long unbroken value does not overflow the page; field width stays the container width', async ({ page }) => {
      const long = (rtl ? 'مرحبا' : 'hello').repeat(60)
      await setup(page, dir, `<ty-input id="i" label="${t.label}" value="${long}"></ty-input><ty-textarea id="ta" value="${long}"></ty-textarea>`)
      const box1 = await box(page, '#box')
      const i = await box(page, '#i')
      const ta = await box(page, '#ta')
      expect(i.width).toBeLessThanOrEqual(box1.width)
      expect(ta.width).toBeLessThanOrEqual(box1.width)
      expect(await noOverflow(page)).toBe(true)
    })

    test('dark theme: field text, label and placeholder are readable against their backgrounds', async ({ page }) => {
      await setup(page, dir, `<ty-input id="i" label="${t.label}" value="${t.label}"></ty-input><ty-textarea id="ta" label="${t.label}" placeholder="${t.hint}"></ty-textarea>`, true)
      const colors = await page.evaluate(() => {
        const parse = (c: string) => {
          const ctx = document.createElement('canvas').getContext('2d')!
          ctx.fillStyle = c
          ctx.fillRect(0, 0, 1, 1)
          const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
          return [r, g, b]
        }
        const lum = ([r, g, b]: number[]) => {
          const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }
          return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
        }
        const ratio = (a: string, b: string) => {
          const [l1, l2] = [lum(parse(a)), lum(parse(b))].sort((x, y) => y - x)
          return (l1 + 0.05) / (l2 + 0.05)
        }
        const i = document.querySelector('#i')!.shadowRoot!
        const ta = document.querySelector('#ta')!.shadowRoot!
        const wrapBg = getComputedStyle(i.querySelector('.input-wrapper')!).backgroundColor
        const inputCs = getComputedStyle(i.querySelector('input')!)
        const inputBg = inputCs.backgroundColor === 'rgba(0, 0, 0, 0)' ? wrapBg : inputCs.backgroundColor
        const canvas = getComputedStyle(document.body).backgroundColor
        const taEl = ta.querySelector('textarea')!
        const taWrapBg = getComputedStyle(ta.querySelector('.textarea-wrapper')!).backgroundColor
        const taBg = getComputedStyle(taEl).backgroundColor === 'rgba(0, 0, 0, 0)' ? taWrapBg : getComputedStyle(taEl).backgroundColor
        return {
          dark: document.documentElement.classList.contains('dark'),
          canvasLum: lum(parse(canvas)),
          input: ratio(inputCs.color, inputBg),
          label: ratio(getComputedStyle(i.querySelector('.ty-field-label')!).color, canvas),
          placeholder: ratio(getComputedStyle(taEl, '::placeholder').color, taBg),
        }
      })
      expect(colors.dark).toBe(true)
      expect(colors.canvasLum).toBeLessThan(0.1) // the page really is dark
      expect(colors.input).toBeGreaterThan(4.5)
      expect(colors.label).toBeGreaterThan(4.5)
      expect(colors.placeholder).toBeGreaterThan(2)
    })
  })
}
