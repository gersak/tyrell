import { test, expect, Page } from '@playwright/test'

/**
 * Geometry checks (no screenshots) for ty-file-upload and ty-sortable in LTR
 * and RTL, light and dark, on Chromium, Firefox and WebKit.
 */

type Dir = 'ltr' | 'rtl'

async function setup(page: Page, dir: Dir, markup: string, theme: 'light' | 'dark' = 'light') {
  await page.goto('/e2e/fixture.html')
  await page.evaluate(({ dir, theme, markup }) => {
    const root = document.documentElement
    root.dir = dir
    root.lang = dir === 'rtl' ? 'ar' : 'en'
    if (theme === 'dark') root.classList.add('dark')
    document.body.style.background = 'var(--ty-surface-canvas)'
    document.getElementById('app')!.innerHTML = markup
    // A renderer: apply the order each ty-sortable-change carries.
    const w = window as any
    w.log = []
    document.addEventListener('ty-sortable-change', (e: any) => {
      w.log.push(JSON.parse(JSON.stringify(e.detail.value)))
      for (const [id, order] of Object.entries(e.detail.value.order as Record<string, string[]>)) {
        const c = document.getElementById(id)!
        const all = new Map(Array.from(document.querySelectorAll('#app [data-key]')).map((n) => [n.getAttribute('data-key'), n]))
        for (const k of order) c.appendChild(all.get(k)!)
      }
    })
  }, { dir, theme, markup })
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
}

const box = async (page: Page, sel: string) => (await page.locator(sel).first().boundingBox())!

async function noHorizontalOverflow(page: Page) {
  const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(o).toBeLessThanOrEqual(0)
}

const files = [
  { name: 'تقرير-الربع-الأول-' + 'ملف'.repeat(30) + '.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(2048) },
  { name: 'photo.png', mimeType: 'image/png', buffer: Buffer.alloc(10) },
]

for (const dir of ['ltr', 'rtl'] as Dir[]) {
  const rtl = dir === 'rtl'
  test.describe(`file-upload geometry ${dir}`, () => {
    test('file row: icon at inline-start, remove button at inline-end, long name clipped', async ({ page }) => {
      await setup(page, dir, `<div style="width:360px"><ty-file-upload id="fu" multiple label="${rtl ? 'المرفقات' : 'Attachments'}" required></ty-file-upload></div>`)
      await page.locator('#fu .file-input').setInputFiles(files)
      await expect(page.locator('#fu .file-item')).toHaveCount(2)
      const icon = await box(page, '#fu .file-item .file-icon')
      const name = await box(page, '#fu .file-item .file-name')
      const remove = await box(page, '#fu .file-item .file-remove')
      const row = await box(page, '#fu .file-item')
      if (rtl) {
        expect(icon.x).toBeGreaterThan(name.x)
        expect(remove.x).toBeLessThan(name.x)
      } else {
        expect(icon.x).toBeLessThan(name.x)
        expect(remove.x).toBeGreaterThan(name.x)
      }
      // everything inside the row
      for (const b of [icon, name, remove]) {
        expect(b.x).toBeGreaterThanOrEqual(row.x - 1)
        expect(b.x + b.width).toBeLessThanOrEqual(row.x + row.width + 1)
        expect(b.width).toBeGreaterThan(0)
      }
      const clipped = await page.locator('#fu').evaluate((el) => {
        const n = el.shadowRoot!.querySelector('.file-name') as HTMLElement
        return n.scrollWidth > n.clientWidth
      })
      expect(clipped).toBe(true)
      await noHorizontalOverflow(page)
    })

    test('label text and required star start at the inline-start edge', async ({ page }) => {
      await setup(page, dir, `<div style="width:360px"><ty-file-upload id="fu" label="${rtl ? 'السيرة الذاتية' : 'Resume'}" required></ty-file-upload></div>`)
      const label = await box(page, '#fu .upload-label')
      const star = await box(page, '#fu .required-icon')
      const zone = await box(page, '#fu .drop-zone')
      const textEdge = await page.locator('#fu').evaluate((el, rtl) => {
        const l = el.shadowRoot!.querySelector('.upload-label')!
        const range = document.createRange()
        range.selectNodeContents(l.firstChild!)
        const r = range.getBoundingClientRect()
        return rtl ? r.right : r.left
      }, rtl)
      if (rtl) {
        expect(Math.abs(textEdge - (label.x + label.width))).toBeLessThan(8)
        expect(star.x).toBeLessThan(textEdge)
      } else {
        expect(Math.abs(textEdge - label.x)).toBeLessThan(8)
        expect(star.x).toBeGreaterThan(textEdge - 1)
      }
      expect(zone.width).toBeGreaterThan(300)
    })

    test('drop zone hint is centred and the zone stays inside its container', async ({ page }) => {
      await setup(page, dir, `<div id="wrap" style="width:300px"><ty-file-upload id="fu" accept=".pdf,.docx"></ty-file-upload></div>`)
      const zone = await box(page, '#fu .drop-zone')
      const wrap = await box(page, '#wrap')
      const hint = await box(page, '#fu .upload-hint')
      expect(zone.x).toBeGreaterThanOrEqual(wrap.x - 1)
      expect(zone.x + zone.width).toBeLessThanOrEqual(wrap.x + wrap.width + 1)
      const mid = hint.x + hint.width / 2
      expect(Math.abs(mid - (zone.x + zone.width / 2))).toBeLessThan(4)
    })

    test('dark theme: drop zone text, file name and error read against their background', async ({ page }) => {
      await setup(page, dir, `<ty-file-upload id="fu" error="${rtl ? 'الملف كبير جدًا' : 'File too large'}"></ty-file-upload>`, 'dark')
      await page.locator('#fu .file-input').setInputFiles(files.slice(1))
      const c = await page.locator('#fu').evaluate((el) => {
        const s = (sel: string) => getComputedStyle(el.shadowRoot!.querySelector(sel)!)
        let bg = 'rgba(0, 0, 0, 0)'
        for (let n: Element | null = el.shadowRoot!.querySelector('.file-item'); n; n = n.parentElement ?? (n.getRootNode() as ShadowRoot).host ?? null) {
          const b = getComputedStyle(n).backgroundColor
          if (b !== 'rgba(0, 0, 0, 0)' && b !== 'transparent') { bg = b; break }
        }
        return { name: s('.file-name').color, err: s('.error-message').color, bg, page: getComputedStyle(document.body).backgroundColor }
      })
      expect(c.name).not.toBe(c.bg)
      expect(c.err).not.toBe(c.bg)
      expect(c.page).not.toBe('rgb(255, 255, 255)')
    })

    test('built-in texts: English by default, Arabic through their attributes', async ({ page }) => {
      const ar = `placeholder="أفلت الملفات هنا أو انقر للاختيار" accepted-label="المقبول: {accept}" files-selected-label="الملفات المختارة: {n}" remove-label="إزالة {name}"`
      await setup(page, dir, `<ty-file-upload id="fu" accept=".pdf,.png" multiple ${rtl ? ar : ''}></ty-file-upload>`)
      const fu = page.locator('#fu')
      await expect(fu.locator('.upload-hint')).toHaveText(rtl ? 'أفلت الملفات هنا أو انقر للاختيار' : 'Drop files here or click to browse')
      await expect(fu.locator('.upload-sub-hint')).toHaveText(rtl ? 'المقبول: .pdf,.png' : 'Accepted: .pdf,.png')
      await fu.locator('.file-input').setInputFiles(files)
      await expect(fu.locator('.upload-hint')).toHaveText(rtl ? 'الملفات المختارة: 2' : '2 files selected')
      const name = await fu.locator('.file-name').first().textContent()
      await expect(fu.locator('.file-remove').first()).toHaveAttribute('aria-label', `${rtl ? 'إزالة' : 'Remove'} ${name}`)
    })
  })

  test.describe(`sortable geometry ${dir}`, () => {
    const CARD = 'height:40px;margin:0 0 8px;display:flex;align-items:center;gap:8px;padding:0 8px'
    const vlist = (id: string, keys: string[], attrs = '') =>
      `<ty-sortable id="${id}" group="g" ${attrs} class="ty-content" style="display:block;width:200px;min-height:48px;padding:4px;--ty-sortable-duration:0ms">${keys
        .map((k) => `<div data-key="${k}" tabindex="0" class="ty-elevated ty-text" style="${CARD}"><button type="button" data-handle aria-label="Move ${k}" style="width:28px;height:28px">≡</button><span>${k}</span></div>`)
        .join('')}</ty-sortable>`
    const hlist = (id: string, keys: string[]) =>
      `<ty-sortable id="${id}" group="h" axis="horizontal" style="display:flex;gap:8px;padding:4px;width:max-content;--ty-sortable-duration:0ms">${keys
        .map((k) => `<div data-key="${k}" tabindex="0" class="ty-elevated" style="width:60px;height:40px">${k}</div>`)
        .join('')}</ty-sortable>`
    const keys = (page: Page, id: string) => page.locator(`#${id}`).evaluate((el) => Array.from(el.children).map((c) => c.getAttribute('data-key')))

    async function mouseDrag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }, release = true) {
      await page.mouse.move(from.x, from.y)
      await page.mouse.down()
      await page.mouse.move(to.x, to.y, { steps: 8 })
      await page.waitForTimeout(50)
      if (release) await page.mouse.up()
    }

    test('vertical: handles sit at inline-start; mouse reorder works; ghost tracks the pointer', async ({ page }) => {
      await setup(page, dir, `<div style="display:flex;gap:40px;padding:20px">${vlist('a', ['1', '2', '3'])}</div>`)
      const handle = await box(page, '#a [data-key="1"] [data-handle]')
      const card = await box(page, '#a [data-key="1"]')
      if (rtl) expect(handle.x + handle.width).toBeGreaterThan(card.x + card.width - 20)
      else expect(handle.x).toBeLessThan(card.x + 20)
      const last = await box(page, '#a [data-key="3"]')
      const target = { x: last.x + last.width / 2, y: last.y + last.height - 5 }
      await mouseDrag(page, { x: handle.x + handle.width / 2, y: handle.y + handle.height / 2 }, target, false)
      const ghost = await box(page, '[data-ty-sortable-ghost]')
      expect(ghost.width).toBeGreaterThan(150)
      expect(target.y).toBeGreaterThanOrEqual(ghost.y - 2)
      expect(target.y).toBeLessThanOrEqual(ghost.y + ghost.height + 2)
      await page.mouse.up()
      await expect.poll(() => keys(page, 'a')).toEqual(['2', '3', '1'])
    })

    test('vertical: ArrowLeft/ArrowRight move to the list on that physical side', async ({ page }) => {
      await setup(page, dir, `<div style="display:flex;gap:40px;padding:20px">${vlist('a', ['1'])}${vlist('b', ['2'])}</div>`)
      const a = await box(page, '#a')
      const b = await box(page, '#b')
      // in RTL the first list in DOM order is on the right
      expect(rtl ? a.x > b.x : a.x < b.x).toBe(true)
      await page.locator('#a [data-key="1"] [data-handle]').focus()
      await page.keyboard.press('Space')
      await page.keyboard.press(rtl ? 'ArrowLeft' : 'ArrowRight')
      await page.keyboard.press('Space')
      // the slot index carries over: position 1 in the new list
      await expect.poll(() => keys(page, 'b')).toEqual(['1', '2'])
    })

    test('vertical drop-line sits between the cards, inside the list', async ({ page }) => {
      await setup(page, dir, `<div style="display:flex;gap:40px;padding:20px">${vlist('a', ['1', '2', '3'], 'drop-line')}</div>`)
      const h = await box(page, '#a [data-key="1"] [data-handle]')
      const two = await box(page, '#a [data-key="2"]')
      const three = await box(page, '#a [data-key="3"]')
      await mouseDrag(page, { x: h.x + h.width / 2, y: h.y + h.height / 2 }, { x: two.x + two.width / 2, y: two.y + two.height - 4 }, false)
      const line = await page.evaluate(() => {
        const ind = Array.from(document.querySelectorAll('[data-ty-sortable-layer] > div')).find((d) => !d.hasAttribute('data-ty-sortable-ghost')) as HTMLElement
        const r = ind.getBoundingClientRect()
        return { x: r.x, y: r.y, w: r.width, h: r.height, display: getComputedStyle(ind).display, color: getComputedStyle(ind).backgroundColor }
      })
      expect(line.display).toBe('block')
      expect(line.y).toBeGreaterThan(two.y + two.height - 2)
      expect(line.y).toBeLessThan(three.y + 2)
      expect(Math.abs(line.x - two.x)).toBeLessThan(2)
      expect(Math.abs(line.w - two.width)).toBeLessThan(2)
      await page.mouse.up()
    })

    test('horizontal: dragging the first item to the visual end puts it last', async ({ page }) => {
      await setup(page, dir, `<div style="padding:20px">${hlist('h', ['1', '2', '3'])}</div>`)
      const first = await box(page, '#h [data-key="1"]')
      const three = await box(page, '#h [data-key="3"]')
      // visual end: past item 3 on its far side
      const endX = rtl ? three.x + 6 : three.x + three.width - 6
      await mouseDrag(page, { x: first.x + first.width / 2, y: first.y + first.height / 2 }, { x: endX, y: three.y + three.height / 2 })
      await expect.poll(() => keys(page, 'h')).toEqual(['2', '3', '1'])
    })

    test('horizontal: the arrow pointing to the visual end moves an item forward', async ({ page }) => {
      await setup(page, dir, `<div style="padding:20px">${hlist('h', ['1', '2', '3'])}</div>`)
      await page.locator('#h [data-key="1"]').focus()
      await page.keyboard.press('Space')
      await page.keyboard.press(rtl ? 'ArrowLeft' : 'ArrowRight')
      await page.keyboard.press('Space')
      await expect.poll(() => keys(page, 'h')).toEqual(['2', '1', '3'])
    })

    test('horizontal: items flow from the inline-start edge', async ({ page }) => {
      await setup(page, dir, `<div style="padding:20px">${hlist('h', ['1', '2', '3'])}</div>`)
      const one = await box(page, '#h [data-key="1"]')
      const two = await box(page, '#h [data-key="2"]')
      expect(rtl ? one.x > two.x : one.x < two.x).toBe(true)
      await noHorizontalOverflow(page)
    })

    test('dark theme: cards and drop indicator stand out from the canvas', async ({ page }) => {
      await setup(page, dir, `<div style="display:flex;gap:40px;padding:20px">${vlist('a', ['1', '2'], 'drop-line')}</div>`, 'dark')
      const c = await page.evaluate(() => {
        const card = document.querySelector('[data-key="1"]')!
        return { text: getComputedStyle(card).color, bg: getComputedStyle(card).backgroundColor, page: getComputedStyle(document.body).backgroundColor }
      })
      expect(c.text).not.toBe(c.bg)
      expect(c.bg).not.toBe(c.page)
      const h = await box(page, '#a [data-key="1"] [data-handle]')
      const two = await box(page, '#a [data-key="2"]')
      await mouseDrag(page, { x: h.x + h.width / 2, y: h.y + h.height / 2 }, { x: two.x + 20, y: two.y + two.height - 4 }, false)
      const color = await page.evaluate(() => {
        const ind = Array.from(document.querySelectorAll('[data-ty-sortable-layer] > div')).find((d) => !d.hasAttribute('data-ty-sortable-ghost')) as HTMLElement
        return getComputedStyle(ind).backgroundColor
      })
      expect(color).not.toBe(c.page)
      expect(color).not.toBe('rgba(0, 0, 0, 0)')
      await page.mouse.up()
    })
  })
}
