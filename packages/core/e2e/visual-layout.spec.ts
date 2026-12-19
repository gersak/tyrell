import { test, expect, Page } from '@playwright/test'
import { WIZARD_AR } from './helpers'

/**
 * Visual baselines for the "layout" group — ty-tabs, ty-wizard,
 * ty-scroll-container and the CSS surface / text / divide utilities — in
 * LTR/RTL × light/dark. Chromium only (desktop + Pixel 5); cross-engine
 * geometry lives in layout-rtl.engines.spec.ts.
 *
 * Direction and theme are set BEFORE the markup is injected (a page that is
 * RTL from the start); runtime direction flips are covered in the geometry spec.
 */

test.beforeEach(({}, ti) => { test.setTimeout(90_000); test.skip(!['desktop-chrome', 'mobile-chrome'].includes(ti.project.name), 'chromium visual baselines only') })

type Dir = 'ltr' | 'rtl'
type Theme = 'light' | 'dark'

const T = {
  ltr: {
    overview: 'Overview', specs: 'Specifications', reviews: 'Reviews', shipping: 'Shipping', warranty: 'Warranty details', faq: 'Questions',
    p1: 'Product overview: a short paragraph of body text in the first panel.',
    p2: 'Specifications panel', account: 'Account', profile: 'Profile', payment: 'Payment', review: 'Review',
    accountD: 'Email and password', paymentD: 'Card details',
    body: 'Fill in the fields for this step.', canvas: 'Canvas', content: 'Content', elevated: 'Elevated', floating: 'Floating', input: 'Input',
    strong: 'Strongest text', bold: 'Bold text', text: 'Body text', soft: 'Soft text', faint: 'Faint text',
    row: 'Row', col: 'Column', wiz: '',
  },
  rtl: {
    overview: 'نظرة عامة', specs: 'المواصفات', reviews: 'المراجعات', shipping: 'الشحن', warranty: 'تفاصيل الضمان', faq: 'الأسئلة',
    p1: 'نظرة عامة على المنتج: فقرة قصيرة من النص في اللوحة الأولى.',
    p2: 'لوحة المواصفات', account: 'الحساب', profile: 'الملف الشخصي', payment: 'الدفع', review: 'المراجعة',
    accountD: 'البريد وكلمة المرور', paymentD: 'تفاصيل البطاقة',
    body: 'املأ الحقول الخاصة بهذه الخطوة.', canvas: 'الخلفية', content: 'المحتوى', elevated: 'مرتفع', floating: 'عائم', input: 'إدخال',
    strong: 'أقوى نص', bold: 'نص عريض', text: 'نص أساسي', soft: 'نص خافت', faint: 'نص باهت',
    row: 'صف', col: 'عمود', wiz: WIZARD_AR,
  },
}
type Tx = (typeof T)['ltr']

async function setup(page: Page, dir: Dir, theme: Theme, html: string) {
  await page.goto('/e2e/fixture.html')
  await page.evaluate(({ dir, theme, html }) => {
    const root = document.documentElement
    root.dir = dir
    root.lang = dir === 'rtl' ? 'ar' : 'en'
    root.classList.toggle('dark', theme === 'dark')
    document.body.style.background = 'var(--ty-surface-canvas)'
    document.body.style.color = 'var(--ty-text)'
    document.body.style.setProperty('--ty-tabs-transition-duration', '0ms')
    document.body.style.setProperty('--ty-wizard-transition-duration', '0ms')
    document.getElementById('app')!.innerHTML = `<div id="shot" style="display:flex;flex-direction:column;gap:12px;padding:12px;max-width:560px">${html}</div>`
  }, { dir, theme, html })
  await page.evaluate(() => document.fonts.ready)
  await page.evaluate(() => new Promise((r) => setTimeout(r, 150)))
}

const tabs = (t: Tx, attrs = 'active="a"', extra = '') => `
  <ty-tabs ${attrs} height="120px" style="width:100%">
    <ty-tab id="a" label="${t.overview}"><p style="margin:12px">${t.p1}</p></ty-tab>
    <ty-tab id="b" label="${t.specs}"><p style="margin:12px">${t.p2}</p></ty-tab>
    <ty-tab id="c" label="${t.reviews}"><p style="margin:12px">${t.reviews}</p></ty-tab>
    ${extra}
  </ty-tabs>`

const wizard = (t: Tx, attrs = '') => `
  <ty-wizard active="b" completed="a" height="90px" ${attrs} ${t.wiz} style="width:100%">
    <ty-step id="a" label="${t.account}" description="${t.accountD}"><p style="margin:12px">${t.body}</p></ty-step>
    <ty-step id="b" label="${t.profile}"><p style="margin:12px">${t.body}</p></ty-step>
    <ty-step id="c" label="${t.payment}" description="${t.paymentD}" status="error"><p style="margin:12px">${t.body}</p></ty-step>
    <ty-step id="d" label="${t.review}" disabled><p style="margin:12px">${t.body}</p></ty-step>
  </ty-wizard>`

const CASES: { name: string; html: (t: Tx) => string; act?: (page: Page) => Promise<void> }[] = [
  { name: 'tabs-default', html: (t) => tabs(t) },
  { name: 'tabs-second-active', html: (t) => tabs(t, 'active="b"') },
  {
    name: 'tabs-overflow',
    html: (t) => `<div style="width:300px">${tabs(t, 'active="a"', `
      <ty-tab id="d" label="${t.shipping}" disabled>4</ty-tab>
      <ty-tab id="e" label="${t.warranty}">5</ty-tab>
      <ty-tab id="f" label="${t.faq}">6</ty-tab>`)}</div>`,
  },
  {
    name: 'tabs-overflow-menu-open',
    html: (t) => `<div style="width:300px;height:300px">${tabs(t, 'active="a"', `
      <ty-tab id="d" label="${t.shipping}" disabled>4</ty-tab>
      <ty-tab id="e" label="${t.warranty}">5</ty-tab>
      <ty-tab id="f" label="${t.faq}">6</ty-tab>`)}</div>`,
    act: async (page) => {
      const trigger = page.locator('ty-tabs .tab-overflow-trigger')
      if (await trigger.count()) {
        await trigger.click()
        await page.waitForTimeout(400)
      }
    },
  },
  { name: 'tabs-bottom-fixed', html: (t) => tabs(t, 'active="c" placement="bottom" fixed') },
  {
    name: 'tabs-keyboard-focus',
    html: (t) => tabs(t),
    act: async (page) => {
      await page.locator('ty-tabs [data-tab-id="a"]').focus()
      await page.keyboard.press('End')
      await page.waitForTimeout(100)
    },
  },
  // On a Pixel 5 every wizard here is narrow enough to go compact.
  { name: 'wizard-horizontal', html: (t) => wizard(t) },
  { name: 'wizard-vertical', html: (t) => wizard(t, 'orientation="vertical"') },
  { name: 'wizard-compact', html: (t) => `<div style="width:300px">${wizard(t)}</div>` },
  {
    name: 'scroll-container',
    // (touch devices show no overlay thumb, so mobile is fine)
    html: (t) => `
      <ty-scroll-container max-height="120px" custom-scrollbar class="ty-content" style="display:block;border-radius:8px">
        ${Array.from({ length: 12 }, (_, i) => `<div style="padding:6px 12px">${t.row} ${i + 1}</div>`).join('')}
      </ty-scroll-container>`,
    act: async (page) => {
      await page.evaluate(() => {
        const el = document.querySelector('ty-scroll-container') as any
        el.scrollElement.scrollTop = 60
        el.scrollElement.dispatchEvent(new Event('scroll'))
      })
      await page.waitForTimeout(100)
    },
  },
  {
    name: 'surfaces-text',
    html: (t) => `
      <div class="ty-canvas" style="padding:10px;border-radius:8px">
        <div class="ty-text--" style="font-size:12px">${t.canvas}</div>
        <div class="ty-content" style="padding:10px;border-radius:8px">
          <div class="ty-text-" style="font-size:12px">${t.content}</div>
          <div class="ty-elevated" style="padding:10px;border-radius:8px;display:flex;gap:10px;align-items:center">
            <span class="ty-text">${t.elevated}</span>
            <span class="ty-floating" style="padding:6px 10px;border-radius:6px">${t.floating}</span>
            <span class="ty-input" style="padding:6px 10px;border-radius:6px">${t.input}</span>
          </div>
        </div>
      </div>
      <div style="display:flex;gap:12px;flex-wrap:wrap;align-items:baseline">
        <span class="ty-text++" style="font-weight:700">${t.strong}</span>
        <span class="ty-text+">${t.bold}</span>
        <span class="ty-text">${t.text}</span>
        <span class="ty-text-">${t.soft}</span>
        <span class="ty-text--">${t.faint}</span>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <span class="ty-bg-primary ty-text-primary++" style="padding:4px 8px;border-radius:6px">primary</span>
        <span class="ty-bg-success ty-text-success++" style="padding:4px 8px;border-radius:6px">success</span>
        <span class="ty-bg-danger ty-text-danger++" style="padding:4px 8px;border-radius:6px">danger</span>
        <span class="ty-bg-warning ty-text-warning++" style="padding:4px 8px;border-radius:6px">warning</span>
        <span class="ty-bg-neutral ty-text-neutral++" style="padding:4px 8px;border-radius:6px">neutral</span>
      </div>`,
  },
  {
    name: 'divide',
    html: (t) => `
      <div class="ty-elevated ty-divide-x" style="display:flex;border-radius:8px">
        ${[1, 2, 3].map((i) => `<div style="padding:10px 16px">${t.col} ${i}</div>`).join('')}
      </div>
      <div class="ty-elevated ty-divide-y" style="border-radius:8px">
        ${[1, 2, 3].map((i) => `<div style="padding:8px 12px">${t.row} ${i}</div>`).join('')}
      </div>`,
  },
]

for (const c of CASES) {
  for (const dir of ['ltr', 'rtl'] as Dir[]) {
    for (const theme of ['light', 'dark'] as Theme[]) {
      test(`${c.name} ${dir} ${theme}`, async ({ page }) => {
        await setup(page, dir, theme, c.html(T[dir]))
        if (c.act) await c.act(page)
        const target = c.name === 'tabs-overflow-menu-open' ? page : page.locator('#shot')
        await expect(target).toHaveScreenshot(`${c.name}-${dir}-${theme}.png`, { animations: 'disabled' })
      })
    }
  }
}
