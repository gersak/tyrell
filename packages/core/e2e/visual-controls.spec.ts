import { test, expect, Page } from '@playwright/test'
import { mount } from './helpers'
import { fieldLayoutProblems } from './template-helpers'

/**
 * Visual baselines for the "controls" group — ty-button, ty-checkbox,
 * ty-switch, ty-radio(-group), ty-copy, ty-icon — in LTR/RTL × light/dark.
 * Chromium only (desktop + Pixel 5); geometry across engines lives in
 * controls-rtl.engines.spec.ts.
 */

test.beforeEach(({}, ti) => { test.skip(!['desktop-chrome', 'mobile-chrome'].includes(ti.project.name), 'chromium visual baselines only') })

const ICONS = {
  star: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>',
  'arrow-right': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
  trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>',
}

type Dir = 'ltr' | 'rtl'
type Theme = 'light' | 'dark'

const T = {
  ltr: {
    save: 'Save changes', next: 'Next', del: 'Delete', cancel: 'Cancel', loading: 'Saving',
    terms: 'I accept the terms', news: 'Send me the newsletter', mixed: 'Select all', off: 'Disabled option',
    notif: 'Notifications', dark: 'Dark mode', locked: 'Locked setting',
    plan: 'Plan', free: 'Free', pro: 'Pro', team: 'Team', pick: 'Please choose a plan',
    key: 'API key', snippet: 'Install',
  },
  rtl: {
    save: 'حفظ التغييرات', next: 'التالي', del: 'حذف', cancel: 'إلغاء', loading: 'جارٍ الحفظ',
    terms: 'أوافق على الشروط', news: 'أرسل لي النشرة الإخبارية', mixed: 'تحديد الكل', off: 'خيار معطل',
    notif: 'الإشعارات', dark: 'الوضع الداكن', locked: 'إعداد مقفل',
    plan: 'الخطة', free: 'مجانية', pro: 'احترافية', team: 'فريق', pick: 'يرجى اختيار خطة',
    key: 'مفتاح الواجهة', snippet: 'التثبيت',
  },
}

async function setup(page: Page, dir: Dir, theme: Theme, html: string) {
  await mount(page, `<div id="shot" style="display:flex;flex-direction:column;gap:12px;padding:12px;max-width:560px">${html}</div>`)
  await page.evaluate(({ dir, theme, icons }) => {
    const root = document.documentElement
    root.dir = dir
    root.lang = dir === 'rtl' ? 'ar' : 'en'
    root.classList.toggle('dark', theme === 'dark')
    document.body.style.background = 'var(--ty-surface-canvas)'
    document.body.style.color = 'var(--ty-text)'
    ;(window as any).tyIcons.register(icons)
  }, { dir, theme, icons: ICONS })
  // icon watchers notify on idle; fonts settle
  await page.evaluate(() => new Promise((r) => setTimeout(r, 50)))
  await page.evaluate(() => document.fonts.ready)
}

const label = (inner: string) => `<label style="display:flex;align-items:center;gap:8px">${inner}</label>`

const CASES: { name: string; html: (t: (typeof T)['ltr']) => string; act?: (page: Page) => Promise<void> }[] = [
  {
    name: 'button-flavors',
    html: (t) => `<div style="display:flex;flex-wrap:wrap;gap:8px">
      <ty-button flavor="primary">${t.save}</ty-button>
      <ty-button flavor="neutral">${t.cancel}</ty-button>
      <ty-button flavor="success">${t.next}</ty-button>
      <ty-button flavor="danger">${t.del}</ty-button>
      <ty-button flavor="warning">${t.next}</ty-button>
    </div>`,
  },
  {
    name: 'button-appearances',
    html: (t) => `<div style="display:flex;flex-wrap:wrap;gap:8px">
      <ty-button flavor="primary" appearance="outlined">${t.save}</ty-button>
      <ty-button flavor="primary" appearance="ghost">${t.save}</ty-button>
      <ty-button flavor="danger" appearance="outlined">${t.del}</ty-button>
      <ty-button flavor="primary" pill>${t.next}</ty-button>
      <ty-button flavor="neutral" muted>${t.cancel}</ty-button>
    </div>`,
  },
  {
    name: 'button-icons',
    html: (t) => `<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">
      <ty-button flavor="primary"><ty-icon slot="start" name="check"></ty-icon>${t.save}</ty-button>
      <ty-button flavor="neutral">${t.next}<ty-icon slot="end" name="arrow-right"></ty-icon></ty-button>
      <ty-button flavor="danger" action><ty-icon name="trash"></ty-icon></ty-button>
    </div>
    <ty-button flavor="primary" wide><ty-icon slot="start" name="star"></ty-icon>${t.save}</ty-button>`,
  },
  {
    name: 'button-states',
    html: (t) => `<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">
      <ty-button flavor="primary" loading>${t.loading}</ty-button>
      <ty-button flavor="primary" disabled>${t.save}</ty-button>
      <ty-button flavor="neutral" appearance="outlined" disabled>${t.cancel}</ty-button>
      <ty-button id="focus-me" flavor="primary">${t.next}</ty-button>
    </div>`,
    act: async (page) => {
      await page.evaluate(() => (document.getElementById('focus-me') as any).focus())
      await page.keyboard.press('Shift') // keyboard modality → :focus-visible ring
    },
  },
  {
    name: 'button-sizes',
    html: (t) => `<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">
      ${['xs', 'sm', 'md', 'lg', 'xl'].map((s) => `<ty-button flavor="primary" size="${s}">${t.save}</ty-button>`).join('')}
    </div>`,
  },
  {
    name: 'checkbox-states',
    html: (t) => [
      label(`<ty-checkbox></ty-checkbox><span>${t.terms}</span>`),
      label(`<ty-checkbox checked></ty-checkbox><span>${t.news}</span>`),
      label(`<ty-checkbox indeterminate></ty-checkbox><span>${t.mixed}</span>`),
      label(`<ty-checkbox disabled></ty-checkbox><span>${t.off}</span>`),
      label(`<ty-checkbox disabled checked></ty-checkbox><span>${t.off}</span>`),
      label(`<ty-checkbox checked flavor="danger"></ty-checkbox><span>${t.del}</span>`),
    ].join(''),
  },
  {
    name: 'checkbox-focused-sizes',
    html: (t) => [
      label(`<ty-checkbox id="focus-me"></ty-checkbox><span>${t.terms}</span>`),
      ...['xs', 'sm', 'md', 'lg', 'xl'].map((s) => label(`<ty-checkbox size="${s}" checked></ty-checkbox><span>${t.news}</span>`)),
    ].join(''),
    act: async (page) => {
      await page.evaluate(() => (document.getElementById('focus-me') as any).focus())
      await page.keyboard.press('Shift')
    },
  },
  {
    name: 'switch-states',
    html: (t) => [
      label(`<ty-switch></ty-switch><span>${t.notif}</span>`),
      label(`<ty-switch checked></ty-switch><span>${t.dark}</span>`),
      label(`<ty-switch disabled></ty-switch><span>${t.locked}</span>`),
      label(`<ty-switch disabled checked></ty-switch><span>${t.locked}</span>`),
      label(`<ty-switch checked flavor="success"></ty-switch><span>${t.next}</span>`),
    ].join(''),
  },
  {
    name: 'switch-sizes',
    html: (t) => ['xs', 'sm', 'md', 'lg', 'xl'].map((s) => label(`<ty-switch size="${s}" checked></ty-switch><span>${t.dark} ${s}</span>`)).join(''),
  },
  {
    name: 'radio-group-vertical',
    html: (t) => `<ty-radio-group label="${t.plan}" value="pro" required>
      <label style="display:flex;align-items:center;gap:8px"><ty-radio value="free"></ty-radio>${t.free}</label>
      <label style="display:flex;align-items:center;gap:8px"><ty-radio value="pro"></ty-radio>${t.pro}</label>
      <label style="display:flex;align-items:center;gap:8px"><ty-radio value="team" disabled></ty-radio>${t.team}</label>
    </ty-radio-group>`,
  },
  {
    name: 'radio-group-horizontal-error',
    html: (t) => `<ty-radio-group label="${t.plan}" orientation="horizontal" required error="${t.pick}">
      <label style="display:flex;align-items:center;gap:8px"><ty-radio value="free"></ty-radio>${t.free}</label>
      <label style="display:flex;align-items:center;gap:8px"><ty-radio value="pro"></ty-radio>${t.pro}</label>
      <label style="display:flex;align-items:center;gap:8px"><ty-radio value="team"></ty-radio>${t.team}</label>
    </ty-radio-group>
    <ty-radio-group label="${t.plan}" value="free" disabled orientation="horizontal">
      <label style="display:flex;align-items:center;gap:8px"><ty-radio value="free"></ty-radio>${t.free}</label>
      <label style="display:flex;align-items:center;gap:8px"><ty-radio value="pro"></ty-radio>${t.pro}</label>
    </ty-radio-group>`,
  },
  {
    name: 'copy-states',
    html: (t) => `<ty-copy label="${t.key}" value="sk_live_51HxYzAbCdEfGhIjKlMnOp" required></ty-copy>
      <ty-copy label="${t.snippet}" format="code" value="npm install tyrell-components"></ty-copy>
      <ty-copy multiline format="code" value="line one\nline two — ${t.save}\nline three"></ty-copy>
      <ty-copy label="${t.locked}" value="read-only-token" disabled></ty-copy>
      <ty-copy id="copied" value="${t.next}"></ty-copy>`,
    act: async (page) => {
      // success state without touching the real clipboard
      await page.evaluate(() => (document.getElementById('copied') as any).showCopySuccess())
    },
  },
  {
    name: 'icons',
    html: () => `<div style="display:flex;gap:12px;align-items:center">
      ${['xs', 'sm', 'md', 'lg', 'xl', '2xl'].map((s) => `<ty-icon name="star" size="${s}"></ty-icon>`).join('')}
      <ty-icon name="arrow-right" size="lg"></ty-icon>
      <ty-icon name="nope" size="lg"></ty-icon>
    </div>`,
  },
  {
    // flip-rtl mirrors only in rtl; the plain arrow beside it never does
    name: 'icon-flip-rtl',
    html: () => `<div style="display:flex;gap:12px;align-items:center">
      <ty-icon name="arrow-right" size="lg" flip-rtl></ty-icon>
      <ty-icon name="arrow-right" size="lg"></ty-icon>
    </div>`,
  },
]

for (const dir of ['ltr', 'rtl'] as Dir[]) {
  for (const theme of ['light', 'dark'] as Theme[]) {
    test.describe(`controls visual ${dir} ${theme}`, () => {
      for (const c of CASES) {
        test(`${c.name}`, async ({ page }) => {
          await setup(page, dir, theme, c.html(T[dir]))
          if (c.act) await c.act(page)
          expect(await fieldLayoutProblems(page)).toEqual([])
          await expect(page.locator('#shot')).toHaveScreenshot(`${c.name}-${dir}-${theme}.png`, { animations: 'disabled' })
        })
      }
    })
  }
}
