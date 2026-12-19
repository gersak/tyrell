import { Page, expect } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// Same routing as templates.spec.ts: the CDN tyrell-components URL is served
// from this package, template files from ../cljs/public/templates.
export const PKG = fileURLToPath(new URL('..', import.meta.url))
export const ROOT = path.join(PKG, '../cljs/public/templates')
export const TEMPLATES: { id: string; path: string }[] = JSON.parse(fs.readFileSync(path.join(ROOT, 'templates.json'), 'utf8')).templates
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' }

export type Theme = 'light' | 'dark'

/** Open a template against the local build, frozen clock + seeded Math.random, theme via the templates' own localStorage key. */
export async function openTemplate(page: Page, id: string, opts: { theme?: Theme; freeze?: boolean } = {}) {
  const t = TEMPLATES.find((x) => x.id === id)!
  await page.route('**/npm/tyrell-components@*/**', (route) => {
    const file = new URL(route.request().url()).pathname.replace(/^\/npm\/tyrell-components@[^/]+\//, '')
    route.fulfill({ path: path.join(PKG, file) })
  })
  await page.route('**/templates/**', (route) => {
    const file = path.join(ROOT, new URL(route.request().url()).pathname.replace(/^\/templates\//, ''))
    if (!file.startsWith(ROOT) || !fs.existsSync(file)) return route.fulfill({ status: 404 })
    route.fulfill({ path: file, contentType: TYPES[path.extname(file)] })
  })
  await page.clock.setFixedTime(new Date('2026-12-16T10:00:00Z'))
  await page.addInitScript(({ theme, freeze }) => {
    if (theme) localStorage.setItem('theme', theme)
    let s = 42
    Math.random = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646
    // screenshots: no live demo tickers (nightshift log/rps); components use no setInterval
    if (freeze) window.setInterval = (() => 0) as any
  }, { theme: opts.theme ?? null, freeze: !!opts.freeze })
  await page.goto(`/templates/${t.path}`)
  await page.waitForLoadState('networkidle')
  await settle(page)
}

/** Icons registered (idle callback) and web fonts loaded. */
export async function settle(page: Page) {
  await expect.poll(() => page.evaluate(() => {
    const notFound = document.createElement('ty-icon').shadowRoot!.querySelector('slot')!.innerHTML
    return [...document.querySelectorAll('ty-icon[name]')].filter((i) => i.shadowRoot!.querySelector('slot')!.innerHTML === notFound).length
  })).toBe(0)
  // fonts.ready can resolve before layout asks for a later unicode-range subset (ć, CJK): wait until none is loading
  await expect.poll(() => page.evaluate(async () => {
    await document.fonts.ready
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    return [...document.fonts].filter((f) => f.status === 'loading').length
  })).toBe(0)
}

export const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)

/** align: the edge the popup should line up with (placement suffix; no suffix = centre), rtl: the anchor's direction. */
export type Geo = { anchor: DOMRect; popup: DOMRect; vw: number; vh: number; align?: 'start' | 'end' | 'center'; rtl?: boolean } | null

/** Rect of the first open <dialog> / :popover-open inside `el`'s shadow root, and the anchor's rect. */
export const openDialogGeo = (page: Page, tag: string, anchorIsParent: boolean) =>
  page.evaluate(({ tag, anchorIsParent }) => {
    const el = document.querySelector(`[data-tv="${tag}"]`) as HTMLElement
    const d = [...(el.shadowRoot?.querySelectorAll('dialog, [popover]') ?? [])].find((x) => (x as HTMLDialogElement).open || x.matches(':popover-open'))
    if (!d) return null
    const r = (e: Element) => e.getBoundingClientRect().toJSON()
    const host = anchorIsParent ? el.parentElement! : el
    // ty-select / ty-date-picker: measure the visible field, not a zero-size host
    const stub = host.shadowRoot?.querySelector('.select-stub, .date-picker-stub, slot[name="trigger"]') as HTMLElement | null
    const anchor = stub && stub.getBoundingClientRect().width ? stub : host
    // The dialogs are transparent shells (ty-popup pads 16px for shadows): measure
    // what is painted, i.e. the union of the slotted content / sized descendants.
    const parts = (anchorIsParent ? [...el.children] : [...d.querySelectorAll('*')])
      .filter((c) => c.localName !== 'slot' && getComputedStyle(c).display !== 'contents')
      .map((c) => {
        // Clip to scrolling/clipping ancestors inside the popup: content scrolled out of view is not painted
        let b = c.getBoundingClientRect(), { left, top, right, bottom } = b
        for (let a = c.parentElement; a && a !== d && a !== el; a = a.parentElement) {
          const cs = getComputedStyle(a)
          if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue
          const r = a.getBoundingClientRect()
          left = Math.max(left, r.left); top = Math.max(top, r.top); right = Math.min(right, r.right); bottom = Math.min(bottom, r.bottom)
        }
        return { left, top, right, bottom, width: right - left, height: bottom - top } as DOMRect
      }).filter((b) => b.width > 0 && b.height > 0)
    const u = parts.length ? parts.reduce((a, b) => ({ left: Math.min(a.left, b.left), top: Math.min(a.top, b.top), right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom) } as DOMRect)) : d.getBoundingClientRect()
    const box = { left: u.left, top: u.top, right: u.right, bottom: u.bottom, width: u.right - u.left, height: u.bottom - u.top }
    // ty-popup: placement suffix (default 'bottom' = centre); ty-select / ty-date-picker: start edge
    const pl = anchorIsParent ? el.getAttribute('placement') || 'bottom' : '-start'
    const align = pl.endsWith('-start') ? 'start' : pl.endsWith('-end') ? 'end' : 'center'
    return { anchor: r(anchor), popup: box as DOMRect, vw: innerWidth, vh: innerHeight, align, rtl: getComputedStyle(host).direction === 'rtl' }
  }, { tag, anchorIsParent }) as Promise<Geo>

/** Problems with how a popup sits against its anchor; [] = attached. */
export function attachmentProblems(g: NonNullable<Geo>, { mobile = false, aligned = false } = {}): string[] {
  const { anchor: a, popup: p, vw, vh } = g
  const out: string[] = []
  if (p.left < -1 || p.right > vw + 1) out.push(`outside viewport horizontally (${Math.round(p.left)}..${Math.round(p.right)} of ${vw})`)
  if (p.height <= vh && (p.top < -1 || p.bottom > vh + 1)) out.push(`outside viewport vertically (${Math.round(p.top)}..${Math.round(p.bottom)} of ${vh})`)
  if (mobile) return out
  // a gap is the space between the boxes; overlapping the trigger (negative) is not attached
  const gap = (d: number) => (d >= -1 ? d : Infinity)
  const vGap = Math.min(gap(p.top - a.bottom), gap(a.top - p.bottom))
  const hGap = Math.min(gap(p.left - a.right), gap(a.left - p.right))
  const hOverlap = p.left < a.right + 1 && p.right > a.left - 1
  const vOverlap = p.top < a.bottom + 1 && p.bottom > a.top - 1
  const below = vGap <= 24 && hOverlap
  if (!(below || (hGap <= 24 && vOverlap))) out.push(`detached: vGap=${Math.round(vGap)} hGap=${Math.round(hGap)} anchor=${fmt(a)} popup=${fmt(p)}`)
  // aligned: the expected edge (start = right in RTL) or centre lines up with the anchor
  // (any edge when g.align is unknown; skipped when the viewport clamped it)
  const near = (x: number, y: number) => Math.abs(x - y) <= 3
  const clamped = below ? p.left < 24 || p.right > vw - 24 : p.top < 24 || p.bottom > vh - 24
  const [lo, hi, mid] = below
    ? [near(p.left, a.left), near(p.right, a.right), near(p.left + p.width / 2, a.left + a.width / 2)]
    : [near(p.top, a.top), near(p.bottom, a.bottom), near(p.top + p.height / 2, a.top + a.height / 2)]
  // the requested placement may not fit and fall back (start -> centre -> end): then any edge will do
  const [size, a0, a1, max] = below ? [p.width, a.left, a.right, vw] : [p.height, a.top, a.bottom, vh]
  const edge = !g.align ? null : g.align === 'center' ? 'mid' : (g.align === 'start') !== (below && !!g.rtl) ? 'lo' : 'hi'
  const fits = edge === 'lo' ? a0 + size <= max : edge === 'hi' ? a1 - size >= 0 : (a0 + a1 - size) / 2 >= 0 && (a0 + a1 + size) / 2 <= max
  const want = edge && fits ? { lo, hi, mid }[edge] : lo || hi || mid
  if (aligned && !out.length && !clamped && !want)
    out.push(`not aligned to its trigger: anchor=${fmt(a)} popup=${fmt(p)}`)
  return out
}
const fmt = (r: DOMRect) => `[${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}]`

/** Close whatever is open: Escape, then a click in an empty corner. */
export async function closeAll(page: Page) {
  await page.keyboard.press('Escape')
  await page.waitForTimeout(250)
}

/** Tag every visible element matching `sel` (light DOM) with data-tv=<prefix>-<i>; returns the tags. */
export const tagVisible = (page: Page, sel: string, prefix: string, skip = '') =>
  page.evaluate(({ sel, prefix, skip }) => {
    // inactive tab panels sit beside the active one: off to the side, not hidden
    const inView = (r: DOMRect) => r.width > 0 && r.right > 0 && r.left < innerWidth
    document.querySelectorAll(`[data-tv^="${prefix}-"]`).forEach((e) => e.removeAttribute('data-tv'))
    return [...document.querySelectorAll(sel)]
    .map((e, i) => ({ e, i }))
    .filter(({ e }) => (skip ? !e.matches(skip) : true) && (prefix === 'popup' ? e.parentElement! : e).checkVisibility() && inView((prefix === 'popup' ? e.parentElement! : e).getBoundingClientRect()))
    .map(({ e, i }) => (e.setAttribute('data-tv', `${prefix}-${i}`), { tag: `${prefix}-${i}`, i, label: ((prefix === 'popup' ? e.parentElement! : e).getAttribute('aria-label') || (e as HTMLElement).innerText || e.id).trim().slice(0, 40) }))
  }, { sel, prefix, skip })

/** Open each visible trigger of `sel`, check what opens is attached; returns problems. */
export async function exercise(page: Page, sel: 'ty-popup' | 'ty-select' | 'ty-date-picker', mobile: boolean, aligned = false, within = '') {
  const prefix = sel === 'ty-popup' ? 'popup' : sel.slice(3)
  const items = await tagVisible(page, within ? `${within} ${sel}` : sel, prefix, sel === 'ty-popup' ? '' : '[disabled]')
  const problems: string[] = []
  for (const { tag, label } of items) {
    const el = page.locator(`[data-tv="${tag}"]`)
    const trigger = sel === 'ty-popup' ? el.locator('xpath=..') : el
    if (!(await trigger.isVisible())) continue
    await trigger.scrollIntoViewIfNeeded()
    await trigger.click({ timeout: 5000 })
    // wait out the entrance (scale/translate) transition: rect stable for 100ms
    let g: Geo = null
    for (let k = 0, prev = ''; k < 20; k++) {
      await page.waitForTimeout(100)
      g = await openDialogGeo(page, tag, sel === 'ty-popup')
      const cur = JSON.stringify(g)
      if (k >= 2 && cur === prev) break
      prev = cur
    }
    if (!g) problems.push(`${sel} "${label}" did not open`)
    else problems.push(...attachmentProblems(g, { mobile, aligned }).map((p) => `${sel} "${label}": ${p}`))
    await closeAll(page)
  }
  return { count: items.length, problems }
}


export const FIELD_TAGS = 'ty-input, ty-textarea, ty-select, ty-date-picker, ty-copy, ty-file-upload'

/**
 * Layout problems of the visible form fields under `scope`; [] = fine.
 * - the value/placeholder text of every field (text-node Ranges clipped to
 *   their overflow boxes, or an inner input's content box) overlaps no
 *   field's icon, clear, chevron or toggle box (its own or a neighbour's);
 * - the host lies inside its nearest clipping ancestor and the viewport width.
 * A host fully outside its clipping ancestor is hidden on purpose (inactive tab
 * panel) and skipped.
 */
export const fieldLayoutProblems = (page: Page, scope = 'body') =>
  page.evaluate(({ scope, tags }) => {
    const CONTROL = 'button, [role="button"]:not(.date-picker-stub):not(.drop-zone), .dropdown-chevron, .stub-icons, .stub-arrow, .upload-icon, .password-toggle, ty-icon, svg'
    const up = (e: Element): Element | null => e.assignedSlot ?? e.parentElement ?? ((e.getRootNode() as ShadowRoot).host || null)
    const clips = (e: Element) => { const s = getComputedStyle(e); return s.overflowX !== 'visible' || s.overflowY !== 'visible' }
    const rect = (r: { left: number; top: number; right: number; bottom: number }) => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom })
    type R = ReturnType<typeof rect>
    const cut = (a: R, b: R): R => ({ left: Math.max(a.left, b.left), top: Math.max(a.top, b.top), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) })
    const area = (r: R) => r.right - r.left > 1 && r.bottom - r.top > 1
    const f = (r: R) => `[${Math.round(r.left)}..${Math.round(r.right)} x ${Math.round(r.top)}..${Math.round(r.bottom)}]`
    const name = (e: Element) => `${e.localName}[${e.getAttribute('label') ?? e.getAttribute('aria-label') ?? e.getAttribute('name') ?? e.id ?? ''}]`
    const contentBox = (e: Element) => {
      const r = e.getBoundingClientRect(), s = getComputedStyle(e), n = (p: string) => parseFloat(s.getPropertyValue(p)) || 0
      return { left: r.left + n('border-left-width') + n('padding-left'), right: r.right - n('border-right-width') - n('padding-right'), top: r.top + n('border-top-width') + n('padding-top'), bottom: r.bottom - n('border-bottom-width') - n('padding-bottom') }
    }
    const paddingBox = (e: Element) => {
      const r = e.getBoundingClientRect(), s = getComputedStyle(e), n = (p: string) => parseFloat(s.getPropertyValue(p)) || 0
      return { left: r.left + n('border-left-width'), right: r.right - n('border-right-width'), top: r.top + n('border-top-width'), bottom: r.bottom - n('border-bottom-width') }
    }
    const out: string[] = []
    // across all fields: a field that overflows its cell runs under its neighbour's icons
    const texts: { what: string; r: R }[] = [], controls: { what: string; r: R }[] = []
    for (const host of document.querySelector(scope)!.querySelectorAll(tags)) {
      if (!host.checkVisibility() || !host.shadowRoot) continue
      const hr = rect(host.getBoundingClientRect())
      if (hr.right - hr.left <= 0) continue
      // host inside its nearest clipping ancestor and the viewport
      const clipAncestors: Element[] = []
      for (let a = up(host); a && a !== document.documentElement; a = up(a)) if (clips(a)) clipAncestors.push(a)
      if (!area(clipAncestors.reduce((r, a) => cut(r, rect(a.getBoundingClientRect())), hr))) continue
      const clip = clipAncestors[0]
      if (clip) {
        const cr = rect(clip.getBoundingClientRect())
        if (hr.left < cr.left - 1 || hr.right > cr.right + 1) out.push(`${name(host)} ${f(hr)} sticks out of <${clip.localName}${clip.className ? '.' + String(clip.className).split(' ')[0] : ''}> ${f(cr)}`)
      }
      if (hr.left < -1 || hr.right > innerWidth + 1) out.push(`${name(host)} ${f(hr)} outside the viewport width ${innerWidth}`)
      // the field's own parts, not its dropdown
      const visit = (n: Node) => {
        if (n instanceof Element) {
          if (n.localName === 'dialog' || n.localName === 'style' || n.matches('.ty-field-label, .error-message, .upload-label, [hidden]')) return
          if (n.localName !== 'slot' && getComputedStyle(n).display !== 'contents' && !n.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return
          if (n.matches(CONTROL)) { const r = rect(n.getBoundingClientRect()); if (area(r)) controls.push({ what: name(host) + ' ' + n.localName + (n.className && typeof n.className === 'string' ? '.' + n.className.split(' ')[0] : ''), r }); return }
          if (n.matches('input:not([type="file"]):not([type="hidden"]), textarea')) { texts.push({ what: `${name(host)} <${n.localName}> "${(n as HTMLInputElement).value || (n as HTMLInputElement).placeholder}"`, r: contentBox(n) }); return }
          const kids = n.localName === 'slot' ? (n as HTMLSlotElement).assignedNodes({ flatten: true }) : [...n.childNodes]
          kids.forEach(visit)
        } else if (n.nodeType === 3 && n.textContent!.trim()) {
          const range = document.createRange(); range.selectNodeContents(n)
          let r = rect(range.getBoundingClientRect())
          for (let a = n.parentElement as Element | null; a && a !== host; a = up(a)) if (clips(a)) r = cut(r, paddingBox(a))
          if (area(r)) texts.push({ what: `${name(host)} "${n.textContent!.trim().slice(0, 30)}"`, r })
        }
      }
      host.shadowRoot.childNodes.forEach(visit)
    }
    for (const t of texts) for (const c of controls) if (area(cut(t.r, c.r))) out.push(`text ${t.what} ${f(t.r)} overlaps ${c.what} ${f(c.r)}`)
    return out
  }, { scope, tags: FIELD_TAGS })
