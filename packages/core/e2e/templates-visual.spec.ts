import { test, expect, Page } from '@playwright/test'
import { fileURLToPath } from 'node:url'
import { TEMPLATES, openTemplate, settle, overflow, attachmentProblems, closeAll, tagVisible, exercise, fieldLayoutProblems, Theme } from './template-helpers'

/**
 * Templates in a real browser: declared web fonts load and actually draw the
 * text (CDP platform fonts, not just computed font-family), native scripts and
 * lang, every popup/select/date-picker opens attached to its trigger, tabs
 * switch, modals open and close, a sortable reorders, a tooltip shows, no
 * sideways scroll, field text clear of icons, and light/dark x desktop/mobile
 * baselines of the viewport and a few key regions.
 * Chromium only (CDP + screenshots); RTL geometry on all engines lives in
 * templates-rtl.engines.spec.ts.
 */

test.beforeEach(({}, info) => test.skip(info.project.name !== 'desktop-chrome', 'desktop-chrome only (sets its own viewports)'))
// the frozen clock is 10:00 UTC; pin the zone so local and UTC times (nightshift's clock and log) match every machine
// LCD text smoothing switches on and off with layer compositing, which made text edges differ between runs.
test.use({ timezoneId: 'UTC', launchOptions: { args: ['--disable-lcd-text'] } })
// Under heavy parallel load Chromium still sometimes rasterizes small text a sub-pixel differently (~100 px of
// glyph edges); one retry absorbs that and reports it as flaky, while a real change fails both attempts.
test.describe.configure({ retries: 1 })

const DESKTOP = { width: 1440, height: 900 }
const MOBILE = { width: 390, height: 844 }

const LANG: Record<string, string> = { shizuku: 'ja', chalou: 'zh-Hans', qamar: 'ar' }
const SCRIPT: Record<string, { name: string; re: RegExp; lang: string }> = {
  jhilmil: { name: 'Devanagari', re: /[ऀ-ॿ]/, lang: 'hi' },
  shizuku: { name: 'Japanese kana', re: /[぀-ヿ]/, lang: 'ja' },
  chalou: { name: 'Han', re: /[一-鿿]/, lang: 'zh' },
  qamar: { name: 'Arabic', re: /[؀-ۿ]/, lang: 'ar' },
}

// Modal triggers: click sequence (first visible match of each).
const MODALS: Record<string, { id: string; via: string[] }[]> = {
  ledger: [{ id: 'new-invoice', via: ['#open-new-invoice'] }],
  atelier: [{ id: 'confirm-delete', via: ['#open-delete'] }, { id: 'new-workspace', via: ['[data-open-wizard]'] }],
  nightshift: [{ id: 'alert-rule', via: ['#open-rule'] }, { id: 'palette', via: ['#open-palette'] }],
  pipeline: [{ id: 'publish', via: ['[data-new-post]'] }],
  jhilmil: [{ id: 'trailer', via: ['#open-trailer'] }, { id: 'book', via: ['[data-book]'] }],
  shizuku: [{ id: 'quick', via: ['.product .art .vessel'] }, { id: 'cart', via: ['#open-cart'] }, { id: 'checkout', via: ['#open-cart', '#to-checkout'] }],
  chalou: [{ id: 'reserve', via: ['[data-reserve]'] }],
  qamar: [{ id: 'book', via: ['[data-stay-menu]', '[data-stay-action="book"]'] }],
}
// Sortable to drag, and the modal to open first when it lives in one.
const SORTABLE: Record<string, { sel: string; via?: string[] }> = {
  ledger: { sel: '#lines', via: ['#open-new-invoice'] },
  atelier: { sel: '#pinned' },
  nightshift: { sel: '#escalation', via: ['#open-rule'] },
  pipeline: { sel: '#lane-drafting' },
  jhilmil: { sel: '#queue', via: ['.tab-button[data-tab-id="music"]'] },
  shizuku: { sel: '#box', via: ['#open-cart'] },
  chalou: { sel: '#flight-list' },
  qamar: { sel: '#trip-days' },
}

// Key regions per template, besides the viewport (header and hero): a whole page
// at a pixel ratio lets a broken field through; a region at a few pixels does not.
const REGIONS: Record<string, Record<string, string>> = {
  ledger: { stats: 'section.stats', table: '#invoices', split: 'main.page > .split' },
  atelier: { profile: '#profile', members: '#members', billing: '#billing' },
  nightshift: { services: 'section.services', log: '#live-log', rota: '#rota' },
  pipeline: { board: '#views', activity: '#activity', guide: '#style-guide' },
  jhilmil: { films: '#films', watchlist: '#watchlist', bookings: '#bookings' },
  shizuku: { shop: '#shop', orders: '#orders', calendar: '.koyomi', footer: 'footer.footer' },
  chalou: { menu: '#menu', member: '#member', origins: '#origins' },
  qamar: { calendar: '#availability', chat: '#host', bookings: '#bookings' },
}
// 0.2% of each shot: Chromium has two stable ways to rasterize small text under load (glyph edges only, a few
// hundred px). Layout breakage (overflow, text over icons) is caught by fieldLayoutProblems, not by pixels.
const SHOT = { animations: 'disabled' as const, caret: 'hide' as const, stylePath: fileURLToPath(new URL('templates-screenshot.css', import.meta.url)), maxDiffPixelRatio: 0.002 }

const clickVia = async (page: Page, via: string[]) => {
  for (const s of via) {
    const l = page.locator(s).filter({ visible: true }).first()
    await l.scrollIntoViewIfNeeded()
    await l.click()
    await page.waitForTimeout(400)
  }
}

for (const { id } of TEMPLATES) {
  test.describe(id, () => {
    test('declared web fonts load and draw the text (no fallback)', async ({ page }) => {
      await page.setViewportSize(DESKTOP)
      await openTemplate(page, id)
      const link = await page.locator('link[href*="fonts.googleapis.com/css2"]').getAttribute('href')
      expect(link, 'template declares its fonts with a Google Fonts link').toBeTruthy()
      const reachable = await page.request.get(link!).then((r) => r.ok(), () => false)
      test.skip(!reachable, 'OFFLINE: fonts.googleapis.com unreachable, font checks not run')
      const families = [...new URL(link!).searchParams.getAll('family')].map((f) => f.split(':')[0].replace(/\+/g, ' '))
      const sample = SCRIPT[id] ? (await page.evaluate((re) => document.body.innerText.match(new RegExp(re + '+', 'u'))?.[0] ?? 'Aa', SCRIPT[id].re.source)) : 'Aa'

      for (const f of families) {
        const loaded = await page.evaluate(async ({ f, sample }) => {
          const faces = await document.fonts.load(`16px "${f}"`, `Aa ${sample}`)
          return { faces: faces.length, check: document.fonts.check(`16px "${f}"`, 'Aa') }
        }, { f, sample })
        expect(loaded.faces, `${f}: @font-face resolves`).toBeGreaterThan(0)
        expect(loaded.check, `${f}: document.fonts.check`).toBe(true)
      }

      // One probe per declared family (preferring native-script text), then ask
      // the engine which font actually drew the glyphs.
      const probes = await page.evaluate(({ families, re }) => {
        const script = re ? new RegExp(re) : null
        const first = (ff: string) => ff.split(',')[0].trim().replace(/^["']|["']$/g, '')
        const out: { family: string; probe: string; text: string }[] = []
        const els = [...document.querySelectorAll('body *')].filter((e) => !e.closest('ty-modal, template, script, style') && e.checkVisibility() && e.getBoundingClientRect().width > 0)
        const own = (e: Element) => [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent!.trim()).join(' ').trim()
        // Leaf text of letters only: CDP reports fonts for the whole subtree, and
        // symbols (⌘, →) legitimately fall back.
        const words = /^[\p{L}\p{M}\p{N}\s.,·'’&-]+$/u
        for (const f of families) {
          const cands = els.filter((e) => first(getComputedStyle(e).fontFamily) === f && own(e).length > 1 && own(e) === e.textContent!.trim() && words.test(own(e)))
          const e = (script && cands.find((c) => script.test(own(c)))) || cands[0]
          if (!e) { out.push({ family: f, probe: '', text: '' }); continue }
          e.setAttribute('data-probe', f)
          out.push({ family: f, probe: f, text: own(e).slice(0, 30) })
        }
        return out
      }, { families, re: SCRIPT[id]?.re.source ?? '' })

      const cdp = await page.context().newCDPSession(page)
      await cdp.send('DOM.enable')
      await cdp.send('CSS.enable')
      const { root } = await cdp.send('DOM.getDocument', { depth: -1 })
      const unused: string[] = []
      for (const p of probes) {
        if (!p.probe) { unused.push(p.family); continue }
        const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: `[data-probe="${p.family}"]` })
        const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId })
        const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '')
        const main = [...fonts].sort((a, b) => b.glyphCount - a.glyphCount)[0]
        const fallback = fonts.filter((x) => !norm(x.familyName).includes(norm(p.family)))
        test.info().annotations.push({ type: 'font', description: `${p.family} on "${p.text}": ${fonts.map((x) => `${x.familyName}${x.isCustomFont ? '*' : ''}×${x.glyphCount}`).join(', ')}` })
        expect(norm(main.familyName), `"${p.text}" should draw in ${p.family}, got ${JSON.stringify(fonts)}`).toContain(norm(p.family))
        expect(fallback, `"${p.text}": glyphs drawn by a fallback font instead of ${p.family}`).toEqual([])
      }
      expect(unused, 'families the Google Fonts link loads but no visible text uses').toEqual([])
    })

    if (SCRIPT[id]) {
      test(`native ${SCRIPT[id].name} text present, lang declared`, async ({ page }) => {
        await page.setViewportSize(DESKTOP)
        await openTemplate(page, id)
        expect(await page.locator('html').getAttribute('lang')).toBe(LANG[id] ?? 'en')
        const report = await page.evaluate(({ re, lang }) => {
          const script = new RegExp(re)
          const texts = [...document.querySelectorAll('body *')].flatMap((e) => [...e.childNodes].filter((n) => n.nodeType === 3 && script.test(n.textContent!)).map(() => e))
          const wrongLang = texts.filter((e) => !(e.closest('[lang]')?.getAttribute('lang') ?? '').startsWith(lang)).map((e) => `<${e.localName}> ${e.textContent!.trim().slice(0, 20)}`)
          return { count: texts.length, wrongLang: [...new Set(wrongLang)] }
        }, { re: SCRIPT[id].re.source, lang: SCRIPT[id].lang })
        expect(report.count, `${SCRIPT[id].name} text on the page`).toBeGreaterThan(0)
        expect(report.wrongLang, `${SCRIPT[id].name} text not inside lang="${SCRIPT[id].lang}"`).toEqual([])
      })
    }

    for (const [size, vp] of Object.entries({ desktop: DESKTOP, mobile: MOBILE })) {
      test(`no sideways scroll at ${vp.width}px`, async ({ page }) => {
        await page.setViewportSize(vp)
        await openTemplate(page, id)
        expect(await overflow(page)).toBeLessThanOrEqual(0)
      })

      test(`form fields: text clear of icons, inside their container at ${vp.width}px`, async ({ page }) => {
        await page.setViewportSize(vp)
        await openTemplate(page, id, { theme: 'light' })
        expect(await fieldLayoutProblems(page)).toEqual([])
      })

      test(`popups, selects and date-pickers open attached (${size})`, async ({ page }) => {
        test.setTimeout(120_000)
        await page.setViewportSize(vp)
        await openTemplate(page, id)
        const all: string[] = []
        for (const sel of ['ty-popup', 'ty-select', 'ty-date-picker'] as const) {
          const { count, problems } = await exercise(page, sel, size === 'mobile')
          test.info().annotations.push({ type: sel, description: `${count} opened` })
          if (sel === 'ty-popup') expect(count, 'visible popup triggers').toBeGreaterThan(0)
          all.push(...problems)
        }
        expect(all).toEqual([])
      })

    }

    test('every tab shows its panel', async ({ page }) => {
      test.setTimeout(60_000)
      await page.setViewportSize(DESKTOP)
      await openTemplate(page, id)
      const tabsets = await tagVisible(page, 'ty-tabs', 'tabs')
      expect(tabsets.length).toBeGreaterThan(0)
      for (const { tag } of tabsets) {
        const ids = await page.locator(`[data-tv="${tag}"] > ty-tab`).evaluateAll((ts) => ts.map((t) => t.id))
        for (const tid of ids) {
          const btn = page.locator(`[data-tv="${tag}"] .tab-button[data-tab-id="${tid}"]`)
          if (await btn.isVisible()) { await btn.scrollIntoViewIfNeeded(); await btn.click() }
          else await btn.evaluate((b: HTMLElement) => b.click()) // overflowed into the "more" menu
          await expect(btn).toHaveAttribute('aria-selected', 'true')
          await expect.poll(() => page.locator(`[data-tv="${tag}"]`).evaluate((host, tid) => {
            const h = host.getBoundingClientRect()
            const p = host.querySelector(`:scope > ty-tab[id="${tid}"]`)!.getBoundingClientRect()
            const c = p.left + p.width / 2
            return p.width > 0 && p.height > 0 && c > h.left && c < h.right
          }, tid), `panel ${tid} in view`).toBe(true)
        }
      }
    })

    test('modals open from their trigger and close; their popups, selects, date-pickers and wizard steps work', async ({ page }) => {
      test.setTimeout(180_000)
      await page.setViewportSize(DESKTOP)
      await openTemplate(page, id)
      const modalCounts = { 'ty-popup': 0, 'ty-select': 0, 'ty-date-picker': 0 }
      const modalProblems: string[] = []
      for (const m of MODALS[id]) {
        await clickVia(page, m.via)
        const dialog = page.locator(`ty-modal#${m.id} .ty-modal-dialog`)
        await expect(dialog, `${m.id} opens`).toHaveAttribute('open', '')
        await expect(page.locator(`ty-modal#${m.id} > *`).first()).toBeVisible()
        await page.waitForTimeout(300)
        // every wizard step (driven by its active attribute: steps validate before Next) and its fields
        const steps = await page.locator(`ty-modal#${m.id} ty-wizard > ty-step`).evaluateAll((ss) => ss.map((s) => s.id))
        for (const step of steps.length ? steps : ['']) {
          if (step) {
            await page.locator(`ty-modal#${m.id} ty-wizard`).evaluate((w, step) => w.setAttribute('active', step), step)
            await expect.poll(() => page.locator(`ty-modal#${m.id} ty-wizard`).evaluate((w, step) => {
              const r = w.querySelector(`:scope > ty-step[id="${step}"]`)!.getBoundingClientRect(), b = w.getBoundingClientRect()
              return r.width > 0 && r.height > 0 && r.left >= b.left - 2 && r.right <= b.right + 2
            }, step), `${m.id}: wizard step ${step} in view`).toBe(true)
          }
          for (const sel of ['ty-popup', 'ty-select', 'ty-date-picker'] as const) {
            const { count, problems } = await exercise(page, sel, false, false, `ty-modal#${m.id}${step ? ` ty-step#${step}` : ''}`)
            modalCounts[sel] += count
            modalProblems.push(...problems.map((p) => `${m.id}${step ? `/${step}` : ''}: ${p}`))
            // Escape that closed the popup must not have closed the modal
            await expect(dialog, `${m.id} stays open after closing a ${sel}`).toHaveAttribute('open', '')
          }
        }
        const close = page.locator(`ty-modal#${m.id} .close-button`)
        if (await close.isVisible()) await close.click()
        else await page.keyboard.press('Escape')
        await expect(dialog, `${m.id} closes`).not.toHaveAttribute('open', '')
        await page.waitForTimeout(300)
      }
      test.info().annotations.push({ type: 'in-modals', description: JSON.stringify(modalCounts) })
      expect(modalProblems).toEqual([])
    })

    test('dragging a sortable item reorders it', async ({ page }) => {
      await page.setViewportSize(DESKTOP)
      await openTemplate(page, id)
      const s = SORTABLE[id]
      if (s.via) await clickVia(page, s.via)
      const items = page.locator(`${s.sel} > [data-key]`)
      const keys = () => items.evaluateAll((es) => es.map((e) => e.getAttribute('data-key')))
      const before = await keys()
      expect(before.length, 'items to drag').toBeGreaterThan(1)
      // centre it: near a scroller edge the drag auto-scrolls and overshoots
      await page.locator(s.sel).evaluate((e) => e.scrollIntoView({ block: 'center' }))
      await page.waitForTimeout(300)
      const handle = items.nth(0).locator('[data-handle]')
      const from = (await ((await handle.count()) ? handle.first() : items.nth(0)).boundingBox())!
      const to = (await items.nth(1).boundingBox())!
      const a = { x: from.x + from.width / 2, y: from.y + from.height / 2 }
      const b = { x: a.x, y: to.y + to.height - 4 }
      await page.mouse.move(a.x, a.y)
      await page.mouse.down()
      for (let i = 1; i <= 12; i++) { await page.mouse.move(a.x + ((b.x - a.x) * i) / 12, a.y + ((b.y - a.y) * i) / 12); await page.waitForTimeout(16) }
      await page.waitForTimeout(150)
      await page.mouse.up()
      await expect.poll(keys).toEqual([before[1], before[0], ...before.slice(2)])
    })

    test('a tooltip shows on hover', async ({ page }) => {
      await page.setViewportSize(DESKTOP)
      await openTemplate(page, id)
      const anchor = page.locator('ty-tooltip').locator('xpath=..').filter({ visible: true }).first()
      await anchor.hover()
      const tip = page.locator('.ty-tooltip-popover:popover-open')
      await expect(tip).toBeVisible()
      const rect = (l: typeof anchor) => l.evaluate((e) => e.getBoundingClientRect().toJSON())
      expect(attachmentProblems({ anchor: await rect(anchor), popup: await rect(tip), vw: DESKTOP.width, vh: DESKTOP.height })).toEqual([])
    })

    for (const theme of ['light', 'dark'] as Theme[]) {
      for (const [size, vp] of Object.entries({ desktop: DESKTOP, mobile: MOBILE })) {
        test(`screenshot ${theme} ${size}: viewport + regions`, async ({ page }) => {
          test.setTimeout(90_000)
          await page.setViewportSize(vp)
          await openTemplate(page, id, { theme, freeze: true })
          expect(await page.evaluate(() => document.documentElement.classList.contains('dark'))).toBe(theme === 'dark')
          await settle(page)
          await expect.soft(page).toHaveScreenshot(`${id}-${theme}-${size}-viewport.png`, SHOT)
          for (const [name, sel] of Object.entries(REGIONS[id])) {
            // top of the region, at most one screen: past the viewport Chromium leaves composited layers unpainted
            const region = page.locator(sel).first()
            await region.evaluate((e) => e.scrollIntoView({ block: 'start' }))
            const b = (await region.boundingBox())!
            const clip = { x: b.x, y: b.y, width: b.width, height: Math.min(b.height, vp.height - b.y) }
            await expect.soft(page, `${name} (${sel})`).toHaveScreenshot(`${id}-${theme}-${size}-${name}.png`, { ...SHOT, clip })
          }
        })
      }
    }
  })
}

// Opened popups, for a look at RTL attachment and CJK menus.
const POPUP_SHOTS: Record<string, string[]> = {
  qamar: ['#locale-button', '[data-stay-menu]', 'ty-date-picker', '[aria-label="حسابك"]'],
  shizuku: ['[data-menu]', '#filter', '[aria-label="アカウント"]'],
}
for (const [id, triggers] of Object.entries(POPUP_SHOTS)) {
  for (const theme of ['light', 'dark'] as Theme[]) {
    test(`${id}: opened popups screenshot (${theme})`, async ({ page }) => {
      test.setTimeout(120_000)
      await page.setViewportSize(DESKTOP)
      await openTemplate(page, id, { theme, freeze: true })
      for (const [n, sel] of triggers.entries()) {
        const [first] = await tagVisible(page, sel, `shot${n}`)
        const t = page.locator(`[data-tv="${first.tag}"]`)
        await t.scrollIntoViewIfNeeded()
        await page.evaluate(() => window.scrollBy(0, -200))
        await t.click({ timeout: 5000 })
        await page.waitForTimeout(500)
        await expect(page).toHaveScreenshot(`${id}-popup-${n}-${theme}.png`, SHOT)
        await closeAll(page)
      }
    })
  }
}
