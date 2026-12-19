import { test, expect, Page } from '@playwright/test'
import { mount } from './helpers'
import { fieldLayoutProblems } from './template-helpers'

/**
 * Visual baselines for the "fields" group — ty-input and ty-textarea — in
 * LTR/RTL × light/dark. Chromium only (desktop + Pixel 5); geometry across
 * engines lives in fields-rtl.engines.spec.ts.
 */

test.beforeEach(({}, ti) => { test.skip(!['desktop-chrome', 'mobile-chrome'].includes(ti.project.name), 'chromium visual baselines only') })

type Dir = 'ltr' | 'rtl'
type Theme = 'light' | 'dark'

const SEARCH = '<svg slot="start" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>'
const X = '<svg slot="end" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>'

const T = {
  ltr: {
    email: 'Email', emailPh: 'you@example.com', name: 'Full name', nameVal: 'Ada Lovelace',
    err: 'Please enter a valid email', pass: 'Password', amount: 'Amount', search: 'Search',
    bio: 'About you', bioPh: 'Tell us a little about yourself', bioVal: 'I write programs for the Analytical Engine.\nSecond line of text.',
    send: 'Send', hint: 'Markdown supported', disabled: 'Locked field', size: 'Size',
  },
  rtl: {
    email: 'البريد الإلكتروني', emailPh: 'name@example.com', name: 'الاسم الكامل', nameVal: 'أدا لوفليس',
    err: 'يرجى إدخال بريد إلكتروني صالح', pass: 'كلمة المرور', amount: 'المبلغ', search: 'بحث',
    bio: 'نبذة عنك', bioPh: 'أخبرنا قليلاً عن نفسك', bioVal: 'أكتب برامج للمحرك التحليلي.\nالسطر الثاني من النص.',
    send: 'إرسال', hint: 'يدعم ماركداون', disabled: 'حقل مقفل', size: 'الحجم',
  },
}

async function setup(page: Page, dir: Dir, theme: Theme, html: string) {
  await mount(page, `<div id="shot" style="display:flex;flex-direction:column;gap:12px;padding:12px;max-width:420px">${html}</div>`)
  await page.evaluate(({ dir, theme }) => {
    const root = document.documentElement
    root.dir = dir
    root.lang = dir === 'rtl' ? 'ar' : 'en'
    root.classList.toggle('dark', theme === 'dark')
    document.body.style.background = 'var(--ty-surface-canvas)'
    document.body.style.color = 'var(--ty-text)'
  }, { dir, theme })
  await page.evaluate(() => new Promise((r) => setTimeout(r, 50)))
  await page.evaluate(() => document.fonts.ready)
}

const inner = (page: Page, sel: string) => page.locator(sel).locator('input, textarea').first()

const CASES: { name: string; html: (t: (typeof T)['ltr']) => string; act?: (page: Page) => Promise<void> }[] = [
  { name: 'input-default', html: (t) => `<ty-input label="${t.email}" placeholder="${t.emailPh}"></ty-input>` },
  { name: 'input-filled', html: (t) => `<ty-input label="${t.name}" value="${t.nameVal}" required></ty-input>` },
  {
    name: 'input-focused',
    html: (t) => `<ty-input id="f" label="${t.name}" value="${t.nameVal}"></ty-input>`,
    act: async (page) => { await inner(page, '#f').focus() },
  },
  { name: "input-error", html: (t) => `<ty-input type="email" label="${t.email}" value="ada@" error="${t.err}" required></ty-input>` },
  { name: "input-email", html: (t) => `<ty-input type="email" label="${t.email}" value="ada@example.com"></ty-input>` },
  { name: 'input-disabled', html: (t) => `<ty-input label="${t.disabled}" value="${t.nameVal}" disabled></ty-input>` },
  { name: 'input-password', html: (t) => `<ty-input type="password" label="${t.pass}" value="secret123"></ty-input>` },
  { name: 'input-currency', html: (t) => `<ty-input type="currency" currency="EUR" locale="de-DE" label="${t.amount}" value="1234.5"></ty-input>` },
  { name: 'input-slots', html: (t) => `<ty-input label="${t.search}" placeholder="${t.search}…">${SEARCH}${X}</ty-input>` },
  {
    name: 'input-sizes',
    html: (t) => ['xs', 'sm', 'md', 'lg', 'xl'].map((s) => `<ty-input size="${s}" placeholder="${t.size} ${s}"></ty-input>`).join(''),
  },
  { name: 'textarea-default', html: (t) => `<ty-textarea label="${t.bio}" placeholder="${t.bioPh}"></ty-textarea>` },
  {
    name: 'textarea-filled-error',
    html: (t) => `<ty-textarea label="${t.bio}" value="${t.nameVal}" required error="${t.err}"></ty-textarea>`,
  },
  {
    name: 'textarea-composer',
    html: (t) => `<ty-textarea label="${t.bio}" value="${t.bioVal}">
      <span slot="footer" class="ty-text-" style="font-size:12px">${t.hint}</span>
      <ty-button slot="footer" size="sm" flavor="primary">${t.send}</ty-button>
    </ty-textarea>`,
  },
  { name: 'textarea-disabled', html: (t) => `<ty-textarea label="${t.disabled}" value="${t.bioVal}" disabled></ty-textarea>` },
]

for (const dir of ['ltr', 'rtl'] as Dir[]) {
  for (const theme of ['light', 'dark'] as Theme[]) {
    test.describe(`fields visual ${dir} ${theme}`, () => {
      for (const c of CASES) {
        test(`${c.name}`, async ({ page }) => {
          await setup(page, dir, theme, c.html(T[dir]))
          if (c.act) await c.act(page)
          await page.evaluate(() => new Promise((r) => setTimeout(r, 30)))
          expect(await fieldLayoutProblems(page)).toEqual([])
          await expect(page.locator('#shot')).toHaveScreenshot(`${c.name}-${dir}-${theme}.png`, { animations: 'disabled' })
        })
      }
    })
  }
}
