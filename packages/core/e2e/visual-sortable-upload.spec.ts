import { test, expect, Page } from '@playwright/test'
import { fieldLayoutProblems } from './template-helpers'

// Visual baselines for ty-file-upload and ty-sortable across dir x theme.

type Dir = 'ltr' | 'rtl'
type Theme = 'light' | 'dark'

const T = {
  ltr: {
    label: 'Attachments', error: 'File is too large', place: 'Drop your files here',
    cards: ['Design review', 'Write release notes', 'Ship it'], file: 'quarterly-report-final-version-2026.pdf',
  },
  rtl: {
    label: 'المرفقات', error: 'الملف كبير جدًا', place: 'أسقط ملفاتك هنا',
    cards: ['مراجعة التصميم', 'كتابة ملاحظات الإصدار', 'الإطلاق'], file: 'تقرير-الربع-الأول-النسخة-النهائية-٢٠٢٦.pdf',
  },
}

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
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
}

const snap = { animations: 'disabled' as const }

async function regionClip(page: Page, sel: string, pad = 16) {
  const b = (await page.locator(sel).boundingBox())!
  const vw = page.viewportSize()!.width
  const x = Math.max(0, b.x - pad)
  const y = Math.max(0, b.y - pad)
  return { x, y, width: Math.min(vw - x, b.width + pad * 2), height: b.height + pad * 2 }
}

async function centerOf(page: Page, sel: string) {
  const b = (await page.locator(sel).boundingBox())!
  return { x: b.x + b.width / 2, y: b.y + b.height / 2, b }
}

for (const dir of ['ltr', 'rtl'] as Dir[]) {
  for (const theme of ['light', 'dark'] as Theme[]) {
    const id = `${dir}-${theme}`
    const t = T[dir]

    const upload = (attrs = '') => `<div style="max-width:420px"><ty-file-upload id="fu" label="${t.label}" ${attrs}></ty-file-upload></div>`
    const card = (k: string, text: string) =>
      `<div data-key="${k}" tabindex="0" class="ty-elevated ty-text rounded-lg" style="height:44px;margin:0 0 8px;display:flex;align-items:center;gap:8px;padding:0 10px;border-radius:8px">
        <button type="button" data-handle aria-label="Move ${text}" class="ty-text-" style="width:28px;height:28px;border:0;background:transparent">⋮⋮</button><span>${text}</span></div>`
    const sortable = (attrs = '') =>
      `<div id="board" style="padding:8px;max-width:320px"><ty-sortable id="a" ${attrs} class="ty-content" style="display:block;padding:8px;border-radius:10px;--ty-sortable-duration:0ms">${t.cards
        .map((c, i) => card(String(i + 1), c))
        .join('')}</ty-sortable></div>`

    test.describe(`sortable-upload visual ${id}`, () => {
      test.beforeEach(({}, ti) => test.skip(!['desktop-chrome', 'mobile-chrome'].includes(ti.project.name), 'visual baselines: chrome projects only'))

      test('file-upload: empty, required, accept hint', async ({ page }) => {
        await setup(page, dir, theme, upload('required accept=".pdf,.docx"'))
        expect(await fieldLayoutProblems(page)).toEqual([])
        await expect(page.locator('#fu')).toHaveScreenshot(`fu-default-${id}.png`, snap)
      })

      test('file-upload: custom placeholder', async ({ page }) => {
        await setup(page, dir, theme, upload(`placeholder="${t.place}"`))
        expect(await fieldLayoutProblems(page)).toEqual([])
        await expect(page.locator('#fu')).toHaveScreenshot(`fu-placeholder-${id}.png`, snap)
      })

      test('file-upload: files selected (long name)', async ({ page }) => {
        await setup(page, dir, theme, upload('multiple'))
        await page.locator('#fu .file-input').setInputFiles([
          { name: t.file, mimeType: 'application/pdf', buffer: Buffer.alloc(2_400_000) },
          { name: 'photo.png', mimeType: 'image/png', buffer: Buffer.alloc(5_120) },
        ])
        await expect(page.locator('#fu .file-item')).toHaveCount(2)
        expect(await fieldLayoutProblems(page)).toEqual([])
        await expect(page.locator('#fu')).toHaveScreenshot(`fu-files-${id}.png`, snap)
      })

      test('file-upload: error', async ({ page }) => {
        await setup(page, dir, theme, upload(`error="${t.error}"`))
        expect(await fieldLayoutProblems(page)).toEqual([])
        await expect(page.locator('#fu')).toHaveScreenshot(`fu-error-${id}.png`, snap)
      })

      test('file-upload: disabled', async ({ page }) => {
        await setup(page, dir, theme, upload('disabled'))
        expect(await fieldLayoutProblems(page)).toEqual([])
        await expect(page.locator('#fu')).toHaveScreenshot(`fu-disabled-${id}.png`, snap)
      })

      test('file-upload: keyboard focus', async ({ page }) => {
        await setup(page, dir, theme, upload())
        await page.locator('#fu').evaluate((el: any) => el.focus())
        await expect(page.locator('#fu')).toHaveScreenshot(`fu-focused-${id}.png`, snap)
      })

      test('file-upload: dragging files over', async ({ page }) => {
        await setup(page, dir, theme, upload())
        await page.locator('#fu').evaluate((el) => {
          el.shadowRoot!.querySelector('.drop-zone')!.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: new DataTransfer() }))
        })
        await expect(page.locator('#fu')).toHaveScreenshot(`fu-drag-${id}.png`, snap)
      })

      test('sortable: list at rest', async ({ page }) => {
        await setup(page, dir, theme, sortable())
        await expect(page.locator('#board')).toHaveScreenshot(`so-rest-${id}.png`, snap)
      })

      test('sortable: mouse drag, siblings make room', async ({ page }) => {
        await setup(page, dir, theme, sortable())
        const h = await centerOf(page, '#a [data-key="1"] [data-handle]')
        const last = await centerOf(page, '#a [data-key="3"]')
        const clip = await regionClip(page, '#board', 24)
        await page.mouse.move(h.x, h.y)
        await page.mouse.down()
        await page.mouse.move(h.x, last.b.y + last.b.height - 6, { steps: 8 })
        await page.waitForTimeout(50)
        await expect(page).toHaveScreenshot(`so-drag-${id}.png`, { ...snap, clip })
        await page.mouse.up()
      })

      test('sortable: drop-line indicator', async ({ page }) => {
        await setup(page, dir, theme, sortable('drop-line'))
        const h = await centerOf(page, '#a [data-key="1"] [data-handle]')
        const two = await centerOf(page, '#a [data-key="2"]')
        const clip = await regionClip(page, '#board', 24)
        await page.mouse.move(h.x, h.y)
        await page.mouse.down()
        await page.mouse.move(h.x, two.b.y + two.b.height - 4, { steps: 8 })
        await page.waitForTimeout(50)
        await expect(page).toHaveScreenshot(`so-dropline-${id}.png`, { ...snap, clip })
        await page.mouse.up()
      })

      test('sortable: keyboard pick-up and move', async ({ page }) => {
        await setup(page, dir, theme, sortable())
        await page.locator('#a [data-key="1"] [data-handle]').focus()
        await page.keyboard.press('Space')
        await page.keyboard.press('ArrowDown')
        await page.waitForTimeout(50)
        await expect(page).toHaveScreenshot(`so-keyboard-${id}.png`, { ...snap, clip: await regionClip(page, '#board', 24) })
        await page.keyboard.press('Escape')
      })

      test('sortable: horizontal chips', async ({ page }) => {
        await setup(page, dir, theme, `<div id="board" style="padding:8px"><ty-sortable id="h" axis="horizontal" class="ty-content" style="display:flex;flex-wrap:wrap;gap:8px;padding:8px;border-radius:10px">${t.cards
          .map((c, i) => `<div data-key="${i + 1}" class="ty-elevated ty-text" style="padding:8px 12px;border-radius:999px;white-space:nowrap">${i + 1}. ${c}</div>`)
          .join('')}</ty-sortable></div>`)
        await expect(page.locator('#board')).toHaveScreenshot(`so-horizontal-${id}.png`, snap)
      })
    })
  }
}
