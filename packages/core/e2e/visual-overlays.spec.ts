import { test, expect, Page } from '@playwright/test'
import { mount } from './helpers'

/**
 * Visual baselines for the overlays: ty-tooltip, ty-popup, ty-modal.
 * Matrix: dir (ltr, rtl) x theme (light, dark), on desktop-chrome and
 * mobile-chrome only. Overlays live in the top layer, so these are viewport
 * shots, not element shots.
 */

type Dir = 'ltr' | 'rtl'
type Theme = 'light' | 'dark'

const T = {
  ltr: { tip: 'Save your changes', btn: 'Options', title: 'Delete project?', body: 'This removes the project and all of its files. It cannot be undone.', cancel: 'Cancel', ok: 'Delete', items: ['Rename', 'Duplicate', 'Archive'] },
  rtl: { tip: 'احفظ التغييرات', btn: 'خيارات', title: 'حذف المشروع؟', body: 'سيؤدي هذا إلى إزالة المشروع وجميع ملفاته. لا يمكن التراجع عن ذلك.', cancel: 'إلغاء', ok: 'حذف', items: ['إعادة تسمية', 'تكرار', 'أرشفة'] },
}

async function setup(page: Page, dir: Dir, theme: Theme, html: string) {
  if (test.info().project.name === 'desktop-chrome') await page.setViewportSize({ width: 800, height: 520 })
  await mount(page, html)
  await page.evaluate(({ dir, theme }) => {
    const root = document.documentElement
    root.dir = dir
    root.lang = dir === 'rtl' ? 'ar' : 'en'
    if (theme === 'dark') root.classList.add('dark')
    document.body.style.background = 'var(--ty-surface-canvas)'
    document.body.style.minHeight = '100vh'
  }, { dir, theme })
}

const panel = (t: typeof T.ltr) => `
  <div class="ty-floating ty-text" style="width: min(340px, 80vw); padding: 20px; border-radius: 12px; display: flex; flex-direction: column; gap: 12px;">
    <h3 class="ty-text++" style="margin: 0; font-size: 18px;">${t.title}</h3>
    <p class="ty-text-" style="margin: 0;">${t.body}</p>
    <div style="display: flex; gap: 8px; justify-content: flex-end;">
      <ty-button flavor="neutral">${t.cancel}</ty-button>
      <ty-button flavor="danger">${t.ok}</ty-button>
    </div>
  </div>`

// A few px of Arabic glyph antialiasing on the focused button differ run to run.
const shot = (page: Page, name: string) => expect(page).toHaveScreenshot(`${name}.png`, { animations: 'disabled', maxDiffPixels: 150 })


test.describe('visual: overlays', () => {
  test.beforeEach(({}, ti) => {
    test.skip(!['desktop-chrome', 'mobile-chrome'].includes(ti.project.name), 'visual baselines: chrome projects only')
  })

  for (const dir of ['ltr', 'rtl'] as Dir[]) {
    for (const theme of ['light', 'dark'] as Theme[]) {
      const t = T[dir]
      const tag = `${dir}-${theme}`

      test(`tooltip top ${tag}`, async ({ page }) => {
        await setup(page, dir, theme, `
          <div style="padding-top: 90px;">
            <ty-button id="a" flavor="primary">${t.btn}<ty-tooltip delay="0">${t.tip}</ty-tooltip></ty-button>
          </div>`)
        await page.locator('#a').hover()
        await page.waitForTimeout(300)
        await shot(page, `tooltip-top-${tag}`)
      })

      test(`tooltip bottom flavored ${tag}`, async ({ page }) => {
        await setup(page, dir, theme, `
          <div style="padding-top: 20px;">
            <ty-button id="a">${t.btn}<ty-tooltip delay="0" placement="bottom" flavor="primary">${t.tip}</ty-tooltip></ty-button>
          </div>`)
        await page.locator('#a').hover()
        await page.waitForTimeout(300)
        await shot(page, `tooltip-bottom-primary-${tag}`)
      })

      test(`popup open ${tag}`, async ({ page }) => {
        await setup(page, dir, theme, `
          <div style="padding-top: 20px;">
            <ty-button id="a">${t.btn}
              <ty-popup id="p" placement="bottom-start">
                <div class="ty-floating ty-text" style="min-width: 180px; padding: 6px; border-radius: 10px; display: flex; flex-direction: column; text-align: start; font-weight: 400;">
                  ${t.items.map((i) => `<div style="padding: 8px 10px;">${i}</div>`).join('')}
                </div>
              </ty-popup>
            </ty-button>
          </div>`)
        await page.evaluate(() => new Promise<void>((r) => {
          const p = document.getElementById('p') as any
          p.addEventListener('open', () => r(), { once: true })
          p.openPopup()
        }))
        await page.waitForTimeout(300)
        await shot(page, `popup-open-${tag}`)
      })

      test(`modal open ${tag}`, async ({ page }) => {
        await setup(page, dir, theme, `<p class="ty-text" style="margin:0">${t.body}</p><ty-modal id="m" label="${t.title}">${panel(t)}</ty-modal>`)
        await page.evaluate(() => document.getElementById('m')!.setAttribute('open', ''))
        await page.waitForTimeout(350)
        await shot(page, `modal-open-${tag}`)
      })

      test(`modal sheet ${tag}`, async ({ page }) => {
        // On a phone the sheet is inset: 0 (fine); wider, it is the centered dialog.
        await setup(page, dir, theme, `<ty-modal id="m" sheet>${panel(t)}</ty-modal>`)
        await page.evaluate(() => document.getElementById('m')!.setAttribute('open', ''))
        await page.waitForTimeout(350)
        await shot(page, `modal-sheet-${tag}`)
      })
    }
  }
})
